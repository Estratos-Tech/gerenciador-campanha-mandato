import {V2_DELIVERY_ACTIONS} from "./mandato-permission-catalog";
import {renderDeliveryTestEmail} from './account-email-templates';
import {createEmailHistory,emailDeliveryId,emailHistoryRef,emailFailure,listEmailDeliveries} from './platform-email-history';
import { assertIamPlatformGrant, type IamPlatformProof } from './mandato-platform-iam-admin';
import { createHash, createHmac, randomBytes } from "node:crypto";
import { Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { sealProtectedConfiguration, openProtectedConfiguration } from "./integration-credentials";
import { systemProfileSeedV2 } from "./mandato-migration-v2";
import {
  V2_PERMISSIONS,
  v2Name,
  v2NameKey,
  v2PermissionIds,
  v2Revision,
} from "./mandato-policy-v2";
import { isCursorDocumentId, encodeScopedCursor, decodeScopedCursor } from "./mandato-page-cursor";
import { addMonths, civilDate, dueOn, effectiveTerms, readCurrentPlanPermissions } from "./mandato-plan-entitlements";
import { UMBRELLA_FEATURE, UMBRELLA_PLAN_FEATURE, authorizeUmbrellaHead, prepareNewUmbrellaDeployment, prepareUmbrellaReissue, readNewUmbrellaInvitation, detachUmbrellaMemberAsPlatform } from "./mandato-umbrella";
import { resolveUmbrellaInvoicePayer, scheduleUmbrellaPayer } from "./mandato-umbrella-billing";
import type { ActivationIdentity } from "./mandato-activation";
import { mandateDefaultFields } from "./mandato-my-result-identity";
type Data = Record<string, any>;
export type DeploymentAccount = {uid:string;email?:string;displayName?:string;emailVerified:boolean;disabled:boolean};
export interface BillingOptions {
  enabled?: boolean;
  umbrellaCreate?: { payer: "head" | "member" };
  umbrellaReissue?: { expectedLinkRevision: number };
  umbrellaInvitation?: boolean;
  iamProof?: IamPlatformProof;
  recipientKey?: Uint8Array;
  now?: () => number;
  resolveIdentity?: (source: "camara" | "senado", id: string) => Promise<ActivationIdentity | null>;
  invitationOrigins?: string[];
  deliverInvitation?: (recipient: string, url: string, cabinet?: string) => Promise<string|void>;
  emailHistoryKey?: () => string;
  deliverEmail?: (recipient:string,subject:string,html:string) => Promise<string|void>;
  lookupAccounts?: (uids:string[]) => Promise<DeploymentAccount[]>;
  lookupAccountByEmail?: (email:string) => Promise<DeploymentAccount|null>;
  isProjectAdminEmail?: (email:string) => Promise<boolean>;
}
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(
  reason: string,
  code: ConstructorParameters<typeof HttpsError>[0] = "failed-precondition",
): never {
  throw new HttpsError(code, "Não foi possível concluir a operação de plataforma.", { reason });
};
const invalid = () => fail("INVALID_REQUEST", "invalid-argument");
function fields(value: unknown, allowed: string[]): Data {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !allowed.includes(k))
  )
    invalid();
  return value as Data;
}
function id(value: unknown): string {
  if (!isCursorDocumentId(value)) invalid();
  return value as string;
}
function text(value: unknown, max: number, empty = false): string {
  if (typeof value !== "string") invalid();
  const s = (value as string).trim().normalize("NFC");
  if (
    (!empty && !s) ||
    s.length > max ||
    Array.from(s).some((c) => {
      const n = c.codePointAt(0)!;
      return n < 32 || (n >= 127 && n <= 159);
    })
  )
    invalid();
  return s;
}
function money(value: unknown, positive = false): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < (positive ? 1 : 0) ||
    value > 100000000000
  )
    invalid();
  return value as number;
}
function month(value: unknown): string {
  if (typeof value !== "string" || !/^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(value)) invalid();
  return value as string;
}
function date(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value + "T00:00:00Z")) ||
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) !== value
  )
    invalid();
  month((value as string).slice(0, 7));
  return value as string;
}
function dueDay(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 31) invalid();
  return v as number;
}
function config(q: Data) {
  if (
    !Number.isInteger(q.baseYear) ||
    q.baseYear < 2000 ||
    q.baseYear > 2100 ||
    !["public", "authenticated", "both"].includes(q.sourceMode)
  )
    invalid();
  return { baseYear: q.baseYear, sourceMode: "both", dueDay: dueDay(q.dueDay ?? 10) };
}
function planInput(value: unknown) {
  const p = fields(value, [
    "name",
    "description",
    "monthlyAmountCents",
    "permissionIds",
  ]);
  if (!Array.isArray(p.permissionIds) || new Set(p.permissionIds).size !== p.permissionIds.length || p.permissionIds.length > 500) invalid();
  const permissionIds = v2PermissionIds(p.permissionIds.filter((permission: unknown) => permission !== UMBRELLA_FEATURE));
  if (p.permissionIds.includes(UMBRELLA_FEATURE)) permissionIds.push(UMBRELLA_FEATURE);
  permissionIds.sort();
  return {
    name: v2Name(p.name),
    description: text(p.description, 1000, true),
    monthlyAmountCents: money(p.monthlyAmountCents),
    permissionIds,
  };
}
function actorValid(user: Data | undefined) {
  return (
    user?.active === true &&
    user.role === "admin" &&
    user.platformRole === "platform_admin" &&
    (user.accessScope === undefined || user.accessScope === "full")
  );
}
async function authorize(db: Firestore, tx: Transaction, uid: string, iamProof?: IamPlatformProof) {
  if (iamProof) return assertIamPlatformGrant(db, tx, uid, iamProof);
  if (!actorValid((await tx.get(db.doc(`users/${uid}`))).data()))
    fail("ACTION_FORBIDDEN", "permission-denied");
}
function email(value: unknown) {
  const e = text(value, 254).toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e)) invalid();
  return e;
}
function parliamentarianCpf(value: unknown): string {
  if (typeof value !== "string") invalid();
  const raw = value as string;
  if (!/^[0-9.\-\s]+$/.test(raw)) invalid();
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) invalid();
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return (rest === 10 ? 0 : rest) === Number(digits[length]);
  };
  if (!check(9) || !check(10)) invalid();
  return digits;
}
const recipient = (key: Uint8Array, e: string) =>
  createHmac("sha256", key)
    .update(JSON.stringify(["deployment.recipient.v1", e]))
    .digest("hex");
