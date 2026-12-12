const fail=(code,message)=>Object.assign(Error(message),{code});
function decode(v){
 if(!v||typeof v!=='object')return null;
 if('stringValue'in v)return v.stringValue;if('booleanValue'in v)return v.booleanValue;if('nullValue'in v)return null;
 if('timestampValue'in v)return v.timestampValue;
 if('integerValue'in v||'doubleValue'in v){const n=Number(v.integerValue??v.doubleValue);if(!Number.isFinite(n))throw fail('unavailable','Valor inválido no documento.');return n;}
 if(v.arrayValue)return (v.arrayValue.values||[]).map(decode);if(v.mapValue)return fields(v.mapValue.fields||{});return null;
}
const fields=v=>Object.fromEntries(Object.entries(v).map(([k,value])=>[k,decode(value)]));
function encode(value){if(value===null)return {nullValue:null};if(typeof value==='string')return {stringValue:value};if(typeof value==='boolean')return {booleanValue:value};if(typeof value==='number'&&Number.isFinite(value))return Number.isInteger(value)?{integerValue:String(value)}:{doubleValue:value};throw fail('invalid-argument','Filtro indisponível.');}
function path(value,document){if(typeof value!=='string'||value.length>2000||!value.split('/').every(p=>p.length>0&&p.length<=1500&&!['.','..'].includes(p)&&!Array.from(p).some(c=>c.codePointAt(0)<32||c.codePointAt(0)===127))||(value.split('/').length%2===0)!==document)throw fail('invalid-argument','Caminho de leitura inválido.');return value;}
/** Only GET and explicit read-only query/transaction endpoints. No Admin SDK or writes. */
export function createSiteChatStore({projectId,authorization,fetcher=fetch,signal,maxReads=200}){
 if(projectId!=='campanha-ulissis-lima-hml'||!/^Bearer [^\s]{1,16000}$/.test(authorization||''))throw fail('permission-denied','Contexto de leitura HML inválido.');
 const base=`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`,nameBase=`projects/${projectId}/databases/(default)/documents/`;let reads=0;
 async function request(suffix,body,{missing=false}={}){
  if(++reads>maxReads)throw fail('resource-exhausted','Limite de leituras desta consulta atingido.');
  let response;try{response=await fetcher(base+suffix,{method:body?'POST':'GET',headers:{Authorization:authorization,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});}catch{throw fail(signal?.aborted?'cancelled':'unavailable','Não foi possível consultar os dados autorizados.');}
  if(missing&&response.status===404){await response.body?.cancel();return null;}
  if(!response.ok){await response.body?.cancel();throw fail(response.status===401?'unauthenticated':response.status===403?'permission-denied':'unavailable',response.status===403?'A sessão não possui acesso de leitura necessário neste ambiente.':'Leitura autorizada temporariamente indisponível.');}
  const reader=response.body?.getReader();if(!reader)throw fail('unavailable','Resposta de dados vazia.');let size=0;const chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error();chunks.push(value);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
  catch{await reader.cancel().catch(()=>{});throw fail('unavailable','Resposta de dados inválida ou acima do limite.');}finally{reader.releaseLock();}
 }
 function snapshot(raw,expected){
  if(!raw)return {id:expected.split('/').at(-1),exists:false,data:()=>undefined,ref:doc(expected)};
  if(raw.name&&(!raw.name.startsWith(nameBase)||expected&&raw.name!==nameBase+expected))throw fail('unavailable','Identidade documental divergente.');
  const p=expected||raw.name.slice(nameBase.length),value=fields(raw.fields||{});
  return {id:p.split('/').at(-1),exists:true,data:()=>value,ref:doc(p)};
 }
 const encoded=p=>p.split('/').map(encodeURIComponent).join('/');
 function doc(p){path(p,true);return {path:p,id:p.split('/').at(-1),get:async()=>snapshot(await request('/'+encoded(p),undefined,{missing:true}),p),collection:id=>collection(p+'/'+id)};}
 function collection(p,filters=[],order=[],offset=0,limit,cursor){
  path(p,false);const parts=p.split('/'),parent=parts.slice(0,-1).join('/');
  const structured=()=>({from:[{collectionId:parts.at(-1)}],...(filters.length?{where:filters.length===1?filters[0]:{compositeFilter:{op:'AND',filters}}}:{}),...(order.length?{orderBy:order}:{}),...(offset?{offset}:{}),...(limit?{limit}:{}),...(cursor?{startAt:{values:[{referenceValue:nameBase+cursor}],before:false}}:{})});
  const q={path:p,doc:id=>doc(p+'/'+id),where:(field,operator,value)=>{
   const ops={'==':'EQUAL','>=':'GREATER_THAN_OR_EQUAL','<=':'LESS_THAN_OR_EQUAL'};
   if(!/^[-\w.]+$/.test(field)||!ops[operator])throw fail('invalid-argument','Filtro indisponível.');
   const v=field==='__name__'?{referenceValue:nameBase+p+'/'+value}:encode(value);
   return collection(p,[...filters,{fieldFilter:{field:{fieldPath:field},op:ops[operator],value:v}}],order,offset,limit,cursor);
  },orderBy:(field,direction='asc')=>collection(p,filters,[...order,{field:{fieldPath:field},direction:direction==='desc'?'DESCENDING':'ASCENDING'}],offset,limit,cursor),startAfter:snapshot=>collection(p,filters,order,offset,limit,path(snapshot.ref.path,true)),offset:n=>{if(!Number.isSafeInteger(n)||n<0||n>10000)throw fail('invalid-argument','Página inválida.');return collection(p,filters,order,n,limit,cursor);},limit:n=>{if(!Number.isInteger(n)||n<1||n>500)throw fail('invalid-argument','Limite inválido.');return collection(p,filters,order,offset,n,cursor);},async get(){
   const rows=await request((parent?'/'+encoded(parent):'')+':runQuery',{structuredQuery:structured()});if(!Array.isArray(rows))throw fail('unavailable','Listagem inválida.');
   const docs=rows.filter(r=>r.document).map(r=>snapshot(r.document));return {docs,size:docs.length,empty:!docs.length};
  },count:()=>({get:async()=>{
   const rows=await request((parent?'/'+encoded(parent):'')+':runAggregationQuery',{structuredAggregationQuery:{structuredQuery:structured(),aggregations:[{alias:'total',count:{}}]}});
   const count=Number(rows?.[0]?.result?.aggregateFields?.total?.integerValue);if(!Number.isSafeInteger(count)||count<0)throw fail('unavailable','Contagem indisponível.');return {data:()=>({count})};
  }})};return q;
 }
 return {projectId,doc,collection,async runTransaction(work){
  const started=await request(':beginTransaction',{options:{readOnly:{}}});if(typeof started.transaction!=='string')throw fail('unavailable','Leitura consistente indisponível.');const transaction=started.transaction;
  const getAll=async(...refs)=>{
   if(!refs.length)return [];const rows=await request(':batchGet',{documents:refs.map(r=>nameBase+path(r.path,true)),transaction});if(!Array.isArray(rows))throw fail('unavailable','Leitura consistente inválida.');
   return refs.map(r=>{const item=rows.find(v=>v.found?.name===nameBase+r.path||v.missing===nameBase+r.path);if(!item)throw fail('unavailable','Documento não confirmado na leitura.');return snapshot(item.found||null,r.path);});
  };
  try{return await work({getAll,get:async ref=>(await getAll(ref))[0]});}finally{await request(':rollback',{transaction}).catch(()=>{});}
 }};
}
