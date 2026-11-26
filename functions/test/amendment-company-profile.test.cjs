const {test}=require('node:test');
const assert=require('node:assert/strict');
const {beneficiaryFinancialSummary,parseCnpjBizHtml,parseMinhaReceita,normalizeCnpj,companyProfileForTenant,matchingBeneficiaryAmendments,projectBeneficiaryFinancial,cachedBeneficiaryFinancial,cachedBeneficiaryScopeRows}=require('../lib/amendment-company-profile');

const cnpj='04092680000171';
const html=`<script type="application/ld+json">[{"@type":"LocalBusiness","taxID":"${cnpj}","legalName":"Municipio de Pimenta Bueno","address":{"addressLocality":"Pimenta Bueno","addressRegion":"RO","postalCode":"76970-000"}}]</script>
<p>Razão Social: <b>Municipio de Pimenta Bueno</b></p><p>Nome Fantasia: <b>Pimenta Bueno Prefeitura</b></p>
<p>Situação: <b>Ativa</b></p><p>Natureza Jurídica: <b>Município</b></p><p>Opção pelo MEI: <b>Não</b></p>
<h2>Atividades - CNAES</h2><div class="row">Principal: <b>84.11-6-00 - Administração pública em geral</b></div>`;

test('extrai somente o CNPJ confirmado no JSON-LD e campos públicos do HTML',()=>{
  const profile=parseCnpjBizHtml(html,cnpj,'2026-11-25T00:00:00.000Z');
  assert.equal(profile.legalName,'Municipio de Pimenta Bueno');
  assert.equal(profile.tradeName,'Pimenta Bueno Prefeitura');
  assert.equal(profile.registrationStatus,'Ativa');
  assert.equal(profile.primaryActivity,'84.11-6-00 - Administração pública em geral');
  assert.equal(profile.sourceUrl,`https://cnpj.biz/${cnpj}`);
  assert.equal(normalizeCnpj('04.092.680/0001-71'),cnpj);
  assert.throws(()=>parseCnpjBizHtml(html,'11155765000117'),/não confirmado/);
});

test('fonte de contingência confirma o CNPJ e identifica a própria origem',()=>{
  const value={cnpj,razao_social:'MUNICIPIO DE PIMENTA BUENO',descricao_situacao_cadastral:'ATIVA',
    cnae_fiscal:8411600,cnae_fiscal_descricao:'Administração pública em geral',
    cnaes_secundarios:[{codigo:8423000,descricao:'Justiça'}],capital_social:'1000.00',
    qsa:[{nome_socio:'Maria Exemplo',qualificacao_socio:'Administradora',cnpj_cpf_do_socio:'***'}]};
  const profile=parseMinhaReceita(value,cnpj);
  assert.equal(profile.legalName,'MUNICIPIO DE PIMENTA BUENO');
  assert.equal(profile.sourceName,'Minha Receita');
  assert.equal(profile.primaryActivity,'8411600 - Administração pública em geral');
  assert.deepEqual(profile.secondaryActivities,['8423000 - Justiça']);
  assert.deepEqual(profile.shareholders,[{name:'Maria Exemplo',qualification:'Administradora'}]);
  assert.equal(JSON.stringify(profile).includes('cnpj_cpf_do_socio'),false);
  assert.throws(()=>parseMinhaReceita({...value,cnpj:'11155765000117'},cnpj),/não confirmado/);
});

test('403 do CNPJ.biz usa contingência e registra o resultado em cache privado',async()=>{
  const original=global.fetch,calls=[];let saved;
  global.fetch=async(url)=>{
    calls.push(url);
    if(url.startsWith('https://cnpj.biz/'))return {ok:false,status:403};
    return {ok:true,headers:{get:()=>null},text:async()=>JSON.stringify({cnpj,razao_social:'MUNICIPIO DE PIMENTA BUENO'})};
  };
  const parent={collection:()=>({doc:()=>({path:'tenant/fallback/companyProfiles/'+cnpj,
    get:async()=>({data:()=>({status:'unavailable',checkedAt:{toMillis:()=>Date.now()}})}),
    set:async(value)=>{saved=value;}})})};
  try{
    const result=await companyProfileForTenant(parent,cnpj);
    assert.equal(result.status,'ok');
    assert.equal(result.profile.sourceName,'Minha Receita');
    assert.deepEqual(calls,[`https://cnpj.biz/${cnpj}`,`https://minhareceita.org/${cnpj}`]);
    assert.equal(saved.adapterVersion,2);
  }finally{global.fetch=original;}
});

