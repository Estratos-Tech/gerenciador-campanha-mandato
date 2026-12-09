import { FieldPath, Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { politicalContext } from './mandato-political';
import { assertMandatoOperationalAction } from './mandato-authorization';
import { assertCredentialFirestoreProject } from './integration-credentials';
import { capabilityDigest as hash, capabilityExpiry, capabilityKey, publicCapabilityError, publicFields, publicToken, publicUuid, signCapability } from './mandato-public-capability';
import { validateFeedbackInput } from './mandato-feedback-input';

type Data = Record<string, any>;
type Options = {enabled: boolean; tokenKey?: Uint8Array; loadTokenKey?: () => Promise<Uint8Array>};
const bad = (): never => { throw new HttpsError('invalid-argument', 'Pedido inválido.'); };
const unavailable = (): never => { throw new HttpsError('failed-precondition', 'Formulário indisponível.'); };
const id = (v: unknown): v is string => typeof v === 'string' && publicUuid.test(v);
const string = (v: unknown, max: number) => { if (typeof v !== 'string' || !v.trim() || v.length > max) return bad(); return v.trim(); };
const formPath = (tenant: string, form: string) => `mandatoFeedback/${tenant}/forms/${form}`;
async function actorContext(db: Firestore, tx: Transaction, uid: string | undefined, write: boolean) {
  const actor = await politicalContext(db, tx, uid);
  assertMandatoOperationalAction(actor.actor, 'politica.segmentos.read', actor.tenantId);
  if (write) assertMandatoOperationalAction(actor.actor, 'politica.comunicacao.send', actor.tenantId);
  return actor;
}
async function eventScope(db: Firestore, tx: Transaction, tenant: string, eventId: string | null, root: string | null) {
  if (!eventId) return;
  const event = (await tx.get(db.doc(`mandatoEvents/${tenant}/events/${eventId}`))).data();
  if (!event || event.schemaVersion !== 1 || event.active !== true || (event.rootLeaderId ?? null) !== root) unavailable();
}
function scoped(row: Data | undefined, tenant: string, root: string | null) {
  if (!row || row.tenantId !== tenant || (root && row.rootLeaderId !== root)) throw new HttpsError('not-found', 'Formulário não encontrado.');
  return row;
}
function projection(id: string, row: Data) {
  return {formId:id, kind:row.kind, title:row.title, question:row.question, eventId:row.eventId,
    state:row.state, revision:row.revision, responseCount:row.responseCount, activeResponses:row.activeResponses,
    sendCount:0, messaging:'not_configured'};
}

/** Additive form API. Public credentials are purpose-separated; no messaging is performed. */
export async function handleMandatoFeedback(db: Firestore, uid: string | undefined, input: unknown, options: Options) {
  assertCredentialFirestoreProject(db);
  try {
    const q = publicFields(input, {
      saveForm:['formId','operationId','expectedRevision','kind','title','question','eventId','state'],
      getForm:['formId'], listForms:['afterId','limit'], issueLink:['formId','operationId','expiresAt'],
      revokeLink:['token'], getPublicForm:['token'], respond:['token','responseId','fields'], withdrawResponse:['token'],
    });
    if (!options.enabled && q.action !== 'withdrawResponse') unavailable();
    const isPublic = ['getPublicForm','respond','withdrawResponse'].includes(q.action);
    if (q.formId !== undefined && !id(q.formId) || q.operationId !== undefined && !id(q.operationId) ||
      q.responseId !== undefined && !id(q.responseId) || q.token !== undefined && (typeof q.token !== 'string' || !publicToken.test(q.token))) bad();
    if (['saveForm','getForm','issueLink'].includes(q.action) && !id(q.formId) ||
      ['saveForm','issueLink'].includes(q.action) && !id(q.operationId) ||
      ['revokeLink','getPublicForm','respond','withdrawResponse'].includes(q.action) && !publicToken.test(q.token || '') ||
      q.action === 'respond' && !id(q.responseId)) bad();
    const key = capabilityKey(options);
    if (q.action === 'saveForm') {
      if (!Number.isSafeInteger(q.expectedRevision) || q.expectedRevision < 0 || !['survey','feedback'].includes(q.kind) ||
        !['draft','open','closed'].includes(q.state) || q.eventId !== null && !id(q.eventId)) bad();
      const title = string(q.title, 200), question = q.kind === 'survey' ? string(q.question, 1000) : null;
      if (q.kind === 'feedback' && q.question !== null) bad();
      return await db.runTransaction(async tx => {
        const actor = await actorContext(db, tx, uid, true), ref = db.doc(formPath(actor.tenantId,q.formId));
        const op = db.doc(`mandatoFeedback/${actor.tenantId}/operators/${actor.uid}/operations/${q.operationId}`);
        const [snap, previous] = await tx.getAll(ref, op), old = snap.data(), receipt = previous.data();
        const requestHash = hash([q.action,q.formId,q.expectedRevision,q.kind,title,question,q.eventId,q.state]);
        if (receipt) { if (receipt.requestHash !== requestHash) throw new HttpsError('aborted','Operação divergente.'); scoped(old,actor.tenantId,actor.treeRoot); return receipt.result; }
        if (old) scoped(old,actor.tenantId,actor.treeRoot);
        if ((old?.revision ?? 0) !== q.expectedRevision || old?.state === 'closed' && q.state !== 'closed' || old?.state === 'open' && q.state === 'draft') throw new HttpsError('aborted','Revisão ou estado divergente.');
        let root = old ? old.rootLeaderId : actor.treeRoot;
        if (!old && q.eventId && !actor.treeRoot) {
          const event = (await tx.get(db.doc(`mandatoEvents/${actor.tenantId}/events/${q.eventId}`))).data();
          if (!event || event.schemaVersion !== 1 || event.active !== true) return unavailable();
          root = event.rootLeaderId ?? null;
        }
        if (old && (old.eventId !== q.eventId || old.kind !== q.kind)) throw new HttpsError('failed-precondition','Tipo e evento não podem ser alterados.');
        await eventScope(db,tx,actor.tenantId,q.eventId,root);
        const row = {schemaVersion:1,tenantId:actor.tenantId,rootLeaderId:root,kind:q.kind,title,question,eventId:q.eventId,state:q.state,
          revision:q.expectedRevision+1,responseCount:old?.responseCount ?? 0,activeResponses:old?.activeResponses ?? 0,updatedAt:Timestamp.now()};
        const result = {version:1,...projection(q.formId,row)};
        tx.set(ref,row); tx.create(op,{requestHash,result}); return result;
      });
    }
    if (q.action === 'listForms' || q.action === 'getForm') return await db.runTransaction(async tx => {
      const actor = await actorContext(db,tx,uid,false);
      if (q.action === 'getForm') { const row = scoped((await tx.get(db.doc(formPath(actor.tenantId,q.formId)))).data(),actor.tenantId,actor.treeRoot); return {version:1,...projection(q.formId,row)}; }
      const limit = q.limit ?? 20; if (!Number.isInteger(limit) || limit < 1 || limit > 20 || q.afterId !== undefined && !id(q.afterId)) bad();
      let query = db.collection(`mandatoFeedback/${actor.tenantId}/forms`).orderBy(FieldPath.documentId());
      if (actor.treeRoot) query = query.where('rootLeaderId','==',actor.treeRoot);
      if (q.afterId) { const anchor = scoped((await tx.get(db.doc(formPath(actor.tenantId,q.afterId)))).data(),actor.tenantId,actor.treeRoot); void anchor; query = query.startAfter(q.afterId); }
      const snap = await tx.get(query.limit(limit+1)), docs = snap.docs.slice(0,limit);
      return {version:1,items:docs.map(d=>projection(d.id,d.data())),nextAfterId:snap.size>limit?docs[docs.length-1].id:null};
    });
    if (q.action === 'issueLink') {
      const expiresAt = capabilityExpiry(q.expiresAt), signingKey = await key();
      return await db.runTransaction(async tx => {
        const actor = await actorContext(db,tx,uid,true), ref=db.doc(formPath(actor.tenantId,q.formId));
        const row = scoped((await tx.get(ref)).data(),actor.tenantId,actor.treeRoot);
        const op = db.doc(`mandatoFeedback/${actor.tenantId}/operators/${actor.uid}/operations/${q.operationId}`);
        const previous = (await tx.get(op)).data(), requestHash=hash([q.action,q.formId,expiresAt]);
        if (previous && previous.requestHash !== requestHash) throw new HttpsError('aborted','Operação divergente.');
        if (row.state !== 'open') unavailable();
        await eventScope(db,tx,actor.tenantId,row.eventId,row.rootLeaderId);
        const claims = previous?.claims ?? {purpose:'feedback_link_v1',tenantId:actor.tenantId,formId:q.formId,issuer:actor.uid,revision:row.revision,operationId:q.operationId,expiresAt};
        if (claims.revision !== row.revision || previous && previous.keyHash !== hash(Array.from(signingKey))) unavailable();
        const token=signCapability(signingKey,claims), link=db.doc(`mandatoFeedbackLinks/${hash(token)}`);
        const result={version:1,token,expiresAt};
        if (!previous) { tx.create(link,{...claims,revoked:false}); tx.create(op,{requestHash,claims,keyHash:hash(Array.from(signingKey))}); }
        return result;
      });
    }
    if (q.action === 'revokeLink') return await db.runTransaction(async tx => {
      const actor=await actorContext(db,tx,uid,true), ref=db.doc(`mandatoFeedbackLinks/${hash(q.token)}`), link=(await tx.get(ref)).data();
      if (!link || link.tenantId !== actor.tenantId) throw new HttpsError('not-found','Link não encontrado.');
      scoped((await tx.get(db.doc(formPath(actor.tenantId,link.formId)))).data(),actor.tenantId,actor.treeRoot);
      tx.update(ref,{revoked:true}); return {version:1,status:'revoked'};
    });
    if (q.action === 'withdrawResponse') return await db.runTransaction(async tx => {
      const cap = (await tx.get(db.doc(`mandatoFeedbackWithdrawals/${hash(q.token)}`))).data();
      if (!cap) return unavailable();
      const responseRef=db.doc(`${formPath(cap.tenantId,cap.formId)}/responses/${cap.responseId}`), formRef=db.doc(formPath(cap.tenantId,cap.formId));
      const [response, form] = await tx.getAll(responseRef, formRef), row=response.data();
      if (!row || !form.exists) return unavailable();
      if (row.state !== 'withdrawn') { tx.update(responseRef,{state:'withdrawn',fields:null,withdrawnAt:Timestamp.now()}); tx.update(formRef,{activeResponses:Math.max(0,form.get('activeResponses')-1)}); }
      return {version:1,status:'withdrawn'};
    });
    if (isPublic) {
      const signingKey = q.action === 'respond' ? await key() : null;
      return await db.runTransaction(async tx => {
        const link=(await tx.get(db.doc(`mandatoFeedbackLinks/${hash(q.token)}`))).data();
        if (!link || link.revoked || Date.parse(link.expiresAt) <= Date.now()) return unavailable();
        const actor = await actorContext(db,tx,link.issuer,true);
        if (actor.tenantId !== link.tenantId) unavailable();
        const ref=db.doc(formPath(link.tenantId,link.formId)), row=scoped((await tx.get(ref)).data(),actor.tenantId,actor.treeRoot);
        if (row.state !== 'open' || row.revision !== link.revision) unavailable();
        await eventScope(db,tx,actor.tenantId,row.eventId,row.rootLeaderId);
        if (q.action === 'getPublicForm') return {version:1,kind:row.kind,title:row.title,question:row.question,consentVersion:'feedback_v1',consentText:'Autorizo o uso destes dados e respostas para esta pesquisa ou formulário. Isso não autoriza mensagens; posso retirar minha resposta pelo comprovante.'};
        const fields=validateFeedbackInput(row.kind,q.fields), responseRef=ref.collection('responses').doc(q.responseId), existing=(await tx.get(responseRef)).data();
        const requestHash=hash(fields), claims={purpose:'feedback_withdrawal_v1',tenantId:link.tenantId,formId:link.formId,responseId:q.responseId}, token=signCapability(signingKey!,claims);
        if (existing) { if (existing.requestHash !== requestHash || existing.keyHash !== hash(Array.from(signingKey!))) throw new HttpsError('aborted','Resposta divergente ou credencial alterada.'); return {version:1,status:existing.state,withdrawalToken:token}; }
        if (row.responseCount >= 5000) throw new HttpsError('resource-exhausted','Limite de respostas atingido.');
        tx.create(responseRef,{requestHash,keyHash:hash(Array.from(signingKey!)),fields,state:'active',createdAt:Timestamp.now()});
        tx.create(db.doc(`mandatoFeedbackWithdrawals/${hash(token)}`),claims);
        tx.update(ref,{responseCount:row.responseCount+1,activeResponses:row.activeResponses+1});
        return {version:1,status:'active',withdrawalToken:token};
      });
    }
    return bad();
  } catch (error) { return publicCapabilityError(error); }
}
