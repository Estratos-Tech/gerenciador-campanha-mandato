const {test}=require('node:test');
const assert=require('node:assert/strict');
const {executiveBudgetContinuation,executiveBudgetQuestion,renderBudgetExecutive,renderBudgetExecutivePage}=require('../lib/whatsapp-budget-executive');
const {projectMandatoBudgetSummary,combineMandatoBudgetSummaries}=require('../lib/mandato-budget-summary');
const {amendmentQuestion}=require('../lib/whatsapp-amendments');
test('IA seleciona município qualificado ou órgãos e conserva as dimensões ao mudar ano',()=>{
 const municipal=executiveBudgetQuestion('Emendas por município em RO em 2025 e 2026',null);
 assert.deepEqual(municipal,{module:'emendas',view:'executive',years:[2025,2026],groupBy:'municipality',uf:'RO'});
 const city=executiveBudgetQuestion('Resumo de emendas do município de Cidade Sintética em RO em 2025 e 2026',null);
 assert.deepEqual(city,{...municipal,municipality:'Cidade Sintética'});
 assert.deepEqual(executiveBudgetQuestion('2024',city),{module:'emendas',view:'executive',year:2024,groupBy:'municipality',uf:'RO',municipality:'Cidade Sintética'});
 assert.deepEqual(executiveBudgetQuestion('Emendas por ministério em 2025 e 2026',null),
  {module:'emendas',view:'executive',years:[2025,2026],groupBy:'ministry'});
 assert.equal(executiveBudgetQuestion('Emendas por ministério em RO',null),null);
 const legacy=amendmentQuestion('e as emendas pagas?',city);
 assert.equal(legacy.municipality,undefined);assert.equal(legacy.groupBy,undefined);
 const {projectAmendmentFinancials}=require('../lib/amendment-financial-projection');
 const {projectStateFinancials}=require('../lib/amendment-state-financials');
 const {municipalBudgetParcels}=require('../lib/mandato-budget-municipalities');
 const amendment='202699990001',coverage=[{source:'siop',status:'ok'}];
 const rows=[{source:'siop',id:'one',amendment,year:2026,beneficiary:'',beneficiaryDocument:'00000000000001',
  budgetAmount:100,beneficiaryAmount:100,committed:0,budgetProgrammingCode:'p',budgetClassificationCode:'c',
  budgetUnit:'36901',municipality:'Cidade Sintética',uf:'RO',status:'Indicada',date:'',amount:null,payment:false,detail:''}];
 const summary=projectMandatoBudgetSummary({year:2026,authorCode:'9999'},[{amendment,rows,
  financial:projectAmendmentFinancials(amendment,rows,coverage),municipalBudgetParcels:municipalBudgetParcels(projectStateFinancials(amendment,rows,coverage))}],true);
 const data={records:[],query:{...city,year:2026,years:undefined},executiveSummary:summary,notice:'Fonte sintética.'};
 const rendered=renderBudgetExecutive(data);
 assert.match(rendered,/Cidade Sintética\/RO: 1 emenda/);assert.match(rendered,/Indicações: R\$\s*100,00 de parcelas conhecidas/);
 assert.match(rendered,/total completo do município/);assert.doesNotMatch(rendered,/Dotação:|Pago total \/ Empenhado/);
 const organs=renderBudgetExecutive({...data,query:{module:'emendas',view:'executive',groupBy:'ministry',year:2026}});
 assert.match(organs,/36000/);assert.match(organs,/Dotação: R\$\s*100,00 de parcelas conhecidas/);
 assert.match(organs,/totais completos dos órgãos e taxas indisponíveis/);
});
test('consulta territorial resolve nomes, siglas e exercícios sem perder o recorte na continuação',()=>{
 const {budgetTerritoryClarification}=require('../lib/whatsapp-budget-territory');
 const query={module:'emendas',view:'executive',years:[2025,2026],groupBy:'uf'};
 assert.deepEqual(executiveBudgetQuestion('Resumo de emendas por UF em 2025 e 2026',null),query);
 assert.deepEqual(executiveBudgetQuestion('Resumo executivo de emendas em Rondônia 2025 e 2026',null),{...query,uf:'RO'});
 assert.deepEqual(executiveBudgetQuestion('e no RO?',query),{...query,uf:'RO'});
 assert.deepEqual(executiveBudgetQuestion('e em Santa Catarina?',query),{...query,uf:'SC'});
 assert.deepEqual(executiveBudgetQuestion('em Mato Grosso do Sul',query),{...query,uf:'MS'});
 assert.deepEqual(executiveBudgetQuestion('emendas para comparar por UF em 2025 e 2026',null),query);
 assert.deepEqual(executiveBudgetQuestion('emendas no Pará 2025 e 2026',null),{...query,uf:'PA'});
 assert.deepEqual(executiveBudgetQuestion('2024',{...query,uf:'RO'}),
  {module:'emendas',view:'executive',year:2024,groupBy:'uf',uf:'RO'});
 assert.deepEqual(executiveBudgetQuestion('por UF',{...query,uf:'RO'}),query);
 for(const text of ['Resumo de emendas por UF XX','Resumo executivo emendas RO e SC',
  'Resumo executivo de emendas no XX','Resumo executivo de emendas no RO e XX','Resumo de emendas no estado de Atlantis',
  'Resumo de emendas por município'])
  assert.equal(executiveBudgetQuestion(text,null),null);
 assert.match(budgetTerritoryClarification('Resumo de emendas no ro e sc',null),/todas as UFs ou uma UF válida/);
 assert.match(budgetTerritoryClarification('Emendas RP6 por UF',null),/filtros adicionais/);
 assert.equal(budgetTerritoryClarification('Resumo de emendas no RO',null),undefined);
 const continued=executiveBudgetContinuation('mais',{...query,uf:'RO'},5);
 assert.equal(continued.uf,'RO');assert.deepEqual(continued.years,[2025,2026]);
 const legacy=amendmentQuestion('e as emendas pagas?',{...query,uf:'RO'});
 assert.equal(legacy.groupBy,undefined);assert.equal(legacy.uf,undefined);
});

