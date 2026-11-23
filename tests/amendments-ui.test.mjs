import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import react from '@vitejs/plugin-react';
import {resolve} from 'node:path';

const server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:[{find:'@/lib/firebase',replacement:resolve('tests/fixtures/firebase-ui-test.ts')},{find:'@',replacement:process.cwd()}]},cacheDir:'.local/amendments-ui-test-cache',plugins:[react()],server:{middlewareMode:true,hmr:false,ws:false,watch:null}});
after(()=>server.close());
const {AmendmentResultCard,AmendmentLoadingStatus,SourceCoverageNotice,commitmentNumberLabel}=await server.ssrLoadModule('/app/amendments-view.tsx');
const {AmendmentFinancialSummary}=await server.ssrLoadModule('/app/amendment-financial-summary.tsx');
const {AmendmentDossierView}=await server.ssrLoadModule('/app/amendment-dossier-view.tsx');
const {AmendmentDetailNavigation}=await server.ssrLoadModule('/app/amendment-detail-navigation.tsx');
const {AmendmentBreadcrumb,nextAmendmentTrail}=await server.ssrLoadModule('/app/amendment-breadcrumb.tsx');
const {parseSiopRecordId}=await server.ssrLoadModule('/app/amendment-siop-record-tooltip.tsx');
const {AmendmentDetailList}=await server.ssrLoadModule('/app/amendment-detail-pagination.tsx');
const {AmendmentClientCache}=await server.ssrLoadModule('/app/amendment-client-cache.ts');
const {formatOriginalPayload,siopRecordFromOriginalPayload}=await server.ssrLoadModule('/app/amendment-raw-payloads.tsx');
const {formatCnpj,formatCnpjInText}=await server.ssrLoadModule('/lib/format-cnpj.ts');
const {formatAmendmentMoney,formatAmendmentMoneyString,formatAmendmentMoneyText}=await server.ssrLoadModule('/lib/format-amendment-money.ts');
const {CollectiveCard,collectiveBeneficiaryProfile}=await server.ssrLoadModule('/app/amendments-collective-view.tsx');
const {AmendmentsAlertsPage}=await server.ssrLoadModule('/app/amendments-alerts-page.tsx');

test('páginas de alertas distinguem programas e movimentações sem afirmar lista vazia antes da leitura',()=>{
  for(const [kind,title] of [['programs','Alertas de programas'],['amendments','Alertas de emendas']]){
    const html=renderToStaticMarkup(React.createElement(AmendmentsAlertsPage,{tenantId:'tenant-test',kind}));
    assert.ok(html.includes(title));
    assert.ok(html.includes('Carregando alertas'));
    assert.ok(!html.includes('Nenhuma novidade no retrato disponível'));
  }
});

const row={id:'202643600007',amendment:'202643600007',rows:[],paymentStatus:'Pagamento registrado',paid:100,committed:150,settled:120,lastPaymentDate:'2026-11-10',essential:{rp:'RP6',year:2026,amendment:'202643600007',budgetUnits:[],beneficiaries:['Cidade A','Cidade B'],commitments:[],liquidations:[],payments:[],totalPaid:100,clientAttributedPaid:100,clientAttributionStatus:'Autoria confirmada'},conflicts:[]};
const financialMetric=(amount,formula='Regra auditável.')=>({amount,coverage:'confirmed',formula,included:[],excluded:[]});

test('card responsivo replica hierarquia do relatório e usa resumo provisório',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,disabled:false,onOpen:()=>{}}));
  assert.equal((html.match(/ver detalhes/g)||[]).length,1);
  assert.equal((html.match(/<button\b/g)||[]).length,1);
  assert.equal((html.match(/R\$\s*100,00/g)||[]).length,1);
  assert.match(html,/Resumo da emenda — conteúdo em preparação/);
  assert.match(html,/0 operações e 0 destinações/);
  assert.doesNotMatch(html,/UO:|Abrir detalhes|min-w-\[1100px\]/);
  assert.doesNotMatch(html,/Último pagamento|Referências nas fontes/);
  assert.match(html,/amendment-report-card/);
  assert.match(html,/data-tone="ok"/);
  assert.match(html,/Empenhado/);
  assert.match(html,/Liquidado/);
  assert.match(html,/class="amendment-report-card cartao k-ok"/);
  assert.match(html,/<div class="topo">/);
  assert.match(html,/<div class="vals"/);
  assert.match(html,/<p class="txt">/);
  assert.match(html,/<span class="ver">/);
});

