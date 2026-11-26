import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {mkdir,writeFile,readFile,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),out=resolve('.local/amendments-multi-year-browser');
await mkdir(out,{recursive:true});
await build({configFile:false,root,publicDir:false,plugins:[react()],resolve:{alias:[{find:'@/lib/firebase',replacement:resolve('tests/fixtures/amendments-acceptance-transport.ts')},{find:'firebase/functions',replacement:resolve('tests/fixtures/amendments-acceptance-transport.ts')},{find:'@',replacement:root}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:out,emptyOutDir:true,rolldownOptions:{input:resolve('tests/fixtures/amendments-acceptance.tsx'),output:{entryFileNames:'fixture.js'}}}});
const stylesheet=(await readdir(join(out,'assets'))).find(name=>name.endsWith('.css'));
await writeFile(join(out,'index.html'),`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${stylesheet?`<link rel="stylesheet" href="/assets/${stylesheet}">`:''}<div id="root"></div><script type="module" src="/fixture.js"></script></html>`);
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
const metric=amount=>({amount,coverage:'confirmed',formula:'Retrato fictício.',included:[],excluded:[]});
const row=(year,budget)=>{const amendment=`${year}43600001`;return {id:amendment,amendment,rows:[],paymentStatus:'Não informado',paid:0,committed:0,settled:0,essential:{rp:'RP6',year,amendment,budgetUnits:[],beneficiaries:[],commitments:[],liquidations:[],payments:[],totalPaid:0,clientAttributedPaid:0,clientAttributionStatus:'confirmed'},conflicts:[],financial:{amendment,paidIncludesRemains:true,reconciliationAlert:null,sourceCoverage:[],metrics:{budget:metric(budget),indications:metric(0),proposals:metric(0),committed:metric(0),paid:metric(0),paidInYear:metric(0),remainsPaid:metric(0),withoutCommitment:metric(budget),withoutIndication:metric(budget),excessIndication:metric(0),indicatedNotCommitted:metric(0)}}};};
try{
  for(const width of [1440,390]){
    const page=await browser.newPage({viewport:{width,height:900}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(seed=>{window.__acceptance=seed},{years:[2026,2025],rows:[row(2026,100),row(2025,200)],sources:[],scenarios:[],label:'dois exercícios',calls:[],alerts:[],programs:[],programAlerts:[]});
    await page.route('https://multi-year.test/**',async route=>{const name=new URL(route.request().url()).pathname.slice(1)||'index.html';for(const target of [join(out,name),join(root,'public',name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'});}catch{}return route.fulfill({status:404,body:''});});
    await page.goto('https://multi-year.test/');
    await page.locator('[data-loaded="true"]').waitFor();
    await page.locator('.flow-kpi').first().getByText(/R\$\s*300/).waitFor();
    assert.match(await page.locator('.flow-kpi').first().innerText(),/R\$\s*300/);
    assert.match(await page.locator('.amendments-year-picker summary').innerText(),/Todos os exercícios \(2\)/);
    await page.screenshot({path:join(out,`multi-year-overview-${width}.png`)});
    await page.locator('#amendments-section-consultation > button').click();
    await page.locator('[data-amendment-card]').first().waitFor();
    assert.equal(await page.locator('[data-amendment-card]').count(),2);
    assert.match(await page.locator('[data-amendment-card]').first().innerText(),/Exercício 2026/);
    await page.screenshot({path:join(out,`multi-year-${width}.png`)});
    await page.locator('.amendments-year-picker summary').click();
    await page.getByRole('checkbox',{name:'2025'}).uncheck();
    await page.locator('.flow-kpi').first().getByText(/R\$\s*100/).waitFor();
    assert.equal(await page.locator('[data-amendment-card]').count(),1);
    assert.match(page.url(),/exercicio=2026/);
    assert.deepEqual(errors,[]);
    await page.close();
  }
}finally{await browser.close();}
console.log('Seleção múltipla validada em desktop e celular.');
