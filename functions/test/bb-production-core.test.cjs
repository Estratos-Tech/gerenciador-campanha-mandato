const {test}=require('node:test');
const assert=require('node:assert/strict');
const {productionPayer,productionPayload}=require('../lib/bb-production-core');
const schema=require('./fixtures/bb-pix-request-schema.json').schema;
const account={cnpj:'68608545000119',agency:'1419',account:'37529',accountDigit:'2',paymentType:'128'};
test('production enforces operational batch limit of 250',()=>{
 const payments=Array.from({length:251},(_,i)=>({keyType:'email',key:`payee${i}@example.com`,amountCents:50000}));
 assert.equal(productionPayload(123,'2026-10-22',payments.slice(0,250),productionPayer(account)).listaTransferencias.length,250);
 assert.throws(()=>productionPayload(123,'2026-10-22',payments,productionPayer(account)),/250/);
});
test('production omits optional contract without leaking sandbox contract',()=>{
 assert.ok(!schema.required.includes('numeroContrato'));
 const payload=productionPayload(123,'21102026',[{keyType:'email',key:'payee@example.com',amountCents:100}],productionPayer(account));
 assert.ok(!Object.hasOwn(payload,'numeroContrato'));
 assert.equal(payload.agenciaDebito,1419);assert.equal(payload.contaCorrenteDebito,37529);
});
test('production uses a supplied contract and rejects invalid ones',()=>{
 assert.equal(productionPayer({...account,contract:'123456'}).numeroContrato,123456);
 assert.throws(()=>productionPayer({...account,contract:'invalid'}));
});
test('production never calls transport when API release is requested',async()=>{
 const {BbSandboxClient}=require('../lib/bb-pix-core');let calls=0;
 const client=new BbSandboxClient({clientId:'fake',clientSecret:'fake',appKey:'fake',pfxBase64:'fake',passphrase:'fake'},async()=>{calls++;throw Error('transport must not run');},'production',productionPayer(account));
 await assert.rejects(client.call('/liberar-pagamentos','POST',{numeroRequisicao:123}),/exclusivamente/);
 assert.equal(calls,0);
});
test('cancellation is opt-in and rejects numeric IDs before transport',async()=>{
 const {BbSandboxClient}=require('../lib/bb-pix-core');let calls=0;
 const transport=async()=>{calls++;throw Error('must not run');};
 const config={clientId:'fake',clientSecret:'fake',appKey:'fake',pfxBase64:'fake',passphrase:'fake'};
 await assert.rejects(new BbSandboxClient(config,transport,'production',productionPayer(account)).call('/cancelar-pagamentos','POST',{listaPagamentos:[{codigoPagamento:'95930545028396041'}]}));
 await assert.rejects(new BbSandboxClient(config,transport,'production',productionPayer(account),true).call('/cancelar-pagamentos','POST',{listaPagamentos:[{codigoPagamento:95930545028396041}]}));
 assert.equal(calls,0);
});