test('card exibe a consolidação financeira e alerta o excesso sem chamá-lo de disponibilidade',()=>{
  const financial={amendment:'202643600006',paidIncludesRemains:true,reconciliationAlert:'As indicações publicadas excedem a dotação confirmada. O excesso é não reconciliado e não representa recurso disponível.',sourceCoverage:[],metrics:{budget:financialMetric(430000),indications:financialMetric(630000),proposals:financialMetric(430000),committed:financialMetric(430000),paidInYear:financialMetric(0),remainsPaid:financialMetric(0),paid:financialMetric(0),withoutCommitment:financialMetric(0),withoutIndication:financialMetric(0),excessIndication:financialMetric(200000)}};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,amendment:'202643600006',financial},disabled:false,onOpen:()=>{}}));
  for(const label of ['Dotação atual','Indicações publicadas','Propostas vigentes','Empenhado','Pago','Sem empenho','Sem indicação','Indicações acima da dotação'])assert.match(html,new RegExp(label));
  assert.match(html,/R\$\s*630\.000,00/);assert.match(html,/R\$\s*200\.000,00/);
  assert.match(html,/não representa recurso disponível/);
});

test('card mantém indicadores limpos e ficha detalhada explica ausência sem fabricar saldo',()=>{
  const unavailable=financialMetric(null,'Soma das classificações únicas da dotação vigente.');unavailable.coverage='unavailable';
  const committed=financialMetric(5633738,'Total empenhado consolidado pelo Portal da Transparência.');
  const derived=financialMetric(null,'Sem empenho = máximo(dotação − empenhado, 0).');derived.coverage='partial';
  const financial={amendment:'202643600006',paidIncludesRemains:true,reconciliationAlert:null,sourceCoverage:[{source:'siop',status:'not_configured',message:'Complemento SIOP não ativado; consulta pública disponível.'},{source:'transparencia',status:'ok',message:'Última coleta concluída.'}],metrics:{budget:unavailable,indications:financialMetric(5862622),proposals:unavailable,committed,paidInYear:financialMetric(38671),remainsPaid:financialMetric(0),paid:financialMetric(38671),withoutCommitment:derived,withoutIndication:derived,excessIndication:derived}};
  const card=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:{...row,financial},disabled:false,onOpen:()=>{}}));
  assert.doesNotMatch(card,/Como foi calculado|Razão neste retrato|Complemento SIOP não ativado/);
  const detail=renderToStaticMarkup(React.createElement(AmendmentFinancialSummary,{financial}));
  assert.match(detail,/Como foi calculado: Dotação atual/);
  assert.match(detail,/Razão neste retrato:/);
  assert.match(detail,/Complemento SIOP não ativado/);
  assert.match(detail,/Cálculo bloqueado porque dotação não possui confirmação completa/);
  assert.match(detail,/bloqueio evita fabricar saldos/);
});

test('painel exibe causa segura e identificadores para rastrear falha de fonte',()=>{
  const coverage={source:'investsus-fns',status:'error',message:'Nenhuma emenda pôde ser atualizada.',connectorRunId:'run-2026-investsus-fns',operationId:'operation-1',retryAfterAt:'2026-11-24T12:00:00Z',failedTargets:[{code:'202643600007',reason:'unavailable',failureCode:'HTTP_429_RATE_LIMITED',message:'O portal limitou temporariamente as consultas com HTTP 429.',failureId:'a'.repeat(20)}]};
  const html=renderToStaticMarkup(React.createElement(SourceCoverageNotice,{coverage}));
  assert.match(html,/Emenda 202643600007/);
  assert.match(html,/HTTP_429_RATE_LIMITED/);
  assert.match(html,/aaaaaaaaaaaaaaaaaaaa/);
  assert.match(html,/run-2026-investsus-fns/);
  assert.match(html,/operation-1/);
});

test('painel distingue continuação pendente de falha do FNS',()=>{
  const coverage={source:'investsus-fns',status:'partial',message:'A coleta continuará.',deferredTargets:[{code:'202643600008',reason:'deferred',failureCode:'COLLECTION_BUDGET_DEFERRED',message:'A consulta foi adiada pelo orçamento interno e continuará em uma próxima execução.',failureId:'b'.repeat(20)}]};
  const html=renderToStaticMarkup(React.createElement(SourceCoverageNotice,{coverage}));
  assert.match(html,/consulta pendente e retomável/);assert.match(html,/Emenda 202643600008/);assert.match(html,/COLLECTION_BUDGET_DEFERRED/);
  assert.doesNotMatch(html,/falha rastreável/);
});

