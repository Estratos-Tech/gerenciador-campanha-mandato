import assert from 'node:assert/strict';
import { matrix, button, assertNoOverflow, poll } from './actions.mjs';

export function registerPlatformAdminCases(add) {
  for (const variant of matrix) {
    add({ ...variant, name: `platform-admin/routes-and-themes/${variant.name}`, fixture: 'platform-admin', tags: ['platform-admin','smoke'] }, async ({page,goto,shot}) => {
      await goto({}, '/administracao-plataforma');
      await page.getByRole('heading',{name:/Administração da plataforma/}).waitFor();
      if (variant.theme === 'Azul escuro') await button(page,'Azul escuro').click();
      else await button(page,'Claro').click();
      await shot('platform-cabinets',page.locator('.mp-console'));
      assert.ok(await page.getByText('Parlamentar Exemplo',{exact:true}).count() > 0);
      await page.getByRole('link',{name:'Planos',exact:true}).filter({visible:true}).first().click();
      await page.waitForURL(/\/administracao-plataforma\/planos$/);
      await page.getByRole('heading',{name:'Planos',exact:true}).waitFor();
      assert.ok(await page.getByText('Plano Essencial',{exact:true}).count() > 0);
      await button(page,'Novo plano').click();
      const checkboxes = page.locator('input[data-slot="prime-checkbox"]').filter({visible:true});
      await checkboxes.first().waitFor();
      for (const box of await checkboxes.all()) {
        const rect = await box.boundingBox();
        assert.ok(rect && rect.width >= 16 && rect.width <= 22 && Math.abs(rect.height-rect.width)<1,`Checkbox must stay compact and square: ${JSON.stringify(rect)} ${await box.evaluate(el=>JSON.stringify({size:getComputedStyle(el).getPropertyValue('--mp-checkbox-size'),css:getComputedStyle(el).cssText}))}`);
      }
      const mandatory = page.locator('.mp-admin-permissions input:disabled').first();
      assert.equal(await mandatory.isChecked(),true);
      const editable = page.locator('.mp-admin-profile-permissions input').first();
      const previous = await editable.isChecked();
      await editable.focus(); await editable.press('Space');
      assert.equal(await editable.isChecked(),!previous,'Keyboard must toggle profile permission');
      await assertNoOverflow(page);
      await shot('platform-plan-checkboxes',page.locator('.mp-console'));
      await button(page,'Cancelar').click();
      await shot('platform-plans',page.locator('.mp-console'));
      await page.getByRole('link',{name:'Faturamento',exact:true}).filter({visible:true}).first().click();
      await page.waitForURL(/\/administracao-plataforma\/faturamento$/);
      await page.getByRole('heading',{name:'Faturamento',exact:true}).waitFor();
      assert.ok(await page.getByText('2026-11',{exact:true}).count() > 0);
      await shot('platform-billing',page.locator('.mp-console'));
      await page.getByRole('link',{name:'Gabinetes',exact:true}).filter({visible:true}).first().click();
      await page.waitForURL(/\/administracao-plataforma$/);
      await page.getByRole('link',{name:'Suporte',exact:true}).filter({visible:true}).first().click();
      await page.waitForURL(/\/administracao-plataforma\/suporte$/);
      await page.getByRole('heading',{name:'Suporte.',exact:true}).waitFor();
      assert.equal(await page.getByRole('heading',{name:'Lista de gabinetes',exact:true}).count(),0);
      await assertNoOverflow(page);
    });
  }
  add({name:'platform-admin/navigation/reuses-data-and-retains-filters',fixture:'platform-admin',tags:['platform-admin']},async({page,goto})=>{
    await goto({slowReads:1},'/administracao-plataforma');
    await page.getByRole('heading',{name:'Lista de gabinetes',exact:true}).waitFor();
    await poll(async()=>JSON.parse(await page.locator('body').getAttribute('data-platform-reads') || '{}').listInvoices === 1,'Invoices should preload');
    const reads = await page.locator('body').getAttribute('data-platform-reads');
    for (const name of ['Planos','Faturamento','Suporte','Faturamento']) {
      await page.getByRole('link',{name,exact:true}).filter({visible:true}).first().click();
      assert.equal(await page.getByText('Carregando Administração…',{exact:true}).count(),0);
    }
    await page.getByLabel('Da competência',{exact:true}).fill('2026-10');
    await page.getByRole('link',{name:'Planos',exact:true}).filter({visible:true}).first().click();
    await page.getByRole('link',{name:'Faturamento',exact:true}).filter({visible:true}).first().click();
    assert.equal(await page.getByLabel('Da competência',{exact:true}).inputValue(),'2026-10');
    assert.equal(await page.locator('body').getAttribute('data-platform-reads'),reads,'Navigation must not repeat queries');
    await page.getByRole('button',{name:'Atualizar dados',exact:true}).click();
    await page.getByText('Atualizando dados…',{exact:true}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Faturamento',exact:true}).count(),1);
    await page.getByRole('button',{name:'Atualizar dados',exact:true}).waitFor({state:'visible'});
    await poll(async()=>JSON.parse(await page.locator('body').getAttribute('data-platform-reads') || '{}').listPlans > 1,'Explicit refresh should reload plans');
  });
  add({name:'platform-admin/invitations/shows-and-regenerates-link-in-details',fixture:'platform-admin',tags:['platform-admin','platform-invitations']},async({page,goto})=>{
    await goto({pendingInvitation:1},'/administracao-plataforma');
    await page.getByRole('heading',{name:'Lista de gabinetes',exact:true}).waitFor();
    await button(page,'Abrir detalhes').click();
    await page.getByRole('dialog').getByRole('heading',{name:'Parlamentar Exemplo'}).waitFor();
    assert.match(await page.getByText(/O link original não pode ser recuperado/).innerText(),/token pendente anterior será invalidado/);
    await button(page,'Regenerar link').click();
    await page.getByText(/invalida o link pendente anterior/).waitFor();
    await button(page,'Confirmar emissão').click();
    const invitation = page.getByRole('region',{name:'Link do convite gerado'});
    await invitation.waitFor();
    const link = await invitation.locator('code').innerText();
    assert.match(link,/\/ativar-mandato#convite=A{43}&email=fixture%40example\.test/);
    assert.equal(await invitation.getByRole('button',{name:'Copiar link'}).count(),1);
  });
  add({name:'platform-admin/deployment/requires-and-reviews-parliamentarian-cpf',fixture:'platform-admin',tags:['platform-admin','platform-deployment']},async({page,goto})=>{
    await goto({},'/administracao-plataforma');
    await button(page,'Novo gabinete').click();
    await field(page,'Identidade oficial').selectOption('900101');
    await field(page,'E-mail do administrador inicial').fill('fixture@example.test');
    const cpfField = field(page,'CPF do parlamentar');
    await cpfField.fill('111.111.111-11');
    const review = button(page,'Revisar implantação');
    assert.equal(await review.isEnabled(),false,'Invalid CPF must block cabinet creation');
    await cpfField.fill('');
    await cpfField.pressSequentially('52998224725');
    assert.equal(await review.isEnabled(),true,'Valid CPF should allow review');
    await review.click();
    await page.getByText('529.982.247-25',{exact:true}).waitFor();
    await button(page,'Cancelar').click();
  });
  add({name:'platform-admin/access/denied',fixture:'platform-admin',tags:['platform-admin']},async({page,goto})=>{
    await goto({denied:1},'/administracao-plataforma/planos');
    await page.getByRole('heading',{name:'Acesso restrito à plataforma'}).waitFor();
    assert.equal(await page.getByRole('heading',{name:'Planos',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Novo plano',exact:true}).count(),0);
  });
}
