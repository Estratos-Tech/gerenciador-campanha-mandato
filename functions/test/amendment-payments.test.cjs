const {test}=require('node:test');const assert=require('node:assert/strict');
const {paymentDate,paymentDates,loadPaymentDates,paidAmendments,isPaymentDocument}=require('../lib/amendment-payments');
const doc=(data,overrides={})=>({codigoDocumento:'170001000012026OB000001',fase:'Pagamento',especieTipo:'Original',data,...overrides});
test('validates dates and preserves official day regardless of timezone',()=>{
 assert.equal(paymentDate('03/11/2026'),'2026-11-03');assert.equal(paymentDate('2026-11-03T00:00:00Z'),'2026-11-03');
 for(const value of ['31/02/2026','2026-13-01','',null,'2026','2026-11-03garbage'])assert.equal(paymentDate(value),null);
 assert.equal(paymentDate('29/02/2024'),'2024-02-29');
});
test('latest payment excludes later cancellation, liquidation and consultation dates',()=>{
 const result=paymentDates([doc('03/11/2026'),doc('03/11/2026'),doc('01/11/2026',{codigoDocumento:'OTHER'}),doc('04/11/2026',{especieTipo:'Estorno / Cancelamento'}),doc('05/11/2026',{fase:'Liquidação'})]);
 assert.deepEqual(result.paymentDates,['2026-11-03','2026-11-01']);assert.equal(result.lastPaymentDate,'2026-11-03');assert.equal(result.paymentDocumentCount,2);assert.equal(result.paymentDateStatus,'complete');
 assert.equal(isPaymentDocument(doc('',{especieTipo:'ANULAÇÃO'})),false);
});
test('invalid or missing dates retain payment evidence but flag incomplete ordering',()=>{
 const result=paymentDates([doc('03/11/2026'),doc('',{codigoDocumento:'MISSING'})]);assert.equal(result.paymentDocumentCount,2);assert.equal(result.paymentDateStatus,'unavailable');assert.equal(result.lastPaymentDate,'2026-11-03');
});
test('only-payment filter and chronology operate over whole result before pagination; unknown dates last',()=>{
 const rows=Array.from({length:25},(_,i)=>({amendment:String(i).padStart(2,'0'),paid:i!==2,lastPaymentDate:i===24?'2026-11-03':i===23?'2026-11-02':null}));
 const out=paidAmendments(rows,r=>r.paid,true);assert.equal(out.length,24);assert.equal(out[0].amendment,'24');assert.equal(out[1].amendment,'23');assert.ok(!out.find(r=>r.amendment==='02'));assert.equal(rows[0].amendment,'00');
});
test('document coverage failure is explicit and cannot erase confirmed dates of another amendment',async()=>{
 const out=await loadPaymentDates(['A','B','A'],async code=>{if(code==='B')throw Error('Fonte indisponível');return [doc('03/11/2026')];});
 assert.equal(out.size,2);assert.equal(out.get('A').lastPaymentDate,'2026-11-03');assert.equal(out.get('B').lastPaymentDate,null);assert.equal(out.get('B').paymentDateStatus,'unavailable');
});
test('shared cache avoids repeated official scans and retains dated evidence on upstream failure',async()=>{
 const stored={...paymentDates([doc('03/11/2026')]),paymentDateCheckedAt:new Date().toISOString()};let calls=0;
 const cache={read:async()=>stored,write:async()=>{throw Error('not needed')}};
 assert.equal((await loadPaymentDates(['A'],async()=>{calls++;throw Error('bad JSON')},cache)).get('A').lastPaymentDate,'2026-11-03');assert.equal(calls,0);
 stored.paymentDateCheckedAt='2026-01-01T00:00:00Z';const old=(await loadPaymentDates(['A'],async()=>{calls++;throw Error('bad JSON')},cache)).get('A');assert.equal(calls,1);assert.equal(old.lastPaymentDate,'2026-11-03');assert.equal(old.paymentDateStatus,'unavailable');assert.match(old.paymentDateMessage,/bad JSON/);
});
