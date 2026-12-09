const {test}=require('node:test'),assert=require('node:assert/strict');
const {officialJson}=require('../lib/legislative-research');
const {captureSourcePayloads}=require('../lib/amendments-core');
test('HTTP legislativo conserva bytes UTF-8 e BOM da evidência antes de interpretar o JSON',async()=>{
 const raw='\uFEFF{ "dados": [], "texto": "Evidência sintética" }';
 const captured=await captureSourcePayloads(()=>officialJson('https://dadosabertos.camara.leg.br/api/v2/proposicoes',
  async()=>new Response(raw),async()=>{}));
 assert.equal(captured.error,undefined);assert.deepEqual(captured.result.dados,[]);
 assert.equal(captured.payloads[0].payload,raw);
 assert.equal(captured.payloads[0].payloadHash,require('node:crypto').createHash('sha256').update(raw).digest('hex'));
});
test('HTTP legislativo cancela stream acima do limite e não o persiste como evidência válida',async()=>{
 let cancelled=0;
 const result=await captureSourcePayloads(()=>officialJson('https://dadosabertos.camara.leg.br/api/v2/proposicoes',async()=>{
  const body=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(1024*1024));},cancel(){cancelled++;}});
  return new Response(body);
 },async()=>{}));
 assert.match(result.error.message,/limite de leitura/);assert.ok(cancelled>0);assert.deepEqual(result.payloads,[]);
});
