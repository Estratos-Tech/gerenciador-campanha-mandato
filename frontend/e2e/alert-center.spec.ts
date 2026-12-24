import { test, expect } from "@playwright/test";
import { persona } from "./support/persona";
const ids = {
  amendments: "a".repeat(64),
  programs: "b".repeat(64),
  official: "c".repeat(64),
  news: "d".repeat(64),
  deliveries: "e".repeat(64),
};
const counts = {
  amendments: 41,
  programs: 5,
  official: 7,
  news: 22,
  deliveries: 2,
};
const grants = [
  "orcamento.emendas.read",
  "orcamento.alertas.mark_read",
  "politica.noticias.read",
  "politica.noticias.mark_read",
  "gabinete.entregas.read",
  "gabinete.entregas.test",
];
function responder() {
  const read = new Set<string>();
  return (name: string, data: any) => {
    if (
      !["mandatoAlertCenter", "mandatoNews", "mandatoDeliveryHealth"].includes(
        name,
      )
    )
      return;
    const origin =
      name === "mandatoDeliveryHealth"
        ? "deliveries"
        : name === "mandatoNews"
          ? data.category || "official"
          : data.origin;
    if (data.action === "alertSummary")
      return {
        result: {
          version: 1,
          unread: {
            official: counts.official - (read.has("official") ? 1 : 0),
            news: counts.news - (read.has("news") ? 1 : 0),
          },
        },
      };
    if (data.action === "summary")
      return {
        result: {
          version: 1,
          unread:
            counts[origin as keyof typeof counts] - (read.has(origin) ? 1 : 0),
        },
      };
    if (data.action === "read" || data.action === "review") {
      read.add(origin);
      return { result: { version: 1, read: true } };
    }
    if (data.action === "options")
      return {
        result: { version: 1, email: "persona@example.invalid", contacts: [] },
      };
    if (data.action === "test")
      return {
        result: {
          version: 1,
          status: "completed",
          id: ids.deliveries,
          operationId: data.operationId,
          deliveryState: "accepted",
        },
      };
    const event = {
      id: ids[origin as keyof typeof ids],
      title: `Atualização real simulada · ${origin}`,
      note: "Evidência publicada",
      observedAt: "2026-12-16T14:00:00Z",
      createdAt: "2026-12-16T14:00:00Z",
      read: read.has(origin),
      ...(origin === "deliveries"
        ? {
            channel: "email",
            recipient: "p•••@example.invalid",
            status: "accepted",
            version: "f".repeat(64),
            tenantId: "demo-office",
            historical: false,
          }
        : {}),
    };
    return {
      result:
        data.action === "item" || data.action === "alertItem"
          ? { version: 1, event }
          : {
              version: 1,
              events: [event],
              nextCursor: null,
              coverage: { platformEmailDeliveries: "available" },
              historicalCount: 7,
            },
    };
  };
}
for (const width of [390, 1280])
  for (const dark of [false, true])
    test(`sininho e central compartilham origens e leitura explícita ${width} ${dark ? "escuro" : "claro"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const p = await persona(
        page,
        grants,
        ["budget.amendments", "political.officialNews"],
        false,
        responder(),
      );
      await p.login("/consulta-emendas");
      if (dark)
        await page
          .getByRole("button", { name: "Alternar modo escuro" })
          .click();
      await expect(
        page.getByRole("button", { name: "Notificações", exact: true }),
      ).toContainText("77");
      expect(
        p.calls.filter(
          (c) =>
            ["page", "alertPage"].includes(c.data.action) &&
            [
              "mandatoAlertCenter",
              "mandatoNews",
              "mandatoDeliveryHealth",
            ].includes(c.name),
        ),
      ).toHaveLength(0);
      const bell = page.getByRole("button", {
        name: "Notificações",
        exact: true,
      });
      await bell.click();
      const preview = page.getByRole("dialog", {
        name: "Notificações",
        exact: true,
      });
      await expect(
        preview.getByRole("link", { name: "Ver todos", exact: true }),
      ).toBeVisible();
      await expect(preview.locator("li")).toHaveCount(5);
      const layering = await preview.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const navbar = document.querySelector("header");
        const atTop = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 8);
        return {
          dropdown: Number(getComputedStyle(element).zIndex),
          navbar: navbar ? Number(getComputedStyle(navbar).zIndex) : 0,
          visibleAbove: Boolean(atTop && element.contains(atTop)),
        };
      });
      expect(layering.dropdown).toBeGreaterThan(layering.navbar);
      expect(layering.visibleAbove).toBe(true);
      expect(
        p.calls.some(
          (c) => c.data.action === "read" || c.data.action === "review",
        ),
      ).toBe(false);
      await page.keyboard.press("Escape");
      await expect(bell).toBeFocused();
      await bell.click();
      await preview
        .getByRole("link")
        .filter({ hasText: "Atualização real simulada · amendments" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Central de Alertas", exact: true }),
      ).toBeVisible();
      await expect(
        page.locator(`#alert-amendments-${ids.amendments}`),
      ).toBeFocused();
      expect(p.calls.some((c) => c.data.action === "read")).toBe(false);
      await page
        .getByRole("button", { name: "Marcar como lido", exact: true })
        .click();
      await expect(page.getByText("Lido", { exact: true })).toBeVisible();
      await bell.click();
      await expect(preview).toContainText("76 não lidos");
      await preview
        .getByRole("link", { name: "Ver todos", exact: true })
        .click();
      await expect(
        page
          .getByRole("navigation", { name: "Tipos de alertas" })
          .getByRole("button", { name: /^Todos/ }),
      ).toHaveAttribute("aria-current", "page");
      await expect(
        page.locator(
          'aside a[href="/alertas"],aside a[href="/alertas-execucao"],aside a[href="/alertas-programas"]',
        ),
      ).toHaveCount(0);
      expect(
        await page.locator("html").evaluate((el) => el.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: `/tmp/central-alertas-${width}-${dark ? "dark" : "light"}.png`,
        fullPage: true,
      });
    });