test('card sem empenho usa sinalização crítica sem depender do tema',()=>{
  const pending={...row,paymentStatus:'Pagamento não informado',paid:0,committed:0,settled:0,lastPaymentDate:null};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:pending,disabled:false,onOpen:()=>{}}));
  assert.match(html,/data-tone="critical"/);
  assert.match(html,/Resumo da emenda — conteúdo em preparação/);
});

test('detalhes usam botão nativo acessível, sem botão envolvendo controles aninhados',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,disabled:false,onOpen:()=>{}}));
  assert.match(html,/<button[^>]*type="button"[^>]*aria-label="Abrir ficha completa da emenda 202643600007"/);
  assert.doesNotMatch(html,/<article[^>]*role="button"/);
  const disabled=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,disabled:true,onOpen:()=>{}}));
  assert.match(disabled,/<fieldset disabled/);
});

test('beneficiário não ocupa o resumo visual do card',()=>{
  const single={...row,essential:{...row.essential,beneficiaries:['12345678000190']}};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:single,disabled:false,onOpen:()=>{},onBeneficiary:()=>{}}));
  assert.doesNotMatch(html,/12\.345\.678\/0001-90/);
  assert.match(html,/Resumo da emenda — conteúdo em preparação/);
});

test('busca e atualização têm progresso visível e anunciado fora dos resultados',()=>{
  const search=renderToStaticMarkup(React.createElement(AmendmentLoadingStatus,{stage:'search'}));
  const sync=renderToStaticMarkup(React.createElement(AmendmentLoadingStatus,{stage:'sync'}));
  assert.match(search,/role="status"[^>]*aria-live="polite"/);
  assert.match(search,/Carregando emendas/);
  assert.match(sync,/Atualizando as fontes oficiais/);
});

test('número de empenho distingue consulta pendente, falta de documento e falha da fonte',()=>{
  assert.equal(commitmentNumberLabel([],100,true), 'Consultando documentos oficiais…');
  assert.match(commitmentNumberLabel([],100,false,'ok'),/Valor empenhado informado, mas a NE não foi localizada/);
  assert.match(commitmentNumberLabel([],100,false,'unavailable'),/Documentos do Portal indisponíveis/);
  assert.equal(commitmentNumberLabel(['257001000012026NE000001'],100,false,'ok'),'257001000012026NE000001');
});

test('dossiê mostra linha do tempo antes da linhagem técnica e elimina duplicações',()=>{
  const dossier={route:{sector:'education',agency:'26901',actions:[],applicationModes:[],expenseGroups:[],object:null,basis:'UO',coverage:[{source:'fnde',status:'not_connected',message:'Sem API',reason:'UO'}]},calculations:[{field:'paid',value:100,rule:'Portal',included:[],excluded:[]}],timeline:[{id:'1',date:'2026-11-10',stage:'Empenho',title:'Empenho',source:'transparencia',sourceRecordId:'2026NE000001',documentCode:'2026NE000001'}],objects:[],physicalExecution:{status:'not_connected',message:'Indisponível',projects:[]},accountability:{status:'not_connected',message:'Indisponível'}};
  const html=renderToStaticMarkup(React.createElement(AmendmentDossierView,{dossier,tenantId:'demo',year:2026,amendment:row.amendment,onSelectReference:()=>{},onSelectDocument:()=>{},cache:new AmendmentClientCache()}));
  assert.ok(html.indexOf('Linha do tempo')<html.indexOf('Cobertura das fontes'));
  assert.ok(html.indexOf('Evidência e payloads')<html.indexOf('Cobertura das fontes'));
  assert.ok(html.indexOf('Cobertura das fontes')<html.indexOf('Memória de cálculo'));
  assert.doesNotMatch(html,/Empenho · Empenho|registro 2026NE000001 · documento 2026NE000001/);
  assert.match(html,/<details[^>]*><summary[^>]*>Cobertura das fontes<\/summary>/);
  assert.doesNotMatch(html,/<details[^>]* open/);
  assert.match(html,/<button[^>]*>2026NE000001<\/button>/);
});

