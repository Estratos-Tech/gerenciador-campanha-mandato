import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createProtectedOpenAiCredentials} from '../scripts/local-preview/protected-openai-credentials.mjs';
test('OpenAI tem configuração separada cifrada, sem chave no status e sem fallback Gemini',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'mandato-openai-'));try{
 const file=join(dir,'openai.protected'),credentials=createProtectedOpenAiCredentials({file,env:{MANDATO_GEMINI_LOCAL_KEY:'wrong-provider',MANDATO_GEMINI_LOCAL_MODEL:'wrong'},seal:async value=>'sealed:'+Buffer.from(value).toString('base64'),unseal:async value=>Buffer.from(value.slice(7),'base64').toString()});
 assert.equal((await credentials.status()).configured,false);await credentials.configure({credentialType:'api-key',apiKey:'synthetic-only',model:'gpt-5.4-mini'});assert.equal((await credentials.get()).apiKey,'synthetic-only');assert.doesNotMatch(JSON.stringify(await credentials.status()),/synthetic-only|wrong-provider/);assert.doesNotMatch(await readFile(file,'utf8'),/synthetic-only/);
 await assert.rejects(credentials.configure({credentialType:'api-key',apiKey:'',model:'gpt-5.4-mini'}));assert.equal((await credentials.status()).configured,false);
 }finally{await rm(dir,{recursive:true,force:true});}
});
