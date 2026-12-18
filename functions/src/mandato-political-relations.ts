import {readScope,readCards,readSavedDetail} from "./amendment-saved-read";
import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { createHash } from "node:crypto";
import { FieldPath, Timestamp, type Firestore, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext, readPoliticalLeader } from "./mandato-political";
import { MandatoPolicyError, type MandatoPermission } from "./mandato-policy";
import { assertCredentialFirestoreProject } from "./integration-credentials";
import { isCursorDocumentId } from "./mandato-page-cursor";
import { amendmentScopeHash, verifiedAmendmentAuthorScope } from "./amendment-cache";
import { validDate, validExecutiveYear } from "./whatsapp-query";

type Data = Record<string, any>;
type Actor = Awaited<ReturnType<typeof politicalContext>>;
type Kind = "visit" | "demand" | "relation";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hex = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const invalid = (): never => {
  throw new HttpsError("invalid-argument", "Pedido inválido.");
};
const revision = (v: unknown): v is number =>
  Number.isSafeInteger(v) && typeof v === "number" && v >= 0 && v < Number.MAX_SAFE_INTEGER;
const text = (v: unknown, n: number) => {
  if (typeof v !== "string" || !v.trim() || v.length > n) invalid();
  return (v as string).trim();
};
const collection: Record<Kind, string> = {
  visit: "visits",
  demand: "demands",
  relation: "relations",
};
const visitStates = ["planned", "recorded", "cancelled"],
  demandStates = ["open", "in_progress", "closed", "cancelled"];
const permissions = (kind: string, write = false): MandatoPermission[] => [
  write ? "politica.liderancas.write" : "politica.liderancas.read",
  ...(kind === "event"
    ? ["politica.eventos.read" as const]
    : kind === "amendment"
      ? ["orcamento.emendas.read" as const]
      : []),
];
const assertPermissions = (actor: Actor, grants: readonly MandatoPermission[]) =>
  grants.forEach((grant) => assertMandatoAction(actor.actor, grant, actor.tenantId));
function bound(data: Data | undefined, leaderId: string, source: Data) {
  if (
    !data ||
    data.schemaVersion !== 1 ||
    data.leaderId !== leaderId ||
    data.sourceTenantId !== source.tenantId ||
    data.sourceRootLeaderId !== (source.rootLeaderId ?? null)
  )
    throw new HttpsError("not-found", "Registro não encontrado no vínculo autorizado.");
  return data;
}
async function activeAmendmentCodes(tx: Transaction, scope: DocumentReference, codes: string[]) {
  if (!codes.length) return [];
  const refs = codes.map(code => scope.collection("amendments").doc(code));
  const documents = await tx.getAll(...refs, {fieldMask:["active","amendment","row.amendment"]});
  return documents.filter(d => d.exists && d.get("active") !== false &&
    d.get("amendment") === d.id && d.get("row.amendment") === d.id).map(d => d.id);
}

