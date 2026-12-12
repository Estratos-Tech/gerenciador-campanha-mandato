import {createRequire} from 'node:module';import {randomUUID} from 'node:crypto';
import {assertEmulatorTargets} from '../test-assistant-emulator.mjs';
export function createAssistantAgendaFixtures({prefix,cabinet,tenantId,now=new Date()}){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).filter(p=>['year','month','day'].includes(p.type)).map(p=>[p.type,p.value]));
 const today=`${parts.year}-${parts.month}-${parts.day}`,tomorrow=new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10),title=cabinet.toUpperCase();
 return [
  ['events/'+prefix+'-'+cabinet,{tenantId,title:'REUNIÃO FICTÍCIA '+title,description:'Registro exclusivo do ambiente de teste local, no dia de início da prévia.',calendarType:'ulissis',date:today,startsAt:today+'T10:00:00-03:00'}],
  ['events/'+prefix+'-'+cabinet+'-tomorrow',{tenantId,title:'REUNIÃO FICTÍCIA DE AMANHÃ '+title,description:'Compromisso fictício de amanhã para validar consultas por data.',calendarType:'ulissis',date:tomorrow,startsAt:tomorrow+(cabinet==='alfa'?'T09:00:00-03:00':'T14:00:00-03:00')}],
 ];
}
export async function createEmulatorWorkspace(model,provider='gemini'){
 if(!['gemini','openai'].includes(provider))throw Error('Provedor local inválido.');
 assertEmulatorTargets(process.env);process.env.METADATA_SERVER_DETECTION='none';
 const require=createRequire(new URL('../../functions/package.json',import.meta.url));
 require('firebase-admin/app').initializeApp({projectId:'demo-campanha-bb'});
 const db=require('firebase-admin/firestore').getFirestore();db.settings({host:'127.0.0.1:8180',ssl:false});const auth=require('firebase-admin/auth').getAuth();
 const {askWorkspaceChat}=require('./lib/chat-runtime');const modelFactory=provider==='openai'?require('./lib/chat-openai').createOpenAiChatModel:require('./lib/chat-gemini').createGeminiChatModel;
 const prefix='assistant-preview-'+randomUUID(),ids={alfa:prefix+'-alfa',beta:prefix+'-beta'},refs=[],users=[],seedNow=new Date();
 const configRef=db.doc('assistantLocalTestConfig/'+prefix);
 const dispose=async()=>{const result=await Promise.allSettled([...refs.map(r=>r.delete()),...users.map(uid=>auth.deleteUser(uid))]);await db.terminate();if(result.some(r=>r.status==='rejected'))throw Error('Não foi possível limpar todos os registros locais.');};
 try{
  for(const [cabinet,uid] of Object.entries(ids)){
   const title=cabinet==='alfa'?'Alfa':'Beta',tenantId=prefix+'-'+cabinet+'-tenant';
   await auth.createUser({uid,email:cabinet+'-'+prefix+'@example.invalid',displayName:'Usuário fictício '+title});users.push(uid);
   const fixtures=[['tenants/'+tenantId,{name:'Gabinete fictício '+title,clientName:'Gabinete fictício '+title,status:'active',systemMode:'mandate'}],['users/'+uid,{name:'Usuário fictício '+title,tenantId,role:'admin',active:true,platformRole:'client',accessScope:'territory_agenda'}],['mandatoGovernance/'+tenantId,{policyVersion:1,state:'ready'}],...createAssistantAgendaFixtures({prefix,cabinet,tenantId,now:seedNow})];
   for(const [path,value] of fixtures){const ref=db.doc(path);refs.push(ref);await ref.set(value);}
  }
  refs.push(configRef);await configRef.set({enabled:true,provider,model,credentialSource:'protected-local',projectId:'demo-campanha-bb'});
  return {db,auth,ids,configRef,ask:askWorkspaceChat,modelFactory,dispose};
 }catch(error){await dispose();throw error;}
}
