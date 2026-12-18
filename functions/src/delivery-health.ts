import { createHash, randomUUID } from "node:crypto";
import {
  Timestamp,
  type Firestore,
  type Transaction,
  type DocumentData,
} from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  readMandatoAuthorization,
  assertMandatoOperationalAction,
  mandatoAuthorizationError,
} from "./mandato-authorization";
import {
  assertIamPlatformGrant,
  type IamPlatformProof,
} from "./mandato-platform-iam-admin";
import { encodeScopedCursor, decodeScopedCursor } from "./mandato-page-cursor";

export const deliveryHealthId = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const maskDeliveryRecipient = (value: string) =>
  value.includes("@")
    ? value.replace(/^(.).*(@.*)$/, "$1•••$2")
    : value
      ? `••••${value.replace(/\D/g, "").slice(-4)}`
      : "Destinatário protegido";
const states = [
  "queued",
  "processing",
  "sending",
  "accepted",
  "sent",
  "delivered",
  "read",
  "failed",
  "blocked_configuration",
  "cancelled",
  "delivery_unknown",
];
const iso = (value: any) =>
  value?.toDate?.().toISOString() ||
  (typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null);
const denied = () => {
  throw new HttpsError(
    "permission-denied",
    "Acesso à saúde de entregas não autorizado.",
  );
};
const invalid = () => {
  throw new HttpsError("invalid-argument", "Consulta de entregas inválida.");
};

export function deliveryHealthRow(
  id: string,
  channel: "email" | "whatsapp",
  data: DocumentData,
  source: string,
) {
  const status = states.includes(data.status)
    ? data.status
    : "delivery_unknown";
  const providerId =
    typeof (data.providerId ?? data.messageId) === "string"
      ? (data.providerId ?? data.messageId)
      : null;
  const errorCode =
    typeof data.errorCode === "string" &&
    /^[A-Z0-9_]{1,80}$/.test(data.errorCode)
      ? data.errorCode
      : null;
  const version = deliveryHealthId(
    JSON.stringify([status, providerId, errorCode]),
  );
  return {
    id,
    channel,
    tenantId: typeof data.tenantId === "string" ? data.tenantId : null,
    source,
    title: `${channel === "email" ? "E-mail" : "WhatsApp"} · ${data.test === true || data.type === "delivery_test" ? "Teste de entrega" : String(data.type || data.kind || "Envio")}`,
    status,
    version,
    errorCode,
    providerId,
    test: data.test === true || data.type === "delivery_test",
    recipient:
      typeof data.recipientHint === "string"
        ? data.recipientHint
        : "Destinatário protegido",
    createdAt: iso(data.createdAt),
    updatedAt: iso(
      data.deliveryAt || data.updatedAt || data.processedAt || data.createdAt,
    ),
    historical: data.healthVersion !== 1,
  };
}

/** Only delivery metadata is retained; payload, phone, token and message text never enter this record. */
export async function trackedWhatsAppSend(
  db: Firestore,
  input: {
    key?: string;
    tenantId: string | null;
    source: string;
    recipient: string;
    test?: boolean;
  },
  send: () => Promise<string>,
) {
  const id = deliveryHealthId(input.key || randomUUID()),
    ref = db.doc(`deliveryHealthEntries/${id}`);
  const existingId = await db.runTransaction(async (tx) => {
    const before = (await tx.get(ref)).data();
    if (before?.providerId) return before.providerId as string;
    if (before)
      throw new HttpsError(
        "failed-precondition",
        "O resultado do envio anterior precisa ser conciliado antes de outro envio.",
      );
    const now = Timestamp.now();
    tx.create(ref, {
      channel: "whatsapp",
      tenantId: input.tenantId,
      source: input.source,
      recipientHint: maskDeliveryRecipient(input.recipient),
      test: input.test === true,
      status: "sending",
      providerId: null,
      errorCode: null,
      healthVersion: 1,
      createdAt: now,
      updatedAt: now,
    });
    return null;
  });
  if (existingId) return existingId;
  try {
    const providerId = await send();
    if (!providerId) throw Error("Sem confirmação do provedor");
    await ref.update({
      status: "accepted",
      providerId,
      updatedAt: Timestamp.now(),
    });
    return providerId;
  } catch (error) {
    await ref.update({
      status: (error as { beforeSend?: boolean }).beforeSend
        ? "blocked_configuration"
        : (error as { sendRejected?: boolean }).sendRejected
          ? "failed"
          : "delivery_unknown",
      errorCode: (error as { beforeSend?: boolean }).beforeSend
        ? "WHATSAPP_CONFIGURATION_UNAVAILABLE"
        : "WHATSAPP_SEND_UNCONFIRMED",
      updatedAt: Timestamp.now(),
    });
    throw error;
  }
}

