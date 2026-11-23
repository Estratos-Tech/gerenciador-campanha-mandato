/** Real React regressions; local files intercepted by Chrome, no application server. */
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {pathToFileURL} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd();
const out=path.join(root,'.local/fns-visual-review-final/browser');
const source=path.join(out,'source'),bundle=path.join(out,'bundle');await mkdir(source,{recursive:true});
await writeFile(path.join(source,'index.html'),'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="../../../../tests/fixtures/amendment-report-dialog.tsx"></script></body></html>');
await build({configFile:false,root:source,base:'/',publicDir:false,plugins:[{
  name:'local-dialog-transport',enforce:'pre',
  resolveId(id){if(id.startsWith('virtual:dialog-review-'))return '\0'+id;},
  async load(id){
    if(id==='\0virtual:dialog-review-functions')return `import {invoke} from '${path.join(root,'tests/fixtures/amendment-report-dialog-mocks.ts')}';export const httpsCallable=()=>invoke;`;
    if(id==='\0virtual:dialog-review-firebase')return "export const functions={};export const auth={currentUser:null};export const firebaseApp={options:{projectId:'fixture-project'}};export const useFunctionsEmulator=false;";
  },
},react()],css:{postcss:{plugins:[tailwindcss()]}},resolve:{alias:[
  {find:'@/lib/firebase',replacement:'virtual:dialog-review-firebase'},
  {find:'firebase/functions',replacement:'virtual:dialog-review-functions'},
  {find:'@',replacement:root},
  {find:/^tailwindcss$/,replacement:path.join(root,'node_modules/tailwindcss/index.css')},
  {find:/^tw-animate-css$/,replacement:path.join(root,'node_modules/tw-animate-css/dist/tw-animate.css')},
  {find:/^shadcn\/tailwind\.css$/,replacement:path.join(root,'node_modules/shadcn/dist/tailwind.css')},
]},build:{outDir:bundle,emptyOutDir:true}});

