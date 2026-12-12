const {test}=require('node:test');const assert=require('node:assert/strict');
const {createCipheriv,randomBytes}=require('node:crypto');
const {readGeminiChatConfig,geminiChatSecretNames}=require('../lib/chat-gemini-config');
const project='campanha-ulissis-lima-hml',version='7e591efe-3fb6-4f04-bfcf-b1c1bfcd90a9';
const key=randomBytes(32).toString('base64');
function fixture(){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'base64'),iv);
 cipher.setAAD(Buffer.from(`integration-credentials:${project}:GEMINI_API_KEY:${version}`));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify({value:'synthetic-gemini-key'})),cipher.final()]);
 const document={projectId:project,scope:'platform',version,enabled:true,encrypted:{iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')}};
 let reads=0;const deps={env:{GCLOUD_PROJECT:project,MANDATO_AI_CHAT_MODEL:'synthetic-model'},connectedProject:()=>project,readDocument:async path=>{reads++;assert.equal(path,'integrationCredentials/GEMINI_API_KEY');return document;},protectionKey:()=>key,secretValue:()=>{throw Error('Não usar segredo alternativo em HML');}};
 return {deps,document,reads:()=>reads};
}
test('HML usa somente cadastro protegido Gemini e revisita a configuração sem cache',async()=>{
 const f=fixture();assert.deepEqual(geminiChatSecretNames(f.deps.env),['BB_BANK_CONFIG_KEY']);
 const config=await readGeminiChatConfig(f.deps);assert.deepEqual(config,{apiKey:'synthetic-gemini-key',model:'synthetic-model'});assert.equal(f.reads(),1);
 f.document.enabled=false;await assert.rejects(readGeminiChatConfig(f.deps),{code:'failed-precondition'});assert.equal(f.reads(),2);
});
test('projeto, versão, AAD, chave e cadastro inválidos não usam fallback nem expõem conteúdo',async()=>{
 for(const mutate of [f=>f.deps.connectedProject=()=> 'outro-projeto',f=>f.document.tenantId='tenant-foreign',f=>f.document.version='bad',f=>f.document.version='7e591efe-3fb6-4f04-bfcf-b1c1bfcd90a8',f=>f.document.encrypted.tag='bad',f=>f.deps.protectionKey=()=> 'bad',f=>f.deps.readDocument=async()=>undefined,f=>f.deps.readDocument=async()=>{throw Error('PRIVATEVALUE');}]){
  const f=fixture();mutate(f);await assert.rejects(readGeminiChatConfig(f.deps),e=>['failed-precondition','unavailable'].includes(e.code)&&!e.message.includes('PRIVATEVALUE'));
 }
 const f=fixture();f.deps.env.INTEGRATION_CREDENTIALS_SOURCE='secret-manager';await assert.rejects(readGeminiChatConfig(f.deps));assert.equal(f.reads(),0);
});
test('Secret Manager fora de HML e modelo padrão de referência sem troca após erro',async()=>{
 let reads=0;const deps={env:{GCLOUD_PROJECT:'demo-campanha-bb'},connectedProject:()=> 'demo-campanha-bb',secretValue:()=> 'synthetic-key',readDocument:async()=>{reads++;throw Error('Não deve consultar banco');},protectionKey:()=>{throw Error('Não deve ler chave de proteção');}};
 assert.deepEqual(geminiChatSecretNames(deps.env),['GEMINI_API_KEY']);assert.deepEqual(await readGeminiChatConfig(deps),{apiKey:'synthetic-key',model:'gemini-4-hydrogen'});assert.equal(reads,0);
 for(const env of [{GCLOUD_PROJECT:project,GOOGLE_CLOUD_PROJECT:'other'},{GCLOUD_PROJECT:project,FIRESTORE_EMULATOR_HOST:'127.0.0.1:8180'},{GCLOUD_PROJECT:'other',INTEGRATION_CREDENTIALS_SOURCE:'firestore'}])assert.throws(()=>geminiChatSecretNames(env));
 await assert.rejects(readGeminiChatConfig({...deps,env:{GCLOUD_PROJECT:'demo-campanha-bb',MANDATO_AI_CHAT_MODEL:''}}),{code:'failed-precondition'});
});
