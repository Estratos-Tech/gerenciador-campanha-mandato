import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { FieldPath, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext } from "./mandato-political";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { isCursorDocumentId } from "./mandato-page-cursor";
import {
  publicUuid,
  publicHash,
  publicToken,
  capabilityDigest as digest,
  capabilityInvalid as invalid,
  capabilityUnavailable as unavailable,
  publicFields,
  capabilityKey,
  signCapability,
  capabilityKeyHash,
  capabilityExpiry,
  replayCapability,
  publicCapabilityError,
} from "./mandato-public-capability";

type Data = Record<string, any>;
const policy = Object.freeze({
  version: "intake_v1",
  service:
    "Usar nome e contato declarados para receber e organizar este pedido de atendimento do gabinete.",
  whatsapp: "Receber informações operacionais de atendimento por WhatsApp. Escolha opcional.",
  email: "Receber informações operacionais de atendimento por e-mail. Escolha opcional.",
});
async function context(db: Firestore, tx: Transaction, uid: string | undefined, write: boolean) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoAction(
    actor.actor,
    write ? "politica.liderancas.write" : "politica.liderancas.read",
    actor.tenantId,
  );
  return { ...actor, intake: actor.root.collection("intakeOperators").doc(actor.uid) };
}
function bound(actor: Awaited<ReturnType<typeof context>>, row: Data | undefined) {
  if (
    !row ||
    row.schemaVersion !== 1 ||
    row.tenantId !== actor.tenantId ||
    row.issuerUid !== actor.uid ||
    row.rootLeaderId !== actor.treeRoot
  )
    throw new HttpsError("not-found", "Registro indisponível no escopo autorizado.");
  return row;
}
const captureView = (id: string, row: Data) => ({
  id,
  state: row.state,
  name: row.state === "withdrawn" ? null : row.name,
  createdAt: row.createdAt.toDate().toISOString(),
  provenance: "SELF_DECLARED",
  identityStatus: "unverified",
  source: "ADVISOR_CAPABILITY",
});