async function target(db: Firestore, tx: Transaction, actor: Actor, relation: Data) {
  assertPermissions(actor, permissions(relation.kind));
  if (relation.kind === "event") {
    const e = (
      await tx.get(db.doc(`mandatoEvents/${actor.tenantId}/events/${relation.eventId}`))
    ).data();
    if (e?.schemaVersion !== 1 || (actor.treeRoot && e.rootLeaderId !== actor.treeRoot))
      return null;
    return {
      kind: "event",
      id: relation.eventId,
      title: e.title,
      startsAt: e.startsAt,
      revision: e.revision,
      provenance: "INTERNAL_EVENT",
    };
  }
  const [tenant, monitor] = await tx.getAll(
    db.doc(`tenants/${actor.tenantId}`),
    db.doc(`amendmentMonitors/${actor.tenantId}`),
    { fieldMask: ["parliamentarian", "identityFingerprint", "activeScopes"] },
  );
  const own = verifiedAmendmentAuthorScope(
    tenant.get("parliamentarian"),
    monitor.data(),
    relation.year,
  );
  if (!own || !new RegExp(`^${relation.year}${own.authorCode}\\d{4}$`).test(relation.amendment))
    return null;
  const scopeId = amendmentScopeHash(relation.year, own.authorCode),
    scope = db.doc(`amendmentMonitors/${actor.tenantId}/scopes/${scopeId}`);
  const [metadata, document] = await tx.getAll(
    scope,
    scope.collection("amendments").doc(relation.amendment),
    {
      fieldMask: [
        "schemaVersion",
        "year",
        "authorCode",
        "generatedAt",
        "active",
        "amendment",
        "row.amendment",
      ],
    },
  );
  if (
    metadata.get("schemaVersion") !== 2 ||
    metadata.get("year") !== relation.year ||
    metadata.get("authorCode") !== own.authorCode ||
    !(metadata.get("generatedAt") instanceof Timestamp) ||
    !document.exists ||
    document.get("active") === false ||
    document.get("amendment") !== relation.amendment ||
    document.get("row.amendment") !== relation.amendment
  )
    return null;
  return {
    kind: "amendment",
    amendment: relation.amendment,
    year: relation.year,
    scopeId,
    checkedAt: metadata.get("generatedAt").toDate().toISOString(),
    provenance: "OFFICIAL_SNAPSHOT_REFERENCE",
    financialDataIncluded: false,
  };
}
function record(id: string, data: Data) {
  return {
    id,
    revision: data.revision,
    fields: data.fields,
    createdAt: data.createdAt.toDate().toISOString(),
    updatedAt: data.updatedAt.toDate().toISOString(),
    provenance: "CABINET_DECLARATION",
    officialConfirmation: null,
  };
}
async function relationView(db: Firestore, tx: Transaction, actor: Actor, id: string, data: Data) {
  if (!["event", "amendment"].includes(data.kind))
    throw new HttpsError("failed-precondition", "Referência indisponível.");
  assertPermissions(actor, permissions(data.kind));
  const resolved = data.active ? await target(db, tx, actor, data) : null;
  return {
    id,
    kind: data.kind,
    active: data.active,
    revision: data.revision,
    target: resolved,
    targetState: !data.active ? "unlinked" : resolved ? "available" : "unavailable",
    provenance: "CABINET_DECLARATION",
    officialConfirmation: null,
  };
}

