import {createHash} from 'node:crypto';
import {chatFailure,type ChatActor,type ChatCaller} from './chat-engine';
import {linkedModules} from './whatsapp-assistant-core';
type Data=Record<string,any>;
export type ResolvedChatActor=ChatActor&{profile:Data;tenant:Data};
const contexts=new WeakSet<object>();
export function assertChatActor(actor:ChatActor):asserts actor is ResolvedChatActor{if(!contexts.has(actor))throw chatFailure('permission-denied','Contexto de leitura não autorizado.');}
export interface ChatIdentityReader {
 user(uid:string):Promise<Data|undefined>;tenant(id:string):Promise<Data|undefined>;governance(id:string):Promise<Data|undefined>;
 contact(id:string):Promise<Data|undefined>;userEnabled(uid:string):Promise<boolean>;
 operational?(uid:string):Promise<{permissions:string[];revision:string}>;
}
export function createChatAuthorization(reader:ChatIdentityReader){
 return async(caller:ChatCaller):Promise<ResolvedChatActor>=>{
  const denied=()=>chatFailure('permission-denied','Login ou gabinete não autorizado para esta consulta.');
  if(!/^[-\w]{1,128}$/.test(caller.uid||'')||!['site','whatsapp'].includes(caller.channel))throw denied();
  const profile=await reader.user(caller.uid);
  if(!profile||profile.active!==true||profile.onboardingOnly===true||!/^[-\w]{1,100}$/.test(profile.tenantId||'')||!await reader.userEnabled(caller.uid))throw denied();
  const tenantId=profile.tenantId as string,tenant=await reader.tenant(tenantId);
  if(!tenant||tenant.status!=='active')throw denied();
  let contact:Data|undefined;
  if(caller.channel==='whatsapp'){
   if(!caller.contactId||!/^[-\w]{1,128}$/.test(caller.contactId))throw denied();
   contact=await reader.contact(caller.contactId);
   if(!contact||!contact.enabled||!contact.consent||contact.userId!==caller.uid||contact.tenantId!==tenantId)throw denied();
  }
  const guard=await reader.governance(tenantId);let modules:readonly string[],revision='legacy';
  if(profile.policyVersion===2||guard?.policyVersion===2){
   if(profile.policyVersion!==2||guard?.policyVersion!==2||!reader.operational)throw denied();
   const context=await reader.operational(caller.uid);revision=context.revision;
   // Only canonical adapters whose underlying records are compatible are exposed.
   // New C02 module grants do not authorize access to unrelated legacy collections.
   modules=context.permissions.includes('orcamento.emendas.read')?['emendas']:[];
  }else{
   if((profile.policyVersion!==undefined&&profile.policyVersion!==1)||(guard?.policyVersion!==undefined&&guard.policyVersion!==1)||guard?.state==='migrating'||profile.platformRole==='platform_admin')throw denied();
   modules=linkedModules({userId:caller.uid,tenantId},profile,tenant.systemMode);
  }
  if(!modules.length)throw denied();
  // Legacy public readers may archive proposals or cache documents between requests.
  // Use the separate ephemeral research/tracking and identity-bound budget tools.
  const recordModules=profile.policyVersion===2?[]:modules.filter(m=>!['pesquisa','propostas','comunicacao','emendas'].includes(m)&&(tenant.systemMode!=='mandate'||m!=='mapa'));
  const scope=createHash('sha256').update(JSON.stringify([tenantId,profile.role,profile.accessScope,profile.leaderId,profile.policyVersion,profile.governanceTenantId,profile.revision,revision,tenant.status,tenant.systemMode,tenant.parliamentarian,tenant.tseCandidateNumber,modules,recordModules,contact?.version])).digest('hex');
  const actor={uid:caller.uid,tenantId,scope,modules,recordModules,profile,tenant};contexts.add(actor);return actor;
 };
}
