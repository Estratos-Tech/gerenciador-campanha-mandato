import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
export const modules = ['financeiro','pagamentos','emendas','agenda','apoiadores','lideres','grupos','estrategias','instagram','reembolsos','resultados','mapa','rede','pesquisa','configuracoes','propostas','comunicacao'] as const;
export type Module = typeof modules[number];
export type Contact = {tenantId:string;userId?:string;name:string;phone:string;enabled:boolean;modules:Module[];paymentAlerts:boolean;paymentAlertsAt?:number|null;communicationAlerts?:boolean;newsAlerts?:boolean;communicationAlertsAt?:number|null;newsAlertsAt?:number|null;consent:boolean;version:string;enabledAt:number};
// A telephone is an authentication route for an existing login, never a second
// authority for permissions. Legacy contacts must be explicitly linked again.
export function linkedModules(contact:Contact, profile:any, systemMode?:string):Module[] {
 if(!contact.userId||!profile||profile.active!==true||profile.tenantId!==contact.tenantId)return [];
 const allowed:readonly string[]=profile.accessScope==='territory_agenda'
  ? ['agenda','mapa','apoiadores']
  : profile.role==='admin'?modules
  : profile.role==='leader'?['agenda','mapa','apoiadores','rede','grupos','resultados']:[];
 return modules.filter(m=>allowed.includes(m)&&(systemMode!=='mandate'||!['apoiadores','lideres','grupos','rede'].includes(m)));
}
// Mirror the existing agenda editor, not an independent WhatsApp grant.
export function agendaWriteAllowed(contact:Contact,profile:any,systemMode?:string){
 return systemMode==='mandate'&&linkedModules(contact,profile,systemMode).includes('agenda')&&
  (profile.role==='admin'||profile.role==='leader'&&profile.name==='Leandro de Oliveira Araújo');
}
export function phoneNumber(value:unknown) {
 const s=String(value||'').replace(/[\s()+-]/g,'');
 if(!/^[1-9]\d{9,14}$/.test(s))throw Error('Informe o telefone com código do país e DDD (ex.: 5561999999999).');
 return s;
}
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
// Meta can return a Brazilian WhatsApp identity without the mobile ninth digit.
// Both forms must be reserved and ambiguity must fail closed across tenants.
export function phoneAliases(phone:string){
 const aliases=[phone];
 if(/^55\d{2}9\d{8}$/.test(phone))aliases.push(phone.slice(0,4)+phone.slice(5));
 else if(/^55\d{2}[6-9]\d{7}$/.test(phone))aliases.push(phone.slice(0,4)+'9'+phone.slice(4));
 return aliases;
}
export function parseContact(v:any,tenantId:string):Omit<Contact,'version'|'enabledAt'> {
 const phone=phoneNumber(v?.phone),name=String(v?.name||'').trim(),userId=String(v?.userId||'');
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(userId))throw Error('Selecione o login vinculado a este telefone.');
 if(!name||name.length>100||!Array.isArray(v.modules)||v.modules.some((m:unknown)=>!modules.includes(m as Module)))throw Error('Confira o nome e as permissões.');
 if(v.enabled===true&&v.consent!==true)throw Error('Confirme a autorização do assessor para usar o assistente.');
 const allowed=[...new Set(v.modules)] as Module[];
 if(v.paymentAlerts===true&&!allowed.includes('emendas'))throw Error('Alertas exigem acesso a Emendas.');
 if((v.communicationAlerts===true||v.newsAlerts===true)&&!allowed.includes('comunicacao'))throw Error('Alertas exigem acesso à Comunicação.');
 return {tenantId,userId,name,phone,modules:allowed,enabled:v.enabled===true,consent:v.consent===true,paymentAlerts:v.paymentAlerts===true,communicationAlerts:v.communicationAlerts===true,newsAlerts:v.newsAlerts===true};
}
export function authorized(c:Contact|undefined,tenantId:string,module?:string) {
 return !!c&&c.tenantId===tenantId&&c.enabled===true&&c.consent===true&&(!module||c.modules.includes(module as Module));
}
export function verifySignature(body:Buffer,signature:string,secret:string) {
 if(!secret||!/^sha256=[a-f0-9]{64}$/.test(signature))return false;
 return timingSafeEqual(Buffer.from(signature.slice(7),'hex'),createHmac('sha256',secret).update(body).digest());
}
// Never copy entire Firestore documents into model context. Tokens, bank keys,
// private identifiers, attachments and hidden fields are deliberately excluded.
export function projectRecord(id:string,data:Record<string,any>,fields:readonly string[]) {
 const out:Record<string,unknown>={id};
 for(const k of fields){const v=data[k];if(typeof v==='string')out[k]=v.slice(0,1500);else if(typeof v==='number'&&Number.isFinite(v)||typeof v==='boolean'||v===null)out[k]=v;else if(v?.toDate)out[k]=v.toDate().toISOString();}
 return out;
}
export function selectedModule(output:string,allowed:readonly string[]):Module|null {
 try {const v=JSON.parse(output);return Object.keys(v).length===1&&typeof v.module==='string'&&allowed.includes(v.module)?v.module:null;}catch{return null;}
}
export function paymentAlert(row:any) {
 // Only the Portal document phase currently identifies payment explicitly.
 // Transferegov OB states and financial aggregates must not be guessed as paid.
 return row?.source==='transparencia'&&String(row.id).startsWith('doc-')&&row.payment===true&&String(row.status).toLowerCase().trim()==='pagamento';
}
