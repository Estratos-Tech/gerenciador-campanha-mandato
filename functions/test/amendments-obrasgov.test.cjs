const {test}=require('node:test');
const assert=require('node:assert/strict');
const {obrasgovForFacts}=require('../lib/amendments-obrasgov');
const {buildDossier}=require('../lib/amendment-dossier');

test('liga obra à emenda somente pela UG e NE e informa o denominador físico',async()=>{
  const original=global.fetch,seen=[];
  global.fetch=async url=>{
    const u=new URL(url);seen.push(u);
    let data=[];
    if(u.pathname.endsWith('/empenho'))data=[{ug_emitente:530020,nr_empenho:'2025NE000037',id_projeto_investimento:'33266.16-49',valor_empenho:100}];
    if(u.pathname.endsWith('/projeto-investimento'))data=[{id_projeto_investimento:'33266.16-49',desc_nome:'Ponte',situacao:'Em execução'}];
    if(u.pathname.endsWith('/execucao-fisica'))data=[{id_projeto_investimento:'33266.16-49',percentual_execucao_fisica:42,dt_atualizacao_execucao:'2026-05-01'}];
    return {ok:true,json:async()=>({data,total_pages:1,total_items:data.length})};
  };
  try{
    const facts=[{key:'2025|530020|00001|NE|000037',phase:'COMMITMENT',documentType:'NE',documentNumber:'000037',documentCode:'530020000012025NE000037',year:2025,managementUnit:'530020'}];
    const rows=await obrasgovForFacts('202543600007',facts);
    assert.equal(seen[0].searchParams.get('nr_empenho'),'2025NE000037');
    assert.equal(seen[0].searchParams.get('ug_emitente'),'530020');
    assert.equal(rows.find(r=>r.id.startsWith('execucao-fisica-')).physicalPercent,42);
    const dossier=buildDossier(rows,[{source:'obrasgov',status:'ok',message:'ok'}],{committed:null,settled:null,paid:null},[]);
    assert.equal(dossier.physicalExecution.projects[0].percent,42);
    assert.match(dossier.physicalExecution.message,/projeto vinculado/);
  }finally{global.fetch=original;}
});