test('cache de detalhes é limpo e rejeita resposta anterior à atualização',()=>{
  const cache=new AmendmentClientCache();
  const first=cache.version;
  cache.write('details','tenant:2026:emenda',{paid:100},first);
  assert.deepEqual(cache.read('details','tenant:2026:emenda'),{paid:100});
  cache.clear();
  cache.write('details','tenant:2026:emenda',{paid:100},first);
  assert.equal(cache.read('details','tenant:2026:emenda'),undefined);
});

test('CNPJ e JSON original recebem formatação sem alterar o conteúdo',()=>{
  assert.equal(formatCnpj('12345678000190'),'12.345.678/0001-90');
  assert.equal(formatCnpjInText('Entidade 12345678000190'),'Entidade 12.345.678/0001-90');
  assert.equal(formatOriginalPayload('{"valor":1,"itens":[2]}'),'{\n  "valor": 1,\n  "itens": [\n    2\n  ]\n}');
});

test('registro composto do SIOP encontra o item e o beneficiário no payload original',()=>{
  const item={classificacao:{emenda:'43600009',exercicio:'2026',autor:'4360',programacao:'20.36901.10.302.5118.8535.0011',dotacao:'9999.6.1001.4440.6'},valor:{dotacao:100},detalhamento:[{classificacao:{beneficiario:'12345678000190'},valor:{beneficiario:50}},{classificacao:{beneficiario:'98765432000110'},valor:{beneficiario:40}}]};
  const payload=JSON.stringify({data:{itens:[item]}});
  const found=siopRecordFromOriginalPayload(payload,'43600009-20.36901.10.302.5118.8535.0011-9999.6.1001.4440.6-12345678000190');
  assert.equal(found.classificacao.emenda,'43600009');
  assert.equal(found.detalhamento.length,1);
  assert.equal(found.detalhamento[0].valor.beneficiario,50);
  assert.equal(siopRecordFromOriginalPayload(payload,'43600009-20.36901.10.302.5118.8535.0011-9999.6.1001.4440.6-00000000000000'),null);
});

test('valores de emendas aparecem em reais sem modificar números de documentos',()=>{
  assert.equal(formatAmendmentMoney(1234.56),'R$ 1.234,56');
  assert.equal(formatAmendmentMoney(0),'R$ 0,00');
  assert.equal(formatAmendmentMoneyString('1234.56'),'R$ 1.234,56');
  assert.equal(formatAmendmentMoneyString('Revisão necessária'),'Revisão necessária');
  assert.equal(formatAmendmentMoneyText('Documento 2026NE000001. Dotação: 1234.56; empenhado: 0; pago no exercício: 10. Valores consolidados.'),'Documento 2026NE000001. Dotação: R$ 1.234,56; empenhado: R$ 0,00; pago no exercício: R$ 10,00. Valores consolidados.');
});

test('listas do detalhe exibem dez registros por página',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentDetailList,{items:Array.from({length:11},(_,index)=>index+1),label:'registros',render:item=>React.createElement('p',{key:item},`Item ${item}`)}));
  assert.match(html,/Item 10/);
  assert.doesNotMatch(html,/Item 11/);
  assert.match(html,/Página 1 de 2/);
});

test('beneficiários coletivos exibem CNPJ formatado e dez itens por página',()=>{
  const links=Array.from({length:11},(_,index)=>({id:`origem-${index+1}`,amendment:row.amendment,type:'RP7',author:'Bancada',supporter:'Parlamentar',beneficiary:`Empresa ${index+1}`,beneficiaryDocument:'12345678000190',municipality:'Cidade',uf:'DF',reference:`Registro ${index+1}`,budgetUnit:'',relationship:'Indicação de beneficiário',indicated:100,committed:null,paid:null,cancelled:null,source:'SIOP',sourceUrl:'https://example.org/registro',date:''}));
  const html=renderToStaticMarkup(React.createElement(CollectiveCard,{links,year:2026,name:'Parlamentar',tenantId:'demo'}));
  assert.match(html,/12\.345\.678\/0001-90/);
  assert.match(html,/Empresa 10/);
  assert.doesNotMatch(html,/Empresa 11/);
  assert.match(html,/Página 1 de 2/);
  assert.match(html,/Caminho de navegação da emenda/);
});