// Domain-separated key and tenant-bound AAD keep the recoverable address separate from matching HMACs.
function recipientEncryptionKey(key: Uint8Array) {
  return createHmac("sha256", key).update("deployment.recipient.encryption.v1").digest("base64");
}
function protectRecipient(key: Uint8Array, tenantId: string, address: string) {
  return sealProtectedConfiguration({ email: address }, recipientEncryptionKey(key), `deployment-recipient:${tenantId}`);
}
function readRecipient(key: Uint8Array, tenantId: string, invitation: Data): string | null {
  if (!invitation.recipientEncrypted) return null;
  const saved = openProtectedConfiguration<{ email: string }>(invitation.recipientEncrypted, recipientEncryptionKey(key), `deployment-recipient:${tenantId}`);
  const address = email(saved.email);
  if (recipient(key, address) !== invitation.recipientHash) fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  return address;
}
function cpfEncryptionKey(key: Uint8Array) {
  return createHmac("sha256", key).update("deployment.parliamentarian.cpf.encryption.v1").digest("base64");
}
function cpfFingerprint(key: Uint8Array, cpf: string) {
  return createHmac("sha256", key).update(JSON.stringify(["deployment.parliamentarian.cpf.v1", cpf])).digest("hex");
}
function protectParliamentarianCpf(key: Uint8Array, tenantId: string, cpf: string) {
  return sealProtectedConfiguration({ cpf }, cpfEncryptionKey(key), `deployment-parliamentarian-cpf:${tenantId}`);
}
function readParliamentarianCpf(key: Uint8Array, tenantId: string, envelope: unknown): string | null {
  if (!envelope) return null;
  const saved = openProtectedConfiguration<{ cpf: string }>(envelope, cpfEncryptionKey(key), `deployment-parliamentarian-cpf:${tenantId}`);
  return parliamentarianCpf(saved.cpf);
}
function parliamentarianEmailKey(key:Uint8Array){
  return createHmac('sha256',key).update('deployment.parliamentarian.email.encryption.v1').digest('base64');
}
function protectParliamentarianEmail(key:Uint8Array,tenantId:string,address:string){
  return sealProtectedConfiguration({email:address},parliamentarianEmailKey(key),`deployment-parliamentarian-email:${tenantId}`);
}
function readParliamentarianEmail(key:Uint8Array,tenantId:string,envelope:unknown):string|null{
  if(!envelope)return null;
  return email(openProtectedConfiguration<{email:string}>(envelope,parliamentarianEmailKey(key),`deployment-parliamentarian-email:${tenantId}`).email);
}
function snapshot(
  planId: string,
  p: Data,
  effectiveCompetence: string,
  amount = p.monthlyAmountCents,
) {
  return {
    effectiveCompetence,
    planId,
    planRevision: p.revision,
    planName: p.name,
    monthlyAmountCents: amount,
    permissionIds: p.permissionIds,
  };
}
function appendTerms(a: Data, t: Data) {
  if (!Array.isArray(a.terms) || a.terms.length >= 120)
    fail("RESOURCE_LIMIT", "resource-exhausted");
  if (a.terms.some((x: Data) => x.effectiveCompetence >= t.effectiveCompetence))
    fail("SCHEDULE_CONFLICT");
  return [...a.terms, t];
}
function invoiceDto(id: string, row: Data, today: string) {
  const balanceCents = row.dueCents - row.paidCents;
  return {
    id,
    tenantId: row.tenantId,
    payerTenantId: row.payerTenantId ?? row.tenantId,
    competence: row.competence,
    revision: row.revision,
    dueOn: row.dueOn,
    planId: row.planId,
    planRevision: row.planRevision,
    planName: row.planName,
    monthlyAmountCents: row.monthlyAmountCents,
    dueCents: row.dueCents,
    paidCents: row.paidCents,
    balanceCents,
    state:
      balanceCents === 0
        ? "paid"
        : today > row.dueOn
          ? "overdue"
          : row.paidCents > 0
            ? "partial"
            : "pending",
  };
}
function invitationDto(a: Data, at: number) {
  return {
    revision: a.invitation.revision,
    state:
      a.invitation.state === "pending" && a.invitation.expiresAt <= at
        ? "expired"
        : a.invitation.state,
    expiresAt: new Date(a.invitation.expiresAt).toISOString(),
  };
}
export const billingActions = new Set([
  "listDeploymentAccounts",
  "listEmailDeliveries",
  "listPermissionCatalog",
  "listPlans",
  "listDeployments",
  "savePlan",
  "createDeployment",
  "getDeployment",
  "configureDeployment",
  "activateDeployment",
  "reissueAdministratorInvitation",
  "sendAdministratorInvitation",
  "sendEmailDeliveryTest",
  "cancelDeployment",
  "detachUmbrellaMember",
  "previewPlanChange",
  "changePlan",
  "advancePlanAccess",
  "repriceCabinets",
  "generateInvoice",
  "listInvoices",
  "getInvoice",
  "recordPayment",
  "reversePayment",
  "inspectOperation",
]);
const specs: Record<string, string[]> = {
  listDeploymentAccounts: ["tenantId","cursor"],
  listEmailDeliveries: ["type","tenantId","status","from","to","cursor"],
  listPermissionCatalog: [],
  listPlans: [],
  listDeployments: ["status"],
  inspectOperation: ["operationId"],
  savePlan: ["operationId", "planId", "expectedRevision", "plan", "status"],
  createDeployment: [
    "operationId",
    "identity",
    "planId",
    "planRevision",
    "baseYear",
    "sourceMode",
    "recipient",
    "dueDay",
    "negotiatedAmountCents",
    "negotiationReason",
  ],
  getDeployment: ["tenantId"],
  configureDeployment: [
    "operationId",
    "tenantId",
    "expectedRevision",
    "baseYear",
    "sourceMode",
    "dueDay",
  ],
  activateDeployment: ["operationId", "tenantId", "expectedRevision"],
  reissueAdministratorInvitation: ["operationId", "tenantId", "expectedRevision", "recipient"],
  sendEmailDeliveryTest: ["operationId","recipient","tenantId"],
  sendAdministratorInvitation: ["operationId", "tenantId", "token", "origin"],
  cancelDeployment: ["operationId", "tenantId", "expectedRevision", "reason"],
  detachUmbrellaMember: ["operationId", "tenantId", "expectedLinkRevision", "reason"],
  previewPlanChange: ["tenantId", "planId", "planRevision", "effectiveCompetence"],
  changePlan: [
    "operationId",
    "tenantId",
    "expectedRevision",
    "planId",
    "planRevision",
    "effectiveCompetence",
    "umbrellaLossPolicy",
  ],
  advancePlanAccess: ["operationId", "tenantId", "expectedRevision", "planId", "planRevision", "effectiveCompetence"],
  repriceCabinets: [
    "operationId",
    "planId",
    "planRevision",
    "tenantIds",
    "expectedRevisions",
    "reason",
  ],
  generateInvoice: ["operationId", "tenantId", "competence"],
  listInvoices: ["fromCompetence", "toCompetence", "tenantId", "state"],
  getInvoice: ["invoiceId"],
  recordPayment: [
    "operationId",
    "invoiceId",
    "expectedRevision",
    "amountCents",
    "paidOn",
    "observation",
  ],
  reversePayment: ["operationId", "invoiceId", "expectedRevision", "paymentId", "reason"],
};
const reads = new Set([
  "listDeploymentAccounts",
  "listEmailDeliveries",
  "listPermissionCatalog",
  "listPlans",
  "listDeployments",
  "getDeployment",
  "previewPlanChange",
  "listInvoices",
  "getInvoice",
]);
async function sendAdministratorInvitation(db: Firestore, uid: string, q: Data, operationId: string, options: BillingOptions) {
  const tenantId = id(q.tenantId);
  if (typeof q.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(q.token) ||
      typeof q.origin !== "string" || !options.invitationOrigins?.includes(q.origin)) invalid();
  if (!options.deliverInvitation) fail("EMAIL_CONFIGURATION_UNAVAILABLE");
  const at = (options.now ?? Date.now)(), tokenHash = hash(q.token);
  const deliveryId=emailDeliveryId(`invitation:${uid}:${operationId}`);
  if(!options.emailHistoryKey)fail("EMAIL_CONFIGURATION_UNAVAILABLE");
  const historyKey=options.emailHistoryKey!();
  const requestHash = hash(["sendAdministratorInvitation", tenantId, tokenHash, q.origin]);
  const op = db.doc(`mandatoBillingOperations/${uid}/operations/${operationId}`);
  const claimed = await db.runTransaction(async tx => {
    await authorize(db, tx, uid, options.iamProof);
    const saved = (await tx.get(op)).data();
    if (saved) {
      if (saved.requestHash !== requestHash) fail("IDEMPOTENCY_CONFLICT", "aborted");
      return { result: saved.result };
    }
    const [agreement, tenant, attempt] = await Promise.all([
      tx.get(db.doc(`mandatoBillingAgreements/${tenantId}`)), tx.get(db.doc(`tenants/${tenantId}`)),
      tx.get(db.doc(`mandatoInvitationMail/${tenantId}`)),
    ]);
    const a = agreement.data(), t = tenant.data();
    if (!a || !t || t.status === "cancelled" || a.administratorUid ||
        a.invitation?.tokenHash !== tokenHash || a.invitation.state !== "pending" || a.invitation.expiresAt <= at)
      fail("INVITATION_UNAVAILABLE");
    if (a.umbrellaDeployment === true) await readNewUmbrellaInvitation(db, tx, tenantId, tokenHash, at);
    const address = readRecipient(options.recipientKey!, tenantId, a.invitation);
    if (!address) fail("EMAIL_RECIPIENT_UNAVAILABLE");
    if (attempt.data()?.attemptedAt?.toMillis() > at - 60_000) fail("EMAIL_RATE_LIMIT", "resource-exhausted");
    const result = { version: 1, operationId, status: "completed", resourceId: tenantId,
      revision: a.revision, deliveryState: "delivery_unknown" };
    const stamp = Timestamp.fromMillis(at);
    // Claim before SMTP. A crashed/ambiguous attempt is never automatically resent.
    createEmailHistory(tx,db,deliveryId,{type:'invitation',tenantId,recipient:address,templateId:'onboarding'},historyKey,'sending',at);
    tx.create(op, { requestHash, result, createdAt: stamp });
    tx.set(db.doc(`mandatoInvitationMail/${tenantId}`), { tokenHash, attemptedAt: stamp });
    tx.create(db.doc(`mandatoBillingAudit/${hash([uid, operationId])}`), {
      action: "sendAdministratorInvitation", resourceId: tenantId, revision: a.revision, actorHash: hash(uid), at: stamp,
    });
    return { result, address, cabinet: String(t.parliamentarian?.name || t.clientName || tenantId), umbrella: a.umbrellaDeployment === true };
  });
  if (!claimed.address) return claimed.result;
  const url = new URL(claimed.umbrella ? "/ativar-guarda-chuva" : "/ativar-mandato", q.origin);
  url.hash = new URLSearchParams({ convite: q.token, email: claimed.address, ...(claimed.umbrella ? { tipo: "new" } : {}) }).toString();
  let deliveryState = "accepted",historyState: import('./platform-email-history').EmailState='accepted',errorCode: string|null=null,providerId: string|null=null;
  try { providerId=(await options.deliverInvitation!(claimed.address, url.href, claimed.cabinet))||null; }
  catch (error) {
    const failure=emailFailure(error);historyState=failure.status;errorCode=failure.errorCode;
    deliveryState=historyState==='delivery_unknown'?'delivery_unknown':'failed';
  }
  const result = { ...claimed.result, deliveryState };
  const batch=db.batch();batch.update(op,{result});
  batch.update(emailHistoryRef(db,deliveryId),{status:historyState,errorCode,providerId,updatedAt:Timestamp.now(),leaseUntil:null});
  await batch.commit();
  return result;
}

