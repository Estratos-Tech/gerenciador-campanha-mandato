import { authorizeUmbrellaHead } from "./mandato-umbrella";
import type { IamPlatformProof } from "./mandato-platform-iam-admin";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { FieldPath, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { isCursorDocumentId } from "./mandato-page-cursor";
import {
  readMandatoV2Context,
  isMandatoPlanAdministrator,
  V2_PERMISSIONS,
  v2Fail,
  v2Invalid,
  v2Revision,
  v2Name,
  v2NameKey,
  v2PermissionIds,
  v2ProfileIds,
  v2ReadProfile,
  v2ReadMember,
  v2Summary,
  v2MemberSummary,
  type V2Data,
} from "./mandato-policy-v2";

const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const mutations: Record<string, string> = {
  createProfile: "gabinete.perfis.create",
  updateProfile: "gabinete.perfis.update",
  archiveProfile: "gabinete.perfis.archive",
  assignProfiles: "gabinete.perfis.assign",
};
export const V2_DESTINATIONS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["office.team", ["gabinete.equipe.read", "gabinete.perfis.read"]],
  ["office.integrations", ["gabinete.integracoes.read"]],
  ["office.self", ["gabinete.perfil.self.read"]],
  ["legislative.production", ["legislativo.proposicoes.read"]],
  ["legislative.research", ["legislativo.pesquisa.read"]],
  ["legislative.electoralPlans", ["legislativo.planos-eleitorais.read"]],
  ["legislative.drafts", ["legislativo.proposicoes.read"]],
  ["legislative.monitors", ["legislativo.monitores.manage"]],
  ["budget.dashboard", ["orcamento.emendas.read"]],
  ["budget.housePosition", ["orcamento.emendas.read"]],
  ["budget.amendments", ["orcamento.emendas.read"]],
  ["budget.tracking", ["orcamento.emendas.read"]],
  ["budget.beneficiaries", ["orcamento.emendas.read"]],
  ["budget.programs", ["orcamento.emendas.read"]],
  ["budget.executionAlerts", ["orcamento.emendas.read"]],
  ["budget.coach", ["orcamento.emendas.read"]],
  ["budget.assistant", ["orcamento.emendas.read"]],
  ["political.myResult", ["politica.resultados.meu.read"]],
  ["political.leaders", ["politica.liderancas.read", "politica.liderancas.write"]],
  ["political.reception", ["politica.recepcao.read"]],
  ["political.territory", ["politica.territorio.read"]],
  ["political.officialNews", ["politica.noticias.read"]],
  ["political.officialAgenda", ["politica.agenda.read"]],
  ["political.events", ["politica.eventos.read"]],
  ["political.eventCheckIn", ["politica.eventos.read", "politica.eventos.write"]],
  ["political.communications", ["politica.segmentos.read", "politica.eventos.read"]],
  ["political.reports", ["orcamento.emendas.read"]],
  ["political.strategies", ["politica.estrategias.read"]],
];
type Context = Awaited<ReturnType<typeof readMandatoV2Context>>;
type Options = {
  iamProof?: IamPlatformProof;
  umbrellaEnabled?: boolean;
  enabled?: boolean;
  cursorKey?: Uint8Array;
  loadCursorKey?: () => Promise<Uint8Array>;
  /** Server configuration only. A destination is advertised only after its v2-aware adapter is ready. */
  availableDestinationIds?: readonly string[];
};
function cursorSignature(key: Uint8Array, scope: unknown, body: string) {
  return createHmac("sha256", key)
    .update(JSON.stringify([scope, body]))
    .digest();
}
function parseCursor(token: unknown, key: Uint8Array, scope: unknown, generation: number) {
  if (
    typeof token !== "string" ||
    token.length > 4096 ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)
  )
    v2Invalid();
  const [body, signature] = (token as string).split("."),
    actual = Buffer.from(signature, "base64url"),
    expected = cursorSignature(key, scope, body);
  if (
    actual.length !== expected.length ||
    actual.toString("base64url") !== signature ||
    !timingSafeEqual(actual, expected)
  )
    v2Invalid();
  let v: V2Data = {};
  try {
    const raw = Buffer.from(body, "base64url");
    if (raw.toString("base64url") !== body) v2Invalid();
    v = JSON.parse(raw.toString("utf8"));
  } catch {
    v2Invalid();
  }
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.keys(v).length !== 2 ||
    typeof v.after !== "string" ||
    !v.after ||
    v.after.length > 160 ||
    !v2Revision(v.generation)
  )
    v2Invalid();
  if ((v as V2Data).generation !== generation) v2Fail("REVISION_CONFLICT", "aborted");
  return (v as V2Data).after as string;
}
const cursor = (after: string, key: Uint8Array, scope: unknown, generation: number) => {
  const body = Buffer.from(JSON.stringify({ after, generation })).toString("base64url");
  return `${body}.${cursorSignature(key, scope, body).toString("base64url")}`;
};
function fullProfile(id: string, row: V2Data) {
  return { ...v2Summary(id, row), permissionIds: [...row.permissionIds] as string[] };
}
async function profile(tx: Transaction, c: Context, id: string) {
  const ref = c.profiles.doc(id),
    data = (await tx.get(ref)).data();
  if (!data) v2Fail("ACTION_FORBIDDEN", "not-found");
  return { ref, row: v2ReadProfile(id, data, c.tenantId) };
}
async function member(db: Firestore, tx: Transaction, c: Context, uid: string) {
  const ref = db.doc(`users/${uid}`),
    data = (await tx.get(ref)).data();
  if (!data || data.tenantId !== c.tenantId || data.policyVersion !== 2)
    v2Fail("ACTION_FORBIDDEN", "permission-denied");
  return { ref, row: v2ReadMember(uid, data, c.tenantId) };
}
async function checkMemberReferences(tx: Transaction, c: Context, row: V2Data) {
  const ids = row.profileIds as string[],
    docs = ids.length ? await tx.getAll(...ids.map((id) => c.profiles.doc(id))) : [];
  for (let i = 0; i < docs.length; i++) {
    const p = v2ReadProfile(ids[i], docs[i].data(), c.tenantId);
    if (row.active && p.status !== "active") v2Fail("POLICY_UNAVAILABLE");
  }
}
function readReceipt(saved: V2Data, c: Context, operationId: string) {
  const r = saved.result;
  if (
    saved.tenantId !== c.tenantId ||
    saved.actorUid !== c.uid ||
    typeof saved.requestHash !== "string" ||
    !/^[a-f0-9]{64}$/.test(saved.requestHash) ||
    !(saved.completedAt instanceof Timestamp) ||
    !Object.hasOwn(mutations, saved.action) ||
    !r ||
    r.version !== 2 ||
    r.operationId !== operationId ||
    r.status !== "completed" ||
    !isCursorDocumentId(r.resourceId) ||
    !v2Revision(r.revision) ||
    r.revision < 1 ||
    !v2Revision(r.policyRevision) ||
    r.policyRevision < 1 ||
    (saved.action === "assignProfiles" ? "member" : "profile") !== saved.resourceKind
  )
    v2Fail("POLICY_UNAVAILABLE");
  c.assert(mutations[saved.action]);
  return {
    version: 2,
    operationId,
    status: "completed",
    resourceId: r.resourceId as string,
    revision: r.revision as number,
    policyRevision: r.policyRevision as number,
  };
}
async function receiptTarget(
  db: Firestore,
  tx: Transaction,
  c: Context,
  saved: V2Data,
  result: ReturnType<typeof readReceipt>,
) {
  if (saved.resourceKind === "member") {
    const m = await member(db, tx, c, result.resourceId);
    await checkMemberReferences(tx, c, m.row);
  } else await profile(tx, c, result.resourceId);
}

