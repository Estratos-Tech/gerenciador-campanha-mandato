import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:[{find:'@/lib/firebase',replacement:resolve('tests/fixtures/firebase-ui-test.ts')},{find:'@',replacement:process.cwd()}]},cacheDir:'.local/amendments-pdf-test-cache',plugins:[react()],server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
after(()=>server.close());
const {buildAmendmentsPdfHtml}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
const metric=(amount,coverage='confirmed')=>({amount,coverage,formula:'Evidência de teste.',included:[],excluded:[]});
const makeRow=(index)=>{
  const amendment=`20269999${String(index).padStart(4,'0')}`;
  return {id:amendment,amendment,rows:index===1?[{id:'proposta-interna-1',proposalId:'id-interno-1',source:'parcerias',amendment,year:2026,beneficiary:'Fundo <municipal>',beneficiaryDocument:'00000000000001',objectStage:'proposal',status:'Em análise',date:'2026-11-20',amount:500,detail:'Teste',payment:false}]:[],paymentStatus:'Não informado',paid:null,committed:null,settled:null,essential:{rp:'RP6',year:2026,amendment,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[],totalPaid:null,clientAttributedPaid:null,clientAttributionStatus:'Não informado'},conflicts:[],financial:{amendment,paidIncludesRemains:true,reconciliationAlert:null,sourceCoverage:[{source:'parcerias',status:'partial',message:'Cobertura parcial'}],metrics:{budget:metric(index===1?0:1000),indications:metric(500),proposals:metric(index===1?null:0,index===1?'unavailable':'confirmed'),committed:metric(100),paidInYear:metric(0),remainsPaid:metric(0),paid:metric(0),withoutCommitment:metric(900),withoutIndication:metric(500),excessIndication:metric(0),indicatedNotCommitted:metric(400)}}};
};
const base={name:'Parlamentar <exemplo>',year:2026,type:'RP6',query:'',rows:Array.from({length:25},(_,i)=>makeRow(i+1)),sources:[{source:'parcerias',status:'partial',message:'Cobertura parcial'}],generatedAt:Date.UTC(2026,10,24,9,43),partial:true,stale:false};
const options={theme:'light',indicators:true,charts:true,amendments:true,proposals:true,limits:true};

test('relatório usa todas as emendas do recorte, sem paginação nem IDs internos',()=>{
  const html=buildAmendmentsPdfHtml({...base,options});
  assert.match(html,/25 emendas no recorte/);
  assert.match(html,/Emenda 202699990001/);
  assert.match(html,/Emenda 202699990025/);
  assert.doesNotMatch(html,/proposta-interna-1/);
  assert.match(html,/Número oficial não publicado/);
  assert.match(html,/Fundo &lt;municipal&gt;/);
  assert.match(html,/Parlamentar &lt;exemplo&gt;/);
  assert.match(html,/Indisponível/);
  assert.match(html,/R\$\s*0,00/);
  assert.match(html,/Cobertura parcial/);
});

test('opções controlam seções e tema sem alterar o recorte',()=>{
  const html=buildAmendmentsPdfHtml({...base,options:{...options,theme:'dark',charts:false,proposals:false,limits:false}});
  assert.match(html,/color-scheme:dark/);
  assert.match(html,/25 emendas no recorte/);
  assert.doesNotMatch(html,/class="chart-row"/);
  assert.doesNotMatch(html,/class="proposal-block"/);
  assert.doesNotMatch(html,/<ul class="limits">/);
  assert.match(html,/Fontes do retrato/);
});

test('vínculo coletivo não vira atribuição pessoal nem limite de retrato antigo',()=>{
  const row=makeRow(26);
  row.essential.rp='RP7';
  delete row.financial;
  const html=buildAmendmentsPdfHtml({...base,type:'RP7',rows:[row],options});
  assert.match(html,/Vínculo institucional/);
  assert.match(html,/sem atribuição pessoal/);
  assert.doesNotMatch(html,/Retrato anterior sem projeção financeira completa/);
});

test('relatório de múltiplos exercícios registra a posição e a cobertura de cada ano',()=>{
  const html=buildAmendmentsPdfHtml({...base,years:[2026,2025],positions:[{year:2026,generatedAt:base.generatedAt},{year:2025,generatedAt:null}],missingYears:[2025],sources:[{source:'siop',year:2026,status:'ok',message:'Publicado'}],options});
  assert.match(html,/Relatório de emendas · 2026, 2025/);
  assert.match(html,/Exercício 2025 · coleta RP6: Não informada/);
  assert.match(html,/Anos \/ exercícios com lacunas:/);
  assert.match(html,/Exercício 2026 · SIOP/);
});

