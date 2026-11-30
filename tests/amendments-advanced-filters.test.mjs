import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const server=await createServer({configFile:false,resolve:{alias:[{find:'@',replacement:process.cwd()}]},optimizeDeps:{noDiscovery:true,include:[]},cacheDir:'.local/advanced-filter-tests',server:{middlewareMode:true,hmr:false,ws:false,watch:null}});after(()=>server.close());
const model=await server.ssrLoadModule('/app/amendments-advanced-filter-model.ts');
const loader=await server.ssrLoadModule('/app/amendments-filter-loader.ts');
const cache=await server.ssrLoadModule('/app/amendments-dashboard-cache.ts');
const pdf=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
const {AmendmentsAdvancedFilters}=await server.ssrLoadModule('/app/amendments-advanced-filters.tsx');
const metric=amount=>({amount,coverage:'confirmed',included:[],excluded:[],formula:'Published fixture'});
function row(year,suffix,rp='RP6',uf='RO',municipality='Guajará-Mirim'){
 const amendment=String(year)+'9999'+String(suffix).padStart(4,'0');
 return {id:amendment,amendment,rows:[{id:'r'+suffix,source:'siop',year,amendment,municipality,uf,beneficiary:'Entidade sintética',status:'Publicado',date:'',detail:'',amount:null,payment:false,budgetUnit:'36901',budgetUnitName:'Saúde',budgetProgramCode:'123',budgetProgramName:'Atenção básica'}],essential:{year,rp,amendment,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[],totalPaid:null,clientAttributedPaid:null,clientAttributionStatus:''},financial:{metrics:Object.fromEntries(['budget','indications','proposals','committed','paidInYear','remainsPaid','paid','withoutCommitment','withoutIndication','excessIndication','indicatedNotCommitted'].map(name=>[name,metric(name==='paid'?10:100)])),sourceCoverage:[]},conflicts:[],paymentStatus:'',paid:null,committed:null,settled:null,stateFinancials:[],municipalFinancials:[],municipalIndications:[]};
}
const tracked={ready:true,codes:new Set()},scope={user:'synthetic-user',tenant:'synthetic-tenant',identity:'author-hash'};
const snapshot=(rows,year,page=1,total=rows.length,hasMore=false)=>({rows,page,total,hasMore,cacheStatus:'fresh',contentHash:'same-'+year,generatedAt:1,partial:false,stale:false,sources:[],conflicts:[],conflictCount:0,stateFinancialVersion:1,municipalFinancialVersion:1});
test('AND entre dimensões, OR interno; UF+nome distingue homônimos e anos',()=>{
 const rows=[row(2026,1),row(2026,2,'RP7','PR','Guajará-Mirim'),row(2025,3)];
 const filter={...model.defaultAdvancedFilters([2026]),types:['RP6','RP7'],ministries:['uo:36901'],programs:['siop:2026:123'],territory:{states:[],municipalities:[{uf:'RO',municipality:'Guajará-Mirim'}]}};
 assert.deepEqual(model.applyAdvancedAmendmentFilters(rows,filter,tracked).rows.map(r=>r.amendment),[rows[0].amendment]);
 assert.equal(model.applyAdvancedAmendmentFilters(rows,{...filter,programs:['siop:2025:123']},tracked).rows.length,0);
});
test('badges usam projeção canônica com qualquer selecionada e acompanhamento desconhecido',()=>{
 const value=row(2026,4),keys=model.amendmentBadgeKeys(value);assert.ok(keys.has('coverage:confirmed'));
 const filter={...model.defaultAdvancedFilters([2026]),badges:['coverage:confirmed','tracking:tracked']};
 assert.equal(model.matchesAdvancedAmendment(value,filter,{ready:false,codes:new Set()}),true);
 assert.equal(model.matchesAdvancedAmendment(value,{...filter,badges:['op:critical','tracking:tracked']},{ready:false,codes:new Set()}),null);
 assert.equal(model.applyAdvancedAmendmentFilters([value],{...filter,badges:['op:critical','tracking:tracked']},{ready:false,codes:new Set()}).unknownCount,1);
 assert.equal(model.matchesAdvancedAmendment(value,{...filter,badges:['op:critical','tracking:tracked']},tracked),false);
});
test('filtro sem opções selecionadas não alarga anos/tipos e faceta ausente não muda recorte',()=>{
 const value=row(2026,5),filter=model.defaultAdvancedFilters([2026]);
 for(const changed of [{years:[]},{types:[]},{ministries:['uo:missing']},{programs:['other:2026:123']}])assert.equal(model.applyAdvancedAmendmentFilters([value],{...filter,...changed},tracked).rows.length,0);
 const html=renderToStaticMarkup(React.createElement(AmendmentsAdvancedFilters,{value:{...filter,ministries:['uo:missing']},onChange(){},rows:[value],years:[2026],tracking:tracked}));assert.match(html,/uo:missing/);assert.match(html,/indisponível neste retrato/);
});
test('consulta e PDF usam mesmo conjunto exato e união territorial sem duplicar',()=>{
 const rows=[row(2026,6),row(2026,7,'RP6','PR','Curitiba'),row(2025,8)],filter={...model.defaultAdvancedFilters([2026]),territory:{states:['RO'],municipalities:[{uf:'RO',municipality:'Guajará-Mirim'},{uf:'PR',municipality:'Curitiba'}]}};
 const result=model.applyAdvancedAmendmentFilters(rows,filter,tracked).rows;
 const exported=pdf.selectAmendmentsPdfRows({rows:result,year:2026,years:filter.years,type:'RP6',territoryFilter:filter.territory});
 assert.deepEqual(exported.map(r=>r.amendment),result.map(r=>r.amendment));assert.equal(exported.length,2);
 const draft=model.cloneAdvancedFilters(filter);draft.years.push(2025);draft.territory.states.push('PR');assert.deepEqual(filter.years,[2026]);assert.deepEqual(filter.territory.states,['RO']);
});
test('carregador lê todas páginas e anos sem coletor; falha de página invalida ano inteiro',async()=>{
 const a=row(2026,10),b=row(2026,11),calls=[];
 const result=await loader.loadAmendmentFilterSnapshot({...scope,identity:'pages'}, {years:[2026,2025],types:['RP6','RP7']},async(action,extra)=>{
  calls.push(action);const {year,page}=extra.filter;
  if(action==='collectiveSnapshot')return {rows:[],partial:true,cacheStatus:'miss',sources:[]};
  if(year===2025){if(page===2)throw Error('page unavailable');return snapshot([row(2025,12)],year,1,2,true);}
  return snapshot(page===1?[a]:[b],year,page,2,page===1);
 });
 assert.deepEqual(result.rows.map(r=>r.amendment),[a.amendment,b.amendment]);assert.ok(result.missingYears.includes(2025));assert.equal(result.partial,true);assert.ok(calls.every(action=>['unifiedSearch','collectiveSnapshot'].includes(action)));
});
test('miss não fica em cache; usuário, tenant e autoria isolam leituras; rich coletivo só explícito',async()=>{
 let reads=0;const read=async()=>{reads++;return {rows:[],cacheStatus:'miss',partial:true,sources:[]};};
 for(let i=0;i<2;i++)await loader.readCollectiveFilterYear({...scope,identity:'miss'},2026,read);assert.equal(reads,2);
 for(const changed of [{user:'other'},{tenant:'other'},{identity:'other'}])await loader.readCollectiveFilterYear({...scope,...changed},2026,read);assert.equal(reads,5);
 cache.writeAmendmentsCache('collective',[scope.user,scope.tenant,scope.identity,2026,'full'],{rows:[],partial:true,sources:[]});
 await loader.readCollectiveFilterYear(scope,2026,()=>{throw Error('must reuse explicit position');});
});
test('contexto legado sem identidade não é restaurado nem persistido',()=>{
 cache.writeAmendmentsCache('context',['legacy','tenant'],{name:'Synthetic',years:[2026]});assert.equal(cache.peekAmendmentsCache('context',['legacy','tenant']),undefined);
});