test("notícias sem emendas, falha isolada e contagem desconhecida", async ({
  page,
}) => {
  const respond = responder();
  const p = await persona(
    page,
    ["politica.noticias.read", "politica.noticias.mark_read"],
    ["political.officialNews"],
    false,
    (name, data) => {
      if (
        name === "mandatoNews" &&
        data.action === "alertPage" &&
        data.category === "official"
      )
        return {
          error: { status: "UNAVAILABLE", message: "Fonte indisponível" },
        };
      return respond(name, data);
    },
  );
  await p.login("/alertas");
  const nav = page.getByRole("navigation", { name: "Tipos de alertas" });
  await expect(nav.getByRole("button", { name: /^Notícias/ })).toContainText(
    "22",
  );
  await expect(nav.getByRole("button", { name: /^Emendas/ })).toHaveCount(0);
  await expect(
    page.getByText("Atualização real simulada · news", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("p[role=alert]")).toContainText(
    "Falas e Comunicação",
  );
  expect(p.calls.some((c) => c.name === "mandatoAlertCenter")).toBe(false);
  expect(
    p.calls.some((c) =>
      ["runNow", "backfillPeriod", "refreshAll", "test"].includes(
        c.data.action,
      ),
    ),
  ).toBe(false);
});
test("contagem indisponível preserva as demais origens", async ({ page }) => {
  const respond = responder();
  const p = await persona(
    page,
    grants,
    ["budget.amendments"],
    false,
    (name, data) => {
      if (
        name === "mandatoAlertCenter" &&
        data.action === "summary" &&
        data.origin === "programs"
      )
        return {
          error: { status: "UNAVAILABLE", message: "Contagem indisponível" },
        };
      return respond(name, data);
    },
  );
  await p.login("/alertas");
  const nav = page.getByRole("navigation", { name: "Tipos de alertas" });
  await expect(nav.getByRole("button", { name: /^Programas/ })).toContainText(
    "—",
  );
  await expect(nav.getByRole("button", { name: /^Emendas/ })).toContainText(
    "41",
  );
  await expect(nav.getByRole("button", { name: /^Todos/ })).toContainText("—");
});
for (const platform of [false, true])
  test(`entregas ${platform ? "globais" : "gabinete"} exigem confirmação e não enviam ao abrir`, async ({
    page,
  }) => {
    const p = await persona(
      page,
      platform ? [] : ["gabinete.entregas.read", "gabinete.entregas.test"],
      [],
      platform,
      responder(),
    );
    await p.login("/alertas?tipo=deliveries");
    await expect(
      page.getByRole("heading", { name: "Central de Alertas", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator("article")
        .getByText("Aceito pelo provedor", { exact: true }),
    ).toBeVisible();
    expect(p.calls.some((c) => c.data.action === "test")).toBe(false);
    await page
      .getByRole("button", { name: "Teste manual de entrega", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Confirmar teste de entrega",
      exact: true,
    });
    const send = dialog.getByRole("button", {
      name: "Confirmar envio do teste",
      exact: true,
    });
    await expect(send).toBeDisabled();
    await expect(dialog).toContainText("persona@example.invalid");
    await dialog.getByRole("checkbox").check();
    await send.click();
    await expect(dialog.getByRole("status")).toContainText(
      "Aceito pelo provedor",
    );
    const calls = p.calls.filter(
      (c) => c.name === "mandatoDeliveryHealth" && c.data.action === "test",
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].data.confirm).toBe(true);
    expect(calls[0].data.scope).toBe(platform ? "platform" : "tenant");
    expect(calls[0].data.operationId).toMatch(/^[0-9a-f-]{36}$/);
    await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
    await expect(
      page.getByRole("button", {
        name: "Teste manual de entrega",
        exact: true,
      }),
    ).toBeFocused();
  });


test('revogação remove dados e tipos anteriormente autorizados',async({page})=>{
 let revoked=false;const respond=responder();
 const p=await persona(page,['politica.noticias.read'],['political.officialNews'],false,(name,data)=>{
  if(revoked&&name==='mandatoTeam'&&data.action==='getNavigationContext')return {result:{version:2,tenantId:'demo-office',policyRevision:2,memberRevision:2,destinationIds:[],effectivePermissionIds:[]}};
  if(revoked&&name==='mandatoNews')return {error:{status:'PERMISSION_DENIED',message:'Permissão revogada'}};
  return respond(name,data);
 });await p.login('/alertas');await expect(page.getByText('Atualização real simulada · news',{exact:true})).toBeVisible();
 revoked=true;await page.getByRole('button',{name:'Atualizar contagens',exact:true}).click();
 await expect(page.getByText('Atualização real simulada · news',{exact:true})).toHaveCount(0);await expect(page.getByRole('navigation',{name:'Tipos de alertas'})).toHaveCount(0);
});

for(const width of [390,1280])test(`prévia fixa pagina dez itens, aguarda cursor e mantém rodapé (${width})`,async({page})=>{
 await page.setViewportSize({width,height:900});let release!:()=>void;
 const wait=new Promise<void>(resolve=>release=resolve);
 const rows=Array.from({length:35},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Evento financeiro ${String(i).padStart(2,'0')}`,createdAt:new Date(Date.UTC(2026,11,16,12,0,0)-i*1000).toISOString(),read:false}));
 const p=await persona(page,['orcamento.emendas.read'],['budget.amendments'],false,async(name,data)=>{
  if(name!=='mandatoAlertCenter')return;
  if(data.action==='summary')return {result:{version:1,unread:data.origin==='amendments'?35:0}};
  if(data.origin==='programs')return {result:{version:1,events:[],nextCursor:null}};
  if(data.cursor)await wait;
  return {result:{version:1,events:data.cursor?rows.slice(20):rows.slice(0,20),nextCursor:data.cursor?null:'page-2'}};
 });
 await p.login('/consulta-emendas');const bell=page.getByRole('button',{name:'Notificações',exact:true});await bell.click();
 const dialog=page.getByRole('dialog',{name:'Notificações',exact:true});await expect(dialog.locator('li')).toHaveCount(10);
 const rect=await dialog.boundingBox();expect(rect!.height).toBe(360);expect(rect!.width).toBe(Math.min(416,width-16));
 await expect(dialog.getByRole('link',{name:'Ver todos',exact:true})).toBeInViewport();
 expect(p.calls.filter(c=>c.name==='mandatoAlertCenter'&&c.data.cursor)).toHaveLength(0);
 await dialog.getByRole('button',{name:'Próxima',exact:true}).click();await expect(dialog.getByRole('button',{name:'Próxima',exact:true})).toBeDisabled();
 await expect(dialog.getByRole('link',{name:'Ver todos',exact:true})).toBeInViewport();release();
 await expect(dialog).toContainText('Página 2');await expect(dialog.locator('li').first()).toContainText('Evento financeiro 10');
 await dialog.getByRole('button',{name:'Próxima',exact:true}).click();await expect(dialog.locator('li').first()).toContainText('Evento financeiro 20');
 await dialog.getByRole('button',{name:'Próxima',exact:true}).click();await expect(dialog.locator('li')).toHaveCount(5);await expect(dialog.getByRole('button',{name:'Próxima',exact:true})).toBeDisabled();
 await dialog.getByRole('button',{name:'Anterior',exact:true}).click();await expect(dialog.locator('li').first()).toContainText('Evento financeiro 20');
 expect(p.calls.filter(c=>c.name==='mandatoAlertCenter'&&c.data.cursor)).toHaveLength(1);
 await page.screenshot({path:`/tmp/sininho-paginado-${width}.png`});await page.keyboard.press('Escape');await expect(bell).toBeFocused();
 await bell.click();await expect(dialog).toContainText('Página 1');await expect(dialog.locator('li').first()).toContainText('Evento financeiro 00');
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Alternar modo escuro',exact:true}).click();await bell.click();await expect(dialog.locator('li')).toHaveCount(10);await expect(dialog.getByRole('link',{name:'Ver todos',exact:true})).toBeInViewport();expect((await dialog.boundingBox())!.height).toBe(360);await page.screenshot({path:`/tmp/sininho-paginado-dark-${width}.png`});await page.keyboard.press('Escape');
});

test('Central e catálogo reutilizam o detalhe apenas dentro do mesmo vínculo',async({page})=>{
 const name='Emendas Parlamentares ? 210V ? CV ? Estrutura��o Produtiva, Promo��o e Fortalecimento da Agricultura Familiar e da Agroecologia.';
 const program={id:'123:amendment',sourceId:'123',code:'5500020260005',year:2026,name,ministry:'Órgão publicado',rps:['RP6'],matches:[],eligibilities:[],states:[],windowLabel:'Emendas',sourceUrl:'https://api-publica.transferegov.gestao.gov.br/discricionarias/todos-programas?id_programa=123'};
 const original=responder();
 const p=await persona(page,['orcamento.emendas.read'],['budget.amendments','budget.programs'],false,(service,data)=>{
  if(service==='mandatoAlertCenter'&&data.action==='page')return {result:{version:1,events:data.origin==='programs'?[{id:ids.programs,title:name,note:'Prazo oficial',program,createdAt:'2026-12-16T10:00:00Z',read:false}]:[],nextCursor:null}};
  if(service==='manageAmendments'&&data.action==='programDetails')return {result:{...program,description:'Descrição integral: '+('Texto publicado. '.repeat(400)),observation:'Observação final publicada',selectionCriteria:'Critérios integrais',instruments:['Convênio'],eligibilities:['Municípios'],states:['RO'],subtypeDescription:'Descrição do subtipo na fonte',windows:[{label:'Emendas',startDate:'2026-12-01',endDate:'2026-12-31',status:'open',daysToDeadline:15}],sourceUrl:program.sourceUrl}};
  if(service==='manageAmendments'&&data.action==='programs')return {result:{rows:[program],page:1,total:1,hasMore:false,facets:{ministries:[],rps:['RP6']},uf:'RO'}};
  return original(service,data);
 });
 await p.login('/alertas?tipo=programs');expect(p.calls.some(c=>c.name==='manageAmendments'&&c.data.action==='programDetails')).toBe(false);
 await page.getByRole('button',{name:'Ver detalhes',exact:true}).click();const dialog=page.getByRole('dialog');
 await expect(dialog).toContainText('Estruturação Produtiva, Promoção');await expect(dialog).not.toContainText('�');await expect(dialog).toContainText('Observação final publicada');await expect(dialog).toContainText('Descrição do subtipo na fonte');
 expect(p.calls.find(c=>c.data.action==='programDetails')?.data.programNotificationId).toBe(ids.programs);
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Ver detalhes',exact:true}).click();await expect(dialog).toContainText('Critérios integrais');expect(p.calls.filter(c=>c.data.action==='programDetails')).toHaveLength(1);
 await page.keyboard.press('Escape');
 await page.getByRole('link',{name:'Consulta de Programas',exact:true}).click();
 for (let i = 0; i < 2; i++) {
   await page.getByRole('button',{name:'Ver detalhes',exact:true}).click();
   await expect(dialog).toContainText('Observação final publicada');
   await page.keyboard.press('Escape');
 }
 expect(p.calls.filter(c => c.data.action === 'programDetails').map(c => c.data.programNotificationId))
   .toEqual([ids.programs, undefined]);
});

for(const width of [390,1280])test(`Central pagina dez alertas com cache e leitura individual (${width})`,async({page})=>{
 await page.setViewportSize({width,height:900});let release!:()=>void;const waiting=new Promise<void>(resolve=>release=resolve);let read=false;
 const rows=Array.from({length:35},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Alteração financeira ${String(i).padStart(2,'0')}`,createdAt:new Date(Date.UTC(2026,11,16,12)-i*1000).toISOString(),read:false}));
 const p=await persona(page,['orcamento.emendas.read','orcamento.alertas.mark_read'],['budget.executionAlerts'],false,async(name,data)=>{
  if(name!=='mandatoAlertCenter')return;
  if(data.action==='summary')return {result:{version:1,unread:data.origin==='amendments'?35-(read?1:0):0}};
  if(data.action==='read'){read=true;return {result:{version:1,read:true}};}
  if(data.origin==='programs')return {result:{version:1,events:[],nextCursor:null}};
  if(data.cursor)await waiting;
  return {result:{version:1,events:data.cursor?rows.slice(20):rows.slice(0,20),nextCursor:data.cursor?null:'next'}};
 });
 await p.login('/alertas?tipo=amendments');const list=page.getByRole('list',{name:'Alertas desta página',exact:true});const nav=page.getByRole('navigation',{name:'Paginação dos alertas',exact:true});
 await expect(list.getByRole('listitem')).toHaveCount(10);await expect(list.getByRole('listitem').first()).toContainText('Alteração financeira 00');await expect(nav.getByRole('button',{name:'Anterior'})).toBeDisabled();
 expect(p.calls.filter(c=>c.data.cursor)).toHaveLength(0);await nav.getByRole('button',{name:'Próxima'}).click();await expect(nav.getByRole('button',{name:'Próxima'})).toBeDisabled();await expect(list.getByRole('listitem').first()).toContainText('Alteração financeira 00');release();
 await expect(list.getByRole('listitem').first()).toContainText('Alteração financeira 10');await expect(page.getByText('Página 2 · 10 alerta(s) nesta página',{exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'Próxima'}).click();await expect(list.getByRole('listitem').first()).toContainText('Alteração financeira 20');
 await list.getByRole('button',{name:'Marcar como lido',exact:true}).first().click();await expect(list.getByText('Lido',{exact:true})).toBeVisible();
 await nav.getByRole('button',{name:'Próxima'}).click();await expect(list.getByRole('listitem')).toHaveCount(5);await expect(nav.getByRole('button',{name:'Próxima'})).toBeDisabled();
 await nav.getByRole('button',{name:'Anterior'}).click();await expect(list.getByRole('listitem').first()).toContainText('Alteração financeira 20');await expect(list.getByText('Lido',{exact:true})).toBeVisible();
 expect(p.calls.filter(c=>c.name==='mandatoAlertCenter'&&c.data.cursor)).toHaveLength(1);
 await page.screenshot({path:`/tmp/alertas-paginas-${width}.png`,fullPage:true});
});
test('link individual destaca alerta fora da página sem leitura automática',async({page})=>{
 const target={id:'f'.repeat(64),title:'Alteração selecionada fora da página',createdAt:'2026-01-01T10:00:00Z',read:false};
 const rows=Array.from({length:15},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Evento ${i}`,createdAt:'2026-12-16T12:00:00Z',read:false}));
 const p=await persona(page,['orcamento.emendas.read'],['budget.executionAlerts'],false,(name,data)=>{
  if(name!=='mandatoAlertCenter')return;
  if(data.action==='summary')return {result:{version:1,unread:15}};
  if(data.action==='item')return {result:{version:1,event:target}};
  return {result:{version:1,events:data.origin==='amendments'?rows:[],nextCursor:null}};
 });await p.login(`/alertas?tipo=amendments&alerta=${target.id}`);
 await expect(page.getByRole('region',{name:'Alerta selecionado',exact:true})).toContainText(target.title);await expect(page.getByRole('list',{name:'Alertas desta página'}).getByRole('listitem')).toHaveCount(10);
 expect(p.calls.some(c=>c.data.action==='read')).toBe(false);
});
test('filtros de entregas voltam à primeira página',async({page})=>{
 const p=await persona(page,['gabinete.entregas.read'],[],false,(name,data)=>{
  if(name!=='mandatoDeliveryHealth')return;
  if(data.action==='summary')return {result:{version:1,unread:14}};
  const count=data.channel?2:14;return {result:{version:1,events:Array.from({length:count},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Envio ${i}`,channel:data.channel||'email',status:'accepted',updatedAt:'2026-12-16T12:00:00Z',read:false,version:'v1'})),nextCursor:null,coverage:{}}};
 });await p.login('/alertas?tipo=deliveries');const list=page.getByRole('list',{name:'Alertas desta página'}),nav=page.getByRole('navigation',{name:'Paginação dos alertas'});
 await expect(list.getByRole('listitem')).toHaveCount(10);await nav.getByRole('button',{name:'Próxima'}).click();await expect(list.getByRole('listitem')).toHaveCount(4);
 await page.getByRole('combobox',{name:/^Canal/}).selectOption('whatsapp');await expect(list.getByRole('listitem')).toHaveCount(2);await expect(nav.getByRole('button',{name:'Anterior'})).toBeDisabled();await expect(page.getByText('Página 1 · 2 alerta(s) nesta página',{exact:true})).toBeVisible();
});