/** C02 v2 is additive and never migrates/activates a tenant as a side effect of a request. */
export async function handleMandatoTeamV2(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: Options = {},
) {
  if (!options.enabled) v2Fail("POLICY_UNAVAILABLE");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) v2Invalid();
    const q = { ...(input as V2Data) },
      fields: Record<string, string[]> = {
        listPermissionCatalog: ["cursor", "pageSize"],
        listProfiles: ["status", "cursor", "pageSize"],
        getProfile: ["profileId"],
        createProfile: ["name", "permissionIds", "operationId", "expectedPolicyRevision"],
        updateProfile: [
          "profileId",
          "name",
          "permissionIds",
          "operationId",
          "expectedPolicyRevision",
          "expectedRevision",
        ],
        archiveProfile: ["profileId", "operationId", "expectedPolicyRevision", "expectedRevision"],
        listAssignableProfiles: ["cursor", "pageSize"],
        listMembers: ["active", "cursor", "pageSize"],
        getMember: ["uid"],
        assignProfiles: [
          "uid",
          "profileIds",
          "operationId",
          "expectedPolicyRevision",
          "expectedRevision",
        ],
        inspectOperation: ["operationId"],
        getNavigationContext: [],
      };
    const supportToken = q.supportToken;
    const umbrellaToken = q.umbrellaToken;
    if (umbrellaToken !== undefined && (!options.umbrellaEnabled || supportToken !== undefined || typeof umbrellaToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(umbrellaToken)))
      v2Fail("ACTION_FORBIDDEN", "permission-denied");
    delete q.umbrellaToken;
    if (
      supportToken !== undefined &&
      (typeof supportToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(supportToken))
    )
      v2Invalid();
    delete q.supportToken;
    const supportField = supportToken === undefined ? [] : ["supportToken"];
    if (
      q.version !== 2 ||
      typeof q.action !== "string" ||
      !Object.hasOwn(fields, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...fields[q.action]].includes(k)) ||
      supportField.some((key) => typeof (input as V2Data)[key] !== "string")
    )
      v2Invalid();
    const write = Object.hasOwn(mutations, q.action),
      list = q.action.startsWith("list");
    if (write || q.action === "inspectOperation") {
      if (typeof q.operationId !== "string" || !uuid.test(q.operationId)) v2Invalid();
      q.operationId = q.operationId.toLowerCase();
    }
    if (write && !v2Revision(q.expectedPolicyRevision)) v2Invalid();
    if (
      ["updateProfile", "archiveProfile", "assignProfiles"].includes(q.action) &&
      !v2Revision(q.expectedRevision)
    )
      v2Invalid();
    if (
      ["getProfile", "updateProfile", "archiveProfile"].includes(q.action) &&
      !isCursorDocumentId(q.profileId)
    )
      v2Invalid();
    if (["getMember", "assignProfiles"].includes(q.action) && !isCursorDocumentId(q.uid))
      v2Invalid();
    if (["createProfile", "updateProfile"].includes(q.action)) {
      q.name = v2Name(q.name);
      q.permissionIds = v2PermissionIds(q.permissionIds);
    }
    if (q.action === "assignProfiles") q.profileIds = v2ProfileIds(q.profileIds);
    if (q.active !== undefined && typeof q.active !== "boolean") v2Invalid();
    if (q.status !== undefined && !["active", "archived"].includes(q.status)) v2Invalid();
    const size = q.pageSize ?? 20;
    if (list && (!Number.isInteger(size) || size < 1 || size > 50)) v2Invalid();
    let keyPromise: Promise<Uint8Array> | undefined;
    const loadKey = () =>
      (keyPromise ??= Promise.resolve().then(async () => {
        const key = options.cursorKey ?? (await options.loadCursorKey?.());
        if (!(key instanceof Uint8Array) || key.length !== 32) v2Fail("POLICY_UNAVAILABLE");
        return key as Uint8Array;
      }));
    return await db.runTransaction(async (tx) => {
      const c = await readMandatoV2Context(
          db,
          tx,
          uid,
          umbrellaToken !== undefined ? { token: umbrellaToken, operation: q.action, umbrella: true } : supportToken === undefined ? undefined : { token: supportToken, operation: q.action, iamProof: options.iamProof },
        ),
        generation = c.guard.policyRevision as number;
      if (q.action === "getNavigationContext") {
        const available = new Set(umbrellaToken !== undefined ? ["office.team"] : options.availableDestinationIds ?? ["office.team"]);
        let umbrellaEligible = false;
        if (options.umbrellaEnabled && umbrellaToken === undefined && supportToken === undefined && c.member.profileIds.includes("gestor_gabinete")) {
          try { await authorizeUmbrellaHead(db, tx, c.uid); umbrellaEligible = true; }
          catch (error) { if (!(error instanceof HttpsError) || !["permission-denied", "failed-precondition"].includes(error.code)) throw error; }
        }
        return {
          version: 2,
          tenantId: c.tenantId,
          policyRevision: generation,
          memberRevision: c.member.revision,
          destinationIds: [...V2_DESTINATIONS.filter(
            ([id, actions]) =>
              available.has(id) && (["political.communications", "political.eventCheckIn"].includes(id)
                ? actions.every((a) => c.permissionIds.includes(a))
                : actions.some((a) => c.permissionIds.includes(a))),
          ).map(([id]) => id), ...(umbrellaEligible ? ["office.umbrella"] : [])],
          effectivePermissionIds: c.permissionIds,
        };
      }
      const permission = write
        ? mutations[q.action]
        : q.action === "listAssignableProfiles"
          ? "gabinete.perfis.assign"
          : ["listMembers", "getMember"].includes(q.action)
            ? "gabinete.equipe.read"
            : "gabinete.perfis.read";
      if (q.action === "inspectOperation") {
        if (!Object.values(mutations).some((p) => c.permissionIds.includes(p)))
          v2Fail("ACTION_FORBIDDEN", "permission-denied");
      } else c.assert(permission);
      if (list) {
        const key = await loadKey(),
          scope = [
            2,
            q.action,
            c.uid,
            c.tenantId,
            q.status ?? null,
            q.active ?? null,
            digest(JSON.stringify(c.permissionIds)),
          ],
          after = q.cursor === undefined ? null : parseCursor(q.cursor, key, scope, generation);
        let rows: Array<{ id: string; row: V2Data }>;
        if (q.action === "listPermissionCatalog")
          rows = V2_PERMISSIONS.map((p) => ({
            id: p.id,
            row: { ...p, delegable: c.canDelegate([p.id]) },
          }));
        else if (q.action === "listMembers") {
          let query = db
            .collection("users")
            .where("tenantId", "==", c.tenantId)
            .where("policyVersion", "==", 2)
            .orderBy(FieldPath.documentId());
          if (q.active !== undefined) query = query.where("active", "==", q.active);
          if (after) {
            const anchor = await member(db, tx, c, after);
            if (q.active !== undefined && anchor.row.active !== q.active) v2Invalid();
            query = query.startAfter(after);
          }
          const docs = (await tx.get(query.limit(size + 1))).docs;
          const displayProfiles = docs.length
            ? await tx.getAll(...docs.map(d => db.doc(`mandatoSelf/${c.tenantId}/members/${d.id}`)))
            : [];
          rows = [];
          for (const [index, d] of docs.entries()) {
            const m = v2ReadMember(d.id, d.data(), c.tenantId);
            await checkMemberReferences(tx, c, m);
            const display = displayProfiles[index].data();
            const name = display?.tenantId === c.tenantId && display?.uid === d.id &&
              typeof display?.displayName === "string" && display.displayName.trim()
              ? display.displayName.trim().slice(0, 160) : null;
            rows.push({ id: d.id, row: { ...v2MemberSummary(d.id, m), ...(name ? { displayName: name } : {}) } });
          }
        } else {
          // At most 200 profiles per cabinet. Full filtering avoids sparse pages and lost delegable profiles.
          const docs = await tx.get(c.profiles.orderBy(FieldPath.documentId()).limit(201));
          if (docs.size > 200 || docs.size !== c.guard.profileCount) v2Fail("POLICY_UNAVAILABLE");
          rows = docs.docs.map((d) => ({
            id: d.id,
            row: v2ReadProfile(d.id, d.data(), c.tenantId),
          }));
          rows = rows.filter(({ row }) =>
            q.action === "listAssignableProfiles"
              ? row.status === "active" && c.canDelegate(row.permissionIds)
              : q.status === undefined || row.status === q.status,
          );
        }
        if (q.action !== "listMembers") {
          if (after && !rows.some((r) => r.id === after)) v2Invalid();
          if (after) rows = rows.filter((r) => r.id > after);
        }
        const page = rows.slice(0, size),
          items = page.map(({ id, row }) =>
            q.action === "listPermissionCatalog" || q.action === "listMembers"
              ? row
              : v2Summary(id, row),
          );
        return {
          version: 2,
          policyRevision: generation,
          items,
          ...(q.action === "listMembers"
            ? { canManageSelf: await isMandatoPlanAdministrator(db, tx, c) }
            : {}),
          nextCursor: rows.length > size ? cursor(page.at(-1)!.id, key, scope, generation) : null,
        };
      }
      if (q.action === "getProfile") {
        const p = await profile(tx, c, q.profileId);
        return { version: 2, policyRevision: generation, profile: fullProfile(q.profileId, p.row) };
      }
      if (q.action === "getMember") {
        const m = await member(db, tx, c, q.uid);
        await checkMemberReferences(tx, c, m.row);
        return { version: 2, policyRevision: generation, member: v2MemberSummary(q.uid, m.row) };
      }
      const op = c.root
          .collection("v2Operators")
          .doc(c.uid)
          .collection("operations")
          .doc(q.operationId),
        saved = (await tx.get(op)).data(),
        requestHash = digest([2, q.action, ...fields[q.action].map((k) => q[k] ?? null)]);
      if (saved) {
        const result = readReceipt(saved, c, q.operationId);
        if (q.action !== "inspectOperation" && saved.requestHash !== requestHash)
          v2Fail("IDEMPOTENCY_CONFLICT", "aborted");
        await receiptTarget(db, tx, c, saved, result);
        return result;
      }
      if (q.action === "inspectOperation")
        return { version: 2, operationId: q.operationId, status: "unknown" };
      if (q.expectedPolicyRevision !== generation) v2Fail("REVISION_CONFLICT", "aborted");
      if (
        generation >= Number.MAX_SAFE_INTEGER - 1 ||
        c.guard.revision >= Number.MAX_SAFE_INTEGER - 1
      )
        v2Fail("POLICY_UNAVAILABLE");
      const now = Timestamp.now();
      let resourceId: string,
        revision: number,
        resourceKind: "member" | "profile",
        managerDelta = 0,
        profileDelta = 0;
      if (q.action === "assignProfiles") {
        if (q.uid === c.uid && !(await isMandatoPlanAdministrator(db, tx, c)))
          v2Fail("SELF_ESCALATION", "permission-denied");
        const target = await member(db, tx, c, q.uid);
        if (!target.row.active) v2Fail("ACTION_FORBIDDEN", "permission-denied");
        if (target.row.revision !== q.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
        const current = target.row.profileIds as string[],
          next = q.profileIds as string[],
          all = [...new Set([...current, ...next])],
          docs = all.length ? await tx.getAll(...all.map((id) => c.profiles.doc(id))) : [],
          profiles = new Map(
            all.map((id, i) => [id, v2ReadProfile(id, docs[i].data(), c.tenantId)]),
          );
        for (const id of all) {
          const row = profiles.get(id)!;
          if (row.status !== "active") v2Fail("POLICY_UNAVAILABLE");
          if (
            current.includes(id) !== next.includes(id) &&
            !(next.includes(id) ? c.canDelegate(row.permissionIds) : c.canRemove(row.permissionIds))
          )
            v2Fail("ACTION_FORBIDDEN", "permission-denied");
        }
        managerDelta =
          Number(next.includes("gestor_gabinete")) - Number(current.includes("gestor_gabinete"));
        const known = q.uid === c.uid
          ? Number(current.includes("gestor_gabinete"))
          : Number(c.member.profileIds.includes("gestor_gabinete")) +
            Number(current.includes("gestor_gabinete"));
        if (c.guard.managerCount < known) v2Fail("POLICY_UNAVAILABLE");
        if (managerDelta < 0) {
          const managers = await tx.get(
            db
              .collection("users")
              .where("tenantId", "==", c.tenantId)
              .where("policyVersion", "==", 2)
              .where("active", "==", true)
              .where("profileIds", "array-contains", "gestor_gabinete")
              .limit(2),
          );
          if (managers.size < 2 || c.guard.managerCount + managerDelta < 1) v2Fail("LAST_MANAGER");
          for (const m of managers.docs) v2ReadMember(m.id, m.data(), c.tenantId);
        }
        if (!Number.isSafeInteger(c.guard.managerCount + managerDelta))
          v2Fail("POLICY_UNAVAILABLE");
        resourceId = q.uid;
        revision = target.row.revision + 1;
        resourceKind = "member";
        if (!v2Revision(revision)) v2Fail("POLICY_UNAVAILABLE");
        tx.update(target.ref, { profileIds: next, revision });
      } else {
        resourceKind = "profile";
        resourceId =
          q.action === "createProfile" ? digest(["profile-v2", c.uid, q.operationId]) : q.profileId;
        const ref = c.profiles.doc(resourceId),
          old = (await tx.get(ref)).data();
        if (q.action !== "createProfile") {
          if (!old) v2Fail("ACTION_FORBIDDEN", "not-found");
          v2ReadProfile(resourceId, old, c.tenantId);
          if (old.kind === "system" && q.action === "updateProfile" && !c.member.profileIds.includes("gestor_gabinete")) v2Fail("PROFILE_PROTECTED");
          if (old.kind === "system" && q.action === "archiveProfile" && resourceId === "gestor_gabinete") v2Fail("PROFILE_PROTECTED");
          if (c.member.profileIds.includes(resourceId) &&
              !(await isMandatoPlanAdministrator(db, tx, c)))
            v2Fail("SELF_ESCALATION", "permission-denied");
          if (old.status !== "active") v2Fail("PROFILE_PROTECTED");
          if (old.revision !== q.expectedRevision) v2Fail("REVISION_CONFLICT", "aborted");
          if (!c.canRemove(old.permissionIds)) v2Fail("ACTION_FORBIDDEN", "permission-denied");
        } else if (old) v2Fail("POLICY_UNAVAILABLE");
        if (q.action !== "archiveProfile" && !c.canDelegate(q.permissionIds))
          v2Fail("ACTION_FORBIDDEN", "permission-denied");
        revision = (old?.revision ?? 0) + 1;
        if (!v2Revision(revision)) v2Fail("POLICY_UNAVAILABLE");
        const oldKey = old?.nameKey as string | undefined,
          newKey = q.action === "archiveProfile" ? oldKey! : v2NameKey(q.name),
          nameRef = c.root.collection("profileNames").doc(digest(newKey)),
          name = (await tx.get(nameRef)).data();
        if (name && name.profileId !== resourceId)
          v2Fail("PROFILE_NAME_CONFLICT", "already-exists");
        if (old && oldKey === newKey && !name) v2Fail("POLICY_UNAVAILABLE");
        if (old && oldKey !== newKey) {
          const oldName = await tx.get(c.root.collection("profileNames").doc(digest(oldKey)));
          if (oldName.get("profileId") !== resourceId) v2Fail("POLICY_UNAVAILABLE");
        }
        if (q.action === "archiveProfile") {
          const [members, invites] = await Promise.all([
            tx.get(
              db
                .collection("users")
                .where("tenantId", "==", c.tenantId)
                .where("policyVersion", "==", 2)
                .where("active", "==", true)
                .where("profileIds", "array-contains", resourceId)
                .limit(1),
            ),
            tx.get(
              c.root
                .collection("v2Invitations")
                .where("state", "==", "pending")
                .where("profileIds", "array-contains", resourceId)
                .where("expiresAt", ">", now)
                .limit(1),
            ),
          ]);
          if (!members.empty || !invites.empty) v2Fail("PROFILE_IN_USE");
          if (!name || name.profileId !== resourceId) v2Fail("POLICY_UNAVAILABLE");
          tx.update(ref, { status: "archived", revision, updatedAt: now });
          tx.delete(nameRef);
        } else {
          if (q.action === "createProfile" && c.guard.profileCount >= 200)
            v2Fail("PROFILE_LIMIT", "resource-exhausted");
          const data = {
            schemaVersion: 2,
            tenantId: c.tenantId,
            name: q.name,
            nameKey: newKey,
            permissionIds: q.permissionIds,
            kind: "custom",
            status: "active",
            revision,
            updatedAt: now,
          };
          if (old) {
            tx.update(ref, data);
            if (oldKey !== newKey) tx.delete(c.root.collection("profileNames").doc(digest(oldKey)));
          } else {
            tx.create(ref, { ...data, createdAt: now });
            profileDelta = 1;
          }
          tx.set(nameRef, { profileId: resourceId });
        }
      }
      const result = {
        version: 2,
        operationId: q.operationId,
        status: "completed",
        resourceId,
        revision,
        policyRevision: generation + 1,
      };
      tx.update(c.root, {
        policyRevision: generation + 1,
        revision: c.guard.revision + 1,
        managerCount: c.guard.managerCount + managerDelta,
        profileCount: c.guard.profileCount + profileDelta,
      });
      tx.create(op, {
        tenantId: c.tenantId,
        actorUid: c.uid,
        action: q.action,
        resourceKind,
        requestHash,
        result,
        completedAt: now,
      });
      tx.create(c.root.collection("v2Audit").doc(digest([c.uid, q.operationId])), {
        action: q.action,
        actorHash: digest(c.uid),
        resourceHash: digest(resourceId),
        operationId: q.operationId,
        revision,
        policyRevision: generation + 1,
        completedAt: now,
      });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    v2Fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
