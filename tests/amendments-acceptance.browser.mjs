import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {projectAmendmentFinancials}=require('../functions/lib/amendment-financial-projection');
const root=process.cwd(),out=path.join(root,'.local/emendas-acceptance/visual');await mkdir(out,{recursive:true});
const base=(code,rows,coverage)=>({id:code,amendment:code,rows,essential:{rp:'RP6',year:2026,amendment:code,budgetUnits:[],beneficiaries:[],commitments:[],payments:[]},conflicts:[],paid:null,committed:null,settled:null,paymentStatus:'Não informado',financial:projectAmendmentFinancials(code,rows,coverage)});
const code='202699990001';
const record=(id,extra={})=>({id,amendment:code,source:'parcerias',year:2026,beneficiary:'Entidade fictícia de validação',beneficiaryDocument:'00000000000001',beneficiaryRole:'proposal_recipient',status:'Aprovada',date:'',amount:200000,payment:false,detail:'Cenário fictício de validação.',...extra});
const coverage=[{source:'siop',status:'ok'},{source:'parcerias',status:'ok'},{source:'transparencia',status:'ok'}];
const scenarios=[
 ['critical',[record('p1',{proposalId:'1',proposalNumber:'1/2026',objectStage:'proposal',amendmentAttributedAmount:200000,status:'Proposta/Plano de Trabalho em Complementação',detail:'Último parecer: 2026-11-20',date:'2026-11-20',dateKind:'opinion'})]],
 ['financial',[record('p2',{proposalId:'2',objectStage:'proposal',amendmentAttributedAmount:200000,committed:200000,paid:0,status:'Empenhada'})]],
 ['direct',[record('43600000-P-D-total',{source:'siop',applicationMode:'90',operationKind:'direct_application',beneficiary:'Órgão executor fictício',beneficiaryDocument:undefined,beneficiaryRole:'direct_executor',budgetAmount:200000,committed:100000,paid:0,status:'Aplicação direta'})]],
 ['unavailable',[record('ind',{source:'siop',objectStage:'indication',beneficiaryRole:'indication',beneficiaryAmount:200000,budgetAmount:200000,status:'Indicação publicada'})]],
 ['without-proposal',[record('ind2',{source:'siop',objectStage:'indication',beneficiaryRole:'indication',beneficiaryAmount:200000,budgetAmount:200000,status:'Indicação publicada'})]],
 ['multi',[record('p3',{proposalId:'3',objectStage:'proposal',amendmentAttributedAmount:100000,status:'Proposta/Plano de Trabalho em Complementação'}),record('p4',{proposalId:'4',objectStage:'proposal',amendmentAttributedAmount:100000,beneficiary:'Outro fundo fictício',beneficiaryDocument:'00000000000002'})]],
];
const scenarioRows=scenarios.map(([name,rows],index)=>{
 const amendment=`20269999000${index+1}`,own=rows.map(r=>({...r,amendment}));
 const row=base(amendment,own,name==='unavailable'?[{source:'siop',status:'ok'},{source:'parcerias',status:'unavailable'}]:coverage);
 if(name==='without-proposal')row.financial.metrics.proposals={amount:0,coverage:'confirmed',formula:'Consulta completa fictícia confirmou zero propostas.',included:[],excluded:[]};
 return {...row,reviewScenario:name};
});
let rows=scenarioRows,label='dados fictícios';
if(process.env.AMENDMENTS_REVIEW_SNAPSHOT){rows=JSON.parse(await readFile(process.env.AMENDMENTS_REVIEW_SNAPSHOT,'utf8'));label='snapshot sanitizado de 24/11 + consultas públicas dirigidas; identidades sanitizadas não são reconciliadas com CNPJs reais';}
const reviewSources=process.env.AMENDMENTS_REVIEW_SNAPSHOT?rows.find(row=>row.amendment==='202643600012')?.financial?.sourceCoverage||[]:[];
if(process.env.AMENDMENTS_FNAS_REVIEW_ROWS){
 const transfers=JSON.parse(await readFile(process.env.AMENDMENTS_FNAS_REVIEW_ROWS,'utf8'));
 const original=rows.find(row=>row.amendment==='202643600012');
 if(!original||!transfers.length)throw Error('Revisão FNAS sem emenda 012 ou repasses vinculados.');
 scenarioRows.push({...original,rows:transfers,financial:{...original.financial,sourceCoverage:[...original.financial.sourceCoverage.filter(source=>source.source!=='fnas'),{source:'fnas',status:'partial',message:'Vínculo por publicação histórica; exportação sem cobertura integral.'}]},reviewScenario:'fnas'});
}
await writeFile(path.join(out,'index.html'),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="../../../tests/fixtures/amendments-acceptance.tsx"></script></html>');
await build({configFile:false,root:out,publicDir:false,plugins:[react()],resolve:{alias:[{find:'@/lib/firebase',replacement:path.join(root,'tests/fixtures/amendments-acceptance-transport.ts')},{find:'firebase/functions',replacement:path.join(root,'tests/fixtures/amendments-acceptance-transport.ts')},{find:'@',replacement:root},{find:/^tailwindcss$/,replacement:path.join(root,'node_modules/tailwindcss/index.css')},{find:/^tw-animate-css$/,replacement:path.join(root,'node_modules/tw-animate-css/dist/tw-animate.css')},{find:/^shadcn\/tailwind\.css$/,replacement:path.join(root,'node_modules/shadcn/dist/tailwind.css')}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:path.join(out,'bundle'),emptyOutDir:true}});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(seed=>{window.__acceptance=seed},{rows,scenarios:scenarioRows,sources:reviewSources,label,calls:[]});
await page.route('https://acceptance.test/**',async route=>{
 const name=new URL(route.request().url()).pathname.slice(1)||'index.html';
 for(const target of [path.join(out,'bundle',name),path.join(root,'public',name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.json')||name.endsWith('.geojson')?'application/json':'text/html'});}catch{}
 return route.fulfill({status:404,body:''});
});
try{
 await page.goto('https://acceptance.test');await page.locator('[data-loaded="true"]').waitFor();
 if(reviewSources.some(source=>source.source==='fnas'&&source.status==='not_connected'))assert.match(await page.locator('.source-list').innerText(),/FNAS[\s\S]*Sem coleta neste retrato/);
 const card=page.locator('[data-amendment-card]').first();
 const before=await card.locator('.amendment-values').innerText();
 assert.equal(await page.evaluate(()=>window.__acceptance.calls.includes('unifiedDetails')),false,'closed cards never query details to obtain indicators');
 await card.screenshot({path:path.join(out,'card-closed.png')});
 await card.locator('.amendment-details > summary .details-call').click();
 assert.equal(await card.locator('.amendment-values').innerText(),before,'opening cannot change financial metrics');
 const groups=card.locator('.beneficiary-disclosure > summary');if(await groups.first().isVisible())await groups.first().click();
 await card.screenshot({path:path.join(out,'card-expanded.png')});
 await card.locator('.metric-trigger').first().click();assert.match(await card.locator('.card-metric-help').innerText(),/Para que serve:[\s\S]*Fórmula:[\s\S]*Valor calculado:/);await card.screenshot({path:path.join(out,'indicator-explanation.png')});await card.locator('[aria-label="Fechar explicação"]').click();
 const proposalRow=rows.find(row=>row.rows.some(record=>record.objectStage==='proposal' && record.proposalId));
 if(proposalRow){
  const proposalCard=page.getByRole('article',{name:`Emenda ${proposalRow.amendment}`,exact:true}).first();
  if(!await proposalCard.locator('.amendment-details').evaluate(node=>node.open))await proposalCard.locator('.details-call').click();
  const proposalGroup=proposalCard.locator('.beneficiary-disclosure').filter({has:page.locator('code').filter({hasText:proposalRow.rows.find(record=>record.objectStage==='proposal'&&record.proposalId).proposalNumber||proposalRow.rows.find(record=>record.objectStage==='proposal'&&record.proposalId).proposalId})}).first();
  if(await proposalGroup.count()&&!await proposalGroup.evaluate(node=>node.open)&&await proposalGroup.locator('summary').isVisible())await proposalGroup.locator('summary').click();
  await proposalCard.screenshot({path:path.join(out,'card-with-proposal.png')});
 }
 const multi=page.locator('[data-amendment-card]').filter({has:page.locator('.beneficiary-disclosure')}).first();
 if(!await multi.locator('.amendment-details').evaluate(node=>node.open))await multi.locator('.details-call').click();
 await multi.screenshot({path:path.join(out,'multiple-beneficiaries.png')});
 if(process.env.AMENDMENTS_REVIEW_TABLE_009){
  const report=page.getByRole('article',{name:'Emenda 202643600009',exact:true}).first();
  if(!await report.locator('.amendment-details').evaluate(el=>el.open))await report.locator('.details-call').click();
  const table=report.locator('.rt-table');
  assert.deepEqual(await table.locator('thead th').allTextContents(),['Proposta','Tipo da proposta','Proponente/beneficiário','CNPJ','Situação','Valor indicado','Valor cadastrado','Empenhado','Ordem bancária']);
  assert.deepEqual(await table.locator('tbody tr').evaluateAll(rows=>rows.map(r=>r.classList.contains('rt-group')?'group':r.dataset.kind)),['group','proposal','proposal','proposal','proposal','proposal','direct','indication']);
  assert.equal(await table.locator('.rt-group td').count(),9);
  assert.match(await table.locator('tr[data-kind=proposal]').nth(1).locator('td').nth(5).innerText(),/3.000.000,00[\s\S]*1.991.430,00[\s\S]*1.008.570,00/);
  for(const width of [1440,390]){
   await page.setViewportSize({width,height:1000});
   await report.locator('.rt-scroll').screenshot({path:path.join(out,'tabela-009-'+width+'.png')});
   assert.ok(await report.locator('.rt-scroll').evaluate(el=>el.clientWidth<=window.innerWidth && (window.innerWidth>500 || el.scrollWidth>el.clientWidth)));
  }
  await page.setViewportSize({width:1440,height:1100});
 }
 const report012=process.env.AMENDMENTS_REVIEW_SNAPSHOT?page.getByRole('article',{name:'Emenda 202643600012',exact:true}).first():null;
 if(report012&&await report012.count()){
  if(!await report012.locator('.amendment-details').evaluate(el=>el.open))await report012.locator('.details-call').click();
  assert.equal(await report012.locator('.rt-table thead th').count(),8);
  assert.equal(await report012.locator('.proposal-register-item').count(),43,'uma linha por proposta da emenda 012');
  assert.match(await report012.locator('.value-proposals strong').innerText(),/3\.910\.000,00/);
  await report012.screenshot({path:path.join(out,'emenda-012-propostas-desktop.png')});
  await report012.locator('.rt-evidence > summary').click();
  await report012.locator('.proposal-register-item > summary').first().click();
  await report012.screenshot({path:path.join(out,'emenda-012-proposta-aberta.png')});
  await report012.locator('.rt-evidence > summary').click();
 }
 for(const name of ['critical','financial','direct','unavailable','without-proposal'])await page.locator(`[data-scenario="${name}"]`).screenshot({path:path.join(out,`scenario-${name}.png`)});
 if(process.env.AMENDMENTS_FNAS_REVIEW_ROWS){const fnas=page.locator('[data-scenario="fnas"]');assert.ok(await fnas.locator('.operation-category tbody tr').count()>0);await fnas.screenshot({path:path.join(out,'scenario-fnas.png')});}
 for(const theme of ['light','dark']){
  await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),theme==='dark');
  for(const width of [1440,1024,390]){
   await page.setViewportSize({width,height:1000});await page.evaluate(()=>scrollTo(0,0));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${theme} ${width}: no page overflow`);
   const clipped=await page.locator('.amendment-value strong').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).length);if(clipped){await card.screenshot({path:path.join(out,'overflow-debug.png')});console.log(await page.locator('.amendment-value strong').evaluateAll(nodes=>nodes.filter(n=>n.scrollWidth>n.clientWidth+1).slice(0,3).map(n=>({text:n.textContent,width:n.clientWidth,scroll:n.scrollWidth,font:getComputedStyle(n).fontSize}))));}assert.equal(clipped,0,`${theme} ${width}: money fits`);
   await page.screenshot({path:path.join(out,`dashboard-${theme}-${width}.png`)});
   await card.screenshot({path:path.join(out,`card-${theme}-${width}.png`)});
   if(theme==='light'&&width===390)await multi.screenshot({path:path.join(out,'multiple-beneficiaries-mobile.png')});
   if(theme==='light'&&width===390&&report012)await report012.screenshot({path:path.join(out,'emenda-012-propostas-mobile.png')});
   if(theme==='dark'&&width===1440&&report012)await report012.screenshot({path:path.join(out,'emenda-012-propostas-dark.png')});
  }
 }
 await page.setViewportSize({width:1440,height:1100});
 const state=page.getByRole('button',{name:/RO:.*emenda/}).first();
 if(await state.count()){
  await state.click();
  const municipality=page.locator('.map-ranking ol button').first();
  if(await municipality.count()){
   await municipality.click();await page.waitForTimeout(1200);await page.locator('.amendments-map-panel').screenshot({path:path.join(out,'map-municipality-selected.png')});
  }
 }
 const link=card.locator('a.query-limit-link').last();if(await link.count()){await link.click();await page.waitForFunction(()=>document.activeElement?.id.startsWith('amendments-limit-'));}
 await page.locator('.consultation-filters > summary').click();
 await page.getByRole('searchbox',{name:'Buscar emendas'}).fill(rows[0].amendment);
 assert.equal(await page.locator('.amendments-prototype').first().locator('[data-amendment-card]').count(),1);
 const visibleCard=page.locator('.amendments-prototype').first().locator('[data-amendment-card]');
 if(!await visibleCard.locator('.amendment-details').evaluate(node=>node.open))await visibleCard.locator('.details-call').click();
 const originalStyle=await visibleCard.evaluate(node=>({border:getComputedStyle(node).borderLeftColor,font:getComputedStyle(node.querySelector('.amendment-value strong')).fontSize}));
 await page.locator('.amendments-prototype').first().evaluate(root=>{
  const sensitive=document.createElement('div');sensitive.className='siop-settings';sensitive.hidden=true;
  sensitive.innerHTML='<input name="siopCpf" value="teste-cpf-nao-exportar"><input type="password" value="teste-senha-nao-exportar">';
  root.appendChild(sensitive);
 });
 const downloadPromise=page.waitForEvent('download');
 await page.getByRole('button',{name:'Exportar HTML da tela'}).click();
 const download=await downloadPromise;
 assert.match(download.suggestedFilename(),/^emendas-2026-review-only-tela\.html$/);
 const exportPath=path.join(out,download.suggestedFilename());
 await download.saveAs(exportPath);
 const exportedHtml=await readFile(exportPath,'utf8');
 assert.doesNotMatch(exportedHtml,/teste-cpf-nao-exportar|teste-senha-nao-exportar/);
 assert.match(exportedHtml,/<style>[\s\S]*data:font\/ttf;base64,/);
 assert.doesNotMatch(exportedHtml,/<script\b|<iframe\b|id="amendments-analysis-data"/i);
 const exported=await browser.newPage({viewport:{width:1440,height:1100}});
 await exported.route('https://export.test/**',route=>route.fulfill({body:exportedHtml,contentType:'text/html'}));
 await exported.goto('https://export.test/');
 assert.equal(await exported.getByRole('searchbox',{name:'Buscar emendas'}).inputValue(),rows[0].amendment);
 assert.equal(await exported.locator('[data-amendment-card]').count(),1);
 assert.equal(await exported.locator('.amendment-details').first().evaluate(node=>node.open),true);
 const exportedStyle=await exported.locator('[data-amendment-card]').evaluate(node=>({border:getComputedStyle(node).borderLeftColor,font:getComputedStyle(node.querySelector('.amendment-value strong')).fontSize}));
 assert.deepEqual(exportedStyle,originalStyle,'cores e tipografia devem acompanhar a tela exportada');
 await exported.screenshot({path:path.join(out,'exported-current-screen.png')});
 await exported.setViewportSize({width:390,height:1000});
 assert.equal(await exported.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'HTML exportado deve preservar a adaptação para celular');
 await exported.screenshot({path:path.join(out,'exported-current-screen-mobile.png')});
 await exported.close();
 assert.deepEqual(errors,[]);
 await writeFile(path.join(out,'verification.json'),JSON.stringify({passed:true,widths:[1440,1024,390],themes:['light','dark'],errors,sourceLabel:label},null,2));
 const captures=[['dashboard-light-1440.png','Dashboard desktop · claro'],['card-closed.png','Card fechado'],['card-with-proposal.png','Propostas publicadas'],['multiple-beneficiaries.png','Múltiplos beneficiários'],['scenario-direct.png','Aplicação direta · cenário fictício'],['scenario-without-proposal.png','Indicação sem proposta · cenário fictício'],['scenario-critical.png','Situação crítica · cenário fictício'],['scenario-financial.png','Situação financeira · cenário fictício'],['scenario-unavailable.png','Cobertura indisponível · cenário fictício'],['map-municipality-selected.png','Mapa com município selecionado'],['dashboard-light-390.png','Celular · claro'],['dashboard-dark-390.png','Celular · escuro'],['dashboard-dark-1440.png','Dashboard desktop · escuro'],['dashboard-light-1024.png','Desktop compacto'],['indicator-explanation.png','Explicação do indicador']];
 await writeFile(path.join(out,'gallery.html'),`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Capturas de aceitação — Emendas</title><style>body{font:16px system-ui;margin:32px;background:#f5f7fb;color:#18283e}section{margin:24px 0}img{display:block;max-width:100%;max-height:720px;object-fit:contain;object-position:left;border:1px solid #ccd6e0}a{color:#006b82}</style><h1>Capturas verificadas — Emendas</h1><p>${label}. Consultas do navegador interceptadas localmente; esta revisão não certifica uma sessão autenticada no Firebase.</p>${captures.map(([file,title])=>`<section><h2><a href="${file}">${title}</a></h2><img src="${file}" alt="${title}" loading="lazy"></section>`).join('')}</html>`);
 console.log('Acceptance visual checks passed:',out);
}finally{await browser.close();}