async function sendEmailDeliveryTest(db: Firestore, uid: string, q: Data, operationId: string, options: BillingOptions) {
  const address=email(q.recipient),tenantId=q.tenantId===undefined||q.tenantId===null?null:id(q.tenantId);
  if(/[<>]/.test(address))invalid();
  if(!options.deliverEmail||!options.emailHistoryKey)fail('EMAIL_CONFIGURATION_UNAVAILABLE');
  const at=(options.now??Date.now)(),deliveryId=emailDeliveryId(`delivery-test:${uid}:${operationId}`);
  const requestHash=hash(['sendEmailDeliveryTest',address,tenantId]);
  const op=db.doc(`mandatoBillingOperations/${uid}/operations/${operationId}`);
  const claimed=await db.runTransaction(async tx=>{
    await authorize(db,tx,uid,options.iamProof);
    const saved=(await tx.get(op)).data();
    if(saved){if(saved.requestHash!==requestHash)fail('IDEMPOTENCY_CONFLICT','aborted');return {result:saved.result,send:false};}
    if(tenantId&&!(await tx.get(db.doc(`tenants/${tenantId}`))).exists)fail('TENANT_UNAVAILABLE');
    const rate=db.doc(`platformEmailTestRateLimits/${uid}`),last=(await tx.get(rate)).data();
    if(last?.attemptedAt?.toMillis()>at-60_000)fail('EMAIL_RATE_LIMIT','resource-exhausted');
    const result={version:1,operationId,status:'completed',resourceId:deliveryId,revision:1,deliveryState:'delivery_unknown'};
    const stamp=Timestamp.fromMillis(at);
    createEmailHistory(tx,db,deliveryId,{type:'delivery_test',tenantId,recipient:address,templateId:'delivery-test'},options.emailHistoryKey!(),'sending',at);
    tx.create(op,{requestHash,result,createdAt:stamp});tx.set(rate,{attemptedAt:stamp});
    tx.create(db.doc(`mandatoBillingAudit/${hash([uid,operationId])}`),{action:'sendEmailDeliveryTest',resourceId:deliveryId,revision:1,actorHash:hash(uid),at:stamp});
    return {result,send:true};
  });
  if(!claimed.send)return claimed.result;
  let historyState:import('./platform-email-history').EmailState='accepted',errorCode:string|null=null,providerId:string|null=null;
  try{providerId=(await options.deliverEmail!(address,'Alerta de teste · comunicação oficial',renderDeliveryTestEmail()))||null;}
  catch(error){const failure=emailFailure(error);historyState=failure.status;errorCode=failure.errorCode;}
  const result={...claimed.result,deliveryState:historyState==='accepted'?'accepted':historyState==='delivery_unknown'?'delivery_unknown':'failed'};
  const batch=db.batch();batch.update(op,{result});batch.update(emailHistoryRef(db,deliveryId),{status:historyState,errorCode,providerId,updatedAt:Timestamp.now(),leaseUntil:null});
  await batch.commit();return result;
}

async function listDeploymentAccounts(db:Firestore,uid:string,q:Data,options:BillingOptions){
  const tenantId=id(q.tenantId),scope=['deployment-accounts.v1',uid,tenantId];
  const after=q.cursor===undefined?undefined:decodeScopedCursor(q.cursor,options.recipientKey!,scope);
  if(q.cursor!==undefined&&!after)invalid();
  const agreementRef=db.doc(`mandatoBillingAgreements/${tenantId}`);
  const page=await db.runTransaction(async tx=>{
    await authorize(db,tx,uid,options.iamProof);
    const [agreement,tenant]=await tx.getAll(agreementRef,db.doc(`tenants/${tenantId}`));
    if(!agreement.exists||tenant.get('platformBillingVersion')!==1)fail('TENANT_UNAVAILABLE');
    let query=db.collection('users').where('tenantId','==',tenantId).orderBy('__name__');
    if(after)query=query.startAfter(after);
    const rows=await tx.get(query.limit(51));
    return {agreement:agreement.data()!,rows:rows.docs.slice(0,50),more:rows.size>50};
  });
  if(!options.lookupAccounts||!options.lookupAccountByEmail)fail('DEPENDENCY_UNAVAILABLE','unavailable');
  const invitation=page.agreement.invitation;
  if(!invitation)fail("POLICY_UNAVAILABLE");
  const invitedEmail=invitation?.state!=='accepted'?readRecipient(options.recipientKey!,tenantId,invitation):null;
  let accounts:DeploymentAccount[]=[],invited:DeploymentAccount|null=null;
  try{
    accounts=page.rows.length?await options.lookupAccounts!(page.rows.map(row=>row.id)):[];
    invited=invitedEmail?await options.lookupAccountByEmail!(invitedEmail):null;
  }catch{fail('DEPENDENCY_UNAVAILABLE','unavailable');}
  if(accounts.some(account=>!page.rows.some(row=>row.id===account.uid))||new Set(accounts.map(a=>a.uid)).size!==accounts.length||
    (invited&&email(invited.email)!==invitedEmail))fail('DEPENDENCY_UNAVAILABLE','unavailable');
  await db.runTransaction(async tx=>{
    await authorize(db,tx,uid,options.iamProof);
    const latest=await tx.get(agreementRef);
    if(latest.get('revision')!==page.agreement.revision)fail('REVISION_CONFLICT','aborted');
    if(page.rows.length){
      const current=await tx.getAll(...page.rows.map(row=>row.ref));
      if(current.some((row,i)=>!row.exists||row.get('tenantId')!==tenantId||!row.updateTime?.isEqual(page.rows[i].updateTime!)))
        fail('DEPENDENCY_UNAVAILABLE','unavailable');
    }
  });
  return {version:1,items:page.rows.map(row=>{
    const account=accounts.find(a=>a.uid===row.id);
    return {uid:row.id,email:account?.email??null,name:account?.displayName??null,
      role:row.id===page.agreement.administratorUid?'initial_administrator':'member',
      active:row.get('active')===true,emailVerified:account?.emailVerified??false,
      authState:!account?'missing':account.disabled?'disabled':'registered'};
  }),invitedAdministrator:invitedEmail?{email:invitedEmail,invitationState:invitationDto(page.agreement,(options.now??Date.now)()).state,
    authState:!invited?'not_registered':invited.disabled?'disabled':'registered',emailVerified:invited?.emailVerified??false}:null,
    nextCursor:page.more?encodeScopedCursor(page.rows.at(-1)!.id,options.recipientKey!,scope):null};
}

