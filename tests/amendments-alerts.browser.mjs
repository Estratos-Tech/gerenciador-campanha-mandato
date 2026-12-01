import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {readFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const root=process.cwd(),out=resolve('.local/amendments-alerts-browser');
await mkdir(out,{recursive:true});
await build({configFile:false,root,publicDir:false,plugins:[react(),{
  name:'alerts-test-transport',resolveId(id){if(id.startsWith('virtual:alerts-'))return '\0'+id;},
  load(id){
    if(id==='\0virtual:alerts-firebase')return 'export const functions={};export const useFunctionsEmulator=false;';
    if(id==='\0virtual:alerts-functions')return `import {invoke} from '${join(root,'tests/fixtures/amendments-alerts-mocks.ts')}';export const httpsCallable=()=>invoke;`;
  },
}],resolve:{alias:[{find:'@/lib/firebase',replacement:'virtual:alerts-firebase'},{find:'firebase/functions',replacement:'virtual:alerts-functions'},{find:'@',replacement:root}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:out,emptyOutDir:true,rolldownOptions:{input:resolve('tests/fixtures/amendments-alerts.tsx'),output:{entryFileNames:'fixture.js'}}}});
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs'));
const browser=await chromium.launch({executablePath:'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname!=='alerts.test')return route.abort();
    if(url.pathname==='/'){
      const assets=await readdir(join(out,'assets'));
      return route.fulfill({contentType:'text/html',body:`<html><head>${assets.filter(n=>n.endsWith('.css')).map(n=>`<link rel="stylesheet" href="/assets/${n}">`).join('')}</head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`});
    }
    try{return route.fulfill({body:await readFile(join(out,url.pathname.slice(1))),contentType:url.pathname.endsWith('.css')?'text/css':'application/javascript'});}catch{return route.fulfill({status:204,body:''});}
  });
  await page.goto('https://alerts.test/');
  const bell=()=>page.getByRole('button',{name:/Alertas de emendas: \d+ não lidos no escopo do tenant/});
  await bell().waitFor();
  assert.match(await bell().getAttribute('aria-label'),/125 não lidos/);
  assert.equal(await page.evaluate(()=>window.__alertsReview.calls.filter(n=>n==='state').length),1,'três consumidores compartilham uma consulta');
  const submenu=page.getByLabel('Submenus de emendas');
  assert.equal(await submenu.isVisible(),false,'submenu desaparece na sidebar recolhida');
  await page.locator('aside').hover();await submenu.waitFor({state:'visible'});
  await page.getByRole('heading',{name:'Situação 124',exact:true}).waitFor();
  const alertFooter=page.locator('.amendment-alert-item[data-read="false"] .amendment-alert-footer').first();
  const openBounds=await alertFooter.getByText('Abrir emenda').boundingBox(),readBounds=await alertFooter.getByRole('button',{name:'Marcar como lido'}).boundingBox();
  assert.ok(openBounds&&readBounds&&openBounds.x<readBounds.x&&Math.abs(openBounds.y+openBounds.height/2-readBounds.y-readBounds.height/2)<8,'ações nas extremidades da mesma linha no desktop');
  await page.locator('.amendment-alert-meta .amendment-number-link').first().hover();
  assert.match(await page.getByRole('tooltip').innerText(),/Emenda 202699990001[\s\S]*Programa:[\s\S]*Área\/órgão:[\s\S]*Ação:/);
  await page.getByRole('button',{name:'Marcar como lido',exact:true}).first().click();
  await page.getByRole('button',{name:'Marcando…'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('button[aria-label*="124 não lidos no escopo"]'));
  await page.getByRole('heading',{name:'Situação 124',exact:true}).waitFor();
  await page.locator('.amendment-alert-item[data-read="true"] .amendment-alert-state').first().getByText('✓ Lido').waitFor();
  await page.setViewportSize({width:390,height:844});
  const mobileFooter=page.locator('.amendment-alert-item[data-read="false"] .amendment-alert-footer').first();
  const mobileOpen=await mobileFooter.getByText('Abrir emenda').boundingBox(),mobileRead=await mobileFooter.getByRole('button',{name:'Marcar como lido'}).boundingBox();
  assert.ok(mobileOpen&&mobileRead&&mobileOpen.x<mobileRead.x,'ações permanecem em extremidades no celular');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'alertas não criam rolagem horizontal');
  assert.match(await page.locator('summary[aria-label^="Emendas,"]').getAttribute('aria-label'),/124 alertas não lidos/);
  await page.getByRole('button',{name:'Próxima',exact:true}).click();
  await page.getByRole('heading',{name:'Situação 104',exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:/Situação 124/}).count(),0);
  await page.getByRole('button',{name:'Anterior',exact:true}).click();
  await page.locator('.amendment-alert-item[data-read="true"] .amendment-alert-state').first().getByText('✓ Lido').waitFor();
  await bell().click();
  await page.getByLabel('Notificações recentes').locator('ul button').first().click();
  const clickedId=(124).toString(16).padStart(64,'0');
  assert.deepEqual(await page.evaluate(()=>window.__alertsReview.opened),{source:'amendments',id:clickedId},'item do sino informa a origem e o ID do alerta clicado');
  await page.locator(`#amendments-${clickedId}.alert-target`).waitFor();
  assert.match(await page.evaluate(()=>window.__alertsReview.location),new RegExp(`origem=amendments&alerta=${clickedId}`));
  assert.deepEqual(errors,[]);
  console.log('PASS: store compartilhado, badge global, leitura, paginação e sidebar recolhida em React StrictMode');
}finally{await browser.close();}
