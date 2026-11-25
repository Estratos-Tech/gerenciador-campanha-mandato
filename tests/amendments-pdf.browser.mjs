import {build} from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import {readFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),out=resolve('.local/amendments-pdf-browser');
await mkdir(out,{recursive:true});
await build({configFile:false,root,publicDir:false,plugins:[react(),{
  name:'pdf-test-transport',resolveId(id){if(id.startsWith('virtual:pdf-'))return '\0'+id;},
  load(id){
    if(id==='\0virtual:pdf-firebase')return "export const functions={};export const auth={currentUser:{uid:'pdf-fixture-user'}};";
    if(id==='\0virtual:pdf-functions')return `import {invoke} from '${join(root,'tests/fixtures/amendments-prototype-mocks.ts')}';export const httpsCallable=()=>invoke;`;
  },
}],resolve:{alias:[{find:'@/lib/firebase',replacement:'virtual:pdf-firebase'},{find:'firebase/functions',replacement:'virtual:pdf-functions'},{find:'@',replacement:root},{find:/^tailwindcss$/,replacement:root+'/node_modules/tailwindcss/index.css'},{find:/^tw-animate-css$/,replacement:root+'/node_modules/tw-animate-css/dist/tw-animate.css'},{find:/^shadcn\/tailwind\.css$/,replacement:root+'/node_modules/shadcn/dist/tailwind.css'}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:out,emptyOutDir:true,rolldownOptions:{input:resolve('tests/fixtures/amendments-prototype.tsx'),output:{entryFileNames:'fixture.js'}}}});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs');
const browser=await chromium.launch({executablePath:'/opt/google/chrome/chrome',headless:true,args:['--no-sandbox']});
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://pdf.test/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/'){
      const css=(await readdir(join(out,'assets'))).find(name=>name.endsWith('.css'));
      return route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/${css}"></head><body><div id="root"></div><script type="module" src="/fixture.js"></script></body></html>`});
    }
    for(const target of [join(out,path.slice(1)),join(root,'public',path.slice(1))])try{return route.fulfill({body:await readFile(target),contentType:path.endsWith('.css')?'text/css':path.endsWith('.ttf')?'font/ttf':'application/javascript'});}catch{}
    return route.fulfill({status:404,body:''});
  });
  await page.goto('https://pdf.test/');
  await page.locator('[data-loaded="true"]').waitFor();
  for(const width of [1440,390,320]){
    await page.setViewportSize({width,height:900});
    await page.getByRole('button',{name:'Exportar PDF'}).click();
    const dialog=page.getByRole('dialog',{name:'Relatório em PDF'});
    await dialog.waitFor();
    assert.match(await dialog.innerText(),/30 emendas no recorte/);
    assert.equal(await dialog.getByRole('radio',{name:'Modo claro'}).isChecked(),true);
    await dialog.getByRole('radio',{name:'Modo escuro'}).check();
    assert.equal(await dialog.getByRole('radio',{name:'Modo escuro'}).isChecked(),true);
    assert.equal(await dialog.getByRole('checkbox',{name:'Propostas'}).isChecked(),true);
    const rect=await dialog.boundingBox();
    assert.ok(rect&&rect.x>=0&&rect.x+rect.width<=width+1,`diálogo cabe em ${width}px`);
    if(width===1440){
      const [report]=await Promise.all([page.waitForEvent('popup'),dialog.getByRole('button',{name:'Gerar PDF'}).click()]);
      await report.getByRole('heading',{name:'Emenda 202699990030',exact:true}).waitFor();
      assert.match(await report.locator('html').getAttribute('style')||await report.locator('style').first().innerText(),/color-scheme:dark/);
      await report.close();
    }else await dialog.getByRole('button',{name:'Cancelar'}).click();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: configuração do PDF, recorte completo e temas em 1440/390/320px');
}finally{await browser.close();}
