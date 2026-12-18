const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parsePropositionTarget,collectPropositionMonitor}=require('../lib/legislative-proposition-monitor');
const {collectLegislativeProduction}=require('../lib/mandato-legislative-production');
const target={house:'camara',id:'123'};
test('monitor rejeita identidade inválida e preserva o ID oficial',()=>{
  assert.deepEqual(parsePropositionTarget(target),target);
  for(const value of [{house:'municipal',id:'1'},{...target,id:'https://example.com'},{...target,tenantId:'other'}])assert.throws(()=>parsePropositionTarget(value));
});
test('monitor detecta mudança de tramitação e ignora ordem e horário de captura',async()=>{
  const detail={proposition:{...target,title:'PL 1/2026',summary:'Saúde',status:'Em comissão',authors:[],url:'https://www.camara.leg.br/propostas-legislativas/123'},movements:[{id:'a',description:'Despacho'},{id:'b',description:'Parecer'}],checkedAt:'2026-12-18T00:00:00Z',status:'ok',warnings:[]};
  const one=await collectPropositionMonitor(target,async()=>detail);
  const reordered=await collectPropositionMonitor(target,async()=>({...detail,checkedAt:'2026-12-19T00:00:00Z',movements:[...detail.movements].reverse()}));
  assert.deepEqual(one.rows,reordered.rows);
  const changed=await collectPropositionMonitor(target,async()=>({...detail,movements:[...detail.movements,{id:'c',description:'Votação'}]}));
  assert.notEqual(one.rows[0].movementHash,changed.rows[0].movementHash);
  const partial=await collectPropositionMonitor(target,async()=>({...detail,status:'partial'}));
  assert.equal(partial.sources[0].status,'partial');
});
test('bancadas da Câmara usam somente IDs oficiais do mesmo partido ou UF',async()=>{
  for(const [scope,expected] of [['party','1,2'],['state','1,3']]){
    let authors;
    const request=async value=>{
      const url=new URL(value);
      if(url.pathname.endsWith('/deputados'))return {dados:[{id:1,siglaPartido:'AA',siglaUf:'SP'},{id:2,siglaPartido:'AA',siglaUf:'RJ'},{id:3,siglaPartido:'BB',siglaUf:'SP'}],links:[]};
      authors=url.searchParams.get('idDeputadoAutor');return {dados:[],links:[]};
    };
    await collectLegislativeProduction({source:'camara',id:'1'},{year:2026,page:1,relation:'author',scope},request);
    assert.equal(authors,expected);
  }
});
test('bancada ausente não resulta em consulta sem filtro de autoria',async()=>{
  await assert.rejects(collectLegislativeProduction({source:'camara',id:'1'},{year:2026,page:1,relation:'author',scope:'party'},async()=>({dados:[],links:[]})),/não confirmado/);
});
test('bancada do Senado continua no próximo membro sem saltar proposições',async()=>{
  const seen=[];
  const request=async value=>{
    const url=new URL(value);
    if(url.pathname.endsWith('atual.json'))return {ListaParlamentarEmExercicio:{Parlamentares:{Parlamentar:[1,2,3].map(id=>({IdentificacaoParlamentar:{CodigoParlamentar:String(id),SiglaPartidoParlamentar:id===3?'BB':'AA',UfParlamentar:'SP'}}))}}};
    const id=url.searchParams.get('codigoParlamentarAutor');seen.push(id);
    return [{id:Number(id)*100,identificacao:`PL ${id}/2026`,ementa:'Saúde'}];
  };
  const q={year:2026,page:1,scope:'party',relation:'author'};
  const first=await collectLegislativeProduction({source:'senado',id:'1'},q,request);
  assert.equal(first.rows[0].id,'senado-100');assert.equal(first.nextPage,26);assert.equal(first.hasMore,true);
  const next=await collectLegislativeProduction({source:'senado',id:'1'},{...q,page:first.nextPage},request);
  assert.equal(next.rows[0].id,'senado-200');assert.equal(next.hasMore,false);assert.deepEqual(seen,['1','2']);
});