test('território exibe somente parcelas locais, pagina UFs e mantém posições e limites no TXT',()=>{
 const {stateByIbgeCode}=require('../lib/amendment-territory');
 const keys=['indications','committed','paid','withoutCommitment'];
 const stateFinancials=Object.values(stateByIbgeCode).map((uf,index)=>({version:1,uf,ufOnlyRecords:1,
  metrics:Object.fromEntries(keys.map(key=>[key,{amount:key==='paid'?null:index===0?0:-0.2,
   coverage:key==='paid'?'unavailable':'partial',unlocated:1,conflicts:key==='committed'?1:0}]))}));
 const annual=year=>({year,generatedAt:Date.parse(`${year}-12-01T12:00:00Z`),
  summary:projectMandatoBudgetSummary({year,authorCode:'9999'},[{amendment:`${year}99990001`,
   financial:{amendment:`${year}99990001`,metrics:{paid:{amount:999999,coverage:'confirmed'}}},stateFinancials}],true)});
 const exercises=[annual(2025),annual(2026)],years=[2024,2025,2026];
 const data={records:[],query:{module:'emendas',view:'executive',years,groupBy:'uf'},
  executiveSummary:combineMandatoBudgetSummaries(exercises.map(item=>item.summary),years),
  exercises:[{year:2024,generatedAt:null},...exercises],unavailableYears:[2024],notice:'Fonte sintética.'};
 const full=renderBudgetExecutive(data);
 assert.match(full,/RO: 2 emenda/);assert.match(full,/R\$\s*0,00 de parcelas conhecidas/);
 assert.match(full,/-R\$\s*0,40 de parcelas conhecidas/);
 assert.match(full,/Pago: indisponível/);assert.match(full,/cobertura conflito/);
 assert.match(full,/2025: posição 2025-12-01/);assert.match(full,/2024: posição indisponível/);
 assert.doesNotMatch(full,/999\.999|1\.999\.998|variação nominal do pago|Pago total \/ Empenhado|NaN|undefined/);
 const seen=[];let offset=0;
 do{
  const page=renderBudgetExecutivePage({...data,query:{...data.query,offset}});
  assert.ok(page.body.length<4000);assert.match(page.body,/Valores ausentes não são zero/);
  assert.match(page.body,/Exercícios sem retrato confirmado: 2024/);
  assert.match(page.body,/Pagamento publicado não confirma crédito bancário/);
  seen.push(...[...page.body.matchAll(/^([A-Z]{2}): 2 emenda/gm)].map(item=>item[1]));
  if(page.nextOffset)assert.ok(page.nextOffset>offset);
  offset=page.nextOffset;
 }while(offset);
 assert.deepEqual(seen,Object.values(stateByIbgeCode).sort());
 const ro=renderBudgetExecutive({...data,query:{...data.query,uf:'RO'}});
 assert.match(ro,/RO: 2 emenda/);assert.doesNotMatch(ro,/SC: 2 emenda/);
 const absent=renderBudgetExecutive({...data,query:{...data.query,uf:'RO'},
  executiveSummary:{...data.executiveSummary,territory:{...data.executiveSummary.territory,states:[]}}});
 assert.match(absent,/RO: projeção territorial indisponível/);assert.doesNotMatch(absent,/RO: R\$\s*0/);
});
test('pedido executivo preserva exercício explícito e não herda ano de outro assunto',()=>{
 assert.deepEqual(executiveBudgetQuestion('Mostre o funil de emendas de 2026',null),
  {module:'emendas',view:'executive',year:2026});
 assert.equal(executiveBudgetQuestion('Mostre o funil', {module:'resultados',year:2025}),null);
 assert.deepEqual(executiveBudgetQuestion('Mostre o funil orçamentário', {module:'resultados',year:2025}),
  {module:'emendas',view:'executive'});
 assert.equal(executiveBudgetQuestion('Quero o funil apenas do município',null),null);
 assert.equal(executiveBudgetQuestion('Consulte uma emenda',null),null);
 const previous={module:'emendas',view:'executive',year:2026};
 assert.equal(amendmentQuestion('e as emendas pagas?',previous).view,undefined);
 assert.equal(amendmentQuestion('2025',previous).view,'executive');
 assert.deepEqual(executiveBudgetQuestion('Funil de emendas de 2024 a 2026',null),
  {module:'emendas',view:'executive',years:[2024,2025,2026]});
 assert.deepEqual(executiveBudgetQuestion('Resumo executivo de emendas 2024 e 2026',null),
  {module:'emendas',view:'executive',years:[2024,2026]});
 assert.deepEqual(executiveBudgetQuestion('todos os exercícios',previous),{module:'emendas',view:'executive'});
 assert.deepEqual(executiveBudgetQuestion('2024 e 2025',previous),{module:'emendas',view:'executive',years:[2024,2025]});
 assert.equal(amendmentQuestion('emendas pagas',{...previous,years:[2025,2026],year:undefined}).years,undefined);
 assert.deepEqual(executiveBudgetQuestion('Compare o orçamento de emendas 2025 e 2026',null),
  {module:'emendas',view:'executive',years:[2025,2026]});
 assert.deepEqual(executiveBudgetQuestion('Comparação entre 2025 e 2026',previous),
  {module:'emendas',view:'executive',years:[2025,2026]});
 assert.equal(executiveBudgetQuestion('Compare os resultados 2025 e 2026',null),null);
});
test('resposta executiva usa valores e motivos calculados e preserva cobertura',()=>{
 const executiveSummary=projectMandatoBudgetSummary({year:2026,authorCode:'9999'},[],false);
 const rendered=renderBudgetExecutive({records:[],query:{module:'emendas',view:'executive',year:2026},
  executiveSummary,notice:'Fonte de teste.'});
 assert.match(rendered,/Liquidado: indisponível/);
 assert.match(rendered,/faltam emendas/);
 assert.match(rendered,/Cobertura parcial/);
 assert.doesNotMatch(rendered,/NaN|Infinity|undefined/);
 assert.equal(renderBudgetExecutive({records:[],query:{module:'emendas',view:'executive'},notice:'Informe o exercício.'}),'Informe o exercício.');
 assert.match(renderBudgetExecutivePage({records:[],query:{module:'emendas',view:'executive',year:2026,offset:10000},
  executiveSummary,notice:'Fonte de teste.'}).body,/já foram exibidos/);
});

