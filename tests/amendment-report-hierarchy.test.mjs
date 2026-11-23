import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
const server=await createServer({configFile:false,resolve:{alias:{'@':process.cwd()}},plugins:[react()],cacheDir:'.local/fns-hierarchy-ui/unit-cache',server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
after(()=>server.close());
const {projectReportHierarchy,reportCnpj,reportMoney}=await server.ssrLoadModule('/app/amendment-report-projection.ts');
const {AmendmentReportHierarchy,AmendmentReportObservations}=await server.ssrLoadModule('/app/amendment-report-hierarchy.tsx');
const {AmendmentReportAutocomplete}=await server.ssrLoadModule('/app/amendment-report-autocomplete.tsx');
const code='202699990001';
const record={id:'proposta-901',source:'parcerias',amendment:code,year:2026,beneficiary:'Entidade fictícia',beneficiaryDocument:'00000000000001',status:'Em análise',date:'2026-06',amount:501,detail:'Valor global da proposta, não pagamento.',objectStage:'proposal'};
test('identidade da operação precede o beneficiário nas duas ordens e não escolhe valor',()=>{
  for(const observations of [[record,{...record,amount:702,beneficiaryDocument:'00000000000002'}],[{...record,amount:702,beneficiaryDocument:'00000000000002'},record]]){
    const model=projectReportHierarchy(code,2026,observations);
    assert.equal(model.groups.length,1);assert.equal(model.operationCount,1);
    assert.equal(model.groups[0].conflict,true);assert.equal(model.groups[0].cnpj,null);
    assert.equal(model.groups[0].operations[0].observations.length,2);
    const html=renderToStaticMarkup(React.createElement(AmendmentReportHierarchy,{amendment:code,year:2026,rows:observations,onRecord:()=>{}}));
    assert.match(html,/beneficiários divergentes/);assert.match(html,/501,00/);assert.match(html,/702,00/);
    assert.match(html,/Observações distintas; ver evidências/);assert.doesNotMatch(html,/há \d+ dias|aplicação direta confirmada/i);
  }
});
test('mesmo CNPJ completo agrupa; documentos e valores agregados não viram propostas',()=>{
  const indication={...record,id:'vinculo-1',objectStage:'indication',beneficiaryRole:'indication',beneficiaryAmount:800};
  const document={...record,source:'transparencia',id:'doc1',documentCode:'2026OB000001',beneficiaryRole:'execution'};
  const total={...record,source:'transparencia',id:'total',paid:100};
  const model=projectReportHierarchy(code,2026,[record,record,{...record,id:'proposta-902',beneficiaryDocument:'00.000.000/0000-01'},indication,document,total]);
  assert.equal(model.groups.length,1);assert.equal(model.operationCount,2);assert.equal(model.groups[0].indications.length,1);
  assert.equal(model.documents.length,1);assert.equal(model.other.length,1);assert.match(model.groups[0].label,/Entidade fictícia/);
  assert.equal(reportCnpj('00.000.000/0000-0'),null);
});
test('nomes iguais não unem fontes sem CNPJ e recortes divergentes não entram',()=>{
  const noDoc={...record,beneficiaryDocument:undefined};
  const model=projectReportHierarchy(code,2026,[noDoc,{...noDoc,source:'investsus-fns'},{...record,year:2025},{...record,amendment:'202699990002'}]);
  assert.equal(model.groups.length,2);assert.equal(model.operationCount,2);
});
test('destino do registro apresenta todas as variantes e não promove FNS a pagamento da emenda',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentReportObservations,{records:[record,{...record,amount:702}]}));
  assert.match(html,/2 observações/);assert.match(html,/501,00/);assert.match(html,/702,00/);
  assert.equal(reportMoney(null),'Não informado');assert.match(reportMoney(0),/0,00/);
});
test('autocomplete possui label, descrição e limpeza explícita com opção selecionada publicada',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentReportAutocomplete,{label:'Ação',value:'2E89',options:[{key:'2E89',label:'2E89'}],allLabel:'Todas as ações',emptyLabel:'Sem ação identificada',onChange:()=>{}}));
  assert.match(html,/<label[^>]*for=/);assert.match(html,/role="combobox"/);assert.match(html,/aria-describedby=/);
  assert.match(html,/aria-label="Limpar Ação"/);assert.match(html,/value="2E89"/);
});

