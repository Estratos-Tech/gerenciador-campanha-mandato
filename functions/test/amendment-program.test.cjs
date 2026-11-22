const{test}=require('node:test');
const assert=require('node:assert/strict');
const{identifyAmendmentPrograms,amendmentProgramPage,validateAmendmentProgramKey}=require('../lib/amendment-program');
function row(index,program='5018'){
 const amendment=`20269999${String(index+1).padStart(4,'0')}`;
 return {amendment,essential:{year:2026},paymentStatus:index%2===0?'Pagamento registrado':'Pagamento não informado',paid:index+1,rows:program?[{amendment,year:2026,source:'siop',id:`${amendment.slice(4)}-10.36901.10.302.${program}.2E90.0001-0000.0.1000.3390.6-total`}]:[]};
}
const rows=Array.from({length:45},(_,i)=>row(i,i<25?'5018':'7777'));

test('filtro alcança emendas fora da primeira página e devolve total do recorte',()=>{
 assert.equal(amendmentProgramPage(rows,[],{}).rows.length,20);
 const selected=amendmentProgramPage(rows,[],{programKey:'siop:2026:7777'});
 assert.equal(selected.total,20);assert.equal(selected.page,1);assert.equal(selected.hasMore,false);
 assert.equal(selected.rows[0].amendment,rows[25].amendment);
 assert.deepEqual(selected.programOptions.map(p=>p.key),['siop:2026:5018','siop:2026:7777']);
});
test('composição com pagamentos precede paginação e preserva valores de cada emenda',()=>{
 const selected=amendmentProgramPage(rows,[],{programKey:'siop:2026:5018',onlyPaid:true,page:2,pageSize:5});
 assert.equal(selected.total,13);assert.equal(selected.rows.length,5);assert.equal(selected.hasMore,true);
 assert.deepEqual(selected.rows.map(r=>r.amendment),rows.filter((r,i)=>i<25&&i%2===0).slice(5,10).map(r=>r.amendment));
 assert.equal(selected.rows[0].paid,rows[10].paid);
 assert.equal(selected.programOptions.length,2,'opções abrangem o exercício, sem desaparecer com filtros');
});
test('todos e página posterior ao novo total não perdem resultados',()=>{
 const all=amendmentProgramPage(rows,[],{page:3});assert.equal(all.total,45);assert.equal(all.rows.length,5);
 const reduced=amendmentProgramPage(rows,[],{programKey:'siop:2026:7777',page:999});
 assert.equal(reduced.page,1);assert.equal(reduced.rows.length,20);
});
test('vários programas na mesma emenda não duplicam a linha nem o total',()=>{
 const multi={...rows[0],rows:[...rows[0].rows,{...rows[0].rows[0],id:rows[0].rows[0].id.replace('.5018.','.7777.')} ]};
 for(const programKey of ['all','siop:2026:5018','siop:2026:7777'])assert.equal(amendmentProgramPage([multi],[],{programKey}).total,1);
 assert.equal(amendmentProgramPage([multi],[],{}).rows[0].programIdentities.length,2);
});
test('programa de transferência usa identidade estável e somente vínculo explícito do exercício',()=>{
 const programs=[{code:'360002026001',name:'Nome publicado',year:2026,sourceId:'12',matches:[{kind:'explicit',amendment:rows[0].amendment}]},{code:'360002026001',name:'Nome publicado',year:2026,sourceId:'12',matches:[{kind:'explicit',amendment:rows[0].amendment}]},{code:'9',name:'Candidato',year:2026,matches:[{kind:'candidate',amendment:rows[1].amendment}]},{code:'8',name:'Outro exercício',year:2025,matches:[{kind:'explicit',amendment:rows[1].amendment}]}];
 const page=amendmentProgramPage(rows,programs,{programKey:'transferegov:2026:360002026001'});
 assert.equal(page.total,1);assert.equal(page.rows[0].programIdentities[0].name,'Nome publicado');
 assert.equal(page.programOptions.filter(p=>p.source==='transferegov').length,1);
 assert.equal(identifyAmendmentPrograms(rows[1],programs)[0].key,'siop:2026:5018');
});
test('sem programa é um recorte explícito, incluindo FNS sem classificação, e pode ficar vazio',()=>{
 const unidentified={...row(50,''),rows:[{amendment:row(50).amendment,source:'investsus-fns',id:'proposta-ficticia',object:'INCREMENTO MAC'}]};
 assert.equal(amendmentProgramPage([...rows,unidentified],[],{programKey:'unidentified'}).total,1);
 assert.equal(amendmentProgramPage(rows,[],{programKey:'unidentified',page:6}).page,1);
 assert.equal(amendmentProgramPage(rows,[],{programKey:'unidentified'}).total,0);
});
test('ano, fonte e autoria divergentes no registro não produzem uma classificação',()=>{
 const wrongs=[{...rows[0].rows[0],year:2025},{...rows[0].rows[0],amendment:rows[1].amendment},{...rows[0].rows[0],source:'parcerias'},{...rows[0].rows[0],id:rows[0].rows[0].id.replace('99990001','99990002')}];
 assert.deepEqual(identifyAmendmentPrograms({...rows[0],rows:wrongs}),[]);
});
test('contrato recusa chave inválida ou de outro exercício e aceita todos/sem programa',()=>{
 for(const value of [12,{},null,'siop:2025:5018','siop:2026:ABC','transferegov:2026:','x'.repeat(200)])assert.throws(()=>validateAmendmentProgramKey(value,2026));
 for(const value of ['all','unidentified','siop:2026:5018','transferegov:2026:360002026001'])assert.equal(validateAmendmentProgramKey(value,2026),value);
 assert.equal(validateAmendmentProgramKey(undefined,2026),'all');
});
test('identificações prévias não certificam o snapshot nem alteram os dados de entrada',()=>{
 const original={...row(50,''),programIdentities:[{key:'siop:2026:9999',source:'siop',code:'9999',name:null}]};
 const before=JSON.stringify(original);const result=amendmentProgramPage([original],[],{});
 assert.deepEqual(result.rows[0].programIdentities,[]);assert.equal(JSON.stringify(original),before);
});