const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs'));
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),checks=[],errors=[],consoleErrors=[],unexpected=[];
page.setDefaultTimeout(6000);
page.on('pageerror',error=>errors.push(error.message));page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.hostname!=='dialog-review.test'){unexpected.push(url.origin+url.pathname);return route.abort();}
  const name=decodeURIComponent(url.pathname==='/'?'index.html':url.pathname.slice(1));
  for(const folder of [bundle,path.join(root,'public')])try{return route.fulfill({body:await readFile(path.join(folder,name)),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':name.endsWith('.ttf')?'font/ttf':'text/html'});}catch{/* Try local public assets. */}
  return route.fulfill({status:204,body:''});
});
const trigger=(index=1,year=2026)=>page.getByRole('button',{name:`Abrir ficha completa da emenda ${year}9999${String(index).padStart(4,'0')}`,exact:true,includeHidden:true});
const yearSelect=()=>page.getByRole('combobox',{name:/^Ano do mandato/,includeHidden:true});
const clear=()=>page.getByRole('button',{name:'Limpar filtros',exact:true});
const loading=()=>page.getByLabel('Carregando detalhes da emenda',{exact:true});
const filters=()=>page.locator('details').filter({has:page.getByText('Filtros da consulta',{exact:true})});
async function openFilters(){if(await filters().getAttribute('open')===null)await filters().locator('summary').click();}
async function reload(width=1440){
  await page.setViewportSize({width,height:1000});await page.goto('https://dialog-review.test/');
  await trigger().waitFor({state:'attached'});await page.waitForFunction(()=>window.__dialogReview&&!document.querySelector('[aria-label="Carregando emendas"]'));
  assert.equal(await filters().getAttribute('open'),null,'filtros devem iniciar recolhidos');
  await openFilters();
  await page.evaluate(()=>window.__dialogReview.holdDetails=true);
}
async function pending(button=trigger()){
  await button.evaluate(element=>{const details=element.closest('details');if(details)details.open=true;});
  const previous=await page.evaluate(()=>window.__dialogReview.detailQueue.length);
  const skeleton=(await button.getAttribute('aria-label'))?.startsWith('Abrir ficha completa da emenda');
  await button.focus();await button.press('Enter');await page.getByRole('dialog').waitFor();
  await page.waitForFunction(count=>window.__dialogReview.detailQueue.length===count+1,previous);if(skeleton)await loading().waitFor();
}
async function release(error=false){await page.evaluate(error=>{const request=window.__dialogReview.detailQueue.shift();if(error)request.reject(new Error('Falha fictícia tardia'));else request.resolve();},error);await page.waitForTimeout(120);}
async function close(method='escape'){
  if(method==='escape')await page.keyboard.press('Escape');else await page.locator('[data-slot="dialog-content"] [data-slot="dialog-close"]').click();
  await page.getByRole('dialog').waitFor({state:'hidden'});await page.waitForTimeout(150);
}
async function available(button=trigger()){
  await button.evaluate(element=>{const details=element.closest('details');if(details)details.open=true;});
  assert.equal(await button.isDisabled(),false,'detalhes deve voltar a habilitar');
  assert.equal(await yearSelect().isDisabled(),false,'ano deve voltar a habilitar');
  assert.equal(await clear().isDisabled(),false,'limpar filtros deve voltar a habilitar');
}
async function focused(button){assert.equal(await button.evaluate(element=>document.activeElement===element),true,'foco deve retornar ao acionador conectado');}
async function run(name,fn){
  try{await fn();checks.push({name,passed:true});console.log('PASS',name);}
  catch(error){checks.push({name,passed:false,error:error.message});await writeFile(path.join(out,`failure-${checks.length}.txt`),String(error.stack||error)+'\n'+await page.locator('body').innerText());console.log('FAIL',name,error.message);}
}
try{
  for(const width of [1440,390])for(const error of [false,true])await run(`close-pending-${error?'error':'success'}-${width}`,async()=>{
    await reload(width);await pending();await close(error?'button':'escape');await available();await focused(trigger());
    await release(error);await available();assert.equal(await page.getByRole('dialog').count(),0);
    assert.equal(await page.getByText('Falha fictícia tardia',{exact:true}).count(),0);
    if(!error&&width===1440){
      await pending();assert.equal(await page.evaluate(()=>window.__dialogReview.calls.filter(call=>call.amendmentsAction==='unifiedDetails').length),2,'resposta cancelada não preenche cache');
      await release();await loading().waitFor({state:'hidden'});await close();await focused(trigger());
    }
  });
  for(const error of [false,true])await run(`old-${error?'error':'success'}-cannot-release-new-load`,async()=>{
    await reload();await pending();await close();await pending(trigger(2));
    await release(error);assert.equal(await trigger(2).isDisabled(),true);await loading().waitFor();
    assert.match(await page.getByRole('dialog').innerText(),/202699990002/);
    assert.doesNotMatch(await page.getByRole('dialog').textContent(),/Detalhe fictício #1|Falha fictícia tardia/);
    await release();await loading().waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('[data-slot="dialog-content"]')?.textContent.includes('Detalhe fictício #2'));
    await close();await available(trigger(2));await focused(trigger(2));
  });
  for(const width of [1440,390])await run(`first-keyboard-and-cache-focus-${width}`,async()=>{
    await reload(width);await pending();await release();await loading().waitFor({state:'hidden'});await close();await focused(trigger());
    await trigger().press('Space');await page.getByRole('dialog').waitFor();await loading().waitFor({state:'hidden'});await close();await focused(trigger());
    assert.equal(await page.evaluate(()=>window.__dialogReview.calls.filter(call=>call.amendmentsAction==='unifiedDetails').length),1);
  });
  await run('active-error-releases-loading-and-restores-focus',async()=>{
    await reload();await pending();await release(true);await loading().waitFor({state:'hidden'});
    assert.match(await page.getByRole('dialog').innerText(),/Falha fictícia tardia/);await close();await available();await focused(trigger());
  });
  await run('detail-keeps-arrows-without-sidebar-and-starts-collapsed',async()=>{
    await reload();await pending();await release();await loading().waitFor({state:'hidden'});
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('navigation',{name:'Navegação sequencial do detalhe'}).waitFor();
    assert.equal(await dialog.getByRole('navigation',{name:'Navegação do detalhe da emenda'}).count(),0);
    assert.equal(await dialog.getByRole('button',{name:'Item anterior'}).count(),1);
    assert.equal(await dialog.getByRole('button',{name:'Próximo item'}).count(),1);
    const essential=dialog.locator('details').filter({has:page.getByText('Dados essenciais da emenda',{exact:true})});
    assert.equal(await essential.getAttribute('open'),null);
    assert.equal(await dialog.locator('details[open]').count(),0);
    await close();
  });
  await run('native-input-and-trigger-disabled-with-ARIA',async()=>{
    await reload();await pending();
    for(const label of ['Programa','Ação','Município / localidade','Ministério / órgão']){
      const state=await page.getByRole('combobox',{name:label,exact:true,includeHidden:true}).evaluate(input=>({disabled:input.disabled,aria:input.getAttribute('aria-disabled'),triggerDisabled:input.closest('[data-slot="input-group"]').querySelector('button').disabled,labelled:!!input.labels?.length,described:!!input.getAttribute('aria-describedby')}));
      assert.deepEqual(state,{disabled:true,aria:'true',triggerDisabled:true,labelled:true,described:true},label);
    }
    await close();
    for(const label of ['Programa','Ação','Município / localidade','Ministério / órgão']){
      const input=page.getByRole('combobox',{name:label,exact:true,includeHidden:true});assert.equal(await input.isDisabled(),false,label);assert.equal(await input.getAttribute('aria-disabled'),'false');
    }
    await release();await available();
  });
  await run('operation-trigger-focus-before-and-after-cache',async()=>{
    await reload();await page.locator('.amendment-report-card').first().locator('.amendment-report-hierarchy>summary').click();
    const button=page.getByRole('button',{name:'Ver detalhes do registro proposta-0 na fonte Transferegov — Parcerias',exact:true});
    await pending(button);await release();await page.waitForFunction(()=>document.querySelector('[data-slot="dialog-content"]')?.textContent.includes('Detalhe fictício #1'));await close();await focused(button);
    await button.press('Enter');await page.getByRole('dialog').waitFor();await close();await focused(button);
    assert.equal(await page.evaluate(()=>window.__dialogReview.calls.filter(call=>call.amendmentsAction==='unifiedDetails').length),1);
  });
  await run('tenant-discarded-trigger-cannot-regain-focus-or-data',async()=>{
    await reload();await pending();await trigger().evaluate(element=>window.__discardedTrigger=element);
    await page.evaluate(()=>window.__dialogTenant('tenant-fixture-b'));await trigger().waitFor({state:'attached'});await page.getByRole('dialog').waitFor({state:'hidden'});
    await openFilters();
    await yearSelect().focus();await release();
    assert.equal(await page.evaluate(()=>window.__discardedTrigger.isConnected),false);
    assert.equal(await yearSelect().evaluate(element=>document.activeElement===element),true);
    assert.equal(await page.getByRole('dialog').count(),0);await available();
  });
  for(const change of ['year','page'])await run(`cancelled-detail-after-${change}-cannot-restore-discarded-trigger`,async()=>{
    await reload();await pending();await trigger().evaluate(element=>window.__discardedTrigger=element);await close();
    if(change==='year'){await yearSelect().selectOption('2025');await trigger(1,2025).waitFor({state:'attached'});}
    else {await page.getByRole('button',{name:'Próxima',exact:true}).click();await trigger(21).waitFor({state:'attached'});}
    assert.equal(await page.evaluate(()=>window.__discardedTrigger.isConnected),false);
    await yearSelect().focus();await release(true);assert.equal(await yearSelect().evaluate(element=>document.activeElement===element),true);
    assert.equal(await page.getByRole('dialog').count(),0);assert.equal(await page.getByText('Falha fictícia tardia',{exact:true}).count(),0);assert.equal(await clear().isDisabled(),false);
  });
  await run('page-facets-use-legacy-payload-and-make-no-call',async()=>{
    await reload();
    const calls=()=>page.evaluate(()=>window.__dialogReview.calls);
    const choose=async(label,query,option)=>{
      const input=page.getByRole('combobox',{name:label,exact:true});
      await input.fill(query);
      await page.getByRole('option',{name:option,exact:true}).waitFor();
      await input.press('ArrowDown');
      await input.press('Enter');
    };
    const initial=await calls();
    const queries=initial.filter(call=>call.amendmentsAction==='unifiedSearch');
    assert.equal(queries.length,1);
    assert.deepEqual(queries[0].filter,{year:2026,page:1,onlyPaid:false,programKey:'all'});

    await page.getByRole('button',{name:'Consultar emendas coletivas',exact:true}).click();
    await page.getByRole('button',{name:'Conflitos entre fontes · 1',exact:true}).waitFor();
    const before=await calls();
    const program=page.getByRole('combobox',{name:'Programa',exact:true});
    assert.equal(await program.inputValue(),'Todos os programas');
    await program.click();
    assert.equal(await program.inputValue(),'');
    await program.press('Escape');
    assert.equal(await program.inputValue(),'Todos os programas');
    await program.fill('gama');
    await page.getByText('Nenhuma opção publicada corresponde à pesquisa.',{exact:true}).waitFor();
    await program.press('Escape');
    assert.equal(await program.inputValue(),'Todos os programas');
    await choose('Programa','programa ficticio beta','Programa fictício Beta · 5020');
    await page.getByText('10 de 20 emendas individuais exibidas nesta página.',{exact:true}).waitFor();
    await trigger(11).waitFor({state:'attached'});
    assert.equal(await trigger(1).count(),0);
    assert.equal(await page.getByRole('button',{name:'Conflitos entre fontes · 0',exact:true}).count(),1);

    await choose('Município / localidade','cidade a','Cidade Á');
    await page.getByText('Nenhuma emenda desta página corresponde aos filtros selecionados.',{exact:true}).waitFor();
    assert.deepEqual(await calls(),before);
    await clear().click();
    await trigger().waitFor({state:'attached'});
    await page.getByRole('button',{name:'Conflitos entre fontes · 1',exact:true}).waitFor();
    await choose('Ação','2e89','2E89');
    await choose('Ministério / órgão','orgao 36000','Órgão 36000 · UO 36901');
    await page.getByText('10 de 20 emendas individuais exibidas nesta página.',{exact:true}).waitFor();
    assert.deepEqual(await calls(),before);

    await page.getByRole('button',{name:'Próxima',exact:true}).click();
    await trigger(21).waitFor({state:'attached'});
    assert.equal(await program.inputValue(),'Todos os programas');
    const paged=await calls();
    assert.equal(paged.length,before.length+1);
    assert.deepEqual(paged.at(-1).filter,{...queries[0].filter,page:2});
    await choose('Programa','gama','Programa fictício Gama · 5030');
    await trigger(21).waitFor({state:'attached'});
    await clear().click();
    await trigger(21).waitFor({state:'attached'});
    assert.deepEqual(await calls(),paged);
  });
  await run('clearing-local-filters-keeps-paid-selection-and-request-count',async()=>{
    await reload();
    const searches=()=>page.evaluate(()=>window.__dialogReview.calls.filter(call=>call.amendmentsAction==='unifiedSearch'));
    const initial=(await searches())[0].filter;
    const paid=page.getByRole('combobox',{name:'Pagamentos',exact:true});
    const from=page.getByLabel('Pagamento a partir de',{exact:true});
    const to=page.getByLabel('Pagamento até',{exact:true});
    await from.fill('2026-11-01');
    await to.fill('2026-11-01');
    await page.getByText('10 de 20 emendas individuais exibidas nesta página.',{exact:true}).waitFor();
    assert.equal(await trigger(11).count(),0);
    await from.fill('');
    await to.fill('2026-09-30');
    await page.getByText('Nenhuma emenda desta página corresponde aos filtros selecionados.',{exact:true}).waitFor();
    assert.deepEqual((await searches()).map(call=>call.filter),[initial]);
    await clear().click();
    await trigger(20).waitFor({state:'attached'});
    assert.equal(await to.inputValue(),'');
    assert.equal((await searches()).length,1);

    await paid.selectOption('paid');
    await page.waitForFunction(()=>window.__dialogReview.calls.filter(call=>call.amendmentsAction==='unifiedSearch').length===2);
    await trigger().waitFor({state:'attached'});
    const expected=[initial,{...initial,onlyPaid:true}];
    assert.deepEqual((await searches()).map(call=>call.filter),expected);

    const program=page.getByRole('combobox',{name:'Programa',exact:true});
    await program.fill('beta');
    await page.getByRole('option',{name:'Programa fictício Beta · 5020',exact:true}).click();
    await trigger(11).waitFor({state:'attached'});
    assert.equal(await trigger().count(),0);
    await from.fill('2026-11-01');
    await page.getByText('Nenhuma emenda desta página corresponde aos filtros selecionados.',{exact:true}).waitFor();
    const calls=await page.evaluate(()=>window.__dialogReview.calls);
    await clear().click();
    await trigger().waitFor({state:'attached'});
    assert.equal(await paid.inputValue(),'paid');
    assert.equal(await from.inputValue(),'');
    assert.equal(await program.inputValue(),'Todos os programas');
    assert.equal(await trigger(20).count(),0);
    assert.deepEqual((await searches()).map(call=>call.filter),expected);
    assert.deepEqual(await page.evaluate(()=>window.__dialogReview.calls),calls);
  });
  await run('collective-date-bounds-exclude-null-and-absent-payments',async()=>{
    await reload();
    await page.evaluate(()=>window.__dialogReview.showCollectiveRows=true);
    await page.getByRole('button',{name:'Consultar emendas coletivas',exact:true}).click();
    const card=code=>page.getByRole('button',{name:`Abrir detalhes da emenda 2026999900${code}`,exact:true});
    const from=page.getByLabel('Pagamento a partir de',{exact:true});
    const to=page.getByLabel('Pagamento até',{exact:true});
    await Promise.all([91,92,93,94].map(code=>card(code).waitFor()));
    const before=await page.evaluate(()=>window.__dialogReview.calls);
    assert.equal(before.filter(call=>call.amendmentsAction==='collectiveSearch').length,1);
    assert.equal(before.filter(call=>call.amendmentsAction==='unifiedSearch').length,1);

    await from.fill('2026-11-01');
    await card(91).waitFor({state:'hidden'});
    await card(92).waitFor();
    for(const code of [93,94])assert.equal(await card(code).count(),0,`limite inicial, emenda ${code}`);

    await from.fill('');
    await card(93).waitFor();
    await card(94).waitFor();
    await to.fill('2026-10-15');
    await card(92).waitFor({state:'hidden'});
    await card(91).waitFor();
    for(const code of [93,94])assert.equal(await card(code).count(),0,`limite final, emenda ${code}`);

    await clear().click();
    await Promise.all([91,92,93,94].map(code=>card(code).waitFor()));
    assert.deepEqual(await page.evaluate(()=>window.__dialogReview.calls),before);
  });
  for(const width of [1440,390])for(const dark of [false,true])await run(`layout-${dark?'dark':'light'}-${width}`,async()=>{
    await reload(width);
    await page.evaluate(dark=>document.documentElement.classList.toggle('dark',dark),dark);
    const hierarchy=page.locator('.amendment-report-card').first().locator('.amendment-report-hierarchy>summary');
    const before=await page.evaluate(()=>window.__dialogReview.calls.length);
    await hierarchy.click();
    await page.getByRole('button',{name:/Ver detalhes do registro fns-proposta-1/}).waitFor();
    assert.equal(await page.evaluate(()=>window.__dialogReview.calls.length),before);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    await page.screenshot({path:path.join(out,`hierarquia-${dark?'dark':'light'}-${width}.png`)});
  });
}finally{
  const result={passed:checks.every(check=>check.passed)&&!errors.length&&!consoleErrors.length&&!unexpected.length,checks,errors,consoleErrors,unexpected,applicationServicesStarted:false,remoteWrites:false};
  await writeFile(path.join(out,'resultado.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));await browser.close();
  if(!result.passed)process.exitCode=1;
}