/** Callback evidence only advances confirmed delivery; duplicate callbacks do not create a new revision. */
export async function recordWhatsAppDeliveryStatus(
  db: Firestore,
  providerId: string,
  next: string,
) {
  if (!["sent", "delivered", "read", "failed"].includes(next)) return;
  const [entries, jobs] = await Promise.all([
    db
      .collection("deliveryHealthEntries")
      .where("providerId", "==", providerId)
      .get(),
    db
      .collection("whatsappAssistantJobs")
      .where("messageId", "==", providerId)
      .get(),
  ]);
  const order = [
    "sending",
    "delivery_unknown",
    "accepted",
    "sent",
    "delivered",
    "read",
  ];
  for (const [docs, job] of [
    [entries.docs, false],
    [jobs.docs, true],
  ] as const)
    for (const doc of docs) {
      await db.runTransaction(async (tx) => {
        const current = (await tx.get(doc.ref)).data();
        if (!current || (!job && current.channel !== "whatsapp")) return;
        if (
          next === "failed"
            ? ["delivered", "read", "failed"].includes(current.status)
            : order.indexOf(next) <= order.indexOf(current.status)
        )
          return;
        tx.update(doc.ref, {
          status: next,
          healthVersion: 1,
          errorCode: next === "failed" ? "WHATSAPP_PROVIDER_FAILED" : null,
          updatedAt: Timestamp.now(),
          ...(job ? { deliveryAt: Timestamp.now() } : {}),
        });
      });
    }
}