/** Billing mutations keep persistent effects, authorization, receipt and audit atomic; SMTP uses a separate claimed attempt. */
export async function handleMandatoPlatformBilling(
  db: Firestore,
  uid: string | undefined,
  input: unknown,
  options: BillingOptions = {},
) {
  if (!options.enabled || !options.recipientKey || options.recipientKey.byteLength < 32)
    fail("POLICY_UNAVAILABLE");
  if (!isCursorDocumentId(uid)) fail("AUTH_REQUIRED", "unauthenticated");
  const raw = fields(input, ["version", "action", ...new Set(Object.values(specs).flat())]);
  if (raw.version !== 1 || typeof raw.action !== "string" || !billingActions.has(raw.action))
    invalid();
  const q = fields(raw, ["version", "action", ...specs[raw.action]]),
    action = q.action as string;
  if (options.umbrellaCreate && (action !== "createDeployment" || q.negotiatedAmountCents !== undefined || q.negotiationReason !== undefined || !["head", "member"].includes(options.umbrellaCreate.payer))) fail("ACTION_FORBIDDEN", "permission-denied");
  if (options.umbrellaReissue && (action !== "reissueAdministratorInvitation" || !v2Revision(options.umbrellaReissue.expectedLinkRevision))) fail("ACTION_FORBIDDEN", "permission-denied");
  const authorizeRequest = (tx: Transaction) => options.umbrellaCreate || options.umbrellaReissue ? authorizeUmbrellaHead(db, tx, uid!) : authorize(db, tx, uid!, options.iamProof);
  const now = options.now ?? Date.now,
    at = now(),
    today = civilDate(at),
    currentMonth = today.slice(0, 7);
  let operationId: string | undefined;
  if (!reads.has(action)) {
    if (typeof q.operationId !== "string" || !uuid.test(q.operationId)) invalid();
    operationId = q.operationId.toLowerCase();
  }
  if(action==='sendEmailDeliveryTest')return sendEmailDeliveryTest(db,uid!,q,operationId!,options);
  if(action==='listDeploymentAccounts')return listDeploymentAccounts(db,uid!,q,options);
  if (action === "sendAdministratorInvitation")
    return sendAdministratorInvitation(db, uid!, q, operationId!, options);
  if(action==='listEmailDeliveries') {
    await db.runTransaction(tx=>authorize(db,tx,uid!,options.iamProof));
    if(!options.emailHistoryKey)fail('POLICY_UNAVAILABLE');
    const result=await listEmailDeliveries(db,uid!,q,options.emailHistoryKey!(),options.recipientKey);
    await db.runTransaction(tx=>authorize(db,tx,uid!,options.iamProof));
    return result;
  }
  const requestParts = Object.keys(q)
      .sort()
      .map((k) => {
        if (k === "operationId") return [k, operationId];
        if (action === "createDeployment" && k === "identity") {
          const identity = fields(q.identity, ["source", "id", "cpf", "email"]);
          const cpf = parliamentarianCpf(identity.cpf);
          return [k, { ...identity, cpf: cpfFingerprint(options.recipientKey!, cpf), email: recipient(options.recipientKey!, email(identity.email)) }];
        }
        return [k, q[k]];
      });
  const delegatedOperation = options.umbrellaCreate ?? options.umbrellaReissue;
  const requestHash = hash(delegatedOperation ? [delegatedOperation, requestParts] : requestParts);
  let official: ActivationIdentity | null = null;
  let invitedAccount: DeploymentAccount | null = null;
  if (action === "createDeployment" || action === "reissueAdministratorInvitation") {
    // Complete retries must not be rejected after the invited person creates an Auth account.
    const saved = await db.runTransaction(async tx => {
      await authorizeRequest(tx);
      return (await tx.get(db.doc(`mandatoBillingOperations/${uid}/operations/${operationId}`))).data();
    });
    if (saved) {
      if (saved.requestHash !== requestHash) fail("IDEMPOTENCY_CONFLICT", "aborted");
      return saved.result;
    }
    if (!options.lookupAccountByEmail || !options.isProjectAdminEmail) fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    const invitedEmail = email(q.recipient);
    try {
      if (await options.isProjectAdminEmail(invitedEmail)) fail("PLATFORM_IDENTITY_FORBIDDEN", "permission-denied");
      invitedAccount = await options.lookupAccountByEmail(invitedEmail);
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    }
    if (action === "createDeployment" && invitedAccount) fail("INVITED_ACCOUNT_EXISTS", "already-exists");
  }
  // Avoid contacting the official source for an unauthorized actor or a completed retry.
  if (action === "createDeployment") {
    const selection = fields(q.identity, ["source", "id", "cpf", "email"]);
    parliamentarianCpf(selection.cpf);
    email(selection.email);
    if (
      !["camara", "senado"].includes(selection.source) ||
      typeof selection.id !== "string" ||
      !/^[1-9][0-9]{0,8}$/.test(selection.id)
    )
      invalid();
    try {
      official = (await options.resolveIdentity?.(selection.source, selection.id)) ?? null;
    } catch {
      fail("OFFICIAL_IDENTITY_UNAVAILABLE", "unavailable");
    }
    if (
      !official ||
      official.source !== selection.source ||
      official.id !== selection.id ||
      !official.name?.trim() ||
      official.name.length > 160 ||
      !/^[a-z]{2}$/i.test(official.uf) ||
      typeof official.party !== "string"
    )
      fail("OFFICIAL_IDENTITY_UNAVAILABLE", "unavailable");
  }
  try {
    return await db.runTransaction(async (tx) => {
      await authorizeRequest(tx);
      const op = operationId
        ? db.doc(`mandatoBillingOperations/${uid}/operations/${operationId}`)
        : null;
      const saved = op ? (await tx.get(op)).data() : null;
      if (action === "inspectOperation")
        return saved ? saved.result : { version: 1, operationId, status: "unknown" };
      if (saved) {
        if (saved.requestHash !== requestHash) fail("IDEMPOTENCY_CONFLICT", "aborted");
        return saved.result;
      }
      const stamp = Timestamp.fromMillis(at);
      const finish = (resourceId: string, revision: number, extra: Data = {}, token?: string) => {
        const result = {
          version: 1,
          operationId,
          status: "completed",
          resourceId,
          revision,
          ...extra,
        };
        tx.create(op!, { requestHash, result, createdAt: stamp });
        tx.create(db.doc(`mandatoBillingAudit/${hash([uid, operationId])}`), {
          action,
          resourceId,
          revision,
          actorHash: hash(uid),
          at: stamp,
        });
        return token ? { ...result, token } : result;
      };
      async function readPlan() {
        const planId = id(q.planId),
          p = (await tx.get(db.doc(`mandatoPlans/${planId}`))).data();
        if (!p || p.status !== "active" || p.revision !== q.planRevision)
          fail("REVISION_CONFLICT", "aborted");
        return { planId, p: p! };
      }
      async function agreement(tenantId = id(q.tenantId)) {
        const ref = db.doc(`mandatoBillingAgreements/${tenantId}`),
          tenantRef = db.doc(`tenants/${tenantId}`),
          [ad, td] = await tx.getAll(ref, tenantRef);
        const a = ad.data(),
          t = td.data();
        if (!a || !t || t.platformBillingVersion !== 1 || !v2Revision(a.revision))
          fail("TENANT_UNAVAILABLE");
        return { tenantId, ref, tenantRef, a: a!, t: t! };
      }
      const revision = (a: Data) => {
        if (!v2Revision(q.expectedRevision) || a.revision !== q.expectedRevision)
          fail("REVISION_CONFLICT", "aborted");
        if (!v2Revision(a.revision + 1)) fail("POLICY_UNAVAILABLE");
        return a.revision + 1;
      };
      if (action === "listPermissionCatalog") return { version: 1, items: [...V2_PERMISSIONS, UMBRELLA_PLAN_FEATURE] };
      if (action === "listDeployments") {
        if (
          q.status !== undefined &&
          !["onboarding", "active", "paused", "cancelled"].includes(q.status)
        )
          invalid();
        const rows = await tx.get(
          db.collection("mandatoBillingAgreements").orderBy("__name__").limit(201),
        );
        if (rows.size > 200) fail("RESOURCE_LIMIT", "resource-exhausted");
        const tenants = rows.empty
          ? []
          : await tx.getAll(...rows.docs.map((d) => db.doc(`tenants/${d.id}`)));
        const items = rows.docs
          .map((d, i) => {
            const a = d.data(),
              t = tenants[i].data();
            if (!Array.isArray(a.terms)) fail("POLICY_UNAVAILABLE");
            const term = effectiveTerms(a.terms, currentMonth);
            if (!t || t.systemMode !== "mandate" || t.platformBillingVersion !== 1 || !term)
              fail("POLICY_UNAVAILABLE");
            return {
              tenantId: d.id,
              revision: a.revision,
              status: t!.status,
              identity: t!.parliamentarian,
              planId: term.planId,
              planRevision: term.planRevision,
              planName: term.planName,
              monthlyAmountCents: term.monthlyAmountCents,
              dueDay: a.dueDay,
              activatedAt: a.activatedAt,
              administratorLinked: Boolean(a.administratorUid),
              invitation: invitationDto(a, at),
            };
          })
          .filter((row) => q.status === undefined || row.status === q.status);
        return { version: 1, items };
      }
      if (action === "listPlans") {
        const rows = await tx.get(db.collection("mandatoPlans").orderBy("__name__").limit(201));
        if (rows.size > 200) fail("RESOURCE_LIMIT", "resource-exhausted");
        return { version: 1, items: rows.docs.map((d) => ({ id: d.id, ...d.data() })) };
      }
      if (action === "savePlan") {
        const planId = id(q.planId),
          p = planInput(q.plan),
          ref = db.doc(`mandatoPlans/${planId}`),
          old = (await tx.get(ref)).data();
        if (
          !["active", "archived"].includes(q.status) ||
          (old ? old.revision !== q.expectedRevision : q.expectedRevision !== null)
        )
          fail("REVISION_CONFLICT", "aborted");
        const rev = old ? revision(old) : 1,
          row = { ...p, status: q.status, revision: rev };
        if (!old) {
          const count = await tx.get(db.collection("mandatoPlans").limit(201));
          if (count.size >= 200) fail("RESOURCE_LIMIT", "resource-exhausted");
        }
        tx.set(ref, row);
        tx.create(ref.collection("versions").doc(String(rev)), row);
        return finish(planId, rev);
      }
      if (action === "createDeployment") {
        const { planId, p } = await readPlan(),
          cfg = config(q),
          recipientHash = recipient(options.recipientKey!, email(q.recipient));
        let amount = p.monthlyAmountCents,
          negotiationReason: string | null = null;
        if (q.negotiatedAmountCents !== undefined) {
          amount = money(q.negotiatedAmountCents);
          negotiationReason = text(q.negotiationReason, 500);
        } else if (q.negotiationReason !== undefined) invalid();
        const claimRef = db.doc(
            `mandatoActivation/v1/identities/${hash([official!.source, official!.id])}`,
          ),
          claim = (await tx.get(claimRef)).data();
        const previous = claim?.tenantId
          ? (await tx.get(db.doc(`tenants/${id(claim.tenantId)}`))).data()
          : null;
        const duplicates = await tx.get(
          db
            .collection("tenants")
            .where("parliamentarian.source", "==", official!.source)
            .where("parliamentarian.id", "in", [official!.id, Number(official!.id)]),
        );
        if (
          (claim && previous?.status !== "cancelled") ||
          duplicates.docs.some((d) => d.get("status") !== "cancelled")
        )
          fail("OFFICIAL_IDENTITY_ALREADY_BOUND", "already-exists");
        const slug =
          official!.name
            .replace(/^(?:dr\.?|dra\.?)\s+/i, "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 80)
            .replace(/-+$/g, "") || "parlamentar";
        let tenantId = "";
        for (let i = 1; i <= 100; i++) {
          const candidate = `${slug}-mandato${i === 1 ? "" : `-${i}`}`;
          if (!(await tx.get(db.doc(`tenants/${candidate}`))).exists) {
            tenantId = candidate;
            break;
          }
        }
        if (!tenantId) fail("RESOURCE_LIMIT", "resource-exhausted");
        const root = db.doc(`mandatoGovernance/${tenantId}`),
          existingGuard = await tx.get(root);
        if (existingGuard.exists) fail("POLICY_UNAVAILABLE");
        const token = randomBytes(32).toString("base64url"),
          tokenHash = hash(token),
          expiresAt = at + 7 * 86400000;
        const reserveUmbrella = options.umbrellaCreate ? await prepareNewUmbrellaDeployment(db, tx, uid!, tenantId, official!.name, options.umbrellaCreate.payer, tokenHash, expiresAt, at) : null;
        const initialProfiles = [
          {
            id: "plan_administrator",
            name: "Administração do plano",
            permissionIds: [...new Set([...p.permissionIds.filter((permission: string) => permission !== UMBRELLA_FEATURE), ...V2_DELIVERY_ACTIONS])].sort(),
          },
        ];
        const systemNames = new Set(systemProfileSeedV2(tenantId).map((v) => v.nameKey));
        if (
          initialProfiles.some((v: Data) => systemNames.has(v2NameKey(v.name))) ||
          new Set(initialProfiles.map((v: Data) => v2NameKey(v.name))).size !==
            initialProfiles.length
        )
          invalid();
        tx.create(db.doc(`tenants/${tenantId}`), {
          systemMode: "mandate",
          status: "onboarding",
          revision: 1,
          platformBillingVersion: 1,
          clientName: official!.name,
          parliamentarian: {
            source: official!.source,
            id: official!.id,
            name: official!.name,
            party: official!.party,
            uf: official!.uf.toLowerCase(),
            officeCode: official!.source === "camara" ? "6" : "5",
          },
          identityVerifiedAt: stamp,
          ...(official!.myResultDefault ? { ...mandateDefaultFields(official!.myResultDefault, 1), myResultUpdatedAt: stamp } : {}),
          createdAt: stamp,
          updatedAt: stamp,
        });
        tx.set(claimRef, { tenantId, updatedAt: stamp });
        tx.create(db.doc(`mandatoBillingAgreements/${tenantId}`), {
          tenantId,
          revision: 1,
          ...(reserveUmbrella ? { umbrellaDeployment: true } : {}),
          ...cfg,
          terms: [snapshot(planId, p, currentMonth, amount)],
          initialProfiles,
          negotiationReason,
          activatedAt: null,
          administratorUid: null,
          invitation: { revision: 1, state: "pending", recipientHash, recipientEncrypted: protectRecipient(options.recipientKey!, tenantId, email(q.recipient)), tokenHash, expiresAt },
          parliamentarianEmailEncrypted: protectParliamentarianEmail(options.recipientKey!, tenantId, email(q.identity.email)),
          parliamentarianCpfEncrypted: protectParliamentarianCpf(options.recipientKey!, tenantId, parliamentarianCpf(fields(q.identity, ["source", "id", "cpf", "email"]).cpf)),
          createdAt: stamp,
        });
        tx.create(db.doc(`mandatoDeploymentTokens/${tokenHash}`), { tenantId, revision: 1 });
        const profiles: Data[] = [
          ...systemProfileSeedV2(tenantId),
          ...initialProfiles.map((v: Data) => ({ ...v, kind: "custom" })),
        ];
        tx.create(root, {
          policyVersion: 2,
          catalogVersion: 2,
          state: "ready",
          legacyConverged: true,
          policyRevision: 1,
          revision: 1,
          managerCount: 0,
          profileCount: profiles.length,
          delegablePermissionIds: V2_PERMISSIONS.map((p) => p.id).sort(),
        });
        for (const profile of profiles) {
          tx.create(root.collection("profiles").doc(profile.id), {
            schemaVersion: 2,
            tenantId,
            kind: profile.kind,
            status: "active",
            name: profile.name,
            nameKey: v2NameKey(profile.name),
            permissionIds: profile.permissionIds,
            revision: 1,
          });
          tx.create(root.collection("profileNames").doc(hash(v2NameKey(profile.name))), {
            profileId: profile.id,
          });
        }
        if (reserveUmbrella) reserveUmbrella();
        return finish(
          tenantId,
          1,
          { invitationRevision: 1, expiresAt: new Date(expiresAt).toISOString() },
          token,
        );
      }
      if (action === "listInvoices") {
        const from = month(q.fromCompetence),
          to = month(q.toCompetence);
        if (from > to || to > addMonths(from, 11)) invalid();
        if (q.state !== undefined && !["pending", "partial", "paid", "overdue"].includes(q.state))
          invalid();
        let query = db
          .collection("mandatoBillingCharges")
          .where("competence", ">=", from)
          .where("competence", "<=", to);
        if (q.tenantId !== undefined) query = query.where("tenantId", "==", id(q.tenantId));
        const rows = await tx.get(query.limit(1001));
        if (rows.size > 1000) fail("RESOURCE_LIMIT", "resource-exhausted");
        const items = rows.docs
          .map((d) => invoiceDto(d.id, d.data(), today))
          .filter((d) => q.state === undefined || d.state === q.state)
          .sort((a, b) => a.competence.localeCompare(b.competence) || a.id.localeCompare(b.id));
        return {
          version: 1,
          items,
          totals: items.reduce(
            (s, r) => ({
              dueCents: s.dueCents + r.dueCents,
              paidCents: s.paidCents + r.paidCents,
              balanceCents: s.balanceCents + r.balanceCents,
            }),
            { dueCents: 0, paidCents: 0, balanceCents: 0 },
          ),
        };
      }
      if (["getInvoice", "recordPayment", "reversePayment"].includes(action)) {
        const invoiceId = id(q.invoiceId),
          ref = db.doc(`mandatoBillingCharges/${invoiceId}`),
          row = (await tx.get(ref)).data();
        if (!row) fail("INVOICE_NOT_ELIGIBLE");
        if (action === "getInvoice") {
          const entries = await tx.get(ref.collection("entries").orderBy("createdAt").limit(501));
          if (entries.size > 500) fail("RESOURCE_LIMIT", "resource-exhausted");
          return {
            version: 1,
            invoice: invoiceDto(invoiceId, row!, today),
            entries: entries.docs.map((d) => ({
              id: d.id,
              ...d.data(),
              createdAt: d.get("createdAt").toDate().toISOString(),
            })),
          };
        }
        const rev = revision(row!),
          entryId = hash([uid, operationId]),
          entries = await tx.get(ref.collection("entries").limit(501));
        if (entries.size >= 500) fail("RESOURCE_LIMIT", "resource-exhausted");
        let amount: number, entry: Data;
        if (action === "recordPayment") {
          amount = money(q.amountCents, true);
          const paidOn = date(q.paidOn);
          if (paidOn > today) invalid();
          if (amount > row!.dueCents - row!.paidCents) fail("PAYMENT_EXCEEDS_BALANCE");
          entry = {
            kind: "payment",
            amountCents: amount,
            paidOn,
            authorUid: uid,
            observation: text(q.observation, 500, true),
            createdAt: stamp,
          };
        } else {
          const paymentId = id(q.paymentId),
            original = entries.docs.find((d) => d.id === paymentId)?.data();
          if (
            !original ||
            original.kind !== "payment" ||
            entries.docs.some((d) => d.get("reversesPaymentId") === paymentId)
          )
            fail("SCHEDULE_CONFLICT");
          amount = -original!.amountCents;
          entry = {
            kind: "reversal",
            amountCents: amount,
            paidOn: today,
            authorUid: uid,
            observation: text(q.reason, 500),
            createdAt: stamp,
            reversesPaymentId: paymentId,
          };
        }
        tx.create(ref.collection("entries").doc(entryId), entry);
        tx.update(ref, { paidCents: row!.paidCents + amount, revision: rev });
        return finish(invoiceId, rev, { entryId });
      }
      if (action === "repriceCabinets") {
        const { planId, p } = await readPlan();
        text(q.reason, 500);
        if (
          !Array.isArray(q.tenantIds) ||
          !q.tenantIds.length ||
          q.tenantIds.length > 50 ||
          new Set(q.tenantIds).size !== q.tenantIds.length
        )
          invalid();
        const ids = q.tenantIds.map(id).sort(),
          expected = fields(q.expectedRevisions, ids);
        if (Object.keys(expected).length !== ids.length) invalid();
        const updates = [];
        for (const tenantId of ids) {
          const a = await agreement(tenantId);
          if (a.t.status === "cancelled" || !a.a.activatedAt || a.a.revision !== expected[tenantId])
            fail("REVISION_CONFLICT", "aborted");
          const current = effectiveTerms(a.a.terms, currentMonth);
          if (
            current?.planId !== planId ||
            a.a.terms.some((term: Data) => term.effectiveCompetence > currentMonth)
          )
            fail("SCHEDULE_CONFLICT");
          const first = addMonths(civilDate(Date.parse(a.a.activatedAt)).slice(0, 7), 1);
          let next = currentMonth < first ? first : currentMonth;
          // Due dates begin at midnight local: any change on that date misses that due instant.
          if (dueOn(next, a.a.dueDay) <= today) next = addMonths(next, 1);
          const effectiveCompetence = addMonths(next, 1);
          const terms = appendTerms(a.a, {
            ...current,
            effectiveCompetence,
            monthlyAmountCents: p.monthlyAmountCents,
            priceRevision: p.revision,
            priceChangeReason: q.reason.trim(),
            priceChangedAt: new Date(at).toISOString(),
          });
          const emitted = await tx.get(
            db
              .collection("mandatoBillingCharges")
              .where("tenantId", "==", tenantId)
              .where("competence", ">=", effectiveCompetence)
              .limit(1),
          );
          if (!emitted.empty) fail("SCHEDULE_CONFLICT");
          updates.push({ ...a, terms, effectiveCompetence });
        }
        for (const u of updates) tx.update(u.ref, { terms: u.terms, revision: u.a.revision + 1 });
        return finish(planId, p.revision, {
          items: updates.map((u) => ({
            tenantId: u.tenantId,
            revision: u.a.revision + 1,
            effectiveCompetence: u.effectiveCompetence,
          })),
        });
      }
      const { tenantId, ref, tenantRef, a, t } = await agreement();
      if (action === "detachUmbrellaMember") {
        const next = await detachUmbrellaMemberAsPlatform(db, tx, tenantId, uid!, q.expectedLinkRevision, q.reason, at);
        return finish(tenantId, next);
      }
      if (action === "getDeployment") {
        const link = (await tx.get(db.doc(`mandatoUmbrellaMemberships/${tenantId}`))).data();
        return {
          version: 1,
          tenantId,
          revision: a.revision,
          status: t.status,
          identity: { ...t.parliamentarian, cpf: readParliamentarianCpf(options.recipientKey!, tenantId, a.parliamentarianCpfEncrypted), email: readParliamentarianEmail(options.recipientKey!, tenantId, a.parliamentarianEmailEncrypted) },
          baseYear: a.baseYear,
          sourceMode: a.sourceMode,
          dueDay: a.dueDay,
          terms: a.terms,
          earlyAccess: a.earlyAccess ?? null,
          capabilities: ["advancePlanAccess"],
          activatedAt: a.activatedAt,
          administratorUid: a.administratorUid,
          ...(link ? { umbrella: { headTenantId: link.headTenantId, status: link.status, revision: link.revision, newDeployment: link.newDeployment === true } } : {}),
          initialProfiles: a.initialProfiles,
          negotiationReason: a.negotiationReason ?? null,
          cancellationReason: a.cancellationReason ?? null,
          invitation: { ...invitationDto(a, at), recipient: readRecipient(options.recipientKey!, tenantId, a.invitation) },
          requirements: [
            { code: "official_identity", status: t.identityVerifiedAt ? "ready" : "pending" },
            { code: "configuration", status: a.baseYear && a.sourceMode ? "ready" : "pending" },
            { code: "plan", status: effectiveTerms(a.terms, currentMonth) ? "ready" : "pending" },
            {
              code: "initial_administrator_invitation",
              status:
                a.invitation.state === "accepted" ||
                (a.invitation.state === "pending" && a.invitation.expiresAt > at)
                  ? "ready"
                  : "pending",
            },
          ],
        };
      }
      if (action === "generateInvoice") {
        const competence = month(q.competence);
        if (
          !a.activatedAt ||
          competence > currentMonth ||
          competence < addMonths(civilDate(Date.parse(a.activatedAt)).slice(0, 7), 1) ||
          (t.status === "cancelled" && competence > civilDate(t.cancelledAt.toMillis()).slice(0, 7))
        )
          fail("INVOICE_NOT_ELIGIBLE");
        const invoiceId = hash([tenantId, competence]),
          invoiceRef = db.doc(`mandatoBillingCharges/${invoiceId}`),
          existing = (await tx.get(invoiceRef)).data();
        if (existing) return finish(invoiceId, existing.revision);
        const term = effectiveTerms(a.terms, competence);
        if (!term) fail("POLICY_UNAVAILABLE");
        const payerTenantId = await resolveUmbrellaInvoicePayer(db, tx, a.umbrellaPayerTerms, tenantId, competence);
        tx.create(invoiceRef, {
          tenantId,
          payerTenantId,
          competence,
          revision: 1,
          dueOn: dueOn(competence, a.dueDay),
          planId: term.planId,
          planRevision: term.planRevision,
          planName: term.planName,
          monthlyAmountCents: term.monthlyAmountCents,
          dueCents: term.monthlyAmountCents,
          paidCents: 0,
          createdAt: stamp,
        });
        return finish(invoiceId, 1);
      }
      if (action === "previewPlanChange" || action === "changePlan") {
        const { planId, p } = await readPlan(),
          competence = month(q.effectiveCompetence);
        if (competence <= currentMonth || t.status === "cancelled") fail("SCHEDULE_CONFLICT");
        const old = effectiveTerms(a.terms, competence),
          oldPermissions = old ? await readCurrentPlanPermissions(db, tx, old.planId) : new Set<string>(),
          removedPermissionIds = [...oldPermissions].filter(
            (x: string) => !p.permissionIds.includes(x),
          );
        if (old?.planId === planId) fail("SCHEDULE_CONFLICT");
        const losesUmbrella = removedPermissionIds.includes(UMBRELLA_FEATURE);
        if (action === "changePlan" && (losesUmbrella ? !["suspend", "detach"].includes(q.umbrellaLossPolicy) : q.umbrellaLossPolicy !== undefined)) invalid();
        const terms = appendTerms(a, { ...snapshot(planId, p, competence), ...(losesUmbrella && action === "changePlan" ? { umbrellaLossPolicy: q.umbrellaLossPolicy } : {}) });
        const [profiles, members, emitted] = await Promise.all([
          tx.get(db.collection(`mandatoGovernance/${tenantId}/profiles`).limit(201)),
          tx.get(db.collection("users").where("tenantId", "==", tenantId).limit(201)),
          tx.get(
            db
              .collection("mandatoBillingCharges")
              .where("tenantId", "==", tenantId)
              .where("competence", ">=", competence)
              .limit(1),
          ),
        ]);
        if (profiles.size > 200 || members.size > 200) fail("RESOURCE_LIMIT", "resource-exhausted");
        if (!emitted.empty) fail("SCHEDULE_CONFLICT");
        const affectedProfiles = profiles.docs
          .map((d) => ({
            id: d.id,
            removedPermissionIds: (d.get("permissionIds") ?? []).filter((x: string) =>
              removedPermissionIds.includes(x),
            ),
          }))
          .filter((p) => p.removedPermissionIds.length);
        const affectedUsers = members.docs
          .map((d) => ({
            uid: d.id,
            removedPermissionIds: [
              ...new Set(
                affectedProfiles
                  .filter((p) => (d.get("profileIds") ?? []).includes(p.id))
                  .flatMap((p) => p.removedPermissionIds),
              ),
            ],
          }))
          .filter((p) => p.removedPermissionIds.length);
        if (action === "previewPlanChange")
          return {
            version: 1,
            effectiveCompetence: competence,
            removedPermissionIds,
            ...(losesUmbrella ? { umbrellaLossPolicyRequired: true } : {}),
            affectedProfiles,
            affectedUsers,
          };
        const rev = revision(a);
        tx.update(ref, { terms, revision: rev });
        return finish(tenantId, rev);
      }
      if (action === "advancePlanAccess") {
        const { tenantId, ref, a, t } = await agreement();
        if (t.status !== "active" || !a.activatedAt || !Array.isArray(a.terms)) fail("TENANT_UNAVAILABLE");
        const planId = id(q.planId), competence = month(q.effectiveCompetence);
        const pending = a.terms.filter((term: Data) => term.effectiveCompetence > currentMonth)
          .sort((left: Data, right: Data) => left.effectiveCompetence.localeCompare(right.effectiveCompetence))[0];
        const current = effectiveTerms(a.terms, currentMonth);
        if (!pending || pending.effectiveCompetence !== competence || pending.planId !== planId ||
            pending.planRevision !== q.planRevision ||
            (a.earlyAccess && a.earlyAccess.effectiveCompetence > currentMonth)) fail("SCHEDULE_CONFLICT");
        if (!current || !Array.isArray(current.permissionIds) || !Array.isArray(pending.permissionIds) ||
            current.permissionIds.some((permission: unknown) => typeof permission !== "string" || !pending.permissionIds.includes(permission)) ||
            !pending.permissionIds.some((permission: unknown) => typeof permission === "string" && !current.permissionIds.includes(permission)) ||
            pending.permissionIds.some((permission: unknown) => typeof permission !== "string")) fail("SCHEDULE_CONFLICT");
        const guardRef = db.doc(`mandatoGovernance/${tenantId}`), guard = (await tx.get(guardRef)).data();
        if (!guard || guard.policyVersion !== 2 || guard.catalogVersion !== 2 || guard.state !== "ready" ||
            guard.legacyConverged !== true || !v2Revision(guard.policyRevision) ||
            !v2Revision(guard.revision) || !v2Revision(guard.policyRevision + 1) ||
            !v2Revision(guard.revision + 1)) fail("POLICY_UNAVAILABLE");
        const rev = revision(a);
        const activatedAt = new Date(at).toISOString();
        tx.update(ref, { earlyAccess: { planId, planRevision: pending.planRevision,
          effectiveCompetence: competence, activatedAt }, revision: rev });
        tx.update(guardRef, { policyRevision: guard.policyRevision + 1, revision: guard.revision + 1 });
        return finish(tenantId, rev, { accessActivatedAt: activatedAt, billingEffectiveCompetence: competence });
      }
      const rev = revision(a);
      if (action === "configureDeployment") {
        if (t.status !== "onboarding") fail("TENANT_UNAVAILABLE");
        const cfg = config(q);
        tx.update(ref, { ...cfg, revision: rev });
        tx.update(tenantRef, { revision: t.revision + 1, updatedAt: stamp });
        return finish(tenantId, rev);
      }
      if (action === "activateDeployment") {
        if (
          t.status !== "onboarding" ||
          !t.identityVerifiedAt ||
          !effectiveTerms(a.terms, currentMonth) ||
          !a.baseYear ||
          !a.sourceMode ||
          !(
            a.invitation.state === "accepted" ||
            (a.invitation.state === "pending" && a.invitation.expiresAt > at)
          )
        )
          fail("ONBOARDING_INCOMPLETE");
        const owner = a.administratorUid
          ? await tx.get(db.doc(`users/${id(a.administratorUid)}`))
          : null;
        if (owner && (owner.get("tenantId") !== tenantId || owner.get("active") !== true))
          fail("POLICY_UNAVAILABLE");
        tx.update(ref, { activatedAt: new Date(at).toISOString(), revision: rev });
        tx.update(tenantRef, {
          status: "active",
          revision: t.revision + 1,
          activatedAt: stamp,
          updatedAt: stamp,
          budgetBaseYear: a.baseYear,
          integrationSourceMode: a.sourceMode,
        });
        if (owner) tx.update(owner.ref, { onboardingOnly: false });
        return finish(tenantId, rev);
      }
      if (action === "reissueAdministratorInvitation") {
        if (t.status === "cancelled" || a.administratorUid || a.invitation.state === "accepted")
          fail("INVITATION_UNAVAILABLE");
        const recipientHash = recipient(options.recipientKey!, email(q.recipient)),
          token = randomBytes(32).toString("base64url"),
          tokenHash = hash(token),
          expiresAt = at + 7 * 86400000;
        if (options.umbrellaReissue && a.umbrellaDeployment !== true) fail("ACTION_FORBIDDEN", "permission-denied");
        const reissueUmbrella = a.umbrellaDeployment === true ? await prepareUmbrellaReissue(db, tx, uid!, tenantId, a.invitation.tokenHash, options.umbrellaReissue?.expectedLinkRevision, tokenHash, expiresAt, at) : null;
        if (invitedAccount && a.invitation.recipientHash !== recipientHash)
          fail("INVITED_ACCOUNT_EXISTS", "already-exists");
        tx.update(ref, {
          revision: rev,
          invitation: {
            revision: a.invitation.revision + 1,
            state: "pending",
            recipientHash,
            recipientEncrypted: protectRecipient(options.recipientKey!, tenantId, email(q.recipient)),
            tokenHash,
            expiresAt,
          },
        });
        tx.create(db.doc(`mandatoDeploymentTokens/${tokenHash}`), {
          tenantId,
          revision: a.invitation.revision + 1,
        });
        if (reissueUmbrella) reissueUmbrella();
        return finish(
          tenantId,
          rev,
          {
            invitationRevision: a.invitation.revision + 1,
            expiresAt: new Date(expiresAt).toISOString(),
          },
          token,
        );
      }
      if (action === "cancelDeployment") {
        if (t.status === "cancelled") fail("TENANT_UNAVAILABLE");
        const reason = text(q.reason, 500);
        tx.update(ref, {
          revision: rev,
          cancellationReason: reason,
          invitation: {
            ...a.invitation,
            state: a.invitation.state === "pending" ? "revoked" : a.invitation.state,
          },
        });
        tx.update(tenantRef, {
          status: "cancelled",
          revision: t.revision + 1,
          cancelledAt: stamp,
          cancelledByUid: uid,
          updatedAt: stamp,
        });
        return finish(tenantId, rev);
      }
      invalid();
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
function deploymentReady(a: Data, t: Data, guard: Data | undefined, at: number): boolean {
  return t.status === "onboarding" && t.systemMode === "mandate" && t.platformBillingVersion === 1 &&
    !!t.identityVerifiedAt && Number.isInteger(a.baseYear) && a.baseYear >= 2000 && a.baseYear <= 2100 &&
    ["public", "authenticated", "both"].includes(a.sourceMode) && Number.isInteger(a.dueDay) && a.dueDay >= 1 && a.dueDay <= 31 &&
    !!effectiveTerms(a.terms, civilDate(at).slice(0, 7)) && guard?.policyVersion === 2 &&
    guard.catalogVersion === 2 && guard.state === "ready" && guard.legacyConverged === true;
}
function activatedTenantFields(a: Data, at: number) {
  return { status: "active", activatedAt: Timestamp.fromMillis(at), budgetBaseYear: a.baseYear, integrationSourceMode: a.sourceMode };
}
/** Explicit, authenticated mutation for an already accepted administrator; C01 remains read-only. */
async function resumeAcceptedDeployment(db: Firestore, actor: { uid: string; email?: string; emailVerified?: boolean } | undefined, input: Data, options: BillingOptions) {
  fields(input, ["version", "action", "operationId"]);
  if (input.version !== 1 || typeof input.operationId !== "string" || !uuid.test(input.operationId)) invalid();
  if (!actor || !isCursorDocumentId(actor.uid)) fail("AUTH_REQUIRED", "unauthenticated");
  if (!actor.email) fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
  const uid = actor.uid, operationId = input.operationId.toLowerCase(), at = (options.now ?? Date.now)();
  try {
    return await db.runTransaction(async tx => {
      const userRef = db.doc(`users/${uid}`), bindingRef = db.doc(`mandatoActivation/v1/bindings/${uid}`),
        opRef = db.doc(`mandatoBillingOperations/${uid}/operations/${operationId}`);
      const [userDoc, bindingDoc, operation] = await tx.getAll(userRef, bindingRef, opRef);
      const user = userDoc.data(), binding = bindingDoc.data();
      if (!user || user.active !== true || user.role !== "admin" || user.policyVersion !== 2 ||
          !isCursorDocumentId(user.tenantId) || user.governanceTenantId !== user.tenantId ||
          !Array.isArray(user.profileIds) || !user.profileIds.includes("gestor_gabinete") || binding?.tenantId !== user.tenantId)
        fail("ACTION_FORBIDDEN", "permission-denied");
      const tenantId = user.tenantId, agreementRef = db.doc(`mandatoBillingAgreements/${tenantId}`), tenantRef = db.doc(`tenants/${tenantId}`);
      const [agreement, tenant, governance] = await tx.getAll(agreementRef, tenantRef, db.doc(`mandatoGovernance/${tenantId}`));
      const a = agreement.data(), t = tenant.data(), guard = governance.data();
      if (!a || !t || a.administratorUid !== uid || a.invitation?.state !== "accepted" || t.ownerUserId !== uid)
        fail("ACTION_FORBIDDEN", "permission-denied");
      if (a.invitation.recipientHash !== recipient(options.recipientKey!, email(actor.email)))
        fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
      if (!["onboarding", "active"].includes(t.status) || t.platformBillingVersion !== 1 || t.systemMode !== "mandate")
        fail("TENANT_UNAVAILABLE");
      if (guard?.state !== "ready" || guard.policyVersion !== 2 || guard.catalogVersion !== 2 ||
          guard.legacyConverged !== true || !Number.isSafeInteger(guard.managerCount) || guard.managerCount < 1) fail("POLICY_UNAVAILABLE");
      const requestHash = hash(["resume", tenantId]);
      if (operation.exists) {
        if (operation.get("requestHash") !== requestHash) fail("IDEMPOTENCY_CONFLICT", "aborted");
        return operation.get("result");
      }
      if (t.status === "onboarding" && !deploymentReady(a, t, guard, at)) fail("ONBOARDING_INCOMPLETE");
      if (!v2Revision(a.revision) || !v2Revision(a.revision + 1)) fail("POLICY_UNAVAILABLE");
      const rev = t.status === "onboarding" ? a.revision + 1 : a.revision, stamp = Timestamp.fromMillis(at);
      if (t.status === "onboarding") {
        tx.update(agreementRef, { activatedAt: new Date(at).toISOString(), revision: rev });
        tx.update(tenantRef, { ...activatedTenantFields(a, at), revision: t.revision + 1, updatedAt: stamp });
        tx.update(userRef, { onboardingOnly: false });
        tx.update(bindingRef, { status: "active" });
      }
      const result = { version: 1, operationId, status: "completed", resourceId: tenantId, revision: rev, tenantStatus: "active" };
      tx.create(opRef, { requestHash, result, createdAt: stamp });
      tx.create(db.doc(`mandatoBillingAudit/${hash([uid, operationId])}`), { action: "resumeAdministratorActivation", resourceId: tenantId, revision: rev, actorHash: hash(uid), at: stamp });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
/** Identity comes from Auth transport; invitation possession and recipient HMAC remain required. */
export async function handleMandatoDeploymentActivation(
  db: Firestore,
  actor: { uid: string; email?: string; emailVerified?: boolean } | undefined,
  input: unknown,
  options: BillingOptions = {},
) {
  if (!options.enabled || !options.recipientKey || options.recipientKey.byteLength < 32)
    fail("POLICY_UNAVAILABLE");
  const q = fields(input, ["version", "action", "token", "operationId", "recipient"]);
  if (q.action === "resume") {
    if (!actor) fail("AUTH_REQUIRED", "unauthenticated");
    if (!actor?.email) fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
    if (!options.isProjectAdminEmail) fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    try {
      if (await options.isProjectAdminEmail(email(actor.email))) fail("PLATFORM_IDENTITY_FORBIDDEN", "permission-denied");
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    }
    return resumeAcceptedDeployment(db, actor, q, options);
  }
  if (
    q.version !== 1 ||
    !["inspect", "accept"].includes(q.action) ||
    typeof q.token !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(q.token)
  )
    invalid();
  if (q.action === "inspect" && q.operationId !== undefined) invalid();
  if (q.action === "accept" && (!actor || !isCursorDocumentId(actor.uid)))
    fail("AUTH_REQUIRED", "unauthenticated");
  if (q.action === "accept" && (typeof q.operationId !== "string" || !uuid.test(q.operationId)))
    invalid();
  if (q.action === "accept" && q.recipient !== undefined) invalid();
  if (q.action === "accept") {
    if (!actor?.email) fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
    if (!options.isProjectAdminEmail) fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    try {
      if (await options.isProjectAdminEmail(email(actor.email)))
        fail("PLATFORM_IDENTITY_FORBIDDEN", "permission-denied");
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      fail("DEPENDENCY_UNAVAILABLE", "unavailable");
    }
  }
  const suppliedRecipient = q.recipient === undefined ? null : email(q.recipient);
  const at = (options.now ?? Date.now)(),
    tokenHash = hash(q.token);
  try {
    return await db.runTransaction(async (tx) => {
      const index = (await tx.get(db.doc(`mandatoDeploymentTokens/${tokenHash}`))).data();
      const ref =
        index && isCursorDocumentId(index.tenantId)
          ? db.doc(`mandatoBillingAgreements/${index.tenantId}`)
          : null;
      const a = ref ? (await tx.get(ref)).data() : null;
      const tenantRef = a ? db.doc(`tenants/${index!.tenantId}`) : null,
        t = tenantRef ? (await tx.get(tenantRef)).data() : null;
      const valid =
        a &&
        t &&
        t.status !== "cancelled" &&
        a.invitation.tokenHash === tokenHash &&
        a.invitation.revision === index!.revision &&
        a.invitation.state === "pending" &&
        a.invitation.expiresAt > at &&
        !a.administratorUid &&
        (a.umbrellaDeployment === true) === (options.umbrellaInvitation === true) &&
        (suppliedRecipient === null || a.invitation.recipientHash === recipient(options.recipientKey!, suppliedRecipient));
      let umbrella: Awaited<ReturnType<typeof readNewUmbrellaInvitation>> | undefined;
      if (valid && a!.umbrellaDeployment === true) {
        try { umbrella = await readNewUmbrellaInvitation(db, tx, index!.tenantId, tokenHash, at); }
        catch (error) {
          if (q.action === "inspect" && error instanceof HttpsError && ["permission-denied", "failed-precondition"].includes(error.code)) return { version: 1, state: "unavailable" };
          throw error;
        }
      }
      if (q.action === "inspect") {
        if (!valid) return { version: 1, state: "unavailable" };
        const term = umbrella ? effectiveTerms(a!.terms, civilDate(at).slice(0, 7)) : null;
        return {
          version: 1,
          state: "available",
          recipient: readRecipient(options.recipientKey!, index!.tenantId, a!.invitation) ?? suppliedRecipient,
          ...(umbrella ? {
            headName: umbrella.headName,
            memberName: t!.clientName,
            payer: umbrella.row.payer,
            expiresAt: new Date(a!.invitation.expiresAt).toISOString(),
            planName: term?.planName ?? null,
            monthlyAmountCents: term?.monthlyAmountCents ?? null,
          } : {}),
        };
      }
      if (
        !actor!.email ||
        !a ||
        a.invitation.recipientHash !== recipient(options.recipientKey!, email(actor!.email))
      )
        fail("INVITATION_IDENTITY_MISMATCH", "permission-denied");
      const operationId = q.operationId.toLowerCase(),
        op = db.doc(`mandatoBillingOperations/${actor!.uid}/operations/${operationId}`),
        saved = (await tx.get(op)).data(),
        requestHash = hash(["accept", tokenHash]);
      if (saved) {
        if (saved.requestHash !== requestHash) fail("IDEMPOTENCY_CONFLICT", "aborted");
        return saved.result;
      }
      if (!valid) fail("INVITATION_UNAVAILABLE");
      const userRef = db.doc(`users/${actor!.uid}`),
        bindingRef = db.doc(`mandatoActivation/v1/bindings/${actor!.uid}`),
        [user, binding, guard] = await tx.getAll(
          userRef,
          bindingRef,
          db.doc(`mandatoGovernance/${index!.tenantId}`),
        );
      let previousTenantId: string | null = null;
      let previousGuard: FirebaseFirestore.DocumentSnapshot | null = null;
      const previousUser = user.data(), previousBinding = binding.data();
      if (user.exists || binding.exists) {
        if (!previousUser || !previousBinding || previousUser.active !== true || previousUser.role !== "admin" ||
            previousUser.platformRole != null || previousUser.policyVersion !== 2 ||
            !isCursorDocumentId(previousUser.tenantId) || previousUser.tenantId === index!.tenantId ||
            previousUser.governanceTenantId !== previousUser.tenantId || previousBinding.tenantId !== previousUser.tenantId ||
            !Array.isArray(previousUser.profileIds) || !previousUser.profileIds.includes("gestor_gabinete") ||
            !v2Revision(previousUser.revision) || !v2Revision(previousUser.revision + 1)) fail("IDENTITY_ALREADY_BOUND");
        previousTenantId = previousUser.tenantId;
        const [oldTenant, oldAgreement, oldGuard] = await tx.getAll(
          db.doc(`tenants/${previousTenantId}`), db.doc(`mandatoBillingAgreements/${previousTenantId}`),
          db.doc(`mandatoGovernance/${previousTenantId}`),
        );
        if (oldTenant.get("status") !== "cancelled" || oldTenant.get("systemMode") !== "mandate" ||
            oldTenant.get("platformBillingVersion") !== 1 || oldTenant.get("ownerUserId") !== actor!.uid ||
            oldAgreement.get("administratorUid") !== actor!.uid || oldAgreement.get("invitation.state") !== "accepted" ||
            oldGuard.get("policyVersion") !== 2 || oldGuard.get("catalogVersion") !== 2 || oldGuard.get("legacyConverged") !== true || oldGuard.get("state") !== "ready" ||
            !Number.isSafeInteger(oldGuard.get("managerCount")) || oldGuard.get("managerCount") < 1 ||
            !v2Revision(oldGuard.get("policyRevision") + 1)) fail("IDENTITY_ALREADY_BOUND");
        previousGuard = oldGuard;
      }
      if (guard.get("managerCount") !== 0 || guard.get("policyVersion") !== 2)
        fail("POLICY_UNAVAILABLE");
      const stamp = Timestamp.fromMillis(at),
        tenantId = index!.tenantId,
        revision = a!.revision + 1;
      const autoActivate = deploymentReady(a!, t!, guard.data(), at);
      const tenantStatus = autoActivate ? "active" : t!.status;
      if (umbrella && tenantStatus !== "active") fail("ONBOARDING_INCOMPLETE");
      if (previousTenantId && previousGuard && previousUser) {
        tx.create(db.doc(`mandatoBillingAgreements/${previousTenantId}/formerAdministrators/${hash(actor!.uid)}`), {
          uid: actor!.uid, tenantId: previousTenantId, nextTenantId: tenantId,
          profileIds: previousUser.profileIds, role: previousUser.role, revision: previousUser.revision,
          endedAt: stamp, reason: "cancelled_tenant_reassignment",
        });
        tx.update(previousGuard.ref, { managerCount: previousGuard.get("managerCount") - 1, policyRevision: previousGuard.get("policyRevision") + 1 });
      }
      tx.set(userRef, {
        tenantId,
        governanceTenantId: tenantId,
        active: true,
        role: "admin",
        accessScope: "full",
        platformRole: null,
        policyVersion: 2,
        revision: previousUser ? previousUser.revision + 1 : 1,
        profileIds: ["gestor_gabinete", ...a!.initialProfiles.map((p: Data) => p.id)].sort(),
        name: "Administrador do gabinete",
        onboardingOnly: tenantStatus !== "active",
        createdAt: stamp,
      });
      tx.set(bindingRef, { tenantId, status: tenantStatus, createdAt: stamp });
      tx.update(ref!, {
        administratorUid: actor!.uid,
        revision,
        ...(umbrella ? { umbrellaPayerTerms: scheduleUmbrellaPayer(a!.umbrellaPayerTerms, umbrella.row.payer === "head" ? umbrella.row.headTenantId : tenantId, at).terms } : {}),
        ...(autoActivate ? { activatedAt: new Date(at).toISOString() } : {}),
        invitation: { ...a!.invitation, state: "accepted" },
      });
      tx.update(tenantRef!, {
        ownerUserId: actor!.uid,
        ...(autoActivate ? activatedTenantFields(a!, at) : {}),
        revision: t!.revision + 1,
        updatedAt: stamp,
      });
      tx.update(guard.ref, { managerCount: 1, policyRevision: guard.get("policyRevision") + 1 });
      if (umbrella) {
        tx.update(umbrella.ref, { status: "active", revision: umbrella.row.revision + 1, acceptedAt: at, acceptedBy: actor!.uid, recipientUid: actor!.uid });
        tx.create(umbrella.ref.collection("audit").doc(operationId), { action: "acceptInvitation", actorUid: actor!.uid, headTenantId: umbrella.row.headTenantId, memberTenantId: tenantId, at });
      }
      const result = {
        version: 1,
        operationId,
        status: "completed",
        resourceId: tenantId,
        revision,
        tenantStatus,
      };
      tx.create(op, { requestHash, result, createdAt: stamp });
      tx.create(db.doc(`mandatoBillingAudit/${hash([actor!.uid, operationId])}`), {
        action: "acceptAdministratorInvitation",
        ...(previousTenantId ? { previousTenantId } : {}),
        resourceId: tenantId,
        revision,
        actorHash: hash(actor!.uid),
        at: stamp,
      });
      return result;
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    fail("DEPENDENCY_UNAVAILABLE", "unavailable");
  }
}
