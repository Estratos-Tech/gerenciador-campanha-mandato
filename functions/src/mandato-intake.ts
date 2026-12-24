import {assertMandatoOperationalAction as assertMandatoAction} from './mandato-authorization';
import { FieldPath, Timestamp, type Firestore, type Transaction, type Query } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { politicalContext, validatePoliticalLeaderFields } from "./mandato-political";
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
type IntakeCategory = 'leadership'|'voter';
const policy = Object.freeze({
  version: "intake_v2",
  service:
    "Usar os dados declarados para organizar o atendimento e, no caso de liderança, permitir que o gabinete confira e aceite o cadastro.",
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
  category: row.category === 'leadership' || row.category === 'voter' ? row.category : null,
  name: row.state === "withdrawn" ? null : row.name,
  createdAt: row.createdAt.toDate().toISOString(),
  linkId: row.linkId,
  acceptedLeaderId: row.acceptedLeaderId ?? null,
  provenance: "SELF_DECLARED",
  identityStatus: "unverified",
  source: "ADVISOR_CAPABILITY",
});

const detailKeys = ['officeDeclared', 'partyDeclared', 'uf', 'municipalityCodeDeclared', 'municipalityNameDeclared'] as const;
function leadershipDetails(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !detailKeys.includes(key as typeof detailKeys[number]))) invalid();
  const validated = validatePoliticalLeaderFields({ name: 'Validação', active: true, ...(value as Data) });
  return Object.fromEntries(detailKeys.map(key => [key, validated[key]]));
}

async function captureCounts(tx: Transaction, query: Query) {
  const [received, accepted, withdrawn] = await Promise.all([
    tx.get(query.count()), tx.get(query.where('accepted', '==', true).count()),
    tx.get(query.where('state', '==', 'withdrawn').count()),
  ]);
  return { received: received.data().count, accepted: accepted.data().count, withdrawn: withdrawn.data().count };
}