test('resumo longo pagina exercícios sem cortar avisos e TXT mantém todo o recorte',()=>{
 const years=Array.from({length:18},(_,index)=>2009+index);
 const exercises=years.map(year=>({year,generatedAt:Date.parse(`${year}-12-01T12:00:00Z`),
  summary:projectMandatoBudgetSummary({year,authorCode:'9999'},[],false)}));
 const data={records:[],query:{module:'emendas',view:'executive',years},
  executiveSummary:combineMandatoBudgetSummaries(exercises.map(item=>item.summary),years),
  exercises,unavailableYears:[2010],notice:'Fonte e limites publicados. '.repeat(70)};
 const full=renderBudgetExecutive(data);
 assert.ok(full.length>4000);
 const seen=[];
 let offset=0;
 do{
  const page=renderBudgetExecutivePage({...data,query:{...data.query,offset}});
  assert.ok(page.body.length<4000);
  assert.match(page.body,/Cobertura parcial/);
  assert.match(page.body,/Exercícios sem retrato confirmado: 2010/);
  assert.match(page.body,/Pagamento publicado não confirma crédito bancário/);
  assert.match(page.body,/sem correção monetária/);
  const visible=[...page.body.matchAll(/(20\d{2}): pago/g)].map(match=>Number(match[1]));
  assert.ok(visible.length>0&&visible.length<=5);
  seen.push(...visible);
  const continuation=executiveBudgetContinuation('mais',data.query,page.nextOffset);
  assert.deepEqual(continuation.years,years);
  if(page.nextOffset)assert.ok(page.nextOffset>offset);
  offset=page.nextOffset;
 }while(offset);
 assert.deepEqual(seen,years);
 for(const year of years)assert.match(full,new RegExp(`${year}: pago`));
 assert.match(renderBudgetExecutivePage({...data,query:executiveBudgetContinuation('mais',data.query,0)}).body,/já foram exibidos/);
 assert.equal(executiveBudgetContinuation('outro assunto',data.query,5),null);
});

