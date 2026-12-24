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
 const old=global.fetch,portal=require('../lib/amendments-public-portal'),original=portal.collectPublicPortal;
 portal.collectPublicPortal=async()=>({rows:[]});
 global.fetch=async()=>new Response(JSON.stringify({data:[{id_plano_acao:1,numero_emenda_parlamentar_plano_acao:202543600004,nome_parlamentar_emenda_plano_acao:'Dr. Fernando Máximo',codigo_parlamentar_emenda_plano_acao:4360}],total_pages:1}));
 try{const r=await unifiedSearch({name:'Dr. Fernando Máximo',year:2025,authorCode:'4360',enabled:false},false,1);assert.equal(r.total,1);assert.equal(r.partial,true);assert.equal(r.rows[0].paid,null);}finally{global.fetch=old;portal.collectPublicPortal=original;}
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
test('token does not replace public Portal totals or require API in unified search',async()=>{
 const old=global.fetch,portal=require('../lib/amendments-public-portal'),original=portal.collectPublicPortal;let queried=false;
 portal.collectPublicPortal=async()=>({rows:[
  {id:'emenda-202543600004',source:'transparencia',amendment:'202543600004',beneficiary:'',amount:null,status:'Emenda',date:'',paid:1386000,committed:1500000,settled:1400000,remainsPaid:0,detail:'CSV oficial',payment:false},
  {id:'public-doc-1',source:'transparencia',amendment:'202543600004',beneficiary:'',amount:null,documentCode:'170001000012025OB000001',status:'Pagamento',date:'03/11/2026',payment:true,detail:'Documento oficial'}]});
 global.fetch=async url=>{if(new URL(url).hostname==='api.portaldatransparencia.gov.br')queried=true;return new Response(JSON.stringify({data:[],total_pages:1}));};
 try{const r=await unifiedSearch({name:'Dr. Fernando Máximo',authorCode:'4360',year:2025,portalKey:'test',enabled:false},false,1);assert.equal(queried,false);assert.equal(r.total,1);assert.equal(r.rows[0].paid,1386000);assert.equal(r.rows[0].lastPaymentDate,'2026-11-03');assert.equal(r.rows[0].paymentStatus,'Pagamento registrado');}finally{global.fetch=old;portal.collectPublicPortal=original;}
});
