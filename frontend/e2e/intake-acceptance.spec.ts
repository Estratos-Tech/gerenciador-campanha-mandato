import { expect, test, type Page, type Browser, type TestInfo } from '@playwright/test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import { persona } from './support/persona';

const linkA = 'a'.repeat(64), linkB = 'b'.repeat(64);
const captureId = '12345678-1234-4321-8123-123456789abc';
const leaderId = 'c'.repeat(64);
const details = {officeDeclared:'community',partyDeclared:'PSD',uf:'RO',municipalityCodeDeclared:'1100205',municipalityNameDeclared:'Porto Velho'};
const now = new Date().toISOString();
const capture = {id:captureId,name:'Liderança sintética',category:'leadership',state:'received',createdAt:now,linkId:linkA,acceptedLeaderId:null};
const link = (linkId:string, received:number) => ({linkId,createdAt:now,expiresAt:new Date(Date.now()+3600000).toISOString(),state:'active',issuerUid:'persona',issuerDisplayName:'Assessor sintético',received,accepted:0,withdrawn:0});

async function compareVisuals(page: Page, browser: Browser, info: TestInfo, refs: [string,string], label: string, modal = false) {
  if(!process.env.INTAKE_CAPTURE) return;
  const old = page.viewportSize();
  const reference = await browser.newPage({ignoreHTTPSErrors:true});
  try {
    for (const width of [1440,390]) {
      const viewport = {width,height:width===1440?900:844};
      await page.setViewportSize(viewport); await reference.setViewportSize(viewport);
      await reference.goto(pathToFileURL(resolve('../docs/references/stitch',refs[width===1440?0:1])).href,{waitUntil:'domcontentloaded'});
      await reference.waitForFunction(()=>getComputedStyle(document.body).fontFamily.includes('Inter'),undefined,{timeout:15000});
      if(modal) await reference.getByRole('button',{name:'Concluir cadastro'}).first().click();
      for (const dark of [false,true]) {
        for(const [kind,view] of [['reference',reference],['implementation',page]] as const) {
          await view.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
          const metrics = await view.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,width:innerWidth,bodyFont:getComputedStyle(document.body).fontFamily}));
          if(kind==='implementation') expect(metrics.scrollWidth).toBeLessThanOrEqual(width);
          await view.screenshot({path:info.outputPath(`${label}-${width}-${dark?'dark':'light'}-${kind}.png`),animations:'disabled'});
        }
      }
    }
  } finally {await reference.close(); if(old) await page.setViewportSize(old); await page.evaluate(()=>document.documentElement.classList.remove('dark'));}
}

