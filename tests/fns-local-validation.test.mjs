import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localFnsValidationEnabled,localFnsHealth,queryLocalFns} from '../lib/fns-local-validation.mjs';
test('consulta FNS local só aparece em dev loopback com Firebase homologação',()=>{
 const env={development:true,hostname:'127.0.0.1',projectId:'campanha-ulissis-lima-hml'};
 assert.equal(localFnsValidationEnabled(env),true);assert.equal(localFnsValidationEnabled({...env,development:false}),false);assert.equal(localFnsValidationEnabled({...env,hostname:'campanha-ulissis-lima-hml.web.app'}),false);assert.equal(localFnsValidationEnabled({...env,projectId:'campanha-ulissis-lima'}),false);
});
test('cliente FNS usa somente rota local distinta e preserva falhas da API',async()=>{
 let called=false;
 const response=await queryLocalFns({tenantId:'tenant-a',amendment:'202643600007',beneficiary:'12345678000190',token:'test-token'},async(url,init)=>{called=true;assert.equal(new URL(url).origin,'http://127.0.0.1:5174');assert.ok(url.endsWith('/local-fns-validation/v1/proposals'));assert.equal(init.headers.Authorization,'Bearer test-token');assert.deepEqual(JSON.parse(init.body),{tenantId:'tenant-a',amendment:'202643600007',beneficiary:'12345678000190'});return Response.json({rows:[],coverage:'partial'});});
 assert.equal(called,true);assert.equal(response.coverage,'partial');
 await assert.rejects(()=>queryLocalFns({token:'test-token'},async()=>Response.json({error:'Portal indisponível'},{status:502})),/Portal indisponível/);
 await assert.rejects(()=>localFnsHealth(async()=>Response.json({projectId:'campanha-ulissis-lima',service:'local-fns-validation',readOnly:true})),/homologação/);
});
