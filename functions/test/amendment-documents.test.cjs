const {test}=require('node:test');
const assert=require('node:assert/strict');
const {executionDocument,executionFields,portalDocuments}=require('../lib/amendment-documents');
const {siopClassification}=require('../lib/amendments-core');
test('SIOP preserves RP and budget unit without inventing invalid classifications',()=>{
 assert.deepEqual(siopClassification('10.30101.06.181.5116.21BM.0011','9999.0.1000.4430.6'),{budgetUnit:'30101',actionCode:'21BM',rp:'RP6',expenseGroup:'4',applicationMode:'30'});
 assert.deepEqual(siopClassification('30101','6'),{budgetUnit:'',actionCode:'',rp:'',expenseGroup:'',applicationMode:''});
});
test('execution values retain negative adjustments and missing values',()=>{
 const code='257001000012026OB029378';
 const d=executionFields({documento:code,valor:'-1.234,56',nomeFavorecido:'Fundo',codigoUo:'36901',uo:'Saúde'},code,'202643600007');
 assert.equal(d.amount,-1234.56);assert.equal(d.paymentDocument,code);assert.equal(d.commitment,'');assert.equal(d.budgetUnit,'36901 — Saúde');
 assert.equal(executionFields({documento:code},code,'202643600007').amount,null);
 assert.throws(()=>executionFields({documento:'outro'},code,'202643600007'),/outro documento/);
});
test('document details require all pages and official membership, isolated by credential and author',async()=>{
 const original=global.fetch;const code='257001000012026NE460816';const calls=[];
 global.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>String(url).includes('/despesas/')?{documento:code,valor:'750.000,00'}:String(url).endsWith('pagina=1')?[{codigoDocumento:'257001000012026NE460805'}]:String(url).endsWith('pagina=2')?[{codigoDocumento:code}]:[]};};
 try{
  const c={year:2026,authorCode:'4360',portalKey:'test-1'};
  const d=await executionDocument(c,'202643600007',code);assert.equal(d.amount,750000);assert.ok(calls.some(u=>u.endsWith('pagina=3')));
  const count=calls.length;
  await assert.rejects(()=>executionDocument(c,'202643600007','257001000012026NE999999'),/não vinculado/);assert.equal(calls.length,count);
  await assert.rejects(()=>executionDocument(c,'202699990007',code),/fora/);assert.equal(calls.length,count);
  await portalDocuments({...c,portalKey:'test-2'},'202643600007');assert.ok(calls.length>count);
  await assert.rejects(()=>executionDocument(c,'202643600007','../../config'),/inválido/);
 }finally{global.fetch=original;}
});
test('repeated pages are rejected instead of reporting complete coverage',async()=>{
 const original=global.fetch;global.fetch=async()=>({ok:true,json:async()=>[{codigoDocumento:'257001000012026NE000001'}]});
 try{await assert.rejects(()=>portalDocuments({year:2026,authorCode:'4360',portalKey:'repeat-test'},'202643600001'),/repetidos/);}finally{global.fetch=original;}
});
test('overlapping relationships do not discard a complete document listing',async()=>{
 const old=global.fetch;let page=0;const a={id:1,codigoDocumento:'257001000012026NE000001',fase:'Empenho',data:'01/01/2026'};const b={id:2,codigoDocumento:'257001000012026NE000002',fase:'Empenho',data:'01/01/2026'};
 global.fetch=async()=>({ok:true,json:async()=>[ [a,{...a,id:3}], [{...a,id:4},b], [] ][page++]});
 try{const rows=await portalDocuments({year:2026,authorCode:'4360',portalKey:'overlap-test'},'202643600001');assert.equal(rows.length,2);assert.equal(page,3);}finally{global.fetch=old;}
});
test('distinct phases for the same document remain visible',async()=>{
 const old=global.fetch;let page=0;global.fetch=async()=>({ok:true,json:async()=>page++===0?[{codigoDocumento:'257001000012026NE000001',fase:'Empenho'},{codigoDocumento:'257001000012026NE000001',fase:'Pagamento'}]:[]});
 try{assert.equal((await portalDocuments({year:2026,authorCode:'4360',portalKey:'phase-test'},'202643600001')).length,2);}finally{global.fetch=old;}
});
test('large collective document pages verify membership without scanning preceding pages',async()=>{
 const {collectivePortalDocumentPage,collectiveExecutionDocument}=require('../lib/amendment-documents');const old=global.fetch,calls=[],code='257001000012026NE000003',amendment='202671230001';
 global.fetch=async url=>{calls.push(String(url));return {ok:true,json:async()=>String(url).includes('/despesas/')?{documento:code,valor:'10,00'}:[{codigoDocumento:code,fase:'Empenho'}]};};
 try{const c={year:2026,authorCode:'4360',portalKey:'paged-test'},allowed=[amendment];
  const page=await collectivePortalDocumentPage(c,amendment,allowed,501);assert.equal(page.page,501);assert.equal(page.hasMore,true);
  assert.equal((await collectiveExecutionDocument(c,amendment,code,allowed,501)).amount,10);assert.equal(calls.length,3);assert.ok(calls[0].endsWith('pagina=501'));
  await assert.rejects(()=>collectivePortalDocumentPage(c,amendment,[],501),/não vinculou/);
  await assert.rejects(()=>collectivePortalDocumentPage(c,amendment,allowed,0),/Página/);
  await assert.rejects(()=>collectiveExecutionDocument(c,amendment,'257001000012026NE999999',allowed,501),/não vinculado/);
 }finally{global.fetch=old;}
});
test('intermediary payments disclose final beneficiaries and preserve separate equal installments',async()=>{
 const {collectiveExecutionDocument}=require('../lib/amendment-documents');const old=global.fetch,code='257001000012026OB000003',amendment='202671230001';
 global.fetch=async url=>({ok:true,json:async()=>String(url).includes('/emendas/documentos/')?[{codigoDocumento:code}]:String(url).includes('favorecidos-finais')?(String(url).endsWith('pagina=1')?[1,2].map(id=>({skFatDW:id,codigoPagamento:code,nomeFavorecidoFinal:'FUNDO',codigoFavorecidoFinal:'00000000000000',valorFinal:'100,00'})):[]):{documento:code,favorecidoIntermediario:true,nomeFavorecido:'BANCO',valor:'200,00'}});
 try{const r=await collectiveExecutionDocument({year:2026,portalKey:'final-test'},amendment,code,[amendment],1);assert.equal(r.intermediary,true);assert.equal(r.finalBeneficiariesStatus,'complete');assert.equal(r.finalBeneficiaries.length,2);assert.equal(r.finalBeneficiaries[0].amount,100);}finally{global.fetch=old;}
});
test('an unstable technical portal identifier does not generate another payment notification',()=>{
 const {changes}=require('../lib/amendments-core');const row={id:'doc-123456',source:'transparencia',amendment:'202699990001',status:'Pagamento',date:'01/01/2026',amount:null,detail:'Documento 257001000012026OB000003; espécie Original. Registro oficial; não é consulta ao saldo bancário.'};
 assert.equal(changes([row],[{...row,id:'doc-technical-id-changed',documentCode:'257001000012026OB000003'}]).length,0);
 assert.equal(changes([row],[{...row,id:'doc-technical-id-changed',date:'02/01/2026'}]).length,1);
});
test('collective documents beyond 100 pages are read before confirming latest payment date',async()=>{
 const {collectivePortalDocuments}=require('../lib/amendment-documents');const {paymentDates}=require('../lib/amendment-payments');const original=global.fetch;let last=0;
 global.fetch=async url=>{const page=Number(new URL(url).searchParams.get('pagina'));last=page;return new Response(JSON.stringify(page<=101?[{codigoDocumento:'DOC'+page,fase:'Pagamento',data:page===101?'03/11/2026':'01/01/2026',especieTipo:'Original'}]:[]));};
 try{const rows=await collectivePortalDocuments({year:2026,authorCode:'9999',portalKey:'test-large-dates'},'202671230007',['202671230007']);assert.equal(last,102);assert.equal(rows.length,101);assert.equal(paymentDates(rows).lastPaymentDate,'2026-11-03');}finally{global.fetch=original;}
});
