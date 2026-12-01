import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';

const root=process.cwd(),base=path.join(root,'.local/program-details-prefetch'),bundle=path.join(base,'bundle');
await mkdir(base,{recursive:true});
await writeFile(path.join(base,'index.html'),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="../../tests/fixtures/program-details-prefetch.tsx"></script></html>');
await build({configFile:false,root:base,publicDir:false,plugins:[react()],resolve:{alias:[{find:'@/lib/firebase',replacement:path.join(root,'tests/fixtures/amendments-acceptance-transport.ts')},{find:'firebase/functions',replacement:path.join(root,'tests/fixtures/amendments-acceptance-transport.ts')},{find:'@',replacement:root}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:bundle,emptyOutDir:true}});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage();
  await page.addInitScript(()=>{window.__acceptance={calls:[],programDetailRequests:[],programDetailsDelayMs:300};});
  await page.route('https://prefetch.test/**',async route=>{
    const name=new URL(route.request().url()).pathname.slice(1)||'index.html';
    for(const target of [path.join(bundle,name),path.join(root,'public',name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html'});}catch{}
    return route.fulfill({status:404,body:''});
  });
  await page.goto('https://prefetch.test/');
  const card=page.locator('.program-consultation-card');
  await card.waitFor();
  await card.hover();
  await page.waitForTimeout(50);
  await page.mouse.move(0,0);
  await page.waitForTimeout(220);
  assert.equal(await page.evaluate(()=>window.__acceptance.programDetailRequests.length),0,'hover curto não consulta detalhes');

  await card.focus();
  await page.waitForFunction(()=>window.__acceptance.programDetailRequests.length===1);
  await card.click();
  const dialog=page.getByRole('dialog');
  await dialog.getByText('Descrição oficial fictícia para conferir a leitura e os espaçamentos do modal.').waitFor();
  assert.equal(await page.locator('[data-slot="dialog-overlay"]').evaluate(node=>getComputedStyle(node).backdropFilter),'none','fundo do modal não usa blur durante a rolagem');
  await dialog.hover();
  await page.mouse.wheel(0,600);
  await page.waitForTimeout(100);
  assert.ok(await dialog.evaluate(node=>node.scrollTop)>0,'conteúdo do programa rola dentro do modal');
  assert.equal(await page.evaluate(()=>window.__acceptance.programDetailRequests.length),1,'foco e clique compartilham a mesma chamada');
  await page.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await card.focus();
  assert.equal(await page.evaluate(()=>window.__acceptance.programDetailRequests.length),1,'reabertura usa o detalhe já carregado');

  await page.getByRole('button',{name:'Mudar tenant'}).click();
  await card.focus();
  await page.waitForFunction(()=>window.__acceptance.programDetailRequests.length===2);
  assert.deepEqual(await page.evaluate(()=>window.__acceptance.programDetailRequests.map(item=>item.tenantId)),['tenant-a','tenant-b']);
  await page.getByRole('button',{name:'Abrir perfil longo'}).click();
  const fullModal=page.locator('.amendments-beneficiary-full-modal'),profileScroll=fullModal.locator('.amendments-beneficiary-modal-scroll');
  assert.deepEqual(await fullModal.evaluate(node=>[getComputedStyle(node).overflowY,getComputedStyle(node.querySelector('.amendments-beneficiary-modal-scroll')).overflowY]),['hidden','auto']);
  await profileScroll.hover();
  await page.mouse.wheel(0,600);
  await page.waitForTimeout(100);
  assert.ok(await profileScroll.evaluate(node=>node.scrollTop)>0,'perfil longo rola no conteúdo');
  assert.equal(await fullModal.evaluate(node=>node.scrollTop),0,'perfil longo não cria rolagem externa');
  await page.close();
}finally{await browser.close();}
