import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,unlink,rmdir} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {createProtectedGeminiCredentials} from '../scripts/local-preview/protected-gemini-credentials.mjs';
test('credencial local fica cifrada e status nunca devolve a chave',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'mandato-gemini-test-')),file=join(dir,'gemini.protected');
 const credentials=createProtectedGeminiCredentials({file,env:{},seal:async s=>'sealed:'+Buffer.from(s).toString('base64'),unseal:async s=>Buffer.from(s.slice(7),'base64').toString('utf8')});
 try{await credentials.configure({credentialType:'api-key',apiKey:'synthetic-private',model:'synthetic-model'});assert.doesNotMatch(await readFile(file,'utf8'),/synthetic-private/);assert.equal((await credentials.get()).apiKey,'synthetic-private');assert.doesNotMatch(JSON.stringify(await credentials.status()),/synthetic-private/);
 await assert.rejects(credentials.configure({credentialType:'oauth',apiKey:'synthetic',model:'m'}));await assert.rejects(credentials.get());
 }finally{await unlink(file).catch(()=>{});await rmdir(dir);}
});
test('ambiente incompleto não recupera silenciosamente uma chave antiga',async()=>{
 const credentials=createProtectedGeminiCredentials({env:{MANDATO_GEMINI_LOCAL_KEY:'',MANDATO_GEMINI_LOCAL_MODEL:'m'},file:join(tmpdir(),'absent-gemini-fixture.protected'),unseal:async()=>{throw Error('não deve ler arquivo');}});
 await assert.rejects(credentials.get());assert.equal((await credentials.status()).configured,false);
});