/** Leadership records reference other modules without granting access to those modules. */
export async function handleMandatoPoliticalRelations(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  enabled = false,
) {
  if (!enabled) throw new HttpsError("failed-precondition", "Relações de liderança indisponíveis.");
  assertCredentialFirestoreProject(db);
  try {
    if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
    const q = input as Data;
    const allowed: Record<string, string[]> = {
      saveVisit: ["leaderId", "visitId", "operationId", "expectedRevision", "fields"],
      saveDemand: ["leaderId", "demandId", "operationId", "expectedRevision", "fields"],
      getVisit: ["leaderId", "visitId"],
      getDemand: ["leaderId", "demandId"],
      listVisits: ["leaderId", "afterId", "limit", "status"],
      listDemands: ["leaderId", "afterId", "limit", "status"],
      linkEvent: ["leaderId", "eventId", "operationId", "expectedRevision"],
      linkAmendment: ["leaderId", "amendment", "year", "operationId", "expectedRevision"],
      unlinkRelation: ["leaderId", "relationId", "operationId", "expectedRevision"],
      getRelation: ["leaderId", "relationId"],
      listAmendmentSummaries:["leaderId","afterId","limit"],
      getAmendmentDetail:["leaderId","relationId","revision"],
      listRelations: ["leaderId", "kind", "afterId", "limit", "active"],
      listRecordVersions: ["leaderId", "kind", "recordId", "beforeRevision", "limit"],
      inspectOperation: ["operationId"],
    };
    if (
      q.version !== 1 ||
      typeof q.action !== "string" ||
      !Object.hasOwn(allowed, q.action) ||
      Object.keys(q).some((k) => !["version", "action", ...allowed[q.action]].includes(k))
    )
      invalid();
    if (q.action !== "inspectOperation" && !isCursorDocumentId(q.leaderId)) invalid();
    for (const k of ["operationId", "visitId", "demandId", "eventId"])
      if (q[k] !== undefined && (typeof q[k] !== "string" || !uuid.test(q[k]))) invalid();
    if (q.relationId !== undefined && !hex(q.relationId)) invalid();
    const writes = [
        "saveVisit",
        "saveDemand",
        "linkEvent",
        "linkAmendment",
        "unlinkRelation",
      ].includes(q.action),
      limit = q.limit ?? 20;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 20 ||
      (writes && (!q.operationId || !revision(q.expectedRevision))) ||
      (q.action === "inspectOperation" && !q.operationId)
    )
      invalid();
    const family: Kind = q.action.includes("Visit")
      ? "visit"
      : q.action.includes("Demand")
        ? "demand"
        : "relation";
    if (
      (["saveVisit", "getVisit"].includes(q.action) && !q.visitId) ||
      (["saveDemand", "getDemand"].includes(q.action) && !q.demandId) ||
      (["getRelation", "unlinkRelation"].includes(q.action) && !q.relationId) ||
      (q.action === "linkEvent" && !q.eventId)
    )
      invalid();
    if (
      q.action === "linkAmendment" &&
      (!validExecutiveYear(q.year) ||
        typeof q.amendment !== "string" ||
        !/^\d{12}$/.test(q.amendment) ||
        !q.amendment.startsWith(String(q.year)))
    )
      invalid();
    if (
      q.action === "listRelations" &&
      (!["event", "amendment"].includes(q.kind) ||
        (q.active !== undefined && typeof q.active !== "boolean"))
    )
      invalid();
    if (
      q.status !== undefined &&
      !(family === "visit" ? visitStates : demandStates).includes(q.status)
    )
      invalid();
    if (
      q.afterId !== undefined &&
      (["listRelations","listAmendmentSummaries"].includes(q.action)
        ? !hex(q.afterId)
        : typeof q.afterId !== "string" || !uuid.test(q.afterId))
    )
      invalid();
    if (
      q.action === "listRecordVersions" &&
      (!["visit", "demand", "relation"].includes(q.kind) ||
        (q.kind === "relation"
          ? !hex(q.recordId)
          : typeof q.recordId !== "string" || !uuid.test(q.recordId)) ||
        (q.beforeRevision !== undefined && (!revision(q.beforeRevision) || q.beforeRevision < 1)))
    )
      invalid();
    let fields: Data = {};
    if (q.action === "saveVisit" || q.action === "saveDemand") {
      const f = q.fields,
        visit = q.action === "saveVisit",
        keys = visit
          ? ["subject", "body", "date", "status"]
          : ["subject", "body", "dueOn", "status", "resolution"];
      if (
        !f ||
        typeof f !== "object" ||
        Array.isArray(f) ||
        Object.keys(f).some((k) => !keys.includes(k)) ||
        !(visit ? visitStates : demandStates).includes(f.status)
      )
        invalid();
      fields = { subject: text(f.subject, 200), body: text(f.body, 5000), status: f.status };
      if (visit) {
        if (!validDate(f.date)) invalid();
        fields.date = f.date;
      } else {
        if (f.dueOn !== null && !validDate(f.dueOn)) invalid();
        fields.dueOn = f.dueOn;
        fields.resolution = f.status === "closed" ? text(f.resolution, 5000) : null;
        if (f.status !== "closed" && f.resolution !== undefined && f.resolution !== null) invalid();
      }
    }
    return await db.runTransaction(async (tx) => {
      const actor = await politicalContext(db, tx, uid),
        operations = actor.root
          .collection("relationOperators")
          .doc(actor.uid)
          .collection("operations");
      if (q.action === "inspectOperation") {
        const saved = (await tx.get(operations.doc(q.operationId))).data();
        if (!saved) return { version: 1, status: "unknown", operationId: q.operationId };
        assertPermissions(actor, saved.permissions);
        await readPoliticalLeader(db, tx, actor, saved.leaderId);
        return saved.result;
      }
      const extra =
        q.action === "linkEvent"
          ? "event"
          : q.action === "linkAmendment"
            ? "amendment"
            : q.action === "listRelations"
              ? q.kind
              : "";
      const savedRead=["listAmendmentSummaries","getAmendmentDetail"].includes(q.action);
      const grants = permissions(savedRead?"amendment":extra, writes);
      assertPermissions(actor, grants);
      const leader = await readPoliticalLeader(db, tx, actor, q.leaderId),
        profileRef = actor.root.collection("leaderProfiles").doc(q.leaderId);
      if(savedRead){
        const monitor=db.doc("amendmentMonitors/"+actor.tenantId);
        const [tenant,stored]=await tx.getAll(db.doc("tenants/"+actor.tenantId),monitor,{fieldMask:["parliamentarian","identityFingerprint","activeScopes","programScope"]});
        const owner=tenant.get("parliamentarian") || {};
        const relations=profileRef.collection("relations");
        if(q.action==="getAmendmentDetail"){
          if(!hex(q.relationId)||typeof q.revision!=="string")invalid();
          const relation=bound((await tx.get(relations.doc(q.relationId))).data(),q.leaderId,leader.source);
          if(relation.kind!=="amendment"||relation.active!==true)throw new HttpsError("not-found","Vínculo indisponível.");
          const scope=await readScope(tx,monitor,owner,stored.data(),relation.year,true);
          if(!scope || !/^\d{12}$/.test(relation.amendment) || !relation.amendment.startsWith(String(scope.year)+scope.code) || !(await activeAmendmentCodes(tx,scope.ref,[relation.amendment])).length)throw new HttpsError("not-found","Referência de emenda indisponível.");
          return readSavedDetail(tx,scope,relation.amendment,q.revision,stored.get("programScope"));
        }
        let pageQuery=relations.where("kind","==","amendment").where("active","==",true).orderBy(FieldPath.documentId());
        if(q.afterId){
          const anchor=await tx.get(relations.doc(q.afterId)), item=bound(anchor.data(),q.leaderId,leader.source);
          if(item.kind!=="amendment"||item.active!==true)invalid();
          pageQuery=pageQuery.startAfter(anchor);
        }
        const page=await tx.get(pageQuery.limit(limit+1));
        const links=page.docs.slice(0,limit).map(d=>({id:d.id,data:bound(d.data(),q.leaderId,leader.source)}));
        const byCode=new Map<string,NonNullable<Awaited<ReturnType<typeof readCards>>[number]>>();
        for(const year of new Set(links.map(l=>l.data.year))){
          const scope=await readScope(tx,monitor,owner,stored.data(),year,true);
          if(!scope)continue;
          const codes=links.filter(l=>l.data.year===year && /^\d{12}$/.test(l.data.amendment) && l.data.amendment.startsWith(String(year)+scope.code)).map(l=>l.data.amendment);
          const active=await activeAmendmentCodes(tx,scope.ref,codes);
          for(const item of await readCards(tx,scope,active,stored.get("programScope")))if(item)byCode.set(item.code,item);
        }
        return {version:1,items:links.map(l=>({relationId:l.id,provenance:"CABINET_DECLARATION",summary:byCode.get(l.data.amendment)??null})),
          nextAfterId:page.size>limit?links.at(-1)!.id:null};
      }
      if (q.action === "listVisits" || q.action === "listDemands" || q.action === "listRelations") {
        let query = profileRef.collection(collection[family]).orderBy(FieldPath.documentId());
        if (q.action === "listRelations")
          query = query.where("kind", "==", q.kind).where("active", "==", q.active ?? true);
        else if (q.status !== undefined) query = query.where("fields.status", "==", q.status);
        if (q.afterId) {
          const anchor = await tx.get(profileRef.collection(collection[family]).doc(q.afterId)),
            data = bound(anchor.data(), q.leaderId, leader.source);
          if (
            (q.action === "listRelations" &&
              (data.kind !== q.kind || data.active !== (q.active ?? true))) ||
            (q.status !== undefined && data.fields.status !== q.status)
          )
            invalid();
          query = query.startAfter(anchor);
        }
        const page = await tx.get(query.limit(limit + 1)),
          docs = page.docs.slice(0, limit),
          items = [];
        for (const d of docs) {
          const data = bound(d.data(), q.leaderId, leader.source);
          items.push(
            family === "relation"
              ? await relationView(db, tx, actor, d.id, data)
              : record(d.id, data),
          );
        }
        return {
          version: 1,
          leaderRevision: leader.profile.revision ?? 0,
          items,
          nextAfterId: page.size > limit ? docs[docs.length - 1].id : null,
        };
      }
      if (q.action === "listRecordVersions") {
        const ref = profileRef.collection(collection[q.kind as Kind]).doc(q.recordId),
          current = bound((await tx.get(ref)).data(), q.leaderId, leader.source);
        if (q.kind === "relation") assertPermissions(actor, permissions(current.kind));
        let query = ref.collection("versions").orderBy("revision", "desc");
        if (q.beforeRevision !== undefined) query = query.where("revision", "<", q.beforeRevision);
        const page = await tx.get(query.limit(limit + 1)),
          docs = page.docs.slice(0, limit);
        return {
          version: 1,
          items: docs.map((d) => {
            const data = bound(d.data(), q.leaderId, leader.source);
            return q.kind === "relation"
              ? {
                  revision: data.revision,
                  active: data.active,
                  kind: data.kind,
                  updatedAt: data.updatedAt.toDate().toISOString(),
                  provenance: "CABINET_DECLARATION",
                }
              : record(q.recordId, data);
          }),
          nextBeforeRevision: page.size > limit ? docs[docs.length - 1].get("revision") : null,
        };
      }
      const recordId =
        q.visitId ??
        q.demandId ??
        q.relationId ??
        hash(q.action === "linkEvent" ? ["event", q.eventId] : ["amendment", q.year, q.amendment]);
      const ref = profileRef.collection(collection[family]).doc(recordId),
        saved = (await tx.get(ref)).data();
      if (saved) bound(saved, q.leaderId, leader.source);
      if (q.action === "unlinkRelation") {
        const relation = bound(saved, q.leaderId, leader.source);
        if (relation.kind !== "event" && relation.kind !== "amendment")
          throw new HttpsError("failed-precondition", "Referência indisponível.");
        const targetGrants = permissions(relation.kind, true).filter(grant => !grants.includes(grant));
        assertPermissions(actor, targetGrants);
        grants.push(...targetGrants);
      }
      if (q.action === "getVisit" || q.action === "getDemand")
        return { version: 1, ...record(recordId, bound(saved, q.leaderId, leader.source)) };
      if (q.action === "getRelation")
        return {
          version: 1,
          ...(await relationView(db, tx, actor, recordId, bound(saved, q.leaderId, leader.source))),
        };
      const operation = operations.doc(q.operationId),
        receipt = (await tx.get(operation)).data(),
        requestHash = hash([q.action, q.leaderId, recordId, q.expectedRevision, fields]);
      if (receipt) {
        if (receipt.requestHash !== requestHash)
          throw new HttpsError("aborted", "Identificador já utilizado.");
        assertPermissions(actor, receipt.permissions);
        return receipt.result;
      }
      if ((leader.profile.revision ?? 0) !== q.expectedRevision)
        throw new HttpsError(
          "aborted",
          "O perfil da liderança foi atualizado. Recarregue antes de gravar.",
        );
      if (q.action !== "unlinkRelation" && leader.source.active !== true)
        throw new HttpsError("failed-precondition", "Liderança inativa.");
      const now = Timestamp.now(),
        next = q.expectedRevision + 1,
        scope = {
          schemaVersion: 1,
          leaderId: q.leaderId,
          sourceTenantId: actor.tenantId,
          sourceRootLeaderId: leader.source.rootLeaderId ?? null,
        };
      let value: Data;
      if (q.action === "linkEvent" || q.action === "linkAmendment") {
        const relation =
          q.action === "linkEvent"
            ? { kind: "event", eventId: q.eventId }
            : { kind: "amendment", year: q.year, amendment: q.amendment };
        if (!(await target(db, tx, actor, relation)))
          throw new HttpsError("not-found", "Referência não encontrada no escopo autorizado.");
        value = { ...relation, ...scope, active: true };
      } else if (q.action === "unlinkRelation")
        value = { ...bound(saved, q.leaderId, leader.source), active: false };
      else value = { ...scope, fields };
      const document = {
        ...value,
        revision: next,
        createdAt: saved?.createdAt ?? now,
        createdBy: saved?.createdBy ?? actor.uid,
        updatedAt: now,
        updatedBy: actor.uid,
      };
      const result = {
        version: 1,
        status: "completed",
        operationId: q.operationId,
        leaderId: q.leaderId,
        resourceId: recordId,
        revision: next,
      };
      tx.set(ref, document);
      tx.create(ref.collection("versions").doc(String(next).padStart(16, "0")), document);
      tx.set(
        profileRef,
        {
          scopeVersion: 1,
          sourceTenantId: actor.tenantId,
          sourceRootLeaderId: leader.source.rootLeaderId ?? null,
          revision: next,
          updatedAt: now,
          updatedBy: actor.uid,
        },
        { merge: true },
      );
      tx.create(operation, {
        requestHash,
        result,
        leaderId: q.leaderId,
        permissions: grants,
        createdAt: now,
      });
      tx.create(actor.root.collection("audit").doc(hash(["relation", actor.uid, q.operationId])), {
        actorUid: actor.uid,
        action: q.action,
        leaderId: q.leaderId,
        recordId,
        revision: next,
        createdAt: now,
      });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    if (error instanceof MandatoPolicyError)
      throw new HttpsError(
        error.reason === "AUTH_REQUIRED"
          ? "unauthenticated"
          : error.reason === "ACTION_FORBIDDEN"
            ? "permission-denied"
            : "failed-precondition",
        "Registro não autorizado.",
        { reason: error.reason },
      );
    throw new HttpsError(
      "unavailable",
      "Registro indisponível. Confira o recibo antes de repetir a gravação.",
    );
  }
}