async function advisorDisplayName(tx: Transaction, db: Firestore, tenantId: string, uid: string) {
  const [userSnapshot, memberSnapshot] = await Promise.all([
    tx.get(db.doc(`users/${uid}`)),
    tx.get(db.doc(`mandatoSelf/${tenantId}/members/${uid}`)),
  ]);
  const user = userSnapshot.data() || {};
  const member = memberSnapshot.data() || {};
  const declaredName = member.tenantId === tenantId && member.uid === uid ? member.displayName : null;
  const name = declaredName || user.displayName || user.name;
  return typeof name === "string" && name.trim() ? name.trim().slice(0, 160) : null;
}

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
      listLinks: ["afterLinkId", "limit"],
      listCaptureLinks: ["afterLinkId", "limit"],
      listAdvisorMetrics: ["afterAdvisorId", "limit"],
      getLink: ["linkId"],
      revokeLink: ["linkId", "operationId"],
      inspectOperation: ["operationId"],
      listCaptures: ["afterId", "limit", "category", "linkId", "pendingOnly"],
      getCapture: ["captureId"],
      classifyCapture: ["captureId", "operationId", "category"],
      acceptCapture: ["captureId", "operationId", "details"],
      getPublicForm: ["token"],
      submit: ["token", "submissionId", "name", "phone", "email", "consentVersion", "consents", "category", "details"],
      withdraw: ["token"],
      revokeConsent: ["token", "purposes"],
    });
    if (!options.enabled && !["withdraw", "revokeConsent"].includes(q.action)) unavailable();
    const loadKey = capabilityKey(options);
    for (const id of ["operationId", "submissionId", "captureId", "afterId"])
      if (q[id] !== undefined && (typeof q[id] !== "string" || !publicUuid.test(q[id]))) invalid();
    if (["createLink", "revokeLink", "inspectOperation", "classifyCapture", "acceptCapture"].includes(q.action) && !q.operationId)
      invalid();
    if ((["revokeLink", "getLink"].includes(q.action) || q.linkId !== undefined) && (typeof q.linkId !== "string" || !publicHash.test(q.linkId)))
      invalid();
    if (["getCapture", "classifyCapture", "acceptCapture"].includes(q.action) && !q.captureId) invalid();
    if (q.afterLinkId !== undefined && (typeof q.afterLinkId !== "string" || !publicHash.test(q.afterLinkId))) invalid();
    if (q.category !== undefined && !['leadership', 'voter', ...(q.action === 'listCaptures' ? ['unclassified'] : [])].includes(q.category)) invalid();
    if (q.pendingOnly !== undefined && typeof q.pendingOnly !== 'boolean' || q.afterAdvisorId !== undefined && !isCursorDocumentId(q.afterAdvisorId)) invalid();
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
          (q.consentVersion !== policy.version && (q.consentVersion !== 'intake_v1' || q.details !== undefined)) ||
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
        if (q.category !== 'leadership' && q.category !== 'voter') invalid();
        if (q.consentVersion === policy.version && q.category === 'leadership' && q.details === undefined) invalid();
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
          category: q.category as IntakeCategory,
          consents: {
            version: q.consentVersion,
            service: true,
            whatsapp: c.whatsapp,
            email: c.email,
          },
        };
        if (q.details !== undefined) {
          if (q.category !== 'leadership') invalid();
          payload.details = leadershipDetails(q.details);
        }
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
          if (row!.state !== "withdrawn") {
            if (row!.acceptedLeaderId) {
              const profile = db.doc(`mandatoPolitical/${cap!.tenantId}/leaderProfiles/${row!.acceptedLeaderId}`);
              const metadata = (await tx.get(profile)).data();
              if (metadata?.sourceTenantId === cap!.tenantId && metadata?.intakeOrigin?.captureId === cap!.captureId && metadata?.intakeOrigin?.issuerUid === cap!.issuerUid)
                tx.update(profile, { intakeReviewRequired: true });
            }
            tx.update(ref, {
              state: "withdrawn",
              name: null,
              phone: null,
              email: null,
              details: null,
              consents: { version: row!.consents?.version ?? 'intake_v1', service: false, whatsapp: false, email: false },
              withdrawnAt: Timestamp.now(),
            });
          }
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
      const actor = await context(db, tx, uid, !["listCaptures", "listCaptureLinks", "listAdvisorMetrics"].includes(q.action)),
        operations = actor.intake.collection("operations");
      if (q.action === 'listAdvisorMetrics') {
        let query = db.collection('users').where('tenantId', '==', actor.tenantId).orderBy(FieldPath.documentId());
        if (q.afterAdvisorId) query = query.startAfter(q.afterAdvisorId);
        const page = await tx.get(query.limit(limit + 1)), docs = page.docs.slice(0, limit);
        const items = await Promise.all(docs.map(async doc => {
          const captures = actor.root.collection('intakeOperators').doc(doc.id).collection('captures').where('tenantId', '==', actor.tenantId).where('issuerUid', '==', doc.id);
          const [counts, displayName] = await Promise.all([
            captureCounts(tx, captures),
            advisorDisplayName(tx, db, actor.tenantId, doc.id),
          ]);
          return { issuerUid: doc.id, displayName, ...counts };
        }));
        return { version: 1, items, nextAfterAdvisorId: page.size > limit ? docs.at(-1)!.id : null };
      }
      if (q.action === "listLinks" || q.action === "getLink" || q.action === 'listCaptureLinks') {
        const links = actor.intake.collection("links");
        const projectLink = async (id: string, data: Data | undefined) => {
          const row = bound(actor, data);
          if (!['active', 'revoked'].includes(row.state) || typeof row.expiresAt?.toDate !== 'function' || typeof row.createdAt?.toDate !== 'function') unavailable();
          const counts = await captureCounts(tx, actor.intake.collection('captures').where('rootLeaderId', '==', actor.treeRoot).where('linkId', '==', id));
          return {linkId: id, issuerUid: actor.uid, issuerDisplayName: await advisorDisplayName(tx, db, actor.tenantId, actor.uid), state: row.state, expiresAt: row.expiresAt.toDate().toISOString(), createdAt: row.createdAt.toDate().toISOString(), ...counts};
        };
        if (q.action !== "getLink") {
          let query = links.where('rootLeaderId', '==', actor.treeRoot).orderBy(FieldPath.documentId());
          if (q.afterLinkId) {
            const anchor = await tx.get(links.doc(q.afterLinkId));
            bound(actor, anchor.data());
            query = query.startAfter(anchor);
          }
          const page = await tx.get(query.limit(limit + 1)), docs = page.docs.slice(0, limit);
          return {version: 1, items: await Promise.all(docs.map(doc => projectLink(doc.id, doc.data()))), nextAfterLinkId: page.size > limit ? docs.at(-1)!.id : null};
        }
        const item = await projectLink(q.linkId, (await tx.get(links.doc(q.linkId))).data());
        // An expired/revoked link can still be inspected or revoked without a signing key.
        if (item.state !== 'active' || Date.parse(item.expiresAt) <= Date.now()) return {version: 1, ...item};
        const token = signCapability(await loadKey(), ['advisor-intake-v1', actor.tenantId, actor.uid, actor.treeRoot, q.linkId, item.expiresAt]);
        const invite = (await tx.get(db.doc(`mandatoIntakeInvites/${digest(token)}`))).data();
        // Existing invite binding proves reconstruction uses the original key and scope.
        // Never mint a new capability as a side effect of reading an old link.
        if (!invite || invite.tenantId !== actor.tenantId || invite.issuerUid !== actor.uid || invite.rootLeaderId !== actor.treeRoot || invite.linkId !== q.linkId)
          return {version: 1, ...item, tokenUnavailable: true};
        return {version: 1, ...item, token};
      }
      if (q.action === "listCaptures") {
        const collection = actor.intake.collection('captures');
        let query = collection.where('rootLeaderId', '==', actor.treeRoot).orderBy(FieldPath.documentId());
        if (q.linkId) {
          bound(actor, (await tx.get(actor.intake.collection('links').doc(q.linkId))).data());
          query = query.where('linkId', '==', q.linkId);
        }
        if (q.category && q.category !== 'unclassified') query = query.where('category', '==', q.category);
        if (q.afterId) {
          const anchor = await tx.get(collection.doc(q.afterId));
          const row = bound(actor, anchor.data());
          if (q.linkId && row.linkId !== q.linkId) invalid();
          query = query.startAfter(anchor);
        }
        const result = await tx.get(query.limit(101)),
          window = result.docs.slice(0, 100),
          matching = window.filter(doc => (q.category !== 'unclassified' || !doc.get('category')) && (!q.pendingOnly || doc.get('state') === 'received' && !doc.get('acceptedLeaderId'))),
          docs = matching.slice(0, limit);
        return {
          version: 1,
          items: docs.map((d) => captureView(d.id, bound(actor, d.data()))),
          nextAfterId: matching.length > limit ? docs.at(-1)!.id : result.size > 100 ? window.at(-1)!.id : null,
        };
      }
      if (q.action === 'acceptCapture') {
        const ref = actor.intake.collection('captures').doc(q.captureId);
        const row = bound(actor, (await tx.get(ref)).data());
        const requestHash = digest([q.action, q.captureId, q.details ?? null]);
        const op = operations.doc(q.operationId), previous = (await tx.get(op)).data();
        if (previous) {
          const receipt = bound(actor, previous);
          if (receipt.requestHash !== requestHash) throw new HttpsError('aborted', 'Identificador já utilizado.');
          return receipt.result;
        }
        if (row.state !== 'received' || row.category !== 'leadership' || !row.consents?.service) unavailable();
        if (typeof row.linkId !== 'string' || !publicHash.test(row.linkId)) unavailable();
        bound(actor, (await tx.get(actor.intake.collection('links').doc(row.linkId))).data());
        if (row.details && q.details !== undefined) invalid();
        const details = row.details ?? (q.details !== undefined ? leadershipDetails(q.details) : {});
        const fields = validatePoliticalLeaderFields({name: row.name, active: true, phone: row.phone, email: row.email, ...details});
        const id = digest(['intake-leader-v1', actor.tenantId, actor.uid, q.captureId]);
        const sourceRef = db.doc(`sources/${id}`), profileRef = actor.root.collection('leaderProfiles').doc(id);
        const [source, profile] = await tx.getAll(sourceRef, profileRef);
        const result = {version: 1, status: 'completed', operationId: q.operationId, captureId: q.captureId, leaderId: id};
        if (row.acceptedLeaderId) {
          if (row.acceptedLeaderId !== id || source.get('tenantId') !== actor.tenantId || source.get('rootLeaderId') !== (actor.treeRoot ?? id) || profile.get('intakeOrigin.captureId') !== q.captureId || profile.get('intakeOrigin.issuerUid') !== actor.uid) unavailable();
          return result;
        }
        if (source.exists || profile.exists) throw new HttpsError('aborted', 'Cadastro já existente.');
        const now = Timestamp.now(), rootLeaderId = actor.treeRoot ?? id;
        const {name, active, phone, email, ...metadata} = fields;
        tx.create(sourceRef, {tenantId: actor.tenantId, type: 'leader', name, active, rootLeaderId, ...(phone ? {phone} : {}), ...(email ? {email} : {}), createdAt: now, createdBy: actor.uid});
        tx.create(profileRef, {...metadata, scopeVersion: 1, sourceTenantId: actor.tenantId, sourceRootLeaderId: rootLeaderId, revision: 1, updatedAt: now, updatedBy: actor.uid,
          intakeOrigin: {captureId: q.captureId, linkId: row.linkId, issuerUid: actor.uid}, intakeReviewRequired: false});
        tx.update(ref, {accepted: true, acceptedLeaderId: id, acceptedAt: now});
        tx.create(op, {schemaVersion: 1, tenantId: actor.tenantId, issuerUid: actor.uid, rootLeaderId: actor.treeRoot, requestHash, result, permission: 'politica.liderancas.write', createdAt: now});
        tx.create(actor.root.collection('audit').doc(digest(['intake-accept', actor.uid, q.operationId])), {action: 'acceptCapture', actorUid: actor.uid, leaderId: id, captureId: q.captureId, createdAt: now});
        return result;
      }
      if (q.action === "classifyCapture") {
        if (!q.operationId || (q.category !== 'leadership' && q.category !== 'voter')) invalid();
        const ref = actor.intake.collection('captures').doc(q.captureId);
        const row = bound(actor, (await tx.get(ref)).data());
        if (row.state !== 'received' || row.acceptedLeaderId) unavailable();
        const operation = actor.intake.collection('operations').doc(q.operationId), old = (await tx.get(operation)).data();
        const requestHash = digest([q.action, q.captureId, q.category]);
        if (old) {
          if (old.requestHash !== requestHash) throw new HttpsError('aborted', 'Identificador já utilizado.');
          return old.result;
        }
        const result = { version: 1, status: 'completed', operationId: q.operationId, captureId: q.captureId, category: q.category };
        tx.update(ref, { category: q.category });
        tx.create(operation, { schemaVersion: 1, tenantId: actor.tenantId, issuerUid: actor.uid, rootLeaderId: actor.treeRoot, requestHash, result, permission: 'politica.liderancas.write', createdAt: Timestamp.now() });
        return result;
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
          details: row.details ?? null,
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
