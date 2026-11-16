const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {json,captureSourcePayloads}=require('../lib/amendments-core');

test('preserva resposta JSON e hash mesmo quando uma etapa posterior falha',async()=>{
  const original=global.fetch;
  global.fetch=async()=>({ok:true,json:async()=>({data:[{id:1,valor:'á'}]})});
  try{
    const captured=await captureSourcePayloads(async()=>{await json('https://api-publica.transferegov.gestao.gov.br/parcerias/proposta');throw new Error('etapa posterior');});
    assert.match(captured.error.message,/etapa posterior/);
    assert.equal(captured.payloads.length,1);
    assert.equal(captured.payloads[0].payloadHash,createHash('sha256').update(captured.payloads[0].payload).digest('hex'));
  }finally{global.fetch=original;}
});
