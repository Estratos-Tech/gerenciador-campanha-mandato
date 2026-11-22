export const localFnsBase='http://127.0.0.1:5174/local-fns-validation/v1';
export function localFnsValidationEnabled({development,hostname,projectId,useFunctionsEmulator=false}){
 return !useFunctionsEmulator&&development===true&&['localhost','127.0.0.1','::1','[::1]'].includes(hostname)&&projectId==='campanha-ulissis-lima-hml';
}
export async function localFnsHealth(request=fetch){
 const response=await request(`${localFnsBase}/health`,{cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw new Error('O serviço de consulta FNS local está indisponível.');
 const health=await response.json();
 if(health.projectId!=='campanha-ulissis-lima-hml'||health.service!=='local-fns-validation'||health.readOnly!==true)throw new Error('O serviço local não corresponde à validação FNS de homologação.');
 return health;
}
export async function queryLocalFns({tenantId,amendment,beneficiary,token,signal},request=fetch){
 const response=await request(`${localFnsBase}/proposals`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({tenantId,amendment,beneficiary}),cache:'no-store',signal});
 const data=await response.json();
 if(!response.ok)throw new Error(data.error||'Não foi possível concluir a consulta local FNS.');
 return data;
}