test('leituras pendentes e invalidação não contaminam outro tenant/autoria',async()=>{
 const own={...scope,identity:'pending-a'},other={...scope,tenant:'different-tenant',identity:'pending-b'};let release;
 const pending=loader.readCollectiveFilterYear(own,2026,()=>new Promise(resolve=>{release=resolve;}));
 cache.clearAmendmentsCachePrefix('collective-read',[own.user,own.tenant,own.identity]);
 const fresh={rows:[],partial:true,cacheStatus:'partial',sources:[],contentHash:'new-position'};
 await loader.readCollectiveFilterYear(other,2026,async()=>fresh);
 release({rows:[],partial:true,cacheStatus:'partial',sources:[],contentHash:'old-position'});await pending;
 assert.equal(cache.peekAmendmentsCache('collective-read',[own.user,own.tenant,own.identity,2026]),undefined);
 assert.equal(cache.peekAmendmentsCache('collective-read',[other.user,other.tenant,other.identity,2026]).contentHash,'new-position');
});

test('ministério Saúde e ficha compartilham vínculo oficial LOA2026 sem fundir UO ou outro ano',async()=>{
 const {officialMinistryForBudgetUnit}=await server.ssrLoadModule('/app/amendment-prototype-model.ts');
 assert.equal(officialMinistryForBudgetUnit(2026,'36901').code,'36000');assert.equal(officialMinistryForBudgetUnit(2025,'36901'),null);assert.equal(officialMinistryForBudgetUnit(2026,'36902'),null);
 const values=[row(2026,20),row(2026,21),row(2025,22)],filter={...model.defaultAdvancedFilters([2026,2025]),ministries:['ministry:36000']};
 assert.equal(model.applyAdvancedAmendmentFilters(values,filter,tracked).rows.length,2);assert.ok(model.amendmentFacetIdentities(values[0]).ministries.has('uo:36901'));
});
test('badge acompanhamento indisponível não mostra contagem zero',()=>{
 const value={...model.defaultAdvancedFilters([2026]),badges:['tracking:tracked']};
 const html=renderToStaticMarkup(React.createElement(AmendmentsAdvancedFilters,{value,onChange(){},rows:[row(2026,23)],years:[2026],tracking:{ready:false,codes:new Set()}}));
 assert.match(html,/Em acompanhamento · indisponível/);assert.doesNotMatch(html,/Em acompanhamento · indisponível \(0\)/);
});
test('RP6 utilizável e coletivas ausentes no mesmo ano mantêm RP6 com lacuna específica no PDF',async()=>{
 const value=row(2026,24),filter={...model.defaultAdvancedFilters([2026]),types:['RP6','RP7']};
 const result=await loader.loadAmendmentFilterSnapshot({...scope,identity:'partial-kind'},filter,async(action)=>action==='collectiveSnapshot'?{rows:[],partial:true,cacheStatus:'miss',sources:[]}:snapshot([value],2026));
 assert.deepEqual(result.rows.map(r=>r.amendment),[value.amendment]);assert.deepEqual(result.missingYears,[2026]);assert.equal(result.usable,1);
 const input={name:'Sintético',year:2026,years:filter.years,type:'RP6, RP7',query:'',rows:result.rows,sources:[],generatedAt:1,partial:true,stale:false,missingYears:result.missingYears,filterWarnings:result.messages,options:{theme:'dark',indicators:true,charts:false,amendments:true,proposals:false,limits:false}};
 const html=pdf.buildAmendmentsPdfHtml(input);assert.match(html,/tipos coletivos selecionados/);assert.match(html,/Retratos disponíveis desses anos permanecem incluídos/);assert.doesNotMatch(html,/Esses anos não entram nos totais/);assert.match(html,new RegExp(value.amendment));
 const unknown=model.applyAdvancedAmendmentFilters([value],{...filter,badges:['tracking:tracked']},{ready:false,codes:new Set()});
 const noMatches=pdf.buildAmendmentsPdfHtml({...input,rows:unknown.rows,filterWarnings:unknown.messages});assert.match(noMatches,/Acompanhamento indisponível/);assert.match(noMatches,/Lacunas não confirmam ausência/);
});