test('reutiliza cache recente sem solicitar a fonte externa',async()=>{
  let fetched=0;
  const original=global.fetch;
  global.fetch=async()=>{fetched++;throw Error('não deve chamar');};
  const profile=parseCnpjBizHtml(html,cnpj);
  const parent={collection:()=>({doc:()=>({path:'tenant/one/companyProfiles/'+cnpj,get:async()=>({data:()=>({profile,status:'ok',checkedAt:{toMillis:()=>Date.now()}})})})})};
  try{
    const result=await companyProfileForTenant(parent,cnpj);
    assert.equal(result.status,'cached');assert.equal(result.profile.legalName,profile.legalName);assert.equal(fetched,0);
  }finally{global.fetch=original;}
});

test('falha recente serve retrato anterior marcado, sem chamada externa',async()=>{
  const original=global.fetch;global.fetch=async()=>{throw Error('não deve chamar');};
  const profile=parseCnpjBizHtml(html,cnpj,new Date(Date.now()-8*86400000).toISOString());
  const parent={collection:()=>({doc:()=>({path:'tenant/two/companyProfiles/'+cnpj,get:async()=>({data:()=>({profile,status:'unavailable',adapterVersion:2,checkedAt:{toMillis:()=>Date.now()}})})})})};
  try{const result=await companyProfileForTenant(parent,cnpj);assert.equal(result.status,'unavailable');assert.equal(result.profile.stale,true);}
  finally{global.fetch=original;}
});

test('vínculos retornam apenas CNPJ, autor e exercício exatos',()=>{
  const record=(id,document)=>({id,source:'siop',beneficiaryDocument:document,beneficiary:'',status:'Indicado',date:'',amount:100,detail:'',payment:false,amendment:'202643600012'});
  const rows=[
    {amendment:'202643600012',rows:[record('own',cnpj),record('another','11155765000117')]},
    {amendment:'202643700012',rows:[record('other-author',cnpj)]},
    {amendment:'202543600012',rows:[record('other-year',cnpj)]},
  ];
  const result=matchingBeneficiaryAmendments(rows,cnpj,2026,'4360');
  assert.equal(result.length,1);assert.deepEqual(result[0].records.map(item=>item.id),['own']);
  assert.equal(JSON.stringify(result).includes('another'),false);
});

test('resumo do beneficiário separa indicação, proposta, empenho, repasse e recebimento',()=>{
  const amendment='202643600012';
  const base={amendment,year:2026,beneficiary:'FUNDO MUNICIPAL',beneficiaryDocument:cnpj,status:'Publicado',date:'',payment:false,detail:''};
  const rows=[{amendment,rows:[
    {...base,id:'siop-a',source:'siop',objectStage:'indication',beneficiaryAmount:200,committed:120,budgetProgrammingCode:'a',budgetClassificationCode:'1',amount:200},
    {...base,id:'siop-b',source:'siop',objectStage:'indication',beneficiaryAmount:300,committed:180,budgetProgrammingCode:'b',budgetClassificationCode:'2',amount:300},
    {...base,id:'proposal-1',source:'parcerias',objectStage:'proposal',operationKind:'proposal',proposalId:'1',proposalNumber:'123/2026',status:'Em análise',amendmentAttributedAmount:450,amount:450},
    {...base,id:'transfer-1',source:'fnas',operationKind:'fund_transfer',instrumentId:'OB1',amount:75},
    {...base,id:'transfer-1-copy',source:'fnas',operationKind:'fund_transfer',instrumentId:'OB1',amount:75},
  ]}];
  const summary=beneficiaryFinancialSummary(rows,cnpj,2026,'4360',true);
  assert.equal(summary.indicated.amount,500);
  assert.equal(summary.proposals.amount,450);
  assert.equal(summary.committed.amount,300);
  assert.equal(summary.transfers.amount,75);
  assert.equal(summary.paid.amount,null);
  assert.equal(summary.received.amount,null);
  assert.equal(summary.indicated.coverage,'partial');
});