test('comparativo do pago informa variação nominal e explica percentuais indisponíveis',()=>{
 const annual=(year,paid,coverage='confirmed')=>{
  const amendment=`${year}99990001`;
  return {year,generatedAt:Date.parse(`${year}-12-01T12:00:00Z`),
   summary:projectMandatoBudgetSummary({year,authorCode:'9999'},[
    {amendment,financial:{amendment,metrics:{paid:{amount:paid,coverage}}}},
   ],true)};
 };
 const render=(previous,current,years=[2025,2026])=>renderBudgetExecutive({records:[],
  query:{module:'emendas',view:'executive',years},notice:'Fonte sintética.',
  exercises:[previous,current],executiveSummary:combineMandatoBudgetSummaries([previous.summary,current.summary],years)});
 const compared=render(annual(2025,90),annual(2026,20));
 assert.match(compared,/variação nominal do pago vs 2025: -R\$\s*70,00 \(-77,78%\)/);
 assert.match(compared,/valores sem correção monetária/);
 assert.match(render(annual(2025,0),annual(2026,20)),/R\$\s*20,00 \(percentual indisponível; base anterior sem valor positivo\)/);
 assert.match(render(annual(2025,null,'conflict'),annual(2026,20)),/indisponível \(percentual indisponível; indicador em conflito\)/);
 assert.match(render(annual(2025,null,'unavailable'),annual(2026,20)),/percentual indisponível; cobertura incompleta/);
 assert.match(render(annual(2025,90),annual(2026,20),[2024,2025,2026]),/percentual indisponível; exercício sem retrato confirmado/);
 assert.doesNotMatch(compared,/NaN|Infinity|undefined/);
});