test('acompanhamento com anos indisponíveis preserva verdade conhecida e desconhecido por exercício',()=>{
 const current=row(2026,30),historical=row(2025,31),tracking={ready:true,codes:new Set([current.amendment]),unavailableYears:new Set([2025])};
 const filter={...model.defaultAdvancedFilters([2026,2025]),badges:['tracking:tracked']};
 assert.equal(model.matchesAdvancedAmendment(current,filter,tracking),true);assert.equal(model.matchesAdvancedAmendment(historical,filter,tracking),null);
 assert.equal(model.matchesAdvancedAmendment(row(2026,32),filter,tracking),false);
 const result=model.applyAdvancedAmendmentFilters([current,historical],filter,tracking);assert.equal(result.rows.length,1);assert.equal(result.unknownCount,1);
 const html=renderToStaticMarkup(React.createElement(AmendmentsAdvancedFilters,{value:filter,onChange(){},rows:[historical],years:[2026,2025],tracking}));assert.match(html,/Em acompanhamento · indisponível/);assert.doesNotMatch(html,/Em acompanhamento · indisponível \(0\)/);
});

test('dimensões múltiplas usam combobox com chips removíveis dentro do campo, sem checkboxes',async()=>{
 const {AmendmentFilterMultiselect}=await server.ssrLoadModule('/app/amendments-advanced-filters.tsx');
 const html=renderToStaticMarkup(React.createElement(AmendmentFilterMultiselect,{label:'Estados inteiros',options:[{value:'RO',label:'Rondônia'},{value:'PR',label:'Paraná'}],selected:['RO','PR'],onChange(){}}));
 assert.match(html,/role="combobox"/);assert.match(html,/aria-expanded="false"/);assert.equal((html.match(/class="advanced-filter-chip"/g)||[]).length,2);assert.match(html,/Remover Rondônia de Estados inteiros/);assert.match(html,/Remover Paraná de Estados inteiros/);assert.doesNotMatch(html,/type="checkbox"/);
});

