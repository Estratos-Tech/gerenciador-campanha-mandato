const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseWebhookEvents,validWebhookEdge,webhookEdgeChecks,webhookEventId,batchContainsWebhook}=require('../lib/bb-webhook-core');
const body={numeroRequisicaoPagamento:123,codigoIdentificadorPagamento:'90147999731030001',valorPagamento:500,codigoTextoEstado:1,dataPagamento:'2026-10-22',textoEstado:'Pago'};
const parse=v=>parseWebhookEvents(Buffer.from(JSON.stringify(v)));
test('authentication diagnostics expose only booleans and identify the rejected check',()=>{
 const key='a'.repeat(64), pin='b'.repeat(64);
 const h={'x-bb-edge-key':key,'x-bb-client-verified':'true','x-bb-client-fingerprint':Buffer.from(pin,'hex').toString('base64')};
 const checks=webhookEdgeChecks(n=>h[n]||'',key,['c'.repeat(64)]);
 assert.deepEqual(checks,{accepted:false,edgeKeyMatched:true,certificateVerified:true,fingerprintValid:true,fingerprintTrusted:false});
 assert.ok(Object.values(checks).every(x=>typeof x==='boolean'));
 assert.equal(webhookEdgeChecks(n=>h[n]||'','wrong',[pin]).edgeKeyMatched,false);
 assert.equal(webhookEdgeChecks(()=>'',key,[pin]).fingerprintValid,false);
});
test('preserves 17 digit IDs, including numeric JSON supplied by bank',()=>{
 const raw=JSON.stringify([body]).replace('"90147999731030001"','90147999731030001');
 assert.equal(parseWebhookEvents(Buffer.from(raw))[0].paymentId,body.codigoIdentificadorPagamento);
 assert.equal(parse([body])[0].amountCents,50000);
});
test('fails closed for missing certificate, wrong pin or forged edge key',()=>{
 const key='a'.repeat(64), pin='b'.repeat(64);
 const h={'x-bb-edge-key':key,'x-bb-client-verified':'true','x-bb-client-fingerprint':Buffer.from(pin,'hex').toString('base64')};
 assert.equal(validWebhookEdge(n=>h[n]||'',key,[pin]),true);
 for(const change of [{'x-bb-edge-key':'bad'},{'x-bb-client-verified':'false'},{'x-bb-client-fingerprint':''},{'x-bb-client-fingerprint':pin}]) {
  const x={...h,...change}; assert.equal(validWebhookEdge(n=>x[n]||'',key,[pin]),false);
 }
 assert.equal(validWebhookEdge(n=>h[n]||'',key,['c'.repeat(64)]),false);
});
test('rejects malformed or oversize payment batches',()=>{
 for(const value of [[],{},Array(321).fill(body),[{...body,dataPagamento:'2026-02-30'}],[{...body,valorPagamento:-1}],[{...body,codigoTextoEstado:9}]]) assert.throws(()=>parse(value));
});
test('deduplicates redelivery but isolates route and state',()=>{
 const e=parse([body])[0]; assert.equal(webhookEventId('route-a',e),webhookEventId('route-a',{...e,recipient:'Different spelling'}));
 assert.notEqual(webhookEventId('route-a',e),webhookEventId('route-b',e));
 assert.notEqual(webhookEventId('route-a',e),webhookEventId('route-a',{...e,state:2}));
});
test('requires exact tenant, production, request and bank payment ID',()=>{
 const e=parse([body])[0], b={tenantId:'tenant-a',environment:'production',requestNumber:123,bankResponse:{listaTransferencias:[{identificadorPagamento:e.paymentId}]}};
 assert.equal(batchContainsWebhook(b,'tenant-a',e),true);
 for(const changed of [{tenantId:'tenant-b'},{environment:'sandbox'},{requestNumber:124},{bankResponse:{listaTransferencias:[]}}])assert.equal(batchContainsWebhook({...b,...changed},'tenant-a',e),false);
});