test('PDF limita códigos exatos à UF/município e exercício, sem homônimos de outra UF',()=>{
 const located=(index,municipality,uf,year=2026)=>{const row=makeRow(index);if(year!==2026){row.amendment=String(year)+row.amendment.slice(4);row.essential={...row.essential,year,amendment:row.amendment};}row.rows=[{id:'geo-'+index,source:'parcerias',amendment:row.amendment,year,municipality,uf,beneficiary:'',status:'',date:'',amount:null,payment:false,detail:''}];return row;};
 const rows=[located(1,'Cidade','RO'),located(2,'Outra','RO'),located(3,'Cidade','SC'),located(4,'Cidade','RO',2025)];
 const codes=territory=>[...buildAmendmentsPdfHtml({...base,rows,territory,options}).matchAll(/data-amendment="(\d{12})"/g)].map(match=>match[1]);
 assert.deepEqual(codes({uf:'RO',municipality:''}),rows.slice(0,2).map(row=>row.amendment));
 assert.deepEqual(codes({uf:'RO',municipality:'Cidade'}),[rows[0].amendment]);
 assert.deepEqual(codes({uf:'SC',municipality:'Cidade'}),[rows[2].amendment]);
 const subset=buildAmendmentsPdfHtml({...base,rows:[rows[1]],territory:{uf:'RO',municipality:''},options});
 assert.deepEqual([...subset.matchAll(/data-amendment="(\d{12})"/g)].map(m=>m[1]),[rows[1].amendment]);
});

test('PDF de emenda multimunicipal mostra só propostas do destino selecionado e conserva métricas parentais',()=>{
 const row=makeRow(1),a='00000000000001',b='00000000000002';
 const proposal=(id,doc,municipality)=>({id:'proposta-'+id,proposalId:id,proposalNumber:id,source:'parcerias',amendment:row.amendment,year:2026,beneficiary:'Entidade '+id,beneficiaryDocument:doc,beneficiaryRole:'proposal_recipient',objectStage:'proposal',municipality,uf:'RO',status:'Em análise',date:'2026-11-20',amount:100,amendmentAttributedAmount:100,payment:false,detail:''});
 row.rows=[proposal('local',a,'Cidade A'),proposal('foreign',b,'Cidade B'),proposal('unlocated',b,undefined)];
 const html=buildAmendmentsPdfHtml({...base,rows:[row],territory:{uf:'RO',municipality:'Cidade A'},options});
 assert.match(html,/Entidade local/);assert.doesNotMatch(html,/Entidade foreign|Entidade unlocated/);assert.match(html,/Totais da emenda completa/);assert.match(html,/2 registros de outros destinos ou sem atribuição territorial segura/);
});
test('proposta sem endereço não usa CNPJ com vários destinos ou sede de execução',async()=>{
 const {territorialReportRecords}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');const row=makeRow(1),doc='00000000000001';
 const proposal=(id,city)=>({id,source:'parcerias',amendment:row.amendment,year:2026,beneficiaryDocument:doc,beneficiaryRole:'proposal_recipient',objectStage:'proposal',municipality:city,uf:'RO',status:'Em análise',amount:100,beneficiary:'Entidade fictícia',payment:false,date:'',detail:''});
 row.rows=[proposal('a','Cidade A'),proposal('b','Cidade B'),proposal('unknown',undefined)];
 assert.deepEqual(territorialReportRecords(row,{uf:'RO',municipality:'Cidade A'}).map(r=>r.id),['a']);
 row.rows=[proposal('unknown',undefined),{...proposal('execution','Cidade A'),source:'transparencia',beneficiaryRole:'execution'}];assert.equal(territorialReportRecords(row,{uf:'RO',municipality:'Cidade A'}).length,0);
});

