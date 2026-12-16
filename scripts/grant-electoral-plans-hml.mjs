// One-time C10 term adjustment authorized for Fernando Máximo in HML (ADR 060).
import {createRequire} from 'node:module';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const rootRequire=createRequire(new URL('../package.json',import.meta.url));
const functionRequire=createRequire(new URL('../functions/package.json',import.meta.url));
export const PROJECT='campanha-ulissis-lima-hml';
export const TENANT='fernando-maximo-mandato';
export const ACTION='legislativo.planos-eleitorais.read';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const competence=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(new Date()).slice(0,7);

export function planGrant({tenant,agreement,guard,agreementUpdateTime,currentCompetence}){
  if(tenant?.status!=='active'||tenant?.systemMode!=='mandate'||tenant?.platformBillingVersion!==1||agreement?.tenantId!==TENANT)
    throw Error('Gabinete ou acordo incompatível.');
  if(guard?.policyVersion!==2||guard?.state!=='ready'||!guard.delegablePermissionIds?.includes(ACTION))
    throw Error('Governança não permite esta delegação.');
  if(!Number.isSafeInteger(agreement.revision)||agreement.revision<1||!Array.isArray(agreement.terms)||agreement.terms.length!==1)
    throw Error('Revisão ou calendário do acordo requer revisão.');
  const [term]=agreement.terms;
  if(term?.effectiveCompetence!==currentCompetence||!Array.isArray(term.permissionIds)||term.permissionIds.includes(ACTION)||
    new Set(term.permissionIds).size!==term.permissionIds.length||!Number.isSafeInteger(term.monthlyAmountCents)||term.monthlyAmountCents<0||
    !Number.isSafeInteger(term.planRevision)||typeof term.planId!=='string'||!term.planId)
    throw Error('Termo vigente já alterado ou incompatível.');
  const nextTerm={...term,permissionIds:[...term.permissionIds,ACTION].sort()};
  return {
    sourceHash:digest({agreementRevision:agreement.revision,agreementUpdateTime,term,guardRevision:guard.revision}),
    before:{agreementRevision:agreement.revision,agreementUpdateTime,term},
    after:{agreementRevision:agreement.revision+1,term:nextTerm},
  };
}

export async function main(args=process.argv.slice(2)){
  if(args.length!==1||!['--preview','--apply'].includes(args[0]))throw Error('Use --preview ou --apply.');
  if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST||
    [process.env.GCLOUD_PROJECT,process.env.GOOGLE_CLOUD_PROJECT].some(x=>x&&x!==PROJECT))
    throw Error('Somente HML remoto.');
  const cli=rootRequire('firebase-tools/lib/auth'),api=rootRequire('firebase-tools/lib/api');
  const account=cli.getProjectDefaultAccount(process.cwd())||cli.getGlobalDefaultAccount();
  if(!account?.tokens?.refresh_token||!account.user?.email)throw Error('Identidade administrativa indisponível.');
  const {Firestore,Timestamp}=functionRequire('@google-cloud/firestore');
  const db=new Firestore({projectId:PROJECT,preferRest:true,credentials:{client_id:api.clientId(),client_secret:api.clientSecret(),refresh_token:account.tokens.refresh_token,type:'authorized_user'}});
  const folder=new URL('../.local/grant-electoral-plans-hml/',import.meta.url),requestFile=new URL('./request.json',folder),resultFile=new URL('./result.json',folder);
  const operatorHash=digest(account.user.email);
  const agreementRef=db.doc(`mandatoBillingAgreements/${TENANT}`),governanceRef=db.doc(`mandatoGovernance/${TENANT}`);
  const read=async tx=>{
    const [t,a,g]=await Promise.all([tx.get(db.doc(`tenants/${TENANT}`)),tx.get(agreementRef),tx.get(governanceRef)]);
    if(!t.exists||!a.exists||!g.exists)throw Error('Inventário incompleto.');
    return {tenant:t.data(),agreement:a.data(),guard:g.data(),agreementUpdateTime:a.updateTime.toDate().toISOString()};
  };
  try{
    if(args[0]==='--preview'){
      if(existsSync(requestFile))throw Error('Prévia anterior existe; inspecionar antes de repetir.');
      const plan=await db.runTransaction(async tx=>planGrant({...await read(tx),currentCompetence:competence()}),{readOnly:true});
      const request={project:PROJECT,tenant:TENANT,action:ACTION,operationId:randomUUID(),operatorHash,sourceHash:plan.sourceHash,
        expectedRevision:plan.before.agreementRevision,expectedUpdateTime:plan.before.agreementUpdateTime,
        expectedCompetence:plan.before.term.effectiveCompetence,expectedPlanId:plan.before.term.planId,expectedPlanRevision:plan.before.term.planRevision};
      mkdirSync(folder,{recursive:true,mode:0o700});writeFileSync(requestFile,JSON.stringify(request,null,2)+'\n',{mode:0o600});
      console.log(JSON.stringify({...request,operatorHash:undefined,monthlyAmountCentsUnchanged:true,permissionCountBefore:plan.before.term.permissionIds.length,permissionCountAfter:plan.after.term.permissionIds.length},null,2));return;
    }
    const request=JSON.parse(readFileSync(requestFile,'utf8'));
    if(request.project!==PROJECT||request.tenant!==TENANT||request.action!==ACTION||request.operatorHash!==operatorHash||
      !/^[a-f0-9-]{36}$/.test(request.operationId)||request.expectedCompetence!==competence())throw Error('Pedido divergente ou vencido.');
    const result=await db.runTransaction(async tx=>{
      const receiptRef=governanceRef.collection('administrativeAccessChanges').doc(request.operationId);
      const receipt=await tx.get(receiptRef);
      if(receipt.exists){const saved=receipt.data();if(saved.operatorHash!==operatorHash||saved.sourceHash!==request.sourceHash||saved.action!==ACTION)throw Error('Recibo divergente.');return saved.summary;}
      const data=await read(tx),plan=planGrant({...data,currentCompetence:competence()});
      if(plan.sourceHash!==request.sourceHash||plan.before.agreementRevision!==request.expectedRevision||
        plan.before.agreementUpdateTime!==request.expectedUpdateTime||plan.before.term.planId!==request.expectedPlanId||
        plan.before.term.planRevision!==request.expectedPlanRevision)throw Error('Inventário mudou; nenhuma escrita aplicada.');
      const now=Timestamp.now(),summary={project:PROJECT,tenant:TENANT,action:ACTION,operationId:request.operationId,
        state:'applied',competence:request.expectedCompetence,agreementRevision:plan.after.agreementRevision,
        permissionCountBefore:plan.before.term.permissionIds.length,permissionCountAfter:plan.after.term.permissionIds.length};
      tx.update(agreementRef,{terms:[plan.after.term],revision:plan.after.agreementRevision,updatedAt:now});
      tx.create(receiptRef,{schemaVersion:1,action:ACTION,operatorHash,sourceHash:plan.sourceHash,
        agreementBefore:plan.before,agreementAfter:plan.after,summary,createdAt:now});
      tx.create(governanceRef.collection('v2Audit').doc(digest(['grantElectoralPlans',request.operationId])),
        {action:'administrativePlanCeilingGrant',permissionId:ACTION,operatorHash,operationId:request.operationId,
          agreementRevision:plan.after.agreementRevision,createdAt:now});
      return summary;
    });
    writeFileSync(resultFile,JSON.stringify(result,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(result,null,2));
  }finally{await db.terminate();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(e=>{console.error(e.code??e.message);process.exitCode=1;});