test('projeção por CNPJ usa todas as emendas e separa etapas, classificações e beneficiários',()=>{
  const other='11155765000117';
  const record=(id,amendment,overrides={})=>({id,source:'siop',amendment,beneficiary:cnpj,beneficiaryDocument:cnpj,status:'',date:'',amount:null,payment:false,detail:'',...overrides});
  const first='202643600001',second='202643600002';
  const rows=[{amendment:first,rows:[
    record('a',first,{beneficiaryAmount:100,budgetProgrammingCode:'P',budgetClassificationCode:'D3',expenseGroup:'3'}),
    record('a',first,{beneficiaryAmount:100,budgetProgrammingCode:'P',budgetClassificationCode:'D3',expenseGroup:'3'}),
    record('b',first,{beneficiaryAmount:50,budgetProgrammingCode:'P',budgetClassificationCode:'D4',expenseGroup:'4'}),
    record('impediment',first,{source:'impedimentos-publicos',objectStage:'indication',amount:800}),
    record('other',first,{beneficiaryDocument:other,beneficiary:other,beneficiaryAmount:900}),
    record('transfer',first,{source:'fnas',operationKind:'fund_transfer',instrumentId:'OB1',amount:40,coverageStatus:'partial'}),
    record('proposal',first,{source:'parcerias',objectStage:'proposal',proposalId:'99',status:'Aprovada',amendmentAttributedAmount:70}),
    record('withdrawn',first,{source:'parcerias',objectStage:'proposal',proposalId:'100',status:'Cancelada',amendmentAttributedAmount:90}),
  ]},{amendment:second,rows:[record('c',second,{beneficiaryAmount:25,budgetProgrammingCode:'Q',budgetClassificationCode:'D3'})]}];
  const result=projectBeneficiaryFinancial(rows,cnpj,2026,'4360',true);
  assert.equal(result.metrics.indicated.amount,175);
  assert.equal(result.metrics.proposed.amount,70);
  assert.equal(result.metrics.transferred.amount,40);
  assert.equal(result.metrics.received.amount,null);
  assert.equal(result.metrics.indicated.coverage,'partial');
  assert.equal(result.metrics.indicated.records.length,3);
  assert.equal(projectBeneficiaryFinancial([{amendment:first,rows:[record('zero',first,{beneficiaryAmount:0})]}],cnpj,2026,'4360',false).metrics.indicated.amount,0);
  assert.equal(projectBeneficiaryFinancial([{amendment:first,rows:[]}],cnpj,2026,'4360',false).metrics.indicated.amount,null);
});

test('cache da projeção isola tenant e geração do retrato',()=>{
  const code='202643600001',entry={amendment:code,rows:[{id:'one',source:'siop',amendment:code,beneficiaryDocument:cnpj,beneficiary:'',beneficiaryAmount:10,status:'',date:'',amount:null,payment:false,detail:''}]};
  const a=cachedBeneficiaryFinancial('tenant-a','snapshot-1',[entry],cnpj,2026,'4360',false);
  assert.equal(cachedBeneficiaryFinancial('tenant-a','snapshot-1',[],cnpj,2026,'4360',false),a);
  assert.equal(cachedBeneficiaryFinancial('tenant-b','snapshot-1',[],cnpj,2026,'4360',false).metrics.indicated.amount,null);
  assert.equal(cachedBeneficiaryFinancial('tenant-a','snapshot-2',[],cnpj,2026,'4360',false).metrics.indicated.amount,null);
});

test('leitura compartilhada economiza consultas entre CNPJs e invalida na nova geração',async()=>{
  let reads=0;
  const load=async()=>{reads++;return [{amendment:'202643600001',rows:[]}];};
  const first=cachedBeneficiaryScopeRows('tenant-a',2026,'4360','tenant-a/scopes/a','generation-1',load);
  const same=cachedBeneficiaryScopeRows('tenant-a',2026,'4360','tenant-a/scopes/a','generation-1',load);
  assert.equal(first,same);await same;assert.equal(reads,1);
  await cachedBeneficiaryScopeRows('tenant-a',2026,'4360','tenant-a/scopes/a','generation-2',load);
  await cachedBeneficiaryScopeRows('tenant-b',2026,'4360','tenant-b/scopes/a','generation-1',load);
  assert.equal(reads,3);
  let attempts=0;const fail=()=>{attempts++;return Promise.reject(new Error('fonte indisponível'));};
  await assert.rejects(cachedBeneficiaryScopeRows('tenant-a',2026,'4360','tenant-a/scopes/a','failed',fail));
  await assert.rejects(cachedBeneficiaryScopeRows('tenant-a',2026,'4360','tenant-a/scopes/a','failed',fail));
  assert.equal(attempts,2);
});