test('gráfico operacional do PDF territorial conta somente propostas atribuíveis, sem cobertura municipal fictícia',()=>{
 const row=makeRow(1);const proposal=(id,municipality)=>({id:'proposta-'+id,proposalId:id,proposalNumber:id,source:'parcerias',amendment:row.amendment,year:2026,beneficiary:'Entidade '+id,beneficiaryDocument:id==='local'?'00000000000001':'00000000000002',beneficiaryRole:'proposal_recipient',objectStage:'proposal',municipality,uf:'RO',status:'Em análise',date:'2026-11-20',amount:100,amendmentAttributedAmount:100,payment:false,detail:''});row.rows=[proposal('local','Cidade A'),proposal('foreign','Cidade B')];
 const html=buildAmendmentsPdfHtml({...base,rows:[row],territory:{uf:'RO',municipality:'Cidade A'},options});assert.match(html,/1 propostas vigentes com vínculo territorial seguro no recorte/);assert.doesNotMatch(html,/2 propostas vigentes com vínculo territorial seguro|emendas com cobertura completa de propostas/);assert.doesNotMatch(html,/Entidade foreign/);
});

test('fichas do PDF reutilizam resumo e mini dashboard da interface, sem metodologia repetida',async()=>{
 const {prototypeAmendment}=await server.ssrLoadModule('/app/amendment-prototype-model.ts');
 const row=makeRow(2);row.financial.metrics.budget=metric(123.45,'partial');
 const view=prototypeAmendment(row),html=buildAmendmentsPdfHtml({...base,rows:[row],options});
 const card=html.match(/<article class="amendment"[^>]*>([\s\S]*?)<\/article>/)[1];
 assert.match(card,/Mini dashboard da emenda completa/);assert.equal((card.match(/class="mini-metric /g)||[]).length,view.metrics.length);
 for(const item of view.metrics)assert.ok(card.includes(item.label));
 assert.match(card,/R\$\s*123,45/);assert.match(card,/>Parcial</);assert.match(card,/<h4>Resumo<\/h4>/);
 assert.ok(card.includes(view.summary.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;')));
 assert.doesNotMatch(card,/Totais da emenda completa;|registros de outros destinos|proposal-block|CNPJ|deduplic/);
 assert.match(html,/Como interpretar o relatório/);assert.match(html,/class="report-detail-table"/);assert.doesNotMatch(html,/class="proposal-group"/);
});

test('PDF direto incorpora fundo em todas as páginas e fontes Unicode, preservando o modelo do recorte',async()=>{
 const {readFileSync}=await import('node:fs');const {PDFDocument,PDFArray,PDFName,PDFDict,decodePDFRawStream}=await import('pdf-lib');
 const {generateAmendmentsPdf}=await server.ssrLoadModule('/app/amendments-pdf-document.ts');
 const fonts={regular:readFileSync('public/fonts/mandato/mandato-2.ttf'),bold:readFileSync('public/fonts/mandato/mandato-6.ttf')};
 for(const theme of ['dark','light']){
  const bytes=await generateAmendmentsPdf({...base,options:{...options,theme,charts:false,proposals:false}},fonts);
  const pdf=await PDFDocument.load(bytes);assert.ok(pdf.getPageCount()>1);assert.equal(pdf.getTitle(),'Relatório de emendas · 2026');
  for(const page of pdf.getPages()){
   const contents=page.node.Contents(),refs=contents instanceof PDFArray?contents.asArray():[contents];
   const operators=refs.map(ref=>new TextDecoder().decode(decodePDFRawStream(pdf.context.lookup(ref)).decode())).join('\n');
   assert.match(operators,theme==='dark'?/0\.027450980\d* 0\.043137254\d* 0\.086274509\d* rg/:/0\.956862745\d* 0\.972549019\d* 0\.988235294\d* rg/);
   const dictionary=page.node.Resources().lookup(PDFName.of('Font'),PDFDict);
   assert.ok(dictionary.entries().some(([,ref])=>pdf.context.lookup(ref).has(PDFName.of('ToUnicode'))));
  }
 }
});

test('mesmo filtro múltiplo rege lista, modelo, códigos HTML e totais sem duplicação de estado+cidade',async()=>{
 const {prepareAmendmentsReport,selectAmendmentsPdfRows}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
 const {matchesAmendmentTerritory}=await server.ssrLoadModule('/app/amendments-map-model.ts');
 const located=(index,city,uf)=>{const row=makeRow(index);row.rows=[{id:'geo-'+index,source:'parcerias',amendment:row.amendment,year:2026,municipality:city,uf,beneficiary:'Entidade '+city,status:'',date:'',amount:null,payment:false,detail:''}];return row;};
 const rows=[located(2,'Cidade','RO'),located(3,'Outra','RO'),located(4,'Cidade','SC'),located(5,'Curitiba','PR')];
 const territoryFilter={states:['RO'],municipalities:[{uf:'RO',municipality:'Cidade'},{uf:'PR',municipality:'Curitiba'}]};
 const input={...base,rows:[...rows,rows[0]],territoryFilter,options};const expected=rows.filter(row=>matchesAmendmentTerritory(row,territoryFilter)).map(row=>row.amendment);
 assert.deepEqual(selectAmendmentsPdfRows(input).map(row=>row.amendment),expected);
 assert.deepEqual(prepareAmendmentsReport(input).rows.map(row=>row.amendment),expected);
 assert.deepEqual([...buildAmendmentsPdfHtml(input).matchAll(/data-amendment="(\d{12})"/g)].map(m=>m[1]),expected);
 assert.equal(prepareAmendmentsReport(input).metrics.find(m=>m.key==='budget').amount,3000);
 const explicitEmpty={...input,territory:{uf:'RO',municipality:'Cidade'},territoryFilter:{states:[],municipalities:[]}};
 assert.equal(selectAmendmentsPdfRows(explicitEmpty).length,4);assert.equal(prepareAmendmentsReport(explicitEmpty).territoryLabel,'todos');
 assert.deepEqual(selectAmendmentsPdfRows({...base,rows,territory:{uf:'RO',municipality:'Cidade'}}).map(r=>r.amendment),[rows[0].amendment]);
 assert.throws(()=>selectAmendmentsPdfRows({...input,territoryFilter:{states:[],municipalities:[{uf:'',municipality:'Cidade'}]}}),/inválida/);
});
test('propostas na união de municípios não incluem outra localidade e filtro vazio explícito prevalece sobre foco legado',async()=>{
 const {territorialReportRecords}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
 const row=makeRow(2);row.rows=['RO','SC','PR'].map((uf,index)=>({id:'p-'+index,source:'parcerias',amendment:row.amendment,year:2026,municipality:uf==='PR'?'Curitiba':'Cidade',uf,beneficiary:'Entidade '+uf,beneficiaryDocument:'0000000000000'+(index+1),beneficiaryRole:'proposal_recipient',objectStage:'proposal',status:'Em análise',date:'',amount:100,payment:false,detail:''}));
 const filter={states:[],municipalities:[{uf:'RO',municipality:'Cidade'},{uf:'PR',municipality:'Curitiba'}]};
 assert.deepEqual(territorialReportRecords(row,filter).map(item=>item.id),['p-0','p-2']);
 const html=buildAmendmentsPdfHtml({...base,rows:[row],territoryFilter:filter,options});assert.match(html,/Entidade RO/);assert.match(html,/Entidade PR/);assert.doesNotMatch(html,/Entidade SC/);
});

test('download é cancelado antes de criar arquivo quando o escopo muda durante geração',async()=>{
 const {readFileSync}=await import('node:fs');const {downloadAmendmentsPdf}=await server.ssrLoadModule('/app/amendments-pdf-document.ts');
 const previousFetch=globalThis.fetch;let checks=0,requests=0;
 globalThis.fetch=async url=>{requests++;return {ok:true,arrayBuffer:async()=>readFileSync('public'+url)};};
 try{
  await assert.rejects(downloadAmendmentsPdf({...base,rows:[base.rows[0]],options:{...options,charts:false,proposals:false}},{canDownload:()=>++checks===1}),{name:'AbortError'});
  assert.equal(requests,2);assert.equal(checks,2);
  const controller=new AbortController();controller.abort();await assert.rejects(downloadAmendmentsPdf({...base,options},{signal:controller.signal}),{name:'AbortError'});assert.equal(requests,2);
 }finally{globalThis.fetch=previousFetch;}
});


test('relatório não conserva filtro ou rótulo de pagamentos legado',()=>{
 const html=buildAmendmentsPdfHtml({...base,onlyPaid:true,options});
 assert.doesNotMatch(html,/Com valor pago confirmado|Todos os pagamentos/);
 assert.equal((html.match(/data-amendment="/g)||[]).length,base.rows.length);
 assert.match(html,/Pago/);
});

test('tabela compartilhada conserva nove colunas e todas as linhas além da paginação do site',async()=>{
 const React=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const {AmendmentReportTable}=await server.ssrLoadModule('/app/amendment-report-table.tsx');
 const {projectAmendmentReportTable}=await server.ssrLoadModule('/app/amendment-report-table-model.tsx');
 const {prototypeAmendment}=await server.ssrLoadModule('/app/amendment-prototype-model.ts');
 const {prepareAmendmentsReport}=await server.ssrLoadModule('/app/amendments-pdf-report.ts');
 const row=makeRow(1),record=row.rows[0];row.rows=Array.from({length:15},(_,index)=>({...record,id:'proposal-'+index,proposalId:'id-'+index,proposalNumber:String(1000000000000+index),amount:100+index,amendmentAttributedAmount:100+index}));
 const view=prototypeAmendment(row),table=projectAmendmentReportTable(view,row.amendment);assert.equal(table.headings.length,9);assert.equal(table.recordCount,15);assert.equal(table.rows.filter(line=>!line.group).length,15);assert.ok(table.rows.every(line=>line.cells.length===9));
 const ui=renderToStaticMarkup(React.createElement(AmendmentReportTable,{view,amendment:row.amendment}));
 const uiRows=[...ui.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].filter(match=>match[1].includes('<td')).map(match=>[...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(cell=>cell[1].replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/\s/g,'')));
 assert.equal(uiRows.length,13);assert.deepEqual(uiRows,table.rows.slice(0,13).map(line=>line.cells.map(cell=>cell.replace(/\s/g,''))));
 const input={...base,rows:[row],options};const prepared=prepareAmendmentsReport(input);assert.deepEqual(prepared.amendments[0].detailTable,table);
 const html=buildAmendmentsPdfHtml(input);assert.equal((html.match(/data-kind="proposal"/g)||[]).length,15);assert.doesNotMatch(html,/proposal-group|Propostas e vínculos publicados|<h2>Propostas<\/h2>/);assert.match(html,/Detalhamento da emenda/);
});

test('detalhamento em cache é reutilizado apenas no mesmo escopo/ano/emenda e mantém métricas originais',async()=>{
 const {cachedAmendmentProposals}=await server.ssrLoadModule('/app/use-amendment-proposals.ts');
 const {withDetailedProposals}=await server.ssrLoadModule('/app/amendment-prototype-model.ts');
 const {writeAmendmentsCache}=await server.ssrLoadModule('/app/amendments-dashboard-cache.ts');
 const row=makeRow(2),cache={scope:['synthetic-user','synthetic-tenant','snapshot-hash']},key=[...cache.scope,2026,row.amendment];
 const detail={row,rows:[{...makeRow(1).rows[0],id:'enriched',amendment:row.amendment,paid:999}],sources:[],financialFacts:[]};
 writeAmendmentsCache('proposal-detail',key,detail);
 assert.equal(cachedAmendmentProposals(row,cache).rows.length,1);assert.equal(cachedAmendmentProposals(row,{scope:['other-user','other-tenant','snapshot-hash']}),null);
 const enriched=withDetailedProposals(row,cachedAmendmentProposals(row,cache));assert.strictEqual(enriched.financial,row.financial);assert.equal(enriched.financial.metrics.paid.amount,0);
 writeAmendmentsCache('proposal-detail',key,{...detail,rows:[{...detail.rows[0],year:2025}]});assert.equal(cachedAmendmentProposals(row,cache),null);
 writeAmendmentsCache('proposal-detail',key,{...detail,row:{...row,amendment:'202699990099'}});assert.equal(cachedAmendmentProposals(row,cache),null);
});

test('PDF remove comparação/barras/legenda e mantém situações, resumo, mini dashboard e tabela',()=>{
 const html=buildAmendmentsPdfHtml({...base,options});
 assert.doesNotMatch(html,/Comparação por emenda|chart-row|chart-legend|chart-line|mesma escala|As barras/);
 assert.match(html,/Propostas vigentes identificadas/);assert.match(html,/situation-list/);assert.match(html,/amendment-operational-summary/);assert.match(html,/Mini dashboard da emenda completa/);assert.match(html,/Detalhamento da emenda/);
 const without=buildAmendmentsPdfHtml({...base,options:{...options,charts:false}});assert.doesNotMatch(without,/Propostas vigentes identificadas|situation-list"/);assert.match(without,/Detalhamento da emenda/);
});
