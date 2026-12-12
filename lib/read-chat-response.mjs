const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const strings=(v,max,length)=>Array.isArray(v)&&v.length<=max&&v.every(s=>typeof s==='string'&&s.length<=length);
const metrics=v=>v===undefined||object(v)&&Object.keys(v).every(k=>['requests','inputTokens','outputTokens','totalTokens','durationMs'].includes(k)&&Number.isSafeInteger(v[k])&&v[k]>=0&&v[k]<=1000000000)&&Number.isInteger(v.requests)&&v.requests<=2;
function result(v){return object(v)&&['ok','empty','partial','stale','unavailable'].includes(v.status)&&(v.asOf===null||typeof v.asOf==='string'&&Number.isFinite(Date.parse(v.asOf)))&&strings(v.warnings,30,2000)&&Array.isArray(v.evidence)&&v.evidence.length<=30&&v.evidence.every(e=>object(e)&&typeof e.source==='string'&&e.source.length<=300&&(e.url===undefined||typeof e.url==='string'&&e.url.length<=2000))&&JSON.stringify(v.data).length<=100000;}
export function validateReadChatResponse(value){
 try{if(object(value)&&metrics(value.metrics)&&(value.simulation===undefined||typeof value.simulation==='boolean')&&(value.provider===undefined||['gemini','openai'].includes(value.provider)&&value.simulation===false)&&value.version===1&&typeof value.answer==='string'&&value.answer.length<=8000&&typeof value.tool==='string'&&result(value.result)&&Array.isArray(value.toolResults)&&value.toolResults.length<=3&&value.toolResults.every(r=>object(r)&&typeof r.tool==='string'&&result(r.result)))return value;}catch{}
 throw Error('O servidor devolveu uma resposta de consulta inválida ou acima do limite.');
}
