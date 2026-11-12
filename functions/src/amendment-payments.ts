/** Dates are evidence from payment documents, never consultation timestamps. */
export type PaymentDates = {lastPaymentDate:string|null;paymentDates:string[];paymentDocumentCount:number;paymentDateStatus:'complete'|'unavailable';paymentDateMessage?:string;paymentDateCheckedAt?:string};
export type PaymentDocument = {codigoDocumento:string;fase?:string;data?:string;especieTipo?:string};
const normalized=(v:unknown)=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function paymentDate(value:unknown):string|null {
 const s=String(value||'').trim();
 const match=/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(s),br=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
 const iso=match?`${match[1]}-${match[2]}-${match[3]}`:br?`${br[3]}-${br[2]}-${br[1]}`:'';
 if(!iso||Number(iso.slice(0,4))<1900)return null;
 const date=new Date(iso+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===iso?iso:null;
}
export function isPaymentDocument(d:{fase?:unknown;especieTipo?:unknown}):boolean {
 return normalized(d.fase)==='pagamento'&&!/(estorno|cancelamento|anulacao)/.test(normalized(d.especieTipo));
}
export function paymentDates(documents:PaymentDocument[]):PaymentDates {
 const paid=[...new Map(documents.filter(isPaymentDocument).map(d=>[JSON.stringify([d.codigoDocumento,d.data]),d])).values()];
 const dates=[...new Set(paid.map(d=>paymentDate(d.data)).filter((d):d is string=>!!d))].sort().reverse();
 const invalid=paid.some(d=>!paymentDate(d.data));
 return {lastPaymentDate:dates[0]||null,paymentDates:dates,paymentDocumentCount:paid.length,paymentDateStatus:invalid?'unavailable':'complete',...(invalid?{paymentDateMessage:'Um ou mais documentos de pagamento não têm data válida na fonte. A ordenação pode estar incompleta.'}:{})};
}
export type PaymentDateCache={read:(code:string)=>Promise<PaymentDates|undefined>;write:(code:string,value:PaymentDates)=>Promise<void>};
export async function loadPaymentDates(codes:string[],load:(code:string)=>Promise<PaymentDocument[]>,cache?:PaymentDateCache):Promise<Map<string,PaymentDates>> {
 const out=new Map<string,PaymentDates>(),unique=[...new Set(codes)];let next=0;
 await Promise.all(Array.from({length:Math.min(3,unique.length)},async()=>{while(next<unique.length){
  const code=unique[next++];let stored:PaymentDates|undefined;
  try{stored=await cache?.read(code);}catch{/* Cache failure must not prevent a live official query. */}
  const checked=stored?.paymentDateCheckedAt?Date.parse(stored.paymentDateCheckedAt):0;
  if(stored?.paymentDateStatus==='complete'&&checked<=Date.now()&&checked>Date.now()-300000){out.set(code,stored);continue;}
  try{
    const value={...paymentDates(await load(code)),paymentDateCheckedAt:new Date().toISOString()};out.set(code,value);
    if(value.paymentDateStatus==='complete')try{await cache?.write(code,value);}catch{/* Live evidence remains valid when caching is unavailable. */}
  }catch(e){
    const reason=e instanceof Error?e.message:'Documentos de pagamento indisponíveis.';
    out.set(code,stored?{...stored,paymentDateStatus:'unavailable',paymentDateMessage:`Última consulta válida: ${stored.paymentDateCheckedAt||'horário não registrado'}. A atualização falhou: ${reason}`}:{lastPaymentDate:null,paymentDates:[],paymentDocumentCount:0,paymentDateStatus:'unavailable',paymentDateMessage:reason});
  }
 }}));
 return out;
}
export function paidAmendments<T extends Partial<PaymentDates>&{amendment:string}>(rows:T[],hasPayment:(row:T)=>boolean,onlyPaid=false):T[]{
 const result=onlyPaid?rows.filter(hasPayment):[...rows];
 return result.sort((a,b)=>(b.lastPaymentDate||'').localeCompare(a.lastPaymentDate||'')||a.amendment.localeCompare(b.amendment));
}