test('critérios removidos não permanecem ocultos no matcher ou relatório; valores financeiros ficam intactos',()=>{
 const value=row(2026,40),filter={...model.defaultAdvancedFilters([2026]),badges:['coverage:confirmed','op:critical']};
 const legacy={...filter,badgeMode:'all',execution:'committed-unpaid',coverage:'limited',payment:'paid'};
 assert.equal(model.matchesAdvancedAmendment(value,legacy,tracked),true);
 const labels=model.advancedFilterLabels(legacy,[value],tracked).join(' ');assert.match(labels,/Badges: qualquer selecionada/);assert.doesNotMatch(labels,/todas as selecionadas|Empenhado sem pagamento|Cobertura limitada dos indicadores/);
 const html=renderToStaticMarkup(React.createElement(AmendmentsAdvancedFilters,{value:filter,onChange(){},rows:[value],years:[2026],tracking:tracked}));assert.match(html,/Badges e situações/);assert.doesNotMatch(html,/Combinação de badges|Etapa da execução|Cobertura dos indicadores|aria-label="Pagamentos"/);
 const zero={...value,financial:{...value.financial,metrics:{...value.financial.metrics,paid:metric(0)}}};
 assert.equal(model.matchesAdvancedAmendment(zero,legacy,tracked),true);assert.equal(zero.financial.metrics.paid.amount,0);assert.equal(value.financial.metrics.paid.amount,10);
});