test('autocomplete desabilitado anuncia ARIA e desabilita input/acionador nativos',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentReportAutocomplete,{label:'Ação',value:'all',options:[],disabled:true,allLabel:'Todas as ações',emptyLabel:'Sem ação identificada',onChange:()=>{}}));
  const input=html.match(/<input\b[^>]*role="combobox"[^>]*>/)?.[0];
  assert.ok(input);assert.match(input,/\sdisabled(?:="")?(?=\s|>)/);assert.match(input,/aria-disabled="true"/);
  assert.match(input,/aria-describedby=/);assert.match(html,/<button[^>]*data-slot="input-group-button"[^>]*disabled/);
});

const {emptyReportFilters,filterAmendmentReportPage}=await server.ssrLoadModule('/app/amendment-report-filters.ts');
test('filtros locais usam apenas emendas e observações publicadas da página',()=>{
  const classification={...record,source:'transparencia',beneficiary:'Cidade Á',officialClassification:true,actionCode:'2E89',detail:'Localidade: Distrito Um.'};
  const indication={...record,beneficiaryRole:'indication',detail:'Valor destinado. Município: Cidade B; UF: RO.',budgetUnit:'36901'};
  const execution={...classification,documentCode:'2026OB000002',beneficiaryRole:'execution',beneficiary:'Favorecido',detail:'Localidade: Cidade falsa.'};
  const proposal={...record,detail:'Município: Texto de proposta; UF: RO.'};
  const amendment={amendment:code,essential:{year:2026},programIdentities:[{key:'siop:2026:5018',name:'Programa fictício',code:'5018'}],rows:[
    classification,indication,execution,proposal,{...classification,year:2025,beneficiary:'Outro exercício',actionCode:'2E90'},
    {...classification,amendment:'202699990099',beneficiary:'Outra emenda'},
    {...classification,beneficiary:'00.000.000/0000-01',detail:'Localidade: Não informada.'},
  ]};
  const unclassified={amendment:'202699990002',rows:[]};
  const page=filterAmendmentReportPage([amendment,unclassified],emptyReportFilters);
  assert.deepEqual(page.options.action,[{key:'2E89',label:'2E89'}]);
  assert.deepEqual(page.options.locality.map(option=>option.key),['cidade a','cidade b','distrito um']);
  assert.deepEqual(page.options.ministry,[{key:'36000',label:'Órgão 36000 · UO 36901'}]);
  const filters={program:'siop:2026:5018',action:'2E89',locality:'cidade b',ministry:'36000'};
  assert.deepEqual(filterAmendmentReportPage([amendment,unclassified],filters).rows,[amendment]);
  const empty=filterAmendmentReportPage([amendment,unclassified],{...filters,action:'unidentified'});
  assert.deepEqual(empty.rows,[]);
  assert.deepEqual(empty.options,page.options);
  assert.deepEqual(filterAmendmentReportPage([amendment,unclassified],{...emptyReportFilters,program:'unidentified'}).rows,[unclassified]);
});


test('intervalo local usa a data oficial mais recente e exclui pagamento sem data confirmada',()=>{
  const rows=[
    {amendment:code,lastPaymentDate:'2026-11-01',rows:[]},
    {amendment:'202699990002',lastPaymentDate:'2026-10-31',rows:[]},
    {amendment:'202699990003',lastPaymentDate:null,rows:[]},
  ];
  assert.deepEqual(filterAmendmentReportPage(rows,emptyReportFilters,'2026-11-01','2026-11-01').rows,[rows[0]]);
  assert.deepEqual(filterAmendmentReportPage(rows,emptyReportFilters,'','2026-10-31').rows,[rows[1]]);
  assert.deepEqual(filterAmendmentReportPage(rows,emptyReportFilters).rows,rows);
});