test('cache do sininho permite paginar enquanto a Central revalida a primeira consulta',async({page})=>{
 let stall=false,release!:()=>void;const pending=new Promise<void>(resolve=>release=resolve);
 const rows=Array.from({length:25},(_,i)=>({id:i.toString(16).padStart(64,'0'),title:`Alerta em cache ${String(i).padStart(2,'0')}`,createdAt:new Date(Date.UTC(2026,11,16)-i*1000).toISOString(),read:false}));
 const p=await persona(page,['orcamento.emendas.read'],['budget.amendments'],false,async(name,data)=>{
  if(name!=='mandatoAlertCenter')return;
  if(data.action==='summary')return {result:{version:1,unread:25}};
  if(data.origin==='programs')return {result:{version:1,events:[],nextCursor:null}};
  if(stall&&!data.cursor)await pending;
  return {result:{version:1,events:data.cursor?rows.slice(20):rows.slice(0,20),nextCursor:data.cursor?null:'tail'}};
 });await p.login('/consulta-emendas');await page.getByRole('button',{name:'Notificações',exact:true}).click();const preview=page.getByRole('dialog',{name:'Notificações',exact:true});await expect(preview.locator('li')).toHaveCount(10);
 stall=true;await preview.getByRole('link',{name:'Ver todos',exact:true}).click();const list=page.getByRole('list',{name:'Alertas desta página'});await expect(list.getByRole('listitem')).toHaveCount(10);
 try{await page.getByRole('navigation',{name:'Paginação dos alertas'}).getByRole('button',{name:'Próxima'}).click();await expect(list.getByRole('listitem').first()).toContainText('Alerta em cache 10');await expect(page.getByText('Lista parcial: uma origem não concluiu a consulta.',{exact:true})).toHaveCount(0);}
 finally{release();}
});