test('rascunho de busca/anos/tipos/território não altera consulta ou PDF antes de aplicar',()=>{
 const a=row(2026,50),b=row(2025,51),applied={...model.defaultAdvancedFilters([2026]),search:a.amendment};
 const next={...model.cloneAdvancedFilters(applied),years:[2025],types:['RP7'],search:b.amendment,territory:{states:['PR'],municipalities:[]}};
 const draft=model.stageAdvancedFilters(applied,next,'owner-a');
 assert.equal(model.editableAdvancedFilters(applied,draft,'owner-a').search,b.amendment);
 assert.deepEqual(applied.years,[2026]);assert.deepEqual(applied.types,['RP6']);assert.deepEqual(applied.territory.states,[]);assert.equal(applied.search,a.amendment);
 const visible=model.applyAdvancedAmendmentFilters([a,b],applied,tracked).rows;
 assert.deepEqual(visible.map(r=>r.amendment),[a.amendment]);assert.deepEqual(pdf.selectAmendmentsPdfRows({rows:visible,year:2026,years:applied.years,territoryFilter:applied.territory}).map(r=>r.amendment),[a.amendment]);
 next.years.push(2024);assert.deepEqual(draft.value.years,[2025]);
});
test('limpar somente rascunho preserva anos e critério aplicado; trocar escopo/navegação descarta edição antiga',()=>{
 const applied={...model.defaultAdvancedFilters([2026]),search:'202699990050',ministries:['ministry:36000']};
 const cleared=model.stageAdvancedFilters(applied,model.defaultAdvancedFilters([2025]),'owner-a');
 assert.deepEqual(cleared.value.years,[2025]);assert.equal(cleared.value.search,'');assert.equal(applied.search,'202699990050');
 assert.strictEqual(model.editableAdvancedFilters(applied,cleared,'owner-b'),applied);
 const navigated={...applied,search:'202699990051'};assert.strictEqual(model.editableAdvancedFilters(navigated,cleared,'owner-a'),navigated);
 assert.equal(model.editableAdvancedFilters(applied,cleared,'owner-a').search,'');
});
test('Aplicar fica abaixo de Limpar, diferencia rascunho e carregamento sem esconder campos editados',()=>{
 const value={...model.defaultAdvancedFilters([2026]),search:'rascunho'};
 const render=extra=>renderToStaticMarkup(React.createElement(AmendmentsAdvancedFilters,{value,onChange(){},onApply(){},dirty:true,rows:[],years:[2026],tracking:tracked,...extra}));
 const edited=render({});assert.ok(edited.indexOf('Limpar filtros avançados')<edited.indexOf('>Aplicar</button>'));assert.match(edited,/Alterações não aplicadas/);assert.match(edited,/value="rascunho"/);
 const busy=render({applying:true});assert.match(busy,/disabled=""[^>]*>Carregando consulta…/);assert.match(busy,/Você pode continuar editando/);assert.match(busy,/value="rascunho"/);
 const unchanged=render({dirty:false});assert.match(unchanged,/disabled=""[^>]*>Aplicar<\/button>/);
});

test('exportação da consulta carregada usa mesma posição sem nova leitura e preserva lacunas de tipos',()=>{
 const a=row(2026,60),individual={year:2026,rows:[a],result:snapshot([a],2026)},filter={...model.defaultAdvancedFilters([2026]),types:['RP6','RP7']};
 const data=loader.loadedAmendmentFilterSnapshot(filter,[individual],[]);
 assert.equal(data.usable,1);assert.deepEqual(data.rows.map(r=>r.amendment),[a.amendment]);assert.deepEqual(data.missingYears,[2026]);assert.equal(data.generatedAt,individual.result.generatedAt);assert.ok(data.messages.some(message=>message.includes('coletivo')));
 assert.equal(typeof data.then,'undefined');
});
