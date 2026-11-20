import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {fixtureWebConfig,mockAuthMetadata} from './fixtures/firebase-web-config.mjs';

const originalEnvironment={VITE_DEPLOY_ENVIRONMENT:process.env.VITE_DEPLOY_ENVIRONMENT,VITE_FIREBASE_CONFIG:process.env.VITE_FIREBASE_CONFIG};
const originalFetch=globalThis.fetch;
globalThis.fetch=mockAuthMetadata(fixtureWebConfig());
process.env.VITE_DEPLOY_ENVIRONMENT='homologacao';
process.env.VITE_FIREBASE_CONFIG=JSON.stringify(fixtureWebConfig());
const server=await createServer({configFile:'vite.firebase.config.ts',server:{middlewareMode:true}});
after(async()=>{
  await server.close();
  globalThis.fetch=originalFetch;
  for(const [key,value] of Object.entries(originalEnvironment)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
const {AmendmentResultCard,AmendmentLoadingStatus,commitmentNumberLabel}=await server.ssrLoadModule('/../app/amendments-view.tsx');
const {AmendmentDossierView}=await server.ssrLoadModule('/../app/amendment-dossier-view.tsx');
const {AmendmentDetailNavigation}=await server.ssrLoadModule('/../app/amendment-detail-navigation.tsx');
const {AmendmentBreadcrumb,nextAmendmentTrail}=await server.ssrLoadModule('/../app/amendment-breadcrumb.tsx');
const {parseSiopRecordId}=await server.ssrLoadModule('/../app/amendment-siop-record-tooltip.tsx');
const {AmendmentDetailList}=await server.ssrLoadModule('/../app/amendment-detail-pagination.tsx');
const {AmendmentClientCache}=await server.ssrLoadModule('/../app/amendment-client-cache.ts');
const {formatOriginalPayload,siopRecordFromOriginalPayload}=await server.ssrLoadModule('/../app/amendment-raw-payloads.tsx');
const {formatCnpj,formatCnpjInText}=await server.ssrLoadModule('/../lib/format-cnpj.ts');
const {formatAmendmentMoney,formatAmendmentMoneyString,formatAmendmentMoneyText}=await server.ssrLoadModule('/../lib/format-amendment-money.ts');
const {CollectiveCard,collectiveBeneficiaryProfile}=await server.ssrLoadModule('/../app/amendments-collective-view.tsx');

const {AssistantWebhookAddress}=await server.ssrLoadModule('/../app/whatsapp-assistant-settings.tsx');

const row={id:'202643600007',amendment:'202643600007',rows:[],paymentStatus:'Pagamento registrado',paid:100,committed:150,settled:120,lastPaymentDate:'2026-11-10',essential:{rp:'RP6',year:2026,amendment:'202643600007',budgetUnits:[],beneficiaries:['Cidade A','Cidade B'],commitments:[],liquidations:[],payments:[],totalPaid:100,clientAttributedPaid:100,clientAttributionStatus:'Autoria confirmada'},conflicts:[]};

test('card responsivo tem uma ação, um valor e quantidade de beneficiários',()=>{
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row,disabled:false,onOpen:()=>{}}));
  assert.equal((html.match(/Ver detalhes/g)||[]).length,2); // rótulo acessível do card e botão visível
  assert.equal((html.match(/<button\b/g)||[]).length,1);
  assert.equal((html.match(/R\$\s*100,00/g)||[]).length,1);
  assert.match(html,/2 beneficiários/);
  assert.doesNotMatch(html,/UO:|Abrir detalhes|min-w-\[1100px\]/);
  assert.match(html,/10\/11\/2026/);
});

test('card abre por Enter e Espaço sem depender de hover',()=>{
  let opened=0,prevented=0;
  const element=AmendmentResultCard({row,disabled:false,onOpen:()=>{opened++;}});
  for(const key of ['Enter',' '])element.props.onKeyDown({key,preventDefault:()=>{prevented++;}});
  assert.equal(opened,2);assert.equal(prevented,2);assert.equal(element.props.tabIndex,0);
});

test('beneficiário único no card abre seu detalhe diretamente',()=>{
  const single={...row,essential:{...row.essential,beneficiaries:['12345678000190']}};
  const html=renderToStaticMarkup(React.createElement(AmendmentResultCard,{row:single,disabled:false,onOpen:()=>{},onBeneficiary:()=>{}}));
  assert.match(html,/12\.345\.678\/0001-90/);
  assert.match(html,/<button[^>]*>12\.345\.678\/0001-90<\/button>/);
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

test('navegação lateral reúne emendas, documentos e beneficiários com item ativo',()=>{
  const groups=[
    {title:'Emendas',items:[{target:{kind:'amendment',key:row.amendment},label:row.amendment}]},
    {title:'Documentos',items:[{target:{kind:'document',key:'doc-1'},label:'2026NE000001',description:'Empenho'}]},
    {title:'Beneficiários',items:[{target:{kind:'beneficiary',key:'12345678000190'},label:'12.345.678/0001-90'}]},
  ];
  const html=renderToStaticMarkup(React.createElement(AmendmentDetailNavigation,{groups,active:{kind:'document',key:'doc-1'},onSelect:()=>{}}));
  assert.match(html,/Navegar por emendas, documentos e beneficiários/);
  assert.match(html,/aria-label="Navegação do detalhe da emenda"/);
  assert.match(html,/aria-current="page"[^>]*>.*2026NE000001/);
  assert.match(html,/12\.345\.678\/0001-90/);
  assert.match(html,/aria-label="Item anterior"/);
  assert.match(html,/aria-label="Próximo item"/);
});

for(const projectId of ['campanha-ulissis-lima','campanha-ulissis-lima-hml']){
 test(`WhatsApp settings display the webhook of ${projectId}`,()=>{
  const html=renderToStaticMarkup(React.createElement(AssistantWebhookAddress,{projectId}));
  assert.ok(html.includes(`https://southamerica-east1-${projectId}.cloudfunctions.net/assistantWhatsAppWebhook`));
  const other=projectId==='campanha-ulissis-lima'?'campanha-ulissis-lima-hml':'campanha-ulissis-lima';
  assert.ok(!html.includes(`southamerica-east1-${other}.cloudfunctions.net`));
 });
}
test('WhatsApp settings cannot manufacture a webhook for an unknown Firebase project',()=>{
 assert.throws(()=>renderToStaticMarkup(React.createElement(AssistantWebhookAddress,{projectId:'unknown-project'})),/registered Firebase project/);
});
