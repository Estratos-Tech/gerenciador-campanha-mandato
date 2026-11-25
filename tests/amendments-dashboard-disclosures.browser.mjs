import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),out=resolve('.local/amendments-disclosures-browser');
await mkdir(out,{recursive:true});
await writeFile(join(out,'index.html'),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/fixture.js"></script></html>');
await build({configFile:false,root,publicDir:false,plugins:[react()],resolve:{alias:[{find:'@/lib/firebase',replacement:resolve('tests/fixtures/amendments-acceptance-transport.ts')},{find:'firebase/functions',replacement:resolve('tests/fixtures/amendments-acceptance-transport.ts')},{find:'@',replacement:root}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:out,emptyOutDir:true,rolldownOptions:{input:resolve('tests/fixtures/amendments-acceptance.tsx'),output:{entryFileNames:'fixture.js'}}}});
const stylesheet=(await readdir(join(out,'assets'))).find(name=>name.endsWith('.css'));
await writeFile(join(out,'index.html'),`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${stylesheet?`<link rel="stylesheet" href="/assets/${stylesheet}">`:''}<div id="root"></div><script type="module" src="/fixture.js"></script></html>`);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const code='202699990001',program={id:'program-1',sourceId:'source-1',code:'1234',name:'Programa fictício',year:2026,ministry:'Ministério fictício',ministryCode:'123',executor:'Executor',budgetAction:'Ação',actionCode:'1234',instrument:'Convênio',eligibilities:[],states:['RO'],qualification:'',callForProjects:false,rps:['RP6'],rpEvidence:'Publicado',matchedAmendments:[],matches:[],windowKind:'amendment',windowLabel:'Emenda parlamentar',startDate:'2026-11-01',endDate:'2026-12-31',status:'open',daysToDeadline:30,sourceUrl:'https://example.test'};
const seed={rows:[],scenarios:[],sources:[],label:'dados fictícios',calls:[],alerts:[{id:'a'.repeat(64),title:'Alerta de emenda',read:false,createdAt:'2026-11-25T12:00:00Z',row:{amendment:code,source:'parcerias',detail:'Atualização fictícia.',status:'Em análise',rp:'RP6'}}],programs:[program],programAlerts:[{id:'b'.repeat(64),title:'Prazo de programa',note:'Prazo fictício.',read:false,createdAt:'2026-11-25T12:00:00Z',program}]};
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(data=>{window.__acceptance=data},structuredClone(seed));
    await page.route('https://disclosures.test/**',async route=>{const name=new URL(route.request().url()).pathname.slice(1)||'index.html';for(const target of [join(out,name),join(root,'public',name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'})}catch{}return route.fulfill({status:404,body:''})});
    await page.goto('https://disclosures.test/');
    await page.locator('[data-loaded="true"]').waitFor();
    const section=name=>page.locator(`[data-section="${name}"]`);
    assert.ok(await page.locator('.hero').evaluate(node=>node.compareDocumentPosition(document.querySelector('[data-section="panorama"]'))&Node.DOCUMENT_POSITION_FOLLOWING),'banner antes do panorama');
    assert.ok(await page.locator('.siop-settings').evaluate(node=>document.querySelector('[data-section="sources"]').compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING),'SIOP após as fontes');
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
    assert.equal(await page.locator('.amendments-section-map').evaluate(node=>getComputedStyle(node).position),'fixed');
    assert.ok(await page.locator('.amendments-section-map').evaluate(node=>node.getBoundingClientRect().top>=0),'mapa acompanha a rolagem');
    if(width===390){const mapState=await page.locator('.amendments-section-map summary').evaluate(node=>({width:node.getBoundingClientRect().width,open:node.parentElement.open,display:getComputedStyle(node.querySelector('.section-map-label')).display,viewport:innerWidth,media:matchMedia('(max-width:600px)').matches,matches:node.querySelector('.section-map-label').matches('.amendments-prototype .amendments-section-map details:not([open]) .section-map-label')}));assert.ok(mapState.width<60,`mapa compacto no celular: ${JSON.stringify(mapState)}`);}
    await page.evaluate(()=>scrollTo(0,0));
    assert.equal(await section('panorama').locator('> button').getAttribute('aria-expanded'),'true');
    await section('consultation').locator('> button').click();
    assert.equal(await section('panorama').locator('> button').getAttribute('aria-expanded'),'false');
    assert.equal(await section('consultation').locator('> button').getAttribute('aria-expanded'),'true');
    await section('consultation').locator('> button').click();
    assert.equal(await section('consultation').locator('> button').getAttribute('aria-expanded'),'false');
    await page.locator('.amendments-section-map summary').click();
    await page.locator('.amendments-section-map button').filter({hasText:'Alertas'}).click();
    await section('alerts').locator('.amendment-alert-item').first().waitFor();
    assert.equal(await section('programs').locator('> button').getAttribute('aria-expanded'),'false');
    await section('alerts').getByRole('tab',{name:'Programas'}).click();
    await section('alerts').getByText('Prazo de programa',{exact:true}).waitFor();
    assert.equal(await section('alerts').getByText('Programa fictício',{exact:true}).count(),0,'catálogo separado dos alertas');
    assert.equal(await section('alerts').locator('.program-alert-item').evaluate(node=>getComputedStyle(node).borderLeftColor),'rgb(50, 126, 184)');
    await section('alerts').screenshot({path:join(out,`program-alerts-${width}.png`)});
    await section('alerts').getByRole('button',{name:'Marcar todas como lidas'}).click();
    await section('alerts').getByText('Todos os alertas autorizados foram marcados como lidos.').waitFor();
    await section('alerts').locator('.program-alert-item[data-read="true"]').waitFor();
    assert.equal(await page.evaluate(()=>window.__acceptance.calls.filter(action=>action==='readAll').length),1);
    await section('programs').locator('> button').click();
    await section('programs').getByText('Programa fictício',{exact:true}).waitFor();
    assert.equal(await section('alerts').locator('> button').getAttribute('aria-expanded'),'false');
    await section('programs').screenshot({path:join(out,`program-catalog-${width}.png`)});
    await section('limits').locator('> button').click();
    assert.equal(await section('programs').locator('> button').getAttribute('aria-expanded'),'false');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`sem transbordamento em ${width}px`);
    assert.deepEqual(errors,[]);
    await page.screenshot({path:join(out,`dashboard-${width}.png`),fullPage:true});
    await page.evaluate(()=>document.documentElement.classList.add('dark'));
    await section('alerts').locator('> button').click();
    await section('alerts').screenshot({path:join(out,`alerts-dark-${width}.png`)});
    await page.close();
  }
  console.log('PASS: seções exclusivas, navegação, alertas/programas separados, leitura em lote e responsividade');
}finally{await browser.close()}