type HealthOptions = {
  cursorKey: Uint8Array;
  iamProof?: IamPlatformProof;
  account: (uid: string) => Promise<{ email?: string; disabled?: boolean }>;
  sendEmail: (
    email: string,
    context: { id: string; tenantId: string | null },
  ) => Promise<string>;
  sendWhatsApp: (
    tenantId: string,
    userId: string,
    contactId: string,
  ) => Promise<string>;
};
export async function handleDeliveryHealth(
  db: Firestore,
  uid: string | undefined,
  value: unknown,
  options: HealthOptions,
) {
  if (!uid) throw new HttpsError("unauthenticated", "Entre no sistema.");
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const q = value as Record<string, any>;
  const fields = [
    "version",
    "action",
    "scope",
    "tenantId",
    "channel",
    "source",
    "status",
    "test",
    "from",
    "to",
    "cursor",
    "id",
    "revision",
    "operationId",
    "contactId",
    "confirm",
  ];
  if (
    q.version !== 1 ||
    ![
      "summary",
      "page",
      "item",
      "review",
      "test",
      "inspect",
      "options",
    ].includes(q.action) ||
    Object.keys(q).some((key) => !fields.includes(key))
  )
    invalid();
  if (q.scope !== undefined && q.scope !== "platform" && q.scope !== "tenant")
    invalid();
  if (
    q.tenantId !== undefined &&
    (typeof q.tenantId !== "string" || !/^[\w-]{1,100}$/.test(q.tenantId))
  )
    invalid();
  if (q.channel !== undefined && !["email", "whatsapp"].includes(q.channel))
    invalid();
  if (q.status !== undefined && !states.includes(q.status)) invalid();
  if (q.test !== undefined && typeof q.test !== "boolean") invalid();
  if (
    q.source !== undefined &&
    (typeof q.source !== "string" || q.source.length > 80)
  )
    invalid();
  if (
    (q.from !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(q.from)) ||
    (q.to !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(q.to))
  )
    invalid();
  for (const key of ["from", "to"])
    if (
      q[key] !== undefined &&
      (!Number.isFinite(Date.parse(q[key] + "T00:00:00Z")) ||
        new Date(q[key] + "T00:00:00Z").toISOString().slice(0, 10) !== q[key])
    )
      invalid();
  if (q.from && q.to && q.from > q.to) invalid();
  const global = q.scope === "platform";
  async function authorize(tx: Transaction) {
    if (global) {
      if (options.iamProof)
        await assertIamPlatformGrant(db, tx, uid!, options.iamProof);
      else {
        const p = (await tx.get(db.doc(`users/${uid}`))).data();
        if (
          !p?.active ||
          p.role !== "admin" ||
          p.platformRole !== "platform_admin" ||
          (p.accessScope !== undefined && p.accessScope !== "full")
        )
          denied();
      }
      return { tenantId: q.tenantId ?? null, platform: true };
    }
    try {
      const current = await readMandatoAuthorization(db, tx, uid);
      if (q.tenantId && q.tenantId !== current.tenantId) denied();
      const action =
        q.action === "test"
          ? "gabinete.entregas.test"
          : "gabinete.entregas.read";
      try {
        assertMandatoOperationalAction(current.actor, action, current.tenantId);
      } catch {
        // Compatibility for existing administrators holding these explicit administrative grants.
        assertMandatoOperationalAction(
          current.actor,
          "gabinete.integracoes.manage",
          current.tenantId,
        );
        assertMandatoOperationalAction(
          current.actor,
          "gabinete.equipe.update",
          current.tenantId,
        );
      }
      return { tenantId: current.tenantId, platform: false };
    } catch (error) {
      mandatoAuthorizationError(error);
    }
  }
  const scope = await db.runTransaction(authorize, { readOnly: true });
  async function revalidate() {
    const fresh = await db.runTransaction(authorize, { readOnly: true });
    if (fresh.tenantId !== scope.tenantId || fresh.platform !== scope.platform)
      denied();
  }
  const receipts = db
    .collection("deliveryHealthReviews")
    .doc(uid)
    .collection("items");
  const permitted = (row: { tenantId: string | null }) =>
    scope.platform
      ? !scope.tenantId || scope.tenantId === row.tenantId
      : scope.tenantId === row.tenantId;
  const queryScope = [
    "delivery-health.v1",
    uid,
    scope.platform,
    scope.tenantId,
    q.channel || null,
    q.source || null,
    q.status || null,
    q.test ?? null,
    q.from || null,
    q.to || null,
  ] as const;
  const query = (name: string) =>
    scope.tenantId
      ? db.collection(name).where("tenantId", "==", scope.tenantId)
      : db.collection(name);

  if (q.action === "options") {
    const cs = scope.tenantId
      ? await db
          .collection("whatsappAssistantContacts")
          .where("tenantId", "==", scope.tenantId)
          .get()
      : null;
    const contacts = (cs?.docs ?? [])
      .filter(
        (doc) =>
          doc.get("enabled") === true &&
          doc.get("consent") === true &&
          (scope.platform || doc.get("userId") === uid),
      )
      .map((doc) => ({
        id: doc.id,
        name: String(doc.get("name") || "Contato"),
        recipient: maskDeliveryRecipient(String(doc.get("phone") || "")),
      }));
    const account = await options.account(uid);
    await revalidate();
    return {
      version: 1,
      email: account.email ?? null,
      contacts,
      scope: scope.platform ? "platform" : "tenant",
      tenantId: scope.tenantId,
    };
  }
  if (q.action === "test" || q.action === "inspect") {
    if (
      typeof q.operationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        q.operationId,
      )
    )
      invalid();
    const op = db.doc(
      `deliveryHealthOperations/${deliveryHealthId(uid + ":" + q.operationId)}`,
    );
    if (q.action === "inspect") {
      const previous = await op.get();
      if (
        previous.exists &&
        !permitted(previous.data() as { tenantId: string | null })
      )
        denied();
      await revalidate();
      if (!previous.exists) return { version: 1, status: "not_found" };
      const result = previous.get("result"),
        current = await db.doc(`deliveryHealthEntries/${result.id}`).get();
      if (current.exists) {
        const state = current.get("status");
        return {
          version: 1,
          ...result,
          status: ["sending", "queued", "processing"].includes(state)
            ? "pending"
            : state === "delivery_unknown"
              ? "unknown"
              : "completed",
          deliveryState: state,
        };
      }
      return { version: 1, ...result };
    }
    if (q.confirm !== true || !["email", "whatsapp"].includes(q.channel))
      invalid();
    const actor = await options.account(uid);
    if (actor.disabled || !actor.email) denied();
    let contact: DocumentData | undefined;
    if (q.channel === "whatsapp") {
      if (
        !scope.tenantId ||
        typeof q.contactId !== "string" ||
        !/^[\w-]{1,128}$/.test(q.contactId)
      )
        invalid();
      contact = (
        await db.doc(`whatsappAssistantContacts/${q.contactId}`).get()
      ).data();
      if (
        !contact ||
        contact.tenantId !== scope.tenantId ||
        !contact.enabled ||
        !contact.consent ||
        (!scope.platform && contact.userId !== uid)
      )
        denied();
    }
    const hash = deliveryHealthId(
      JSON.stringify([
        q.channel,
        scope.tenantId,
        q.contactId || null,
        actor.email,
      ]),
    );
    const id = deliveryHealthId("test:" + uid + ":" + q.operationId),
      ref = db.doc(`deliveryHealthEntries/${id}`);
    const target = db.doc(
      `deliveryHealthTestTargets/${deliveryHealthId(JSON.stringify([scope.tenantId, q.channel, q.channel === "email" ? actor.email!.toLowerCase() : q.contactId]))}`,
    );
    const claimed = await db.runTransaction(async (tx) => {
      await authorize(tx);
      const existing = await tx.get(op);
      if (existing.exists) {
        if (existing.get("hash") !== hash)
          throw new HttpsError(
            "already-exists",
            "Operação já utilizada com outros parâmetros.",
          );
        return existing.get("result");
      }
      const prior = (await tx.get(target)).data();
      if (prior?.entryId) {
        const previous = await tx.get(
          db.doc(`deliveryHealthEntries/${prior.entryId}`),
        );
        if (
          !previous.exists ||
          ["queued", "processing", "sending", "delivery_unknown"].includes(
            previous.get("status"),
          )
        )
          throw new HttpsError(
            "failed-precondition",
            "Há um teste pendente ou com resultado incerto para este destinatário. Consulte a entrega e concilie o resultado antes de reenviar.",
            { reason: "DELIVERY_RESULT_UNRESOLVED" },
          );
      }
      const limiter = db.doc(
          `deliveryHealthLimits/${deliveryHealthId(uid + ":" + Math.floor(Date.now() / 3600000))}`,
        ),
        limit = await tx.get(limiter);
      if ((limit.get("count") || 0) >= 32)
        throw new HttpsError(
          "resource-exhausted",
          "Limite de 32 testes por hora atingido.",
        );
      tx.set(limiter, { count: (limit.get("count") || 0) + 1 });
      tx.set(target, {
        tenantId: scope.tenantId,
        channel: q.channel,
        entryId: id,
        updatedAt: Timestamp.now(),
      });
      const result = { status: "pending", id, operationId: q.operationId };
      tx.create(op, {
        uid,
        tenantId: scope.tenantId,
        hash,
        result,
        createdAt: Timestamp.now(),
      });
      tx.create(ref, {
        channel: q.channel,
        tenantId: scope.tenantId,
        source: "delivery_test",
        test: true,
        status: "sending",
        healthVersion: 1,
        recipientHint: maskDeliveryRecipient(
          q.channel === "email" ? actor.email! : String(contact?.phone || ""),
        ),
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
      return null;
    });
    if (claimed) return { version: 1, ...claimed };
    let status = "accepted",
      providerId: string | null = null,
      errorCode: string | null = null;
    try {
      await revalidate();
    } catch (error) {
      const batch = db.batch();
      batch.update(ref, {
        status: "cancelled",
        errorCode: "ACCESS_REVOKED",
        updatedAt: Timestamp.now(),
      });
      batch.update(op, {
        result: {
          status: "cancelled",
          id,
          operationId: q.operationId,
          deliveryState: "cancelled",
        },
      });
      await batch.commit();
      throw error;
    }
    try {
      providerId =
        q.channel === "email"
          ? await options.sendEmail(actor.email!, {
              id,
              tenantId: scope.tenantId,
            })
          : await options.sendWhatsApp(
              scope.tenantId!,
              contact!.userId,
              q.contactId!,
            );
      if (!providerId) throw Error();
    } catch (error) {
      const e = error as { beforeSmtp?: boolean; code?: string };
      status =
        e.code === "EMAIL_CONFIGURATION_UNAVAILABLE" || (e as any).beforeSend
          ? (e as any).deliveryState || "blocked_configuration"
          : e.beforeSmtp || (e as any).sendRejected
            ? "failed"
            : "delivery_unknown";
      errorCode = "TEST_SEND_UNCONFIRMED";
    }
    const result = {
      status: status === "delivery_unknown" ? "unknown" : "completed",
      id,
      operationId: q.operationId,
      deliveryState: status,
    };
    const batch = db.batch();
    batch.update(ref, {
      status,
      providerId,
      errorCode,
      updatedAt: Timestamp.now(),
    });
    batch.update(op, { result });
    await batch.commit();
    return { version: 1, ...result };
  }

  async function legacyTests() {
    const tenants = scope.tenantId
      ? [db.doc(`alertDeliveryTenants/${scope.tenantId}`)]
      : await db.collection("alertDeliveryTenants").listDocuments();
    const users = (
      await Promise.all(
        tenants.map((ref) => ref.collection("testUsers").listDocuments()),
      )
    ).flat();
    const pages = await Promise.all(
      users.map((ref) =>
        ref
          .collection("events")
          .select(
            "tenantId",
            "whatsapp.status",
            "whatsapp.providerId",
            "createdAt",
          )
          .get(),
      ),
    );
    return { docs: pages.flatMap((page) => page.docs) };
  }
  const sources = await Promise.allSettled([
    query("platformEmailDeliveries")
      .select(
        "tenantId",
        "type",
        "status",
        "providerId",
        "errorCode",
        "createdAt",
        "updatedAt",
        "healthVersion",
        "recipientHint",
        "healthEntryId",
      )
      .get(),
    query("whatsappAssistantJobs")
      .select(
        "tenantId",
        "kind",
        "status",
        "messageId",
        "errorCode",
        "createdAt",
        "processedAt",
        "updatedAt",
        "deliveryAt",
        "healthVersion",
        "recipientHint",
      )
      .get(),
    query("deliveryHealthEntries").get(),
    query("assistant_notifications")
      .select(
        "tenantId",
        "type",
        "status",
        "messageId",
        "createdAt",
        "attemptedAt",
      )
      .get(),
    legacyTests(),
  ]);
  const records = new Map<string, ReturnType<typeof deliveryHealthRow>>();
  const names = [
    "platformEmailDeliveries",
    "whatsappAssistantJobs",
    "deliveryHealthEntries",
    "assistant_notifications",
    "legacyDeliveryTests",
  ];
  const references = new Map<string, FirebaseFirestore.DocumentReference>();
  // Entries associated with a canonical job are replaced by that job's current provider state.
  for (const index of [3, 4, 2, 0, 1]) {
    const source = sources[index];
    if (source.status !== "fulfilled") continue;
    for (const doc of source.value.docs) {
      let data = doc.data();
      if (index === 4) {
        if (
          !/^alertDeliveryTenants\/[^/]+\/testUsers\/[^/]+\/events\/[^/]+$/.test(
            doc.ref.path,
          ) ||
          !data.whatsapp ||
          data.whatsapp.status === "skipped"
        )
          continue;
        data = {
          ...data,
          status:
            data.whatsapp.status === "unknown"
              ? "delivery_unknown"
              : data.whatsapp.status,
          providerId: data.whatsapp.providerId,
          test: true,
          type: "delivery_test",
        };
      }
      const channel =
        index === 0 ? "email" : index === 2 ? data.channel : "whatsapp";
      if (channel !== "email" && channel !== "whatsapp") continue;
      const id =
        index === 2
          ? doc.id
          : typeof data.healthEntryId === "string" &&
              /^[a-f0-9]{64}$/.test(data.healthEntryId)
            ? data.healthEntryId
            : index === 4
              ? deliveryHealthId("legacy-test:" + doc.ref.path)
              : deliveryHealthId(
                  `${index === 0 ? "email" : index === 1 ? "whatsapp-job" : index === 3 ? "legacy-whatsapp" : "legacy-whatsapp-test"}:${doc.id}`,
                );
      const row = deliveryHealthRow(
        id,
        channel,
        data,
        index === 2
          ? String(data.source || "delivery_test")
          : index === 0
            ? String(data.type || "email")
            : String(data.kind || "assistant"),
      );
      if (permitted(row)) {
        records.set(id, row);
        references.set(id, doc.ref);
      }
    }
  }
  const seenProviders = new Set<string>();
  const all = [...records.values()].reverse().filter((row) => {
    if (!row.providerId) return true;
    const key = row.channel + ":" + row.providerId;
    if (seenProviders.has(key)) return false;
    seenProviders.add(key);
    return true;
  });
  const flags = new Map<string, string>();
  for (let start = 0; start < all.length; start += 100) {
    const docs = await db.getAll(
      ...all.slice(start, start + 100).map((row) => receipts.doc(row.id)),
    );
    docs.forEach((doc) => {
      if (doc.exists) flags.set(doc.id, doc.get("version"));
    });
  }
  const rows = all.map((row) => ({
    ...row,
    read: row.historical || flags.get(row.id) === row.version,
  }));
  const coverage = Object.fromEntries(
    sources.map((result, index) => [
      names[index],
      result.status === "fulfilled" ? "available" : "unavailable",
    ]),
  );
  const complete = sources.every((result) => result.status === "fulfilled");
  if (q.action === "summary") {
    await revalidate();
    return {
      version: 1,
      unread: complete ? rows.filter((row) => !row.read).length : null,
      coverage,
      scopeStatus: complete ? "ready" : "partial",
    };
  }
  if (q.action === "item" || q.action === "review") {
    if (typeof q.id !== "string" || !/^[a-f0-9]{64}$/.test(q.id)) invalid();
    const row = rows.find((row) => row.id === q.id);
    if (!row)
      throw new HttpsError("not-found", "Entrega indisponível neste escopo.");
    if (q.action === "review") {
      if (q.revision !== row.version)
        throw new HttpsError(
          "aborted",
          "O estado da entrega mudou. Atualize antes de revisar.",
        );
      await db.runTransaction(async (tx) => {
        await authorize(tx);
        const live = await tx.get(references.get(row.id)!);
        const fresh = deliveryHealthRow(
          row.id,
          row.channel,
          live.data() ?? {},
          row.source,
        );
        if (!live.exists || !permitted(fresh) || fresh.version !== row.version)
          throw new HttpsError(
            "aborted",
            "O estado mudou; atualize antes de revisar.",
          );
        tx.set(receipts.doc(row.id), {
          version: row.version,
          reviewedAt: Timestamp.now(),
        });
      });
      return { version: 1, id: row.id, read: true, revision: row.version };
    }
    await revalidate();
    return { version: 1, event: row };
  }
  let filtered = rows
    .filter(
      (row) =>
        (!q.channel || q.channel === row.channel) &&
        (!q.source || q.source === row.source) &&
        (!q.status || q.status === row.status) &&
        (q.test === undefined || q.test === row.test) &&
        (!q.from || (row.createdAt ?? "").slice(0, 10) >= q.from) &&
        (!q.to || (row.createdAt ?? "").slice(0, 10) <= q.to),
    )
    .sort(
      (a, b) =>
        (b.updatedAt || "").localeCompare(a.updatedAt || "") ||
        b.id.localeCompare(a.id),
    );
  if (q.cursor !== undefined) {
    if (typeof q.cursor !== "string" || q.cursor.length > 216) invalid();
    const id = decodeScopedCursor(q.cursor, options.cursorKey, queryScope),
      at = filtered.findIndex((row) => row.id === id);
    if (at < 0) invalid();
    filtered = filtered.slice(at + 1);
  }
  const page = filtered.slice(0, 50);
  await revalidate();
  return {
    version: 1,
    events: page,
    nextCursor:
      filtered.length > 50
        ? encodeScopedCursor(page.at(-1)!.id, options.cursorKey, queryScope)
        : null,
    coverage,
    sources: [...new Set(rows.map((row) => row.source))].sort(),
    historicalCount: rows.filter((row) => row.historical).length,
  };
}