test('AP04 seleciona link, pagina capturas e aceita liderança', async ({page,browser},info) => {
  test.setTimeout(120_000);
  let accepted = false;
  const fixture = await persona(page,['politica.liderancas.read','politica.liderancas.write'],['political.leaders'],false,(name,q) => {
    if(name === 'mandatoIntake') {
      if(q.action === 'listLinks') return {result:{version:1,items:[link(linkA,21),link(linkB,1)],nextAfterLinkId:null}};
      if(q.action === 'getLink') return {result:{version:1,...link(q.linkId,q.linkId===linkA?21:1),token:'d'.repeat(43)}};
      if(q.action === 'listAdvisorMetrics') return {result:{version:1,items:[{issuerUid:'persona',displayName:'Assessor sintético',received:22,accepted:accepted?1:0,withdrawn:0}],nextAfterAdvisorId:null}};
      if(q.action === 'listCaptures') return {result:{version:1,items:q.linkId===linkB?[{...capture,id:'22345678-1234-4321-8123-123456789abc',name:'Eleitor sintético',category:'voter',linkId:linkB}]:q.afterId?[capture]:Array.from({length:20},(_,i)=>({...capture,id:`32345678-1234-4321-8123-${String(i).padStart(12,'0')}`,name:`Pessoa ${i}`})),nextAfterId:q.linkId===linkA&&!q.afterId?'32345678-1234-4321-8123-000000000019':null}};
      if(q.action === 'getCapture') return {result:{version:1,...capture,phone:'5500000000000',email:null,details,consents:{service:true}}};
      if(q.action === 'acceptCapture') { accepted=true; return {result:{version:1,status:'completed',captureId:q.captureId,operationId:q.operationId,leaderId}}; }
    }
    if(name === 'mandatoPolitical' && q.action === 'getLeader') return {result:{version:1,id:leaderId,name:capture.name,active:true,revision:1,...details,provenance:'CABINET_DECLARATION',updatedAt:null,contactsAvailable:false}};
  });
  await fixture.login('/cartao-qr-assessor');
  await expect(page.getByText('Pessoa 0', {exact:true})).toBeVisible();
  await expect(page.getByText('Assessor sintético', { exact: true })).toBeVisible();
  await expect(page.getByText('Assessor: Assessor sintético').first()).toBeVisible();
  await compareVisuals(page,browser,info,['ap04-assessor/node_15677740455230925546.html','ap04-assessor/node_10805232003890498138.html'],'private');
  await page.getByRole('button',{name:/bbbbbbbbbbbb/}).click();
  await expect(page.getByText('Eleitor sintético')).toBeVisible();
  await expect(page.getByText('Pessoa 0',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:/aaaaaaaaaaaa/}).click();
  await expect(page.getByText('Pessoa 0',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Próxima',exact:true}).first().click();
  await expect(page.getByText(capture.name)).toBeVisible();
  await page.getByRole('button',{name:'Concluir cadastro'}).click();
  await expect(page).toHaveURL(/\/cadastro-lideranca\?captura=/);
  await expect(page.getByRole('heading',{name:'Cadastro de Nova Liderança'})).toBeVisible();
  await page.getByRole('button',{name:'Próxima etapa',exact:true}).click();
  await expect(page.getByLabel('UF',{exact:true})).toHaveValue('RO');
  await page.getByRole('button',{name:'Próxima etapa',exact:true}).click();
  await page.getByRole('button',{name:'Revisar dados',exact:true}).click();
  await page.getByRole('button',{name:'Aceitar cadastro'}).click();
  await expect(page).toHaveURL(new RegExp(`/liderancas/${leaderId}$`));
  expect(accepted).toBe(true);
  expect(fixture.calls.find(c=>c.data.action==='acceptCapture')?.data.details).toBeUndefined();
});

test('AP04 formulário público exibe campos de liderança e envia dados declarados', async ({page,browser},info) => {
  test.setTimeout(120_000);
  const fixture = await persona(page,[],[],false,(name,q) => {
    if(name==='mandatoIntake'&&q.action==='getPublicForm') return {result:{version:1,consentPolicy:{version:'intake_v2',service:'Usar dados para atendimento.',whatsapp:'WhatsApp opcional',email:'E-mail opcional'}}};
    if(name==='mandatoIntake'&&q.action==='submit') return {result:{version:1,status:'received',submissionId:q.submissionId,managementToken:'e'.repeat(43)}};
  });
  await page.goto('/captacao/'+'d'.repeat(43));
  await page.getByRole('group',{name:'Tipo de cadastro'}).getByRole('button',{name:'Liderança'}).click();
  await page.getByLabel('Nome completo').fill('Pessoa sintética');
  await page.getByLabel('Cargo / Papel político').selectOption('community');
  await page.getByLabel('UF',{exact:true}).selectOption('RO');
  await page.getByLabel('Município declarado',{exact:true}).fill('Porto Velho');
  await page.getByLabel('Código IBGE (7 dígitos)').fill('1100205');
  await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.test');
  await page.getByRole('checkbox',{name:/Usar dados para atendimento/}).check();
  await compareVisuals(page,browser,info,['ap04-publico/node_7215001888677663747.html','ap04-publico/node_1946060687986528242.html'],'public');
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Registrar cadastro',exact:true}).click();
  await expect(page.getByText('Cadastro registrado com sucesso')).toBeVisible();
  expect(fixture.calls.find(c=>c.data.action==='submit')?.data.details).toMatchObject({officeDeclared:'community',uf:'RO',municipalityCodeDeclared:'1100205'});
});

test('AP04 diretório conclui captura legada e substitui pelo perfil', async ({page,browser},info) => {
  test.setTimeout(120_000);
  let accepted = false;
  const leader = {id:leaderId,name:capture.name,active:true,revision:1,...details,provenance:'CABINET_DECLARATION',updatedAt:null};
  const fixture = await persona(page,['politica.liderancas.read','politica.liderancas.write'],['political.leaders'],false,(name,q) => {
    if(name==='mandatoIntake'&&q.action==='listCaptures') return {result:{version:1,items:accepted?[]:[capture],nextAfterId:null}};
    if(name==='mandatoIntake'&&q.action==='getCapture') return {result:{version:1,...capture,phone:'5500000000000',email:null,details:null,consents:{service:true}}};
    if(name==='mandatoIntake'&&q.action==='acceptCapture') {accepted=true;return {result:{version:1,status:'completed',captureId:q.captureId,operationId:q.operationId,leaderId}};}
    if(name==='mandatoPolitical'&&q.action==='listLeaders') return {result:{version:1,items:accepted?[leader]:[],scanned:accepted?1:0,nextAfterId:null,total:null,filterScope:'SCAN_WINDOW'}};
    if(name==='mandatoPolitical'&&q.action==='getLeader') return {result:{version:1,...leader,contactsAvailable:false}};
  });
  await fixture.login('/liderancas');
  await page.getByRole('link',{name:'Concluir cadastro'}).click();
  await expect(page).toHaveURL(/\/cadastro-lideranca\?captura=/);
  await page.getByRole('button',{name:'Próxima etapa',exact:true}).click();
  await page.getByLabel('UF',{exact:true}).selectOption('RO');
  await page.getByLabel('Município declarado',{exact:true}).fill('Porto Velho');
  await compareVisuals(page,browser,info,['diretorio-liderancas/node_17637659125050643779.html','diretorio-liderancas/node_17637659125050643779.html'],'directory-registration');
  await page.getByRole('button',{name:'Próxima etapa',exact:true}).click();
  await page.getByRole('button',{name:'Revisar dados',exact:true}).click();
  await page.getByRole('button',{name:'Aceitar cadastro'}).click();
  await expect(page).toHaveURL(new RegExp(`/liderancas/${leaderId}$`));
  await page.goto('/liderancas');
  await expect(page.getByRole('link',{name:/Abrir perfil de Liderança sintética/})).toBeVisible();
  await expect(page.getByRole('button',{name:'Concluir cadastro'})).toHaveCount(0);
  expect(fixture.calls.find(c=>c.data.action==='acceptCapture')?.data.details).toMatchObject({uf:'RO',municipalityNameDeclared:'Porto Velho'});
});
