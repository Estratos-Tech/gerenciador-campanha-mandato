import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertEmulatorTargets,createDiagnosticFetch} from '../scripts/test-assistant-emulator.mjs';
const env={GCLOUD_PROJECT:'demo-campanha-bb',FIRESTORE_EMULATOR_HOST:'127.0.0.1:8180',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'};
test('diagnóstico recusa Firebase remoto, configuração divergente e credencial ADC',()=>{
 assert.doesNotThrow(()=>assertEmulatorTargets(env));
 for(const patch of [{GCLOUD_PROJECT:'campanha-ulissis-lima-hml'},{GOOGLE_CLOUD_PROJECT:'campanha-ulissis-lima'},{FIRESTORE_EMULATOR_HOST:'example.com:8180'},{FIREBASE_AUTH_EMULATOR_HOST:'localhost:9099'},{FIREBASE_CONFIG:'{"projectId":"campanha-ulissis-lima"}'},{GOOGLE_APPLICATION_CREDENTIALS:'private.json'}])assert.throws(()=>assertEmulatorTargets({...env,...patch}));
});
test('diagnóstico não permite Firebase remoto, escrita REST ou redirecionamento',async()=>{
 let calls=0;const transport=createDiagnosticFetch(async()=>{calls++;return Response.json({});},{realGemini:true});
 for(const [url,method] of [['https://firestore.googleapis.com/v1/projects/demo-campanha-bb','GET'],['https://identitytoolkit.googleapis.com/','POST'],['http://127.0.0.1:8180/v1/projects/demo-campanha-bb/databases/(default)/documents/events/a','PATCH'],['http://127.0.0.1.evil.test:9099/','POST'],['https://generativelanguage.googleapis.com/v1beta/interactions?key=PRIVATE','POST']])await assert.rejects(transport(url,{method}));
 assert.equal(calls,0);
 await assert.rejects(transport(new Request('http://127.0.0.1:8180/v1/projects/demo-campanha-bb/databases/(default)/documents/events/a',{method:'PATCH',body:'{}'})));assert.equal(calls,0);
 await transport('http://127.0.0.1:8180/v1/projects/demo-campanha-bb/databases/(default)/documents/events/a',{method:'GET'});assert.equal(calls,1);
});
test('Gemini real exige opção explícita, rota fixa e store false',async()=>{
 const url='https://generativelanguage.googleapis.com/v1beta/interactions';let called=0;
 const denied=createDiagnosticFetch(async()=>{called++;},{realGemini:false});await assert.rejects(denied(url,{method:'POST',body:'{"store":false}'}));
 const allowed=createDiagnosticFetch(async(_url,init)=>{called++;assert.equal(init.redirect,'error');return Response.json({});},{realGemini:true});
 await assert.rejects(allowed(url,{method:'POST',body:'{"store":true}'}));await allowed(url,{method:'POST',body:'{"store":false}'});assert.equal(called,1);
});
