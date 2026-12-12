const {test}=require('node:test');const assert=require('node:assert/strict');
const {siteChatProvider,siteChatSecretNames,readOpenAiSiteConfig}=require('../lib/chat-provider-config');
const project='campanha-ulissis-lima-hml';
const fixture=()=>({env:{GCLOUD_PROJECT:project,MANDATO_AI_CHAT_ENABLED:'true',MANDATO_AI_CHAT_PROVIDER:'openai'},connectedProject:()=>project,secretValue:()=> 'synthetic-openai-key'});
test('site seleciona provedor explicitamente e vincula apenas o segredo necessário quando habilitado',()=>{
 assert.equal(siteChatProvider({}),'gemini');assert.equal(siteChatProvider({MANDATO_AI_CHAT_PROVIDER:'openai'}),'openai');
 assert.deepEqual(siteChatSecretNames({MANDATO_AI_CHAT_PROVIDER:'invalid'}),[]);assert.deepEqual(siteChatSecretNames(fixture().env),['OPENAI_API_KEY']);
 assert.deepEqual(siteChatSecretNames({GCLOUD_PROJECT:project,MANDATO_AI_CHAT_ENABLED:'true'}),['BB_BANK_CONFIG_KEY']);
 assert.throws(()=>siteChatProvider({MANDATO_AI_CHAT_PROVIDER:''}));assert.throws(()=>siteChatSecretNames({...fixture().env,MANDATO_AI_CHAT_PROVIDER:'unknown'}));
});
test('OpenAI do site lê somente o segredo do projeto vinculado e mantém modelo separado do Gemini',async()=>{
 const f=fixture();f.env.MANDATO_AI_CHAT_MODEL='gemini-synthetic';f.env.INTEGRATION_CREDENTIALS_SOURCE='firestore';assert.deepEqual(await readOpenAiSiteConfig(f),{apiKey:'synthetic-openai-key',model:'gpt-5.4-mini'});
 f.secretValue=()=> 'another-synthetic-key';assert.equal((await readOpenAiSiteConfig(f)).apiKey,'another-synthetic-key');
 for(const projectId of ['campanha-ulissis-lima','demo-campanha-bb']){const env={...f.env,GCLOUD_PROJECT:projectId,...(projectId.startsWith('demo-')?{FIRESTORE_EMULATOR_HOST:'127.0.0.1:8180'}:{})};assert.equal((await readOpenAiSiteConfig({...f,env,connectedProject:()=>projectId})).model,'gpt-5.4-mini');}
});
test('OpenAI do site falha fechada para projeto, modelo, chave e flags inválidos sem fallback local',async()=>{
 const changes=[f=>f.env.MANDATO_AI_CHAT_ENABLED='false',f=>f.env.MANDATO_AI_CHAT_PROVIDER='gemini',f=>f.env.GOOGLE_CLOUD_PROJECT='other-project',f=>f.connectedProject=()=> 'other-project',f=>f.env.GCLOUD_PROJECT='unknown-project',f=>f.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8180',f=>f.env.MANDATO_OPENAI_CHAT_MODEL='',f=>f.env.MANDATO_OPENAI_CHAT_MODEL='unknown',f=>{f.secretValue=()=>'';f.env.MANDATO_OPENAI_LOCAL_KEY='synthetic-local';},f=>f.secretValue=()=> 'bad\nkey',f=>f.secretValue=()=>{throw Error('PRIVATE');}];
 for(const mutate of changes){const f=fixture();mutate(f);await assert.rejects(readOpenAiSiteConfig(f),e=>e.code==='failed-precondition'&&!e.message.includes('PRIVATE')&&!e.message.includes('synthetic'));}
});