for (const saveData of [false, true])
  test(`sininho antecipa somente a primeira página autorizada (${saveData ? "economia de dados" : "rede normal"})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(saveData => {
      Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
    }, saveData);
    const p = await persona(page, ["politica.noticias.read", "gabinete.perfil.self.read"], ["political.officialNews", "office.self"], false, responder());
    await p.login("/meu-perfil");
    const bell = page.getByRole("button", { name: "Notificações", exact: true });
    await expect(bell).toContainText("29");
    const pages = () => p.calls.filter(call => call.name === "mandatoNews" && call.data.action === "alertPage");
    expect(pages()).toHaveLength(0);
    await bell.hover();
    await page.waitForTimeout(450);
    expect(pages()).toHaveLength(saveData ? 0 : 2);
    await bell.click();
    const preview = page.getByRole("dialog", { name: "Notificações", exact: true });
    await expect(preview.locator("li")).toHaveCount(2);
    expect(pages()).toHaveLength(2);
    expect(pages().every(call => !call.data.cursor)).toBe(true);
    expect(p.calls.some(call => call.name === "mandatoAlertCenter" || call.data.action === "read" || call.data.action === "review")).toBe(false);
    await page.keyboard.press("Escape");
    await bell.click();
    await expect(preview.locator("li")).toHaveCount(2);
    await expect.poll(() => pages().length).toBe(4);
  });

test("benchmark da abertura do sininho", async ({ browser, baseURL }) => {
  test.skip(process.env.BENCH_ALERT_BELL !== "1", "Medição optativa em build de produção local");
  const delayMs = 400;
  const samples = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 900 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData, effectiveType: "4g" } });
      }, mode === "cold");
      const respond = responder();
      const p = await persona(page, ["politica.noticias.read", "gabinete.perfil.self.read"], ["political.officialNews", "office.self"], false, async (name, data) => {
        if (name === "mandatoNews" && data.action === "alertPage") await new Promise(resolve => setTimeout(resolve, delayMs));
        return respond(name, data);
      });
      await p.login("/meu-perfil");
      const bell = page.getByRole("button", { name: "Notificações", exact: true });
      await expect(bell).toContainText("29");
      const pages = () => p.calls.filter(call => call.name === "mandatoNews" && call.data.action === "alertPage");
      expect(pages()).toHaveLength(0);
      await bell.hover();
      await page.waitForTimeout(800);
      expect(pages()).toHaveLength(mode === "prefetch" ? 2 : 0);
      const start = performance.now();
      await bell.click();
      await page.getByRole("dialog", { name: "Notificações", exact: true }).getByText("Atualização real simulada · news", { exact: true }).waitFor();
      samples.push({ mode, previewMs: Math.round(performance.now() - start) });
      expect(pages()).toHaveLength(2);
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_ALERT_BELL", JSON.stringify({ delayMs, samples }));
});

test("recusa na antecipação retira a origem do sininho após revalidar o acesso", async ({ page }) => {
  let revoked = false;
  const respond = responder();
  const p = await persona(page, ["politica.noticias.read", "gabinete.perfil.self.read"],
    ["political.officialNews", "office.self"], false, (name, data) => {
      if (revoked && name === "mandatoTeam" && data.action === "getNavigationContext") {
        return { result: { version: 2, tenantId: "demo-office", policyRevision: 2, memberRevision: 2,
          destinationIds: ["office.self"], effectivePermissionIds: ["gabinete.perfil.self.read"] } };
      }
      if (name === "mandatoNews" && data.action === "alertPage") {
        revoked = true;
        return { error: { status: "PERMISSION_DENIED", message: "Permissão revogada" } };
      }
      return respond(name, data);
    });
  await p.login("/meu-perfil");
  const bell = page.getByRole("button", { name: "Notificações", exact: true });
  await expect(bell).toContainText("29");
  await bell.hover();
  await expect.poll(() => p.calls.some(call => call.name === "mandatoNews" && call.data.action === "alertPage")).toBe(true);
  await expect(bell).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Meu Perfil", exact: true })).toBeVisible();
  expect(p.calls.some(call => call.data.action === "read" || call.data.action === "review")).toBe(false);
});
