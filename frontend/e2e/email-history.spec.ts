import {test,expect} from '@playwright/test';
import {platformPersona} from './support/platform';
const row=(id:string,status='accepted',tenantId:string|null='demo-office')=>({id,type:'invitation',tenantId,recipient:id+'@example.invalid',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),status,errorCode:status==='failed'?'SMTP_AUTH_REJECTED':null});
test('aba E-mails combina filtros, pagina e atualiza sem repetir linhas',async({page})=>{
 const fixture=await platformPersona(page,(name,q)=>name==='mandatoPlatformBilling'&&q.action==='listEmailDeliveries'?{result:{version:1,items:q.cursor?[row('second')]:[row('first')],nextCursor:q.cursor?null:'synthetic-cursor'}}:undefined);
 await fixture.login('/superadmin-console?tab=emails');
 await expect(page.getByRole('heading',{name:'Histórico de e-mails'})).toBeVisible();
 await expect(page.getByText('first@example.invalid')).toBeVisible();
 await expect(page.getByLabel('Gabinete dos e-mails',{exact:true}).locator('option').filter({hasText:'Parlamentar de teste'})).toHaveCount(1);
 expect(fixture.calls.filter(c=>c.name==='mandatoPlatform'&&c.data.action==='listTenants')).toHaveLength(1);
 await page.getByLabel('Tipo de e-mail',{exact:true}).selectOption('invitation');
 await page.getByLabel('Gabinete dos e-mails',{exact:true}).selectOption('demo-office');
 await page.getByLabel('Status do e-mail',{exact:true}).selectOption('accepted');
 await page.getByRole('button',{name:'Atualizar e-mails',exact:true}).click();
 await expect(page.getByText('first@example.invalid')).toBeVisible();
 const query=fixture.calls.filter(c=>c.data.action==='listEmailDeliveries').at(-1)!.data;
 expect(query).toMatchObject({version:1,type:'invitation',tenantId:'demo-office',status:'accepted'});
 expect(Date.parse(query.to)).toBeGreaterThan(Date.parse(query.from));
 await page.getByRole('button',{name:'Carregar mais e-mails',exact:true}).click();
 await expect(page.getByText('second@example.invalid')).toBeVisible();
 expect(fixture.calls.filter(c=>c.data.action==='listEmailDeliveries').at(-1)!.data).toEqual({...query,cursor:'synthetic-cursor'});
 await expect(page.getByRole('cell',{name:'Aceito pelo servidor',exact:true})).toHaveCount(2);
 if(process.env.PRIME_EMAIL_CAPTURE){
   await page.screenshot({path:process.env.PRIME_EMAIL_CAPTURE+'-desktop.png',fullPage:true});
   await page.setViewportSize({width:390,height:844});
   await page.getByRole('button',{name:'Alternar tema',exact:true}).click();
   await expect(page.locator('html')).toHaveClass(/dark/);
   expect(await page.locator('html').evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(390);
   await page.screenshot({path:process.env.PRIME_EMAIL_CAPTURE+'-mobile-dark.png',fullPage:true});
 }

 await page.getByRole('button',{name:'Atualizar e-mails',exact:true}).click();
 await expect(page.getByText('second@example.invalid')).toHaveCount(0);
});
test('histórico distingue falha de consulta, lista vazia e e-mail sem gabinete',async({page})=>{
 let mode='error';
 await platformPersona(page,(name,q)=>name==='mandatoPlatformBilling'&&q.action==='listEmailDeliveries'?
   mode==='error'?{error:{status:'UNAVAILABLE',message:'Falha sintética'}}:{result:{version:1,items:mode==='empty'?[]:[{...row('unlinked','delivery_unknown',null),type:'account_verification'}],nextCursor:null}}:undefined).then(f=>f.login('/administracao-plataforma/emails'));
 await expect(page.getByRole('alert').filter({hasText:'Não foi possível consultar o histórico'})).toBeVisible();
 await expect(page.getByText('Nenhum e-mail encontrado neste período e filtros.')).toHaveCount(0);
 mode='empty';await page.getByRole('button',{name:'Atualizar e-mails',exact:true}).click();
 await expect(page.getByText('Nenhum e-mail encontrado neste período e filtros.')).toBeVisible();
 mode='rows';await page.getByLabel('Gabinete dos e-mails',{exact:true}).selectOption('__none__');
 await page.getByRole('button',{name:'Atualizar e-mails',exact:true}).click();
 await expect(page.getByRole('cell',{name:'Sem gabinete',exact:true})).toBeVisible();
 await expect(page.getByRole('cell',{name:'Resultado incerto',exact:true})).toBeVisible();
 await expect(page.getByText(/Aceite pelo servidor não comprova entrega ou leitura/)).toBeVisible();
});

test('prévia de convite e confirmação usa os templates de envio existentes',async({page})=>{
 const {readFileSync}=await import('node:fs');
 const html=readFileSync(new URL('../../docs/email-templates-preview.html',import.meta.url),'utf8');
 await page.route('**/__preview-emails',route=>route.fulfill({contentType:'text/html',body:html}));
 await page.goto('/__preview-emails');
 const selector=page.getByLabel('Selecionar template de e-mail');
 const email=page.frameLocator('#email');
 await selector.selectOption('onboarding');
 await expect(email.getByRole('heading',{name:'Seu acesso ao Mandato Prime está pronto'})).toBeVisible();
 await expect(email.getByRole('link',{name:/Acessar meu convite/})).toHaveAttribute('href',/#convite=TOKEN_DE_EXEMPLO/);
 if(process.env.PRIME_EMAIL_CAPTURE)await page.screenshot({path:process.env.PRIME_EMAIL_CAPTURE+'-invitation-template.png',fullPage:true});
 await selector.selectOption('account-confirmation');
 await expect(email.getByRole('heading',{name:'Confirme seu endereço de e-mail'})).toBeVisible();
 await expect(email.getByRole('link',{name:/Confirmar meu e-mail/})).toHaveAttribute('href',/mode=verifyEmail/);
 if(process.env.PRIME_EMAIL_CAPTURE)await page.screenshot({path:process.env.PRIME_EMAIL_CAPTURE+'-verification-template.png',fullPage:true});
});

test('teste de entrega envia ao destinatário escolhido e atualiza o histórico',async({page})=>{
 let sent=false;
 const fixture=await platformPersona(page,(name,q)=>{
  if(name!=='mandatoPlatformBilling')return;
  if(q.action==='listEmailDeliveries')return {result:{version:1,items:sent?[{...row('test-delivery'),recipient:'destination@example.invalid',type:'delivery_test'}]:[],nextCursor:null}};
  if(q.action==='sendEmailDeliveryTest'){sent=true;return {result:{version:1,status:'completed',deliveryState:'accepted',operationId:q.operationId}};}
 });
 await fixture.login('/superadmin-console?tab=emails');
 await expect(page.getByRole('heading',{name:'Teste de entrega',exact:true})).toBeVisible();
 await page.clock.install();
 await expect(page.getByLabel('Destinatário do teste')).toHaveValue('persona@example.invalid');
 await page.getByLabel('Destinatário do teste').fill('destination@example.invalid');
 await page.getByLabel('Gabinete do teste').selectOption('demo-office');
 await page.getByRole('button',{name:'Enviar e-mail de teste',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'O servidor de e-mail aceitou o teste'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'destination@example.invalid',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Enviar e-mail de teste',exact:true})).toBeDisabled();
 await expect(page.getByRole('status').filter({hasText:'Novo teste disponível em até'})).toBeVisible();
 const calls=fixture.calls.filter(c=>c.data.action==='sendEmailDeliveryTest');expect(calls).toHaveLength(1);
 expect(calls[0].data).toMatchObject({version:1,recipient:'destination@example.invalid',tenantId:'demo-office'});
 if(process.env.PRIME_EMAIL_CAPTURE)await page.screenshot({path:process.env.PRIME_EMAIL_CAPTURE+'-delivery-test.png',fullPage:true});
 await page.clock.fastForward(60_000);
 await expect(page.getByRole('button',{name:'Enviar e-mail de teste',exact:true})).toBeEnabled();
 await expect(page.getByRole('status').filter({hasText:'Novo teste disponível em até'})).toHaveCount(0);
 await expect(page.getByRole('status').filter({hasText:'O servidor de e-mail aceitou o teste'})).toBeVisible();
 expect(fixture.calls.filter(c=>c.data.action==='sendEmailDeliveryTest')).toHaveLength(1);
});

test('limite do teste de entrega libera o botão e remove o aviso sem reenviar',async({page})=>{
 const fixture=await platformPersona(page,(name,q)=>{
  if(name!=='mandatoPlatformBilling')return;
  if(q.action==='listEmailDeliveries')return {result:{version:1,items:[{...row('already-accepted'),type:'delivery_test'}],nextCursor:null}};
  if(q.action==='sendEmailDeliveryTest')return {error:{status:'RESOURCE_EXHAUSTED',message:'Limite sintético',details:{reason:'EMAIL_RATE_LIMIT'}}};
 });
 await fixture.login('/superadmin-console?tab=emails');
 await expect(page.getByRole('cell',{name:'Aceito pelo servidor',exact:true})).toBeVisible();
 await page.clock.install();
 const send=page.getByRole('button',{name:'Enviar e-mail de teste',exact:true});
 await send.click();
 await expect(send).toBeDisabled();
 await expect(page.getByRole('status').filter({hasText:'Novo teste disponível em até'})).toBeVisible();
 await page.clock.fastForward(30_000);
 await expect(send).toBeDisabled();
 await page.clock.fastForward(30_000);
 await expect(send).toBeEnabled();
 await expect(page.getByRole('status').filter({hasText:'Novo teste disponível em até'})).toHaveCount(0);
 await expect(page.getByRole('cell',{name:'Aceito pelo servidor',exact:true})).toBeVisible();
 expect(fixture.calls.filter(c=>c.data.action==='sendEmailDeliveryTest')).toHaveLength(1);
});
test('teste de entrega consulta resultado após timeout sem disparar outra mensagem',async({page})=>{
 let operationId='';
 const fixture=await platformPersona(page,(name,q)=>{
  if(name!=='mandatoPlatformBilling')return;
  if(q.action==='listEmailDeliveries')return {result:{version:1,items:[],nextCursor:null}};
  if(q.action==='sendEmailDeliveryTest'){operationId=q.operationId;return {error:{status:'UNAVAILABLE',message:'Timeout sintético'}};}
  if(q.action==='inspectOperation'&&q.operationId===operationId)return {result:{version:1,status:'completed',deliveryState:'accepted'}};
 });
 await fixture.login('/superadmin-console?tab=emails');
 await page.getByRole('button',{name:'Enviar e-mail de teste',exact:true}).click();
 await expect(page.getByLabel('Destinatário do teste')).toBeDisabled();
 await page.getByRole('button',{name:'Consultar resultado do teste',exact:true}).click();
 await expect(page.getByRole('status').filter({hasText:'O servidor de e-mail aceitou o teste'})).toBeVisible();
 expect(fixture.calls.filter(c=>c.data.action==='sendEmailDeliveryTest')).toHaveLength(1);
 expect(fixture.calls.some(c=>c.data.action==='inspectOperation'&&c.data.operationId===operationId)).toBe(true);
});
