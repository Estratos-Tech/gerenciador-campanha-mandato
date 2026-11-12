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