test('caminho preserva origem relacionada e reinicia ao mudar de ramo ou emenda',()=>{
  const amendment={kind:'amendment',key:'202643600009'};
  const document={kind:'document',key:'doc-1',documentCode:'2026NE000001'};
  const beneficiary={kind:'beneficiary',key:'11155765000117'};
  const another={kind:'beneficiary',key:'22222222000122'};
  const path=nextAmendmentTrail(nextAmendmentTrail([amendment],document),beneficiary,true);
  assert.deepEqual(path,[amendment,document,beneficiary]);
  const html=renderToStaticMarkup(React.createElement(AmendmentBreadcrumb,{trail:path,onSelect:()=>{}}));
  assert.match(html,/Emenda 202643600009<\/button>/);
  assert.match(html,/Documento 2026NE000001<\/button>/);
  assert.match(html,/aria-current="page"[^>]*>Beneficiário 11\.155\.765\/0001-17/);
  assert.deepEqual(nextAmendmentTrail(path,another),[amendment,another]);
  assert.deepEqual(nextAmendmentTrail(path,amendment),[amendment]);
  assert.deepEqual(nextAmendmentTrail(path,{kind:'amendment',key:'202643600010'}),[{kind:'amendment',key:'202643600010'}]);
});

test('tooltip de registro SIOP separa os classificadores oficiais sem tratar códigos como valores',()=>{
  const parts=parseSiopRecordId('43600009-20.36901.10.302.5118.8535.0011-9999.6.1000.4441.6-11155765000117');
  assert.equal(parts?.length,14);
  assert.deepEqual(parts?.map(part=>part.label),['Emenda no SIOP (sem exercício)','Esfera orçamentária','Unidade orçamentária (UO)','Função','Subfunção','Programa','Ação','Localizador','IDOC','Identificador de uso (IDUSO)','Fonte de recursos','Natureza da despesa','Resultado primário (RP)','CNPJ do beneficiário indicado']);
  assert.deepEqual(parts?.map(part=>part.value),['43600009','20','36901','10','302','5118','8535','0011','9999','6','1000','4441','6','11.155.765/0001-17']);
  assert.equal(parseSiopRecordId('2026NE000001'),null);
});

test('ficha coletiva reúne nome e localidade somente por CNPJ idêntico na mesma emenda',()=>{
  const siop={beneficiary:'11.155.765/0001-17',beneficiaryDocument:'11155765000117',municipality:'',uf:'RO',source:'SIOP'};
  const transferegov={beneficiary:'FUNDO MUNICIPAL DE SAÚDE',beneficiaryDocument:'11155765000117',municipality:'PORTO VELHO',uf:'RO',source:'Transferegov'};
  const outro={beneficiary:'Outro fundo',beneficiaryDocument:'11155765000118',municipality:'Outra cidade',uf:'RO',source:'Transferegov'};
  const profile=collectiveBeneficiaryProfile([siop,transferegov,outro],'11.155.765/0001-17');
  assert.equal(profile.name,'FUNDO MUNICIPAL DE SAÚDE');
  assert.equal(profile.municipality,'PORTO VELHO');
  assert.equal(profile.uf,'RO');
  assert.deepEqual(profile.records,[siop,transferegov]);
  assert.equal(collectiveBeneficiaryProfile([transferegov],'FUNDO MUNICIPAL DE SAÚDE').records.length,0);
});

test('detalhes mantêm navegação sequencial sem menu lateral',()=>{
  const groups=[
    {title:'Emendas',items:[{target:{kind:'amendment',key:row.amendment},label:row.amendment}]},
    {title:'Documentos',items:[{target:{kind:'document',key:'doc-1'},label:'2026NE000001',description:'Empenho'}]},
    {title:'Beneficiários',items:[{target:{kind:'beneficiary',key:'12345678000190'},label:'12.345.678/0001-90'}]},
  ];
  const html=renderToStaticMarkup(React.createElement(AmendmentDetailNavigation,{groups,active:{kind:'document',key:'doc-1'},onSelect:()=>{}}));
  assert.match(html,/aria-label="Navegação sequencial do detalhe"/);
  assert.match(html,/aria-label="Item anterior"/);
  assert.match(html,/aria-label="Próximo item"/);
  assert.doesNotMatch(html,/Navegar por emendas, documentos e beneficiários|Filtrar itens do detalhe|2026NE000001|12\.345\.678\/0001-90/);
});
