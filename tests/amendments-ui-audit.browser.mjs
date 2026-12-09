import {build} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {createRequire} from "node:module";
import path from "node:path";
import assert from "node:assert/strict";

const root=process.cwd(),stage=process.env.AMENDMENTS_UI_AUDIT_STAGE||"after";
const base=path.join(root,".local/amendments-ui-audit"),bundle=path.join(base,"bundle"),out=path.join(base,stage);
await mkdir(out,{recursive:true});
await writeFile(path.join(base,"index.html"),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="../../tests/fixtures/amendments-ui-audit.tsx"></script></html>');
await build({configFile:false,root:base,publicDir:false,plugins:[react()],resolve:{alias:[{find:"@/lib/firebase",replacement:path.join(root,"tests/fixtures/amendments-acceptance-transport.ts")},{find:"firebase/functions",replacement:path.join(root,"tests/fixtures/amendments-acceptance-transport.ts")},{find:"@",replacement:root},{find:/^tailwindcss$/,replacement:path.join(root,"node_modules/tailwindcss/index.css")},{find:/^tw-animate-css$/,replacement:path.join(root,"node_modules/tw-animate-css/dist/tw-animate.css")},{find:/^shadcn\/tailwind\.css$/,replacement:path.join(root,"node_modules/shadcn/dist/tailwind.css")}]},css:{postcss:{plugins:[tailwindcss()]}},build:{outDir:bundle,emptyOutDir:true}});
const require=createRequire(import.meta.url),{projectAmendmentFinancials}=require("../functions/lib/amendment-financial-projection");
const code="202699990001",coverage=[{source:"siop",status:"ok"},{source:"parcerias",status:"partial",message:"Cobertura parcial para auditoria."},{source:"transparencia",status:"ok"}];
const records=[{id:"siop-1",source:"siop",amendment:code,year:2026,budgetUnit:"36901",budgetUnitName:"Ministério da Saúde",actionCode:"8581",actionName:"Atenção Primária à Saúde",beneficiary:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO",beneficiaryDocument:"11155765000117",beneficiaryRole:"indication",objectStage:"indication",status:"Beneficiário indicado",date:"2026-10-10",amount:500000,beneficiaryAmount:500000,budgetAmount:600000,payment:false,detail:"Município: Porto Velho; UF: RO."},{id:"proposal-1",source:"parcerias",amendment:code,year:2026,proposalId:"internal-1",proposalNumber:"12345/2026",beneficiary:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO",beneficiaryDocument:"11155765000117",beneficiaryRole:"proposal_recipient",objectStage:"proposal",status:"Proposta/Plano de Trabalho em Complementação",date:"2026-11-18",amount:450000,amendmentAttributedAmount:450000,committed:300000,paid:0,payment:false,detail:"Último parecer: 18/11/2026."}];
const row={id:code,amendment:code,rows:records,programIdentities:[{key:"siop:5119",source:"siop",code:"5119",name:"Atenção Primária à Saúde",ministry:"Ministério da Saúde"}],essential:{rp:"RP6",year:2026,amendment:code,budgetUnits:["36901"],beneficiaries:["11155765000117"],commitments:[],liquidations:[],payments:[],totalPaid:0,clientAttributedPaid:0,clientAttributionStatus:"Confirmado"},conflicts:[],paid:0,committed:300000,settled:0,paymentStatus:"Sem pagamento",financial:projectAmendmentFinancials(code,records,coverage)};
const beneficiaryProfile={cnpj:"11155765000117",year:2026,companyStatus:"ok",companyMessage:"Cadastro confirmado na fonte empresarial.",scopeStatus:"partial",scopePartial:true,scopeGeneratedAt:"2026-11-25T12:00:00Z",summary:{indicated:{amount:500000,coverage:"partial",note:"Indicações vigentes publicadas para este CNPJ; fontes alternativas não são somadas ao SIOP."},proposals:{amount:450000,coverage:"partial",note:"Propostas vigentes com parcela atribuída à emenda e ao beneficiário; valores globais ficam fora."},committed:{amount:300000,coverage:"partial",note:"Empenho publicado especificamente para este CNPJ; não usa o total consolidado da emenda."},transfers:{amount:null,coverage:"unavailable",note:"Nenhuma ordem bancária atribuível foi publicada neste retrato."},paid:{amount:null,coverage:"unavailable",note:"Pagamento agregado da emenda não é atribuído automaticamente ao beneficiário."},received:{amount:null,coverage:"unavailable",note:"As fontes consultadas não comprovam crédito efetivo na conta do beneficiário."}},company:{cnpj:"11155765000117",legalName:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO",tradeName:"FMS PORTO VELHO",openedAt:"2009-01-15",size:"Demais",legalNature:"Fundo público da administração direta municipal",branchType:"Matriz",mei:"Não",simples:"Não",registrationStatus:"Ativa",registrationStatusAt:"2026-01-01",responsibleEntity:"Município de Porto Velho",address:"Avenida Sete de Setembro, 1234",district:"Centro",postalCode:"76801000",municipality:"Porto Velho",state:"RO",primaryActivity:"Administração pública em geral",secondaryActivities:["Atividades de atendimento hospitalar","Gestão de unidades de saúde"],capitalSocial:"0",shareholders:[{name:"MUNICÍPIO DE PORTO VELHO",qualification:"Ente responsável"}],sourceName:"Fonte empresarial fictícia",sourceUrl:"https://example.test",checkedAt:"2026-11-25T12:00:00Z",stale:false},amendments:[{amendment:code,year:2026,records:[{id:"r1",source:"siop",role:"indication",name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO",proposalNumber:null,status:"Beneficiário indicado",object:"indication",municipality:"Porto Velho",date:"2026-10-10",amount:500000,amountLabel:"Valor indicado"},{id:"r2",source:"parcerias",role:"proposal_recipient",name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO",proposalNumber:"12345/2026",status:"Em complementação",object:"proposal",municipality:"Porto Velho",date:"2026-11-18",amount:450000,amountLabel:"Valor atribuído"}]}]};
const seed={years:[2026,2025],rows:[row],sources:coverage,scenarios:[],programs:[],alerts:[],programAlerts:[],programMonitor:null,label:"auditoria visual",calls:[],beneficiaryProfile};
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"/home/eu/Downloads/keycloak-oidc-lab/node_modules/playwright/index.mjs");
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/opt/google/chrome/chrome",headless:true,args:["--no-sandbox"]});
const metrics={stage,pages:{}};
try{
  if(process.env.AMENDMENTS_UI_AUDIT_ONLY_DEEP_LINK!=="1")for(const pageName of process.env.AMENDMENTS_UI_AUDIT_BENEFICIARIES_ONLY==="1"?["beneficiaries"]:["amendments","beneficiaries"]){
    for(const theme of ["light","dark"]){
      for(const config of [{name:"desktop",width:1440,height:1000,deviceScaleFactor:1},{name:"mobile",width:390,height:844,deviceScaleFactor:1},{name:"zoom-200",width:720,height:500,deviceScaleFactor:2}]){
        const page=await browser.newPage({viewport:{width:config.width,height:config.height},deviceScaleFactor:config.deviceScaleFactor}),errors=[];
        page.on("pageerror",error=>errors.push(error.message));
        await page.addInitScript(({seed,pageName})=>{window.__acceptance={...seed,page:pageName,calls:[]};},{seed:structuredClone(seed),pageName});
        await page.route("https://ui-audit.test/**",async route=>{const name=new URL(route.request().url()).pathname.slice(1)||"index.html";for(const target of [path.join(bundle,name),path.join(root,"public",name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith(".js")?"application/javascript":name.endsWith(".css")?"text/css":name.endsWith(".json")||name.endsWith(".geojson")?"application/json":name.endsWith(".ttf")?"font/ttf":"text/html"})}catch{}return route.fulfill({status:404,body:""})});
        await page.goto("https://ui-audit.test/");
        await page.evaluate(dark=>document.documentElement.classList.toggle("dark",dark),theme==="dark");
        if(pageName==="amendments")await page.locator('[data-loaded="true"]').waitFor();
        else {await page.getByLabel("CNPJ").fill("11.155.765/0001-17");await page.getByRole("button",{name:"Consultar CNPJ"}).click();await page.getByRole("heading",{name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO"}).waitFor();}
        await page.waitForTimeout(100);
        const selector=pageName==="amendments"?".amendments-prototype":".amendments-beneficiaries-page";
        const audit=await page.locator(selector).evaluate(root=>{const all=[...root.querySelectorAll("*")],controls=[...root.querySelectorAll("button,input,select,summary")].filter(node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0});const text=all.filter(node=>node.children.length===0&&(node.textContent||"").trim()).map(node=>({text:(node.textContent||"").trim(),tag:node.tagName.toLowerCase(),className:typeof node.className==="string"?node.className:"",size:parseFloat(getComputedStyle(node).fontSize),line:getComputedStyle(node).lineHeight}));return {overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth,controlMin:Math.min(...controls.map(node=>node.getBoundingClientRect().height)),tiny:text.filter(item=>item.size<12).slice(0,80),title:root.querySelector("h1")?getComputedStyle(root.querySelector("h1")).fontSize:null,errors:[]};});
        audit.errors=errors;metrics.pages[`${pageName}-${theme}-${config.name}`]=audit;
        assert.deepEqual(errors,[]);
        if(pageName==="beneficiaries"){
          const palette=await page.locator('.beneficiary-summary-card').evaluateAll(cards=>cards.map(card=>{
            const style=getComputedStyle(card);
            return {tone:style.getPropertyValue('--tone').trim(),primary:style.getPropertyValue('--primary').trim(),success:style.getPropertyValue('--success').trim()};
          }));
          assert.equal(palette.length,6);
          palette.forEach((item,index)=>assert.equal(item.tone,index>=4?item.success:item.primary));
          assert.equal(await page.locator('.amendments-beneficiary-search').evaluate(node=>getComputedStyle(node).borderRadius),'14px');
        }
        await page.screenshot({path:path.join(out,`${pageName}-${theme}-${config.name}.png`),fullPage:true});
        await page.close();
      }
    }
  }
  if(process.env.AMENDMENTS_UI_AUDIT_VISUAL_ONLY!=="1"){
  const linkedPage=await browser.newPage({viewport:{width:390,height:844}}),linkedErrors=[];
  linkedPage.on("pageerror",error=>linkedErrors.push(error.message));
  await linkedPage.addInitScript(seed=>{window.__acceptance={...seed,page:"beneficiaries",calls:[]};},structuredClone(seed));
  await linkedPage.route("https://ui-audit.test/**",async route=>{const name=new URL(route.request().url()).pathname.slice(1)||"index.html";for(const target of [path.join(bundle,name),path.join(root,"public",name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith(".js")?"application/javascript":name.endsWith(".css")?"text/css":"text/html"})}catch{}return route.fulfill({status:404,body:""})});
  await linkedPage.goto("https://ui-audit.test/?cnpj=11155765000117&exercicio=2026");
  await linkedPage.getByRole("heading",{name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO"}).waitFor();
  assert.equal(await linkedPage.getByLabel("CNPJ").inputValue(),"11.155.765/0001-17");
  assert.match(await linkedPage.locator(".beneficiary-years-picker summary").innerText(),/2026/);
  const queryCount=await linkedPage.evaluate(()=>window.__acceptance.calls.filter(action=>action==="beneficiaryProfile").length);
  await linkedPage.locator(".beneficiary-years-picker summary").click();
  await linkedPage.getByRole("checkbox",{name:"2025"}).check();
  assert.equal(await linkedPage.getByRole("heading",{name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO"}).count(),1);
  assert.match(await linkedPage.locator(".amendments-beneficiary-pending").innerText(),/resultado abaixo ainda corresponde.*2026/);
  assert.equal(await linkedPage.evaluate(()=>window.__acceptance.calls.filter(action=>action==="beneficiaryProfile").length),queryCount);
  await linkedPage.getByRole("checkbox",{name:"2025"}).uncheck();
  assert.equal(await linkedPage.locator(".amendments-beneficiary-pending").count(),0);
  await linkedPage.getByRole("button",{name:"Selecionar todos"}).click();
  assert.equal(await linkedPage.getByRole("heading",{name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO"}).count(),1);
  assert.equal(await linkedPage.locator(".amendments-beneficiary-pending").count(),1);
  await linkedPage.evaluate(()=>window.dispatchEvent(new CustomEvent("amendments-open-cnpj",{detail:{cnpj:"11155765000117",year:2026}})));
  const dialog=linkedPage.getByRole("dialog");
  await dialog.getByRole("heading",{name:"FUNDO MUNICIPAL DE SAÚDE DE PORTO VELHO"}).waitFor();
  assert.equal(await dialog.getByText("Valores vinculados ao CNPJ").count(),0);
  const fullLink=dialog.getByRole("link",{name:/Ver dados completos/});
  assert.equal(await fullLink.getAttribute("href"),"/emendas/beneficiarios?cnpj=11155765000117&exercicio=2026");
  assert.equal(await fullLink.getAttribute("target"),"_blank");
  assert.deepEqual(linkedErrors,[]);
  await linkedPage.screenshot({path:path.join(out,"beneficiaries-deep-link-modal-mobile.png")});
  await linkedPage.close();
  const timelinePage=await browser.newPage({viewport:{width:1440,height:900}}),timelineErrors=[];
  timelinePage.on("pageerror",error=>timelineErrors.push(error.message));
  await timelinePage.addInitScript(seed=>{window.__acceptance={...seed,page:"amendments",calls:[]};},structuredClone(seed));
  await timelinePage.route("https://ui-audit.test/**",async route=>{const name=new URL(route.request().url()).pathname.slice(1)||"index.html";for(const target of [path.join(bundle,name),path.join(root,"public",name)])try{return route.fulfill({body:await readFile(target),contentType:name.endsWith(".js")?"application/javascript":name.endsWith(".css")?"text/css":"text/html"})}catch{}return route.fulfill({status:404,body:""})});
  await timelinePage.goto("https://ui-audit.test/");
  await timelinePage.locator('[data-loaded="true"]').waitFor();
  await timelinePage.waitForFunction(()=>document.querySelector('[data-alert-source="amendments"]')?.textContent?.includes('0'));
  assert.equal((await timelinePage.locator('[data-alert-source="amendments"]').innerText()).trim().replace(/\s+/g," "),"Emendas 0");
  assert.equal((await timelinePage.locator('[data-alert-source="programs"]').innerText()).trim().replace(/\s+/g," "),"Programas 0");
  await timelinePage.locator('[data-section="consultation"] .dashboard-disclosure-header').click();
  await timelinePage.locator('[data-amendment-card] > summary').first().click();
  const timelineButton=timelinePage.getByRole("button",{name:"Linha do tempo"}).first();
  await timelineButton.click();
  await timelinePage.getByRole("dialog").getByRole("heading",{name:/Linha do tempo · emenda/}).waitFor();
  await timelinePage.keyboard.press("Escape");
  await timelineButton.click();
  await timelinePage.getByRole("dialog").getByRole("heading",{name:/Linha do tempo · emenda/}).waitFor();
  await timelinePage.keyboard.press("Escape");
  const sectionOrder=await timelinePage.locator(".dashboard-disclosure").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-section")));
  assert.ok(sectionOrder.indexOf("consultation")<sectionOrder.indexOf("programs"));
  assert.equal(sectionOrder.indexOf("alerts"),sectionOrder.indexOf("programs")+1);
  await timelinePage.locator('[data-section="programs"] .dashboard-disclosure-header').click();
  await timelinePage.locator('[data-section="programs"] .program-mode-list').waitFor();
  assert.equal(await timelinePage.locator('[data-section="programs"]').getByText("Carregando alertas…").count(),0);
  assert.deepEqual(timelineErrors,[]);
  await timelinePage.close();
  }
  await writeFile(path.join(out,"metrics.json"),JSON.stringify(metrics,null,2));
  console.log(`UI audit captures written to ${out}`);
}finally{await browser.close()}