/** Public service intake is isolated from people, authority, event presence and communication outboxes. */
export async function handleMandatoIntake(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: {
    enabled?: boolean;
    tokenKey?: Uint8Array;
    loadTokenKey?: () => Promise<Uint8Array>;
  } = {},
) {
  assertCredentialFirestoreProject(db);
  try {
    const q = publicFields(input, {
      createLink: ["operationId", "expiresAt"],
      revokeLink: ["linkId", "operationId"],
      inspectOperation: ["operationId"],
      listCaptures: ["afterId", "limit"],
      getCapture: ["captureId"],
      getPublicForm: ["token"],
      submit: ["token", "submissionId", "name", "phone", "email", "consentVersion", "consents"],
      withdraw: ["token"],
      revokeConsent: ["token", "purposes"],
    });
    if (!options.enabled && !["withdraw", "revokeConsent"].includes(q.action)) unavailable();
    const loadKey = capabilityKey(options);
    for (const id of ["operationId", "submissionId", "captureId", "afterId"])
      if (q[id] !== undefined && (typeof q[id] !== "string" || !publicUuid.test(q[id]))) invalid();
    if (["createLink", "revokeLink", "inspectOperation"].includes(q.action) && !q.operationId)
      invalid();
    if (q.action === "revokeLink" && (typeof q.linkId !== "string" || !publicHash.test(q.linkId)))
      invalid();
    if (q.action === "getCapture" && !q.captureId) invalid();
    if (
      q.action === "revokeConsent" &&
      (!Array.isArray(q.purposes) ||
        !q.purposes.length ||
        q.purposes.length > 2 ||
        new Set(q.purposes).size !== q.purposes.length ||
        q.purposes.some((p: unknown) => !["whatsapp", "email"].includes(p as string)))
    )
      invalid();
    if (["getPublicForm", "submit", "withdraw", "revokeConsent"].includes(q.action)) {
      if (typeof q.token !== "string" || !publicToken.test(q.token)) invalid();
      let payload: Data | undefined;
      if (q.action === "submit") {
        const c = q.consents;
        if (
          !q.submissionId ||
          typeof q.name !== "string" ||
          !q.name.trim() ||
          q.name.length > 200 ||
          q.consentVersion !== policy.version ||
          !c ||
          typeof c !== "object" ||
          Array.isArray(c) ||
          Object.keys(c).length !== 3 ||
          Object.keys(c).some((k) => !["service", "whatsapp", "email"].includes(k)) ||
          c.service !== true ||
          typeof c.whatsapp !== "boolean" ||
          typeof c.email !== "boolean"
        )
          invalid();
        const phone = q.phone ?? null,
          email = q.email ?? null;
        if (
          (phone !== null && (typeof phone !== "string" || !/^\+?\d{10,15}$/.test(phone))) ||
          (email !== null &&
            (typeof email !== "string" ||
              email.length > 254 ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
          (!phone && !email) ||
          (c.whatsapp && !phone) ||
          (c.email && !email)
        )
          invalid();
        payload = {
          name: q.name.trim(),
          phone,
          email,
          consents: {
            version: policy.version,
            service: true,
            whatsapp: c.whatsapp,
            email: c.email,
          },
        };
      }
      return await db.runTransaction(async (tx) => {
        if (["withdraw", "revokeConsent"].includes(q.action)) {
          const cap = (await tx.get(db.doc(`mandatoIntakeCapabilities/${digest(q.token)}`))).data();
          if (
            !cap ||
            !isCursorDocumentId(cap.tenantId) ||
            !isCursorDocumentId(cap.issuerUid) ||
            typeof cap.captureId !== "string" ||
            !publicUuid.test(cap.captureId)
          )
            unavailable();
          const ref = db.doc(
              `mandatoPolitical/${cap!.tenantId}/intakeOperators/${cap!.issuerUid}/captures/${cap!.captureId}`,
            ),
            row = (await tx.get(ref)).data();
          if (!row || row.tenantId !== cap!.tenantId || row.issuerUid !== cap!.issuerUid)
            unavailable();
          if (q.action === "revokeConsent") {
            const patch: Data = {};
            for (const purpose of q.purposes)
              if (row!.consents?.[purpose] === true) {
                patch[`consents.${purpose}`] = false;
                patch[`consentRevocations.${purpose}`] = Timestamp.now();
              }
            if (Object.keys(patch).length) tx.update(ref, patch);
            return { version: 1, status: "revoked", purposes: q.purposes };
          }
          if (row!.state !== "withdrawn")
            tx.update(ref, {
              state: "withdrawn",
              name: null,
              phone: null,
              email: null,
              consents: { version: policy.version, service: false, whatsapp: false, email: false },
              withdrawnAt: Timestamp.now(),
            });
          return { version: 1, status: "withdrawn" };
        }
        const invite = (await tx.get(db.doc(`mandatoIntakeInvites/${digest(q.token)}`))).data();
        if (
          !invite ||
          !isCursorDocumentId(invite.issuerUid) ||
          typeof invite.linkId !== "string" ||
          !publicHash.test(invite.linkId)
        )
          unavailable();
        const actor = await context(db, tx, invite!.issuerUid, true);
        if (actor.tenantId !== invite!.tenantId || actor.treeRoot !== invite!.rootLeaderId)
          unavailable();
        const linkRef = actor.intake.collection("links").doc(invite!.linkId),
          link = bound(actor, (await tx.get(linkRef)).data());
        if (
          link.state !== "active" ||
          typeof link.expiresAt?.toMillis !== "function" ||
          link.expiresAt.toMillis() <= Date.now()
        )
          unavailable();
        if (q.action === "getPublicForm")
          return {
            version: 1,
            title: "Cadastro para atendimento do gabinete",
            consentPolicy: policy,
            identityStatus: "SELF_DECLARED",
            messaging: "not_configured",
          };
        const ref = actor.intake.collection("captures").doc(q.submissionId),
          row = (await tx.get(ref)).data(),
          requestHash = digest([digest(q.token), payload]);
        if (row && (row.requestHash !== requestHash || row.linkId !== linkRef.id))
          throw new HttpsError("aborted", "Identificador já utilizado.");
        if (row) bound(actor, row);
        const secret = await loadKey();
        if (row && row.signingKeyHash !== capabilityKeyHash(secret)) unavailable();
        const managementToken = signCapability(secret, [
            "intake-withdraw-v1",
            actor.tenantId,
            actor.uid,
            q.submissionId,
            requestHash,
          ]),
          capRef = db.doc(`mandatoIntakeCapabilities/${digest(managementToken)}`),
          cap = await tx.get(capRef);
        if (!row) {
          if (!Number.isSafeInteger(link.captureCount) || link.captureCount < 0) unavailable();
          if (link.captureCount >= 1000)
            throw new HttpsError("resource-exhausted", "Limite de cadastros do link atingido.");
          // Serialize new captures across all links of the same advisor and root.
          const queueLock = actor.intake.collection("limits").doc(digest(["captures", actor.treeRoot]));
          await tx.get(queueLock);
          const captures = await tx.get(actor.intake.collection("captures")
            .where("rootLeaderId", "==", actor.treeRoot));
          const phone = payload!.phone?.replace(/^\+/, ""),
            email = payload!.email?.toLowerCase();
          const duplicate = captures.docs.some((doc) => {
            const existing = doc.data();
            return existing.state === "received" &&
              ((phone && existing.phone?.replace(/^\+/, "") === phone) ||
               (email && existing.email?.toLowerCase() === email));
          });
          if (duplicate)
            throw new HttpsError("already-exists", "Já existe um cadastro de atendimento com estes dados.");
          const now = Timestamp.now();
          tx.set(queueLock, { updatedAt: now });
          tx.create(ref, {
            ...payload,
            schemaVersion: 1,
            tenantId: actor.tenantId,
            issuerUid: actor.uid,
            rootLeaderId: actor.treeRoot,
            linkId: linkRef.id,
            requestHash,
            signingKeyHash: capabilityKeyHash(secret),
            state: "received",
            createdAt: now,
            consentedAt: now,
            identityStatus: "SELF_DECLARED",
            channelOwnership: "unverified",
          });
          tx.update(linkRef, { captureCount: link.captureCount + 1 });
        }
        if (!cap.exists)
          tx.create(capRef, {
            tenantId: actor.tenantId,
            issuerUid: actor.uid,
            captureId: q.submissionId,
          });
        return {
          version: 1,
          status: row?.state ?? "received",
          submissionId: q.submissionId,
          managementToken,
          identityStatus: "SELF_DECLARED",
          channelOwnership: "unverified",
          messaging: "not_configured",
        };
      });
    }
    const limit = q.limit ?? 20;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) invalid();
    const expiresAt = q.action === "createLink" ? capabilityExpiry(q.expiresAt, false) : null;
    return await db.runTransaction(async (tx) => {
      const actor = await context(db, tx, uid, !["listCaptures"].includes(q.action)),
        operations = actor.intake.collection("operations");
      if (q.action === "listCaptures") {
        let query = actor.intake.collection("captures").orderBy(FieldPath.documentId());
        if (q.afterId) {
          const anchor = await tx.get(actor.intake.collection("captures").doc(q.afterId));
          bound(actor, anchor.data());
          query = query.startAfter(anchor);
        }
        const result = await tx.get(query.limit(limit + 1)),
          docs = result.docs.slice(0, limit);
        return {
          version: 1,
          items: docs.map((d) => captureView(d.id, bound(actor, d.data()))),
          nextAfterId: result.size > limit ? docs.at(-1)!.id : null,
        };
      }
      if (q.action === "getCapture") {
        const row = bound(
          actor,
          (await tx.get(actor.intake.collection("captures").doc(q.captureId))).data(),
        );
        return {
          version: 1,
          ...captureView(q.captureId, row),
          phone: row.phone,
          email: row.email,
          consents: row.consents,
          channelOwnership: "unverified",
          messaging: "not_configured",
        };
      }
      const op = operations.doc(q.operationId),
        receipt = (await tx.get(op)).data();
      if (receipt) {
        bound(actor, receipt);
        if (
          q.action !== "inspectOperation" &&
          receipt.requestHash !== digest([q.action, expiresAt, q.linkId ?? null])
        )
          throw new HttpsError("aborted", "Identificador já utilizado.");
        return replayCapability(receipt, loadKey);
      }
      if (q.action === "inspectOperation")
        return { version: 1, status: "unknown", operationId: q.operationId };
      const linkId = q.action === "createLink" ? digest([actor.uid, q.operationId]) : q.linkId,
        ref = actor.intake.collection("links").doc(linkId),
        link = (await tx.get(ref)).data(),
        now = Timestamp.now();
      let claims: unknown[] | null = null,
        signingKeyHash: string | null = null;
      if (q.action === "createLink") {
        capabilityExpiry(expiresAt);
        const meterRef = actor.intake.collection("limits").doc("links"),
          meter = (await tx.get(meterRef)).data(),
          day = new Date().toISOString().slice(0, 10),
          count = meter?.day === day ? meter.count : 0;
        if (!Number.isInteger(count) || count < 0) unavailable();
        if (count >= 50)
          throw new HttpsError("resource-exhausted", "Limite diário de emissão atingido.");
        const secret = await loadKey();
        claims = [
          "advisor-intake-v1",
          actor.tenantId,
          actor.uid,
          actor.treeRoot,
          linkId,
          expiresAt,
        ];
        signingKeyHash = capabilityKeyHash(secret);
        const token = signCapability(secret, claims);
        tx.create(db.doc(`mandatoIntakeInvites/${digest(token)}`), {
          tenantId: actor.tenantId,
          issuerUid: actor.uid,
          rootLeaderId: actor.treeRoot,
          linkId,
        });
        tx.create(ref, {
          schemaVersion: 1,
          tenantId: actor.tenantId,
          issuerUid: actor.uid,
          rootLeaderId: actor.treeRoot,
          state: "active",
          expiresAt: Timestamp.fromDate(new Date(expiresAt!)),
          createdAt: now,
          captureCount: 0,
        });
        tx.set(meterRef, { day, count: count + 1 });
      } else {
        bound(actor, link);
        tx.update(ref, { state: "revoked", revokedAt: now });
      }
      const result = {
        version: 1,
        status: "completed",
        operationId: q.operationId,
        linkId,
        state: q.action === "createLink" ? "active" : "revoked",
        expiresAt,
      };
      tx.create(op, {
        schemaVersion: 1,
        tenantId: actor.tenantId,
        issuerUid: actor.uid,
        rootLeaderId: actor.treeRoot,
        requestHash: digest([q.action, expiresAt, q.linkId ?? null]),
        result,
        claims,
        signingKeyHash,
        createdAt: now,
      });
      tx.create(actor.root.collection("audit").doc(digest(["intake", actor.uid, q.operationId])), {
        action: q.action,
        actorUid: actor.uid,
        linkId,
        createdAt: now,
      });
      return claims ? { ...result, token: signCapability(await loadKey(), claims) } : result;
    });
  } catch (error) {
    return publicCapabilityError(error);
  }
}
