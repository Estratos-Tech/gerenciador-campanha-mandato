const {test}=require('node:test');const assert=require('node:assert/strict');
const {mergeAmendments,unifiedSearch}=require('../lib/amendments-unified');
const base={id:'pa-1',source:'transferegov',amendment:'202543600004',beneficiary:'Município',status:'CIENTE',date:'',amount:396000,payment:false,detail:''};
test('joins only identical full official codes, without summing plan and payment totals',()=>{
 const rows=mergeAmendments([base,{...base,id:'pa-2',amount:990000},{...base,id:'emenda-1',source:'transparencia',paid:100,remainsPaid:0,committed:200,settled:150}],2025);
 assert.equal(rows.length,1);assert.equal(rows[0].paid,100);assert.equal(rows[0].rows.length,3);assert.equal(rows[0].paymentStatus,'Pagamento registrado');
});
test('missing payment coverage is unknown, not unpaid; a bank order is not proof of payment',()=>{assert.equal(mergeAmendments([{...base,status:'OB enviada ao banco'}],2025)[0].paymentStatus,'Pagamento não informado');});
test('explicit zero requires payment and remaining-payable coverage; conflicting totals are not selected arbitrarily',()=>{
 assert.equal(mergeAmendments([{...base,source:'transparencia',paid:0,remainsPaid:0}],2025)[0].paymentStatus,'Sem pagamento registrado na fonte');
 assert.equal(mergeAmendments([{...base,source:'transparencia',paid:0}],2025)[0].paymentStatus,'Pagamento não informado');
 assert.equal(mergeAmendments([{...base,source:'transparencia',paid:10},{...base,id:'other',source:'transparencia',paid:20}],2025)[0].paid,null);
});
test('short identifiers and codes from another year are never cross-source linked',()=>{assert.equal(mergeAmendments([{...base,amendment:'0004'},{...base,source:'siop',amendment:'0004'}],2025).length,2);assert.equal(mergeAmendments([base,{...base,source:'siop'}],2024).length,2);});
test('duplicate evidence cannot inflate a result',()=>{assert.equal(mergeAmendments([base,base],2025)[0].rows.length,1);});
test('unified search keeps public data when credentialed sources are unavailable',async()=>{
 const old=global.fetch;global.fetch=async()=>new Response(JSON.stringify({data:[{id_plano_acao:1,numero_emenda_parlamentar_plano_acao:202543600004,nome_parlamentar_emenda_plano_acao:'Dr. Fernando Máximo',codigo_parlamentar_emenda_plano_acao:4360}],total_pages:1}));
 try{const r=await unifiedSearch({name:'Dr. Fernando Máximo',year:2025,authorCode:'4360',enabled:false},false,1);assert.equal(r.total,1);assert.equal(r.partial,true);assert.equal(r.sources.filter(s=>s.status==='pending').length,2);assert.equal(r.rows[0].paid,null);}finally{global.fetch=old;}
});
test('Portal catalog spelling differences preserve exact year and author isolation',()=>{
 const {portalAuthorName,portalBelongs}=require('../lib/amendments-core');
 const c={name:'Dr. Fernando Máximo',authorCode:'4360',year:2025};
 assert.equal(portalAuthorName(c),'FERNANDO MAXIMO');
 assert.equal(portalBelongs(c,{nomeAutor:'FERNANDO MAXIMO',codigoEmenda:'202543600004'}),true);
 assert.equal(portalBelongs(c,{nomeAutor:'FERNANDO MAXIMO',codigoEmenda:'202543610004'}),false);
 assert.equal(portalBelongs(c,{nomeAutor:'FERNANDO MAXIMO',codigoEmenda:'202443600004'}),false);
 assert.equal(portalBelongs(c,{nomeAutor:'FERNANDO MAXIMO',codigoEmenda:'43600004'}),false);
});
test('UI-scoped author retrieves Portal payment despite catalog title and accents',async()=>{
 const old=global.fetch;let queried=false;
 global.fetch=async url=>{const u=new URL(url);if(u.hostname==='api.portaldatransparencia.gov.br'){
   if(u.pathname.includes('/emendas/documentos/'))return new Response(JSON.stringify(u.searchParams.get('pagina')==='1'?[{codigoDocumento:'170001000012025OB000001',fase:'Pagamento',data:'03/11/2026',especieTipo:'Original'}]:[]));
   queried=true;assert.equal(u.searchParams.get('nomeAutor'),'FERNANDO MAXIMO');
   return new Response(JSON.stringify(u.searchParams.get('pagina')==='1'?[
     {codigoEmenda:'202543600004',nomeAutor:'FERNANDO MAXIMO',valorPago:'1.386.000,00',valorRestoPago:'0,00'},
     {codigoEmenda:'202599990004',nomeAutor:'FERNANDO MAXIMO',valorPago:'9.000.000,00'}]:[]));
 }return new Response(JSON.stringify({data:[],total_pages:1}));};
 try{const r=await unifiedSearch({name:'Dr. Fernando Máximo',authorCode:'4360',year:2025,portalKey:'test',enabled:false},false,1);assert.equal(queried,true);assert.equal(r.total,1);assert.equal(r.rows[0].paid,1386000);assert.match(r.rows[0].rows.find(row=>row.source==='transparencia').detail,/R\$\s*1\.386\.000,00/);assert.equal(r.rows[0].lastPaymentDate,'2026-11-03');assert.equal(r.rows[0].paymentStatus,'Pagamento registrado');}finally{global.fetch=old;}
});
