import { expect, test } from "@playwright/test";
import {summaryFixture} from "./support/amendment-snapshot";
import { persona } from "./support/persona";

// Multi-step journeys include full-page captures in both themes. Individual assertions retain their normal deadlines.
test.describe.configure({timeout:60_000});

async function openConsultation(page: import("@playwright/test").Page, options: {
  beneficiary?: boolean; manage?: boolean; budget?: () => number; respond?: (name: string, data: any) => any;
} = {}) {
  const records=new Map<string,any>();
  const fixture = await persona(page, ["orcamento.emendas.read", ...(options.manage ? ["gabinete.integracoes.manage"] : [])], ["budget.amendments", ...(options.beneficiary ? ["budget.beneficiaries"] : [])], false, async (name, data) => {
    const response = await options.respond?.(name, data);
    if (name!=="manageAmendments" || !["searchSummaries","savedDetail"].includes(data.action))return response;
    if(response?.error)return response;
    if(data.action==="savedDetail"){
      const row=records.get(data.amendment);
      return {result:{row:{...row,rows:response?.result?.rows?.length?response.result.rows:row.rows},revision:data.revision,rows:row.rows,sources:[],financial:row.financial}};
    }
    const rows=response?.result?.rows??["SP", "RO"].map((uf, index) => ({
      amendment: `20264120001${index}`, essential: { year: 2026, rp: "RP6", beneficiaries: ["Beneficiário de teste"], totalPaid: null },
      paymentStatus: "Empenhada", conflicts: [],
      rows: [{ id: `source-${index}`, source: "discricionarias", objectStage:"proposal", beneficiary: "Beneficiário de teste", municipality: uf === "SP" ? "Campinas" : "Porto Velho", uf,
        beneficiaryDocument: "00000000000000", proposalNumber: "1/2026", operationKind: "proposal", object:"Objeto de teste publicado", detail: "Objeto de teste publicado", date: "2026-12-01", status: "Empenhada", amount: null }],
      financial: { metrics: { budget: { amount: options.budget?.() ?? 1000, coverage: "confirmed" }, paid: { amount: null, coverage: "unavailable" } } },
      programIdentities: [{ code: "1234", name: "Programa de teste" }],
     }));
    for(const row of rows)records.set(row.amendment,row);
    const summary=summaryFixture(rows,data);
    return {...summary,result:{...summary.result,snapshots:response?.result?.snapshots??summary.result.snapshots}};
  });
  await fixture.login("/consulta-emendas");
  await expect(page.getByRole("heading", { name: "2 emendas na consulta" })).toBeVisible({timeout:15_000});
  return fixture;
}

for (const width of [390, 1280]) {
  test(`consulta aplica o HTML e mantém a superfície principal recolhida em ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await openConsultation(page);
    await expect(page.getByText("Cobertura incompleta",{exact:true})).toHaveCount(0);
    await expect(page.getByText("Fontes, cobertura e horário do retrato",{exact:true})).toHaveCount(0);
    await page.getByRole("button", { name: "Expandir todas" }).click();
    await expect(page.getByText("Não informado", { exact: true }).first()).toBeVisible();
    const card = page.locator(".report-fidelity").first();
    const verifySurface = async () => {
      const result = await card.evaluate((el) => {
        const reference = document.createElement("div");
        reference.className = "bg-light-surface/75 card-surface shadow-soft-premium atomic-border";
        reference.style.background = "var(--color-light-surface)";
        document.body.append(reference);
        const surface = (node: Element) => {
          const style = getComputedStyle(node);
          return [
            style.backgroundColor,
            style.backgroundImage,
            style.boxShadow,
            style.borderTopColor,
          ];
        };
        const result = { actual: surface(el), expected: surface(reference) };
        reference.remove();
        return result;
      });
      expect(result.actual).toEqual(result.expected);
    };
    await expect(verifySurface).toPass({ timeout: 2000 });
    const geometry = await card.evaluate((el) => {
      const cardRect = el.getBoundingClientRect();
      const parentRect = el.parentElement!.getBoundingClientRect();
      return {
        width: cardRect.width,
        parentWidth: parentRect.width,
        leftGap: cardRect.left - parentRect.left,
        rightGap: parentRect.right - cardRect.right,
      };
    });
    expect(geometry.width).toBeCloseTo(width <= 840 ? geometry.parentWidth : Math.min(geometry.parentWidth, width * 2 / 3), 0);
    expect(geometry.leftGap).toBeCloseTo(geometry.rightGap, 0);
    await expect(card).toHaveCSS("border-left-width", "4px");
    await expect(card).toHaveCSS("border-radius", "18px");
    await expect(card.locator(".amendment-values > .amendment-value")).toHaveCount(6);
    await expect(card.locator(".sc-secondary-metric")).toHaveCount(0);
    await page.getByRole("button", { name: "Info sobre programa e objetos" }).first().click();
    await expect(page.getByRole("dialog")).toContainText("Objeto de teste publicado");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Estados ·/ }).click();
    await page
      .getByRole("group", { name: "Estados inteiros" })
      .getByRole("checkbox", { name: "RO", exact: true })
      .check();
    await expect(page.getByRole("heading", { name: "1 emendas na consulta" })).toBeVisible();
    await page.keyboard.press("Escape");
    const advanced = page.getByRole("button", { name: /Filtros avançados/ });
    await advanced.click();
    await expect(page.getByRole("group", { name: "Estados inteiros" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "1 emendas na consulta" })).toBeVisible();
    await advanced.click();
    await page.getByRole("button", { name: /^Estados ·/ }).click();
    await expect(
      page
        .getByRole("group", { name: "Estados inteiros" })
        .getByRole("checkbox", { name: "RO", exact: true }),
    ).toBeChecked();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Tabela (9 col.)" }).click();
    await expect(page.getByRole("columnheader")).toHaveCount(9);
    await expect(page.getByRole("table")).toContainText("Porto Velho");
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(page.getByRole("heading", { name: "2 emendas na consulta" })).toBeVisible();
    await page.getByRole("button", { name: "Cartões", exact: true }).click();
    await page.getByRole("button", { name: "Expandir todas" }).click();
    await page.screenshot({ path: `/tmp/consulta-emendas-desktop-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Alternar modo escuro" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(verifySurface).toPass({ timeout: 2000 });
    await page.screenshot({ path: `/tmp/consulta-emendas-dark-${width}.png`, fullPage: true });

    const header = card.locator(":scope > summary");
    for (const theme of ["dark", "light"]) {
      if (theme === "light") await page.getByRole("button", { name: "Ativar modo claro" }).click();
      const collapse = page.getByRole("button", { name: "Recolher todas" });
      await collapse.click();
      await expect(card).not.toHaveAttribute("open");
      await expect(verifySurface).toPass({ timeout: 2000 });
      await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(header).toHaveCSS("background-image", "none");
      await header.hover();
      await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(verifySurface).toPass({ timeout: 2000 });
      await collapse.focus();
      await page.keyboard.press("Tab");
      await expect(header).toBeFocused();
      await expect(header).toHaveCSS("outline-style", "solid");
      await expect(header).toHaveCSS("outline-width", "2px");
      await header.press("Enter");
      await expect(card).toHaveAttribute("open");
      await header.press("Space");
      await expect(card).not.toHaveAttribute("open");
      await page.screenshot({ path: `/tmp/emenda-recolhida-${theme}-${width}.png` });
    }
  });
}

test("consulta no celular mantém o conteúdo na largura da tela", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openConsultation(page);
  await page.getByRole("button", { name: "Expandir todas" }).click();
  expect(await page.locator("html").evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/consulta-emendas-mobile.png", fullPage: true });
});

test("Atualizar superior coleta o exercício, mostra progresso e relê o retrato", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let collecting = false;
  let budget = 1000;
  const fixture = await openConsultation(page, { manage: true, budget: () => budget,
    respond: async (name, data) => {
      if (name !== "manageAmendments") return;
      if (data.action === "sync") {
        collecting = true;
        await pending;
        collecting = false;
        budget = 2000;
        return { result: {} };
      }
      if (data.action === "refreshProgress") return { result: { refreshing: collecting,
        progress: collecting ? { status: "running", year: 2026, source: "siop", statusLabel: "Consultando fontes", completed: 3, total: 8 } : null } };
    },
  });
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Atualizando…", exact: true })).toBeDisabled();
  const progress = page.getByRole("progressbar", { name: "Progresso da atualização do retrato" });
  await expect(progress).toHaveAttribute("value", "3");
  await expect(page.getByRole("progressbar")).toHaveCount(1);
  const status = page.getByRole("status").filter({ has: progress });
  await expect(status.locator("[data-loading-spinner]")).toHaveCount(0);
  await expect(page.getByText("Coleta das fontes em andamento", { exact: true })).toHaveCount(0);
  const bar = await progress.boundingBox();
  const text = await status.locator("span").first().boundingBox();
  expect(bar && text && bar.y + bar.height <= text.y).toBeTruthy();
  await expect(page.getByRole("button", { name: "Atualizar fontes", exact: true })).toBeDisabled();
  await expect(page.getByRole("contentinfo").getByRole("region",{name:"Saúde das fontes oficiais"})).toContainText("Atualizando fontes");
  expect(fixture.calls.filter(call => call.data.action === "sync").map(call => call.data.year)).toEqual([2026]);
  release();
  await expect(page.getByRole("button", { name: "Atualizar", exact: true })).toBeEnabled();
  await expect(page.getByText("R$ 4.000,00", { exact: true })).toBeVisible();
  expect(fixture.calls.filter(call => call.data.action === "searchSummaries").length).toBeGreaterThan(1);
});

test("leitor atualiza o retrato superior sem pedir coleta protegida", async ({ page }) => {
  const fixture = await openConsultation(page);
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect.poll(() => fixture.calls.filter(call => call.data.action === "searchSummaries").length).toBeGreaterThan(1);
  expect(fixture.calls.some(call => call.data.action === "sync")).toBe(false);
});

for (const width of [390,1280]) {
  test(`consulta de beneficiário, descrições e ordens publicadas em ${width}px`,async ({page})=>{
    await page.setViewportSize({width,height:850});
    let attempts=0;
    const ids=["3600020260039","3600020260020"];
    const cnpj="12345678000190";
    const fixture=await openConsultation(page,{beneficiary:true,respond:(name,data)=>{
      if(name!=="manageAmendments") return;
      if(data.action==="programDetails") {
        if(data.code===ids[0] && !attempts++) return {error:{status:"UNAVAILABLE",message:"Fonte indisponível"}};
        return {result:{sourceId:data.sourceId,code:data.code,year:2026,name:"Programa "+data.code,description:"Descrição oficial "+data.code}};
      }
      if(data.action==="beneficiaryProfile") return {result:{cnpj,year:2026,company:{cnpj,legalName:"Hospital de teste",sourceName:"Fonte cadastral"},scopeStatus:"materialized",scopePartial:true,amendments:[]}};
      if(data.action==="savedDetail") return {result:{rows:[],sources:[]}};
      if(data.action!=="searchSummaries") return;
      const proposal={id:"proposta",source:"investsus-fns",proposalNumber:"1/2026",operationKind:"proposal",objectStage:"proposal",object:"Aquisição publicada",beneficiary:"Hospital de teste",beneficiaryDocument:cnpj,date:"15/08/2026",status:"Em análise",detail:"Registro da proposta",amount:null};
      const docs=["250110000012026OB002570","250110000012026OB004222"].map((documentCode,i)=>({...proposal,id:"doc"+i,source:"transparencia",documentCode,proposalNumber:undefined,operationKind:undefined,object:undefined,documentAttribution:"membership_only",date:i?"18/11/2026":"22/07/2026",status:"Pagamento",detail:"Documento de execução"}));
      const row={amendment:"202643600009",essential:{year:2026,rp:"RP6",beneficiaries:[]},paymentStatus:"Pagamento registrado",conflicts:[],rows:[proposal,...docs],programIdentities:ids.map((code,i)=>({key:code,code,sourceId:String(i+1),source:"transferegov",name:"Programa "+code}))};
      return {result:{rows:[row,{...row,amendment:"202643600010",rows:[]}],page:1,total:2,hasMore:false,partial:true,generatedAt:1,sources:[],executiveSummary:{ministries:{organs:[]}}}};
    }});
    await page.getByRole("button",{name:"Expandir todas"}).click();
    expect(fixture.calls.some(c=>c.data.action==="programDetails")).toBe(false);
    const section=page.getByLabel("Emendas consultadas");
    const records = section.locator(".amendment-details > summary").first();
    await records.click();
    await expect(section.getByRole("heading",{name:"Documentos da emenda"})).toHaveCount(0);
    await expect(section.getByText("250110000012026OB004222",{exact:true})).toHaveCount(0);
    const cardCnpj=section.getByRole("button",{name:"12.345.678/0001-90"}).first();
    const verifyCnpjColor=async()=>{
      const colors=await cardCnpj.evaluate(el=>{
        const reference=document.createElement("span");reference.style.color="var(--report-brand)";el.parentElement!.append(reference);
        const result={actual:getComputedStyle(el).color,expected:getComputedStyle(reference).color,opacity:getComputedStyle(el).opacity};reference.remove();return result;
      });
      expect(colors.actual).toBe(colors.expected);expect(colors.opacity).toBe("1");
    };
    await expect(verifyCnpjColor).toPass();
    await cardCnpj.hover();await expect(verifyCnpjColor).toPass();
    await cardCnpj.focus();await expect(cardCnpj).toBeFocused();
    await page.getByRole("button",{name:"Alternar modo escuro",exact:true}).click();await expect(verifyCnpjColor).toPass();
    await page.getByRole("button",{name:"Ativar modo claro",exact:true}).click();
    await records.click();
    const info=page.getByRole("button",{name:"Info sobre programa e objetos"}).first();
    await info.click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toContainText("Aquisição publicada");
    await expect(dialog.getByRole("button",{name:"Fechar",exact:true})).toBeInViewport();
    const bounds=await dialog.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(Math.min(672,width-32));
    expect(bounds!.height).toBeLessThanOrEqual(850*0.85+1);
    await dialog.getByRole("button",{name:"Tentar novamente"}).click();
    for(const code of ids) await expect(dialog).toContainText("Descrição oficial "+code);
    await page.keyboard.press("Escape");
    await expect(info).toBeFocused();
    await info.click();
    await expect(dialog).toContainText("Descrição oficial "+ids[0]);
    expect(fixture.calls.filter(c=>c.data.action==="programDetails")).toHaveLength(3);
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"Linha do tempo"}).first().click();
    await expect(dialog.locator("time")).toHaveText(["22/07/2026","15/08/2026","18/11/2026"]);
    await dialog.getByRole("button",{name:"FNS",exact:true}).click();
    await expect(dialog.locator("time")).toHaveText(["15/08/2026"]);
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"Tabela (9 col.)"}).click();
    const table=page.getByRole("table").first();
    await expect(page.getByRole("heading",{name:"Documentos da emenda",exact:true})).toHaveCount(0);

    const proposalObject=table.getByRole("button",{name:"Ver objeto",exact:true}).first();
    await expect(proposalObject).toBeVisible();
    await proposalObject.click();
    await expect(page.getByRole("dialog")).toContainText("Aquisição publicada");
    await page.keyboard.press("Escape");
    await expect(proposalObject).toBeFocused();

    const quick=table.getByRole("button",{name:"12.345.678/0001-90"});
    await quick.hover();
    await expect.poll(()=>fixture.calls.filter(c=>c.data.action==="beneficiaryProfile")).toHaveLength(1);
    await expect(dialog).toHaveCount(0);
    await quick.click();
    await expect(dialog.getByRole("heading",{name:"Hospital de teste"})).toBeVisible();
    expect(fixture.calls.filter(c=>c.data.action==="beneficiaryProfile")).toHaveLength(1);
    await expect(dialog.getByRole("link",{name:"Abrir consulta completa do beneficiário"})).toHaveAttribute("href",/cnpj=12345678000190&exercicio=2026$/);
    await page.keyboard.press("Escape");
    await expect(quick).toBeFocused();
    await table.getByRole("link",{name:"Hospital de teste"}).click();
    await expect(page).toHaveURL(/beneficiarios-entidades\?cnpj=12345678000190&exercicio=2026/);
    await expect(page.getByRole("heading",{name:"Beneficiários e Entidades"})).toBeVisible();
  });
}

test("legado carrega detalhes sob demanda, preserva o retrato na falha e reutiliza a resposta", async({page})=>{
  let calls=0;
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  const fixture=await openConsultation(page,{respond:async(name,data)=>{
    if(name!=="manageAmendments")return;
    if(data.action==="votes")return {result:{status:"unavailable",message:"Sem vínculo documental revisado.",votings:[]}};
    if(data.action!=="savedDetail")return;
    calls++;
    if(calls===1)return {error:{status:"UNAVAILABLE",message:"Fonte fora do ar"}};
    await pending;
    return {result:{rows:[{amendment:data.amendment,year:2026,id:"source-0",source:"discricionarias",proposalNumber:"1/2026",operationKind:"proposal",objectStage:"proposal",beneficiary:"Beneficiário de teste",beneficiaryDocument:"00000000000000",amount:null,date:"2026-12-01",status:"Em complementação",detail:"Atualização publicada"}],financial:{amendment:data.amendment,metrics:{budget:{amount:99999,coverage:"confirmed"}}}}};
  }});
  await page.getByRole("button",{name:"Expandir todas"}).click();
  expect(calls).toBe(0);
  const card=page.locator(".report-fidelity").first();
  const summary=card.locator(".amendment-details > summary");
  await summary.click();
  await expect(card.getByRole("alert")).toContainText("retrato anterior foi preservado");
  await expect(card.locator(".value-budget strong")).toHaveText("R$ 1.000,00");
  await card.getByRole("button",{name:"Tentar novamente"}).click();
  await expect(card.getByRole("status")).toContainText("Carregando propostas");
  await expect(card.locator(".value-budget strong")).toHaveText("R$ 1.000,00");
  release();
  await expect(card.getByRole("table")).toContainText("complementação");
  await expect(card.locator(".value-budget strong")).toHaveText("R$ 1.000,00");
  await summary.click();await summary.click();
  expect(calls).toBe(2);
  const voteTrigger=card.getByRole("button",{name:"Votações",exact:true});
  expect(fixture.calls.filter(c=>c.data.action==="votes")).toHaveLength(0);
  await voteTrigger.hover();
  await expect.poll(()=>fixture.calls.filter(c=>c.data.action==="votes")).toHaveLength(1);
  await voteTrigger.click();
  const votes=page.getByRole("dialog",{name:/Votações · emenda/});
  await expect(votes).toContainText("Sem vínculo documental revisado.");
  expect(fixture.calls.filter(c=>c.data.action==="votes")).toHaveLength(1);
  await page.keyboard.press("Escape");
  await expect(votes).toHaveCount(0);
  await expect(card.getByRole("button",{name:"Votações",exact:true})).toBeFocused();
});

test("primeiro acesso apresenta loading enquanto o retrato é resolvido",async({page})=>{
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  const opening=openConsultation(page,{respond:async(name,data)=>{
    if(name==="manageAmendments" && data.action==="searchSummaries")await pending;
  }});
  await expect(page.getByRole("status").filter({ hasText: "Carregando retrato das emendas" })).toBeVisible();
  await expect(page.getByRole("contentinfo").getByRole("region",{name:"Saúde das fontes oficiais"})).toContainText("Carregando estados das fontes");
  await expect(page.getByRole("status").filter({ hasText: "Carregando retrato das emendas" }).locator("[data-loading-spinner]")).toBeVisible();
  release();await opening;
  await expect(page.getByRole("status").filter({ hasText: "Carregando retrato das emendas" })).toHaveCount(0);
});

test("tabela do legado pagina doze operações e mantém o contexto do beneficiário",async({page})=>{
  await openConsultation(page,{respond:(name,data)=>{
    if(name!=="manageAmendments" || data.action!=="savedDetail")return;
    return {result:{rows:Array.from({length:13},(_,i)=>({amendment:data.amendment,year:2026,id:i?"extra-"+i:"source-0",source:"discricionarias",proposalNumber:(i+1)+"/2026",operationKind:"proposal",objectStage:"proposal",beneficiary:"Beneficiário de teste",beneficiaryDocument:"00000000000000",amount:null,date:"2026-12-01",status:"Em análise",detail:"Proposta publicada"}))}};
  }});
  await page.getByRole("button",{name:"Expandir todas"}).click();
  const card=page.locator(".report-fidelity").first();
  await card.locator(".amendment-details > summary").click();
  const pages=card.getByRole("navigation",{name:/Paginação dos registros/});
  await expect(pages).toContainText("Página 1 de 2");
  await expect(card.getByRole("table").getByText("12/2026",{exact:true})).toBeVisible();
  await pages.getByRole("button",{name:"Próxima"}).click();
  await expect(pages).toContainText("Página 2 de 2");
  await expect(card.getByRole("table").getByText("13/2026",{exact:true})).toBeVisible();
  await expect(card.locator(".value-budget strong")).toHaveText("R$ 1.000,00");
});

test("focar os detalhes antecipa a mesma chamada usada ao abrir",async({page})=>{
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  const fixture=await openConsultation(page,{respond:async(name,data)=>{
    if(name==="manageAmendments"&&data.action==="savedDetail")await pending;
  }});
  await page.getByRole("button",{name:"Expandir todas"}).click();
  const card=page.locator(".report-fidelity").first(), trigger=card.locator(".amendment-details > summary");
  const requests=()=>fixture.calls.filter(c=>c.data.action==="savedDetail").length;
  await trigger.focus();
  await expect.poll(requests).toBe(1);
  await trigger.press("Enter");
  release();
  await expect(card.getByRole("table")).toBeVisible();
  expect(requests()).toBe(1);
});

for (const width of [390,1280]) {
  test(`votações abrem em modal e permitem retentar e fechar em ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:850});
    let attempts=0;
    await openConsultation(page,{respond:(name,data)=>{
      if(name!=="manageAmendments" || data.action!=="votes")return;
      if(!attempts++)return {error:{status:"UNAVAILABLE",message:"Consulta indisponível"}};
      return {result:{status:"confirmed",message:"Vínculo documental confirmado.",votings:[{
        id:"vote-1",date:"2026-12-01",description:"Votação publicada",organ:"Câmara dos Deputados",
        url:"https://www.camara.leg.br/evento-legislativo/1",evidenceUrl:"",evidenceQuote:"Registro de teste",
        reviewedAt:"2026-12-01",votes:[{id:1,name:"Parlamentar de teste",party:"TESTE",uf:"RO",vote:"Sim"}]
      }]}};
    }});
    await page.getByRole("button",{name:"Expandir todas"}).click();
    const trigger=page.getByRole("button",{name:"Votações",exact:true}).first();
    await trigger.click();
    const modal=page.getByRole("dialog",{name:/Votações · emenda/});
    await expect(modal.getByRole("alert")).toContainText("Não foi possível verificar");
    await modal.getByRole("button",{name:"Tentar novamente"}).click();
    await expect(modal.getByRole("table")).toContainText("Parlamentar de teste");
    await expect(modal.getByRole("link",{name:"Registro oficial da votação"})).toHaveAttribute("href",/^https:\/\/www.camara.leg.br\//);
    await expect(modal.getByRole("button",{name:"Fechar",exact:true})).toBeInViewport();
    await modal.getByRole("button",{name:"Fechar",exact:true}).click();
    await expect(modal).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test("economia de dados adia votações até a abertura do modal", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true, effectiveType: "4g" } });
  });
  const fixture = await openConsultation(page, { respond: (name, data) => {
    if (name === "manageAmendments" && data.action === "votes") {
      return { result: { status: "unavailable", message: "Sem vínculo revisado.", votings: [] } };
    }
  } });
  await page.getByRole("button", { name: "Expandir todas" }).click();
  const trigger = page.getByRole("button", { name: "Votações", exact: true }).first();
  await trigger.hover();
  await trigger.focus();
  // Wait longer than the intent timer to ensure it really was suppressed.
  await page.waitForTimeout(300);
  expect(fixture.calls.filter(c => c.data.action === "votes")).toHaveLength(0);
  await trigger.click();
  await expect(page.getByRole("dialog")).toContainText("Sem vínculo revisado.");
  expect(fixture.calls.filter(c => c.data.action === "votes")).toHaveLength(1);
});

test("linha do tempo recupera os acentos da justificativa histórica do próprio registro",async({page})=>{
  const phrase="não apresentação de proposta ou plano de trabalho ou apresentação fora dos prazos previstos";
  const detail="Retrato histórico, não estado atual. Posição 2026-05-20. Valor indicado: 0; valor impedido: 150000. Tipo: 126-X - "+phrase+"; (LC 210/LDO 2026). Justificativa: X - n�o apresenta��o de proposta ou plano de trabalho ou apresenta��o fora dos prazos previstos.";
  await openConsultation(page,{respond:(name,data)=>{
    if(name==="manageAmendments"&&data.action==="savedDetail")return {result:{rows:[{
      id:"historic",beneficiary:"Beneficiário de teste",source:"impedimentos-publicos",year:2026,amendment:data.amendment,date:"2026-05-20",status:"Impedimento publicado",detail,amount:150000
    }]}};
  }});
  await page.getByRole("button",{name:"Expandir todas"}).click();
  await page.getByRole("button",{name:"Linha do tempo",exact:true}).first().click();
  const dialog=page.getByRole("dialog",{name:/Linha do tempo/});
  await expect(dialog).toContainText("Justificativa: X - "+phrase+".");
  await expect(dialog).toContainText("valor impedido: 150000");
  await expect(dialog).not.toContainText("�");
  await page.keyboard.press("Escape");
});

for (const width of [390,1280]) {
  test(`saúde das fontes no rodapé usa o retrato e acompanha o recorte em ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:850});
    let fail=false;
    const fixture=await openConsultation(page,{respond:(name,data)=>{
      if(name!=="manageAmendments")return;
      if(data.action==="context")return {result:{name:"Parlamentar de teste",years:[2026,2025],identityKey:"source-health"}};
      if(data.action!=="searchSummaries")return;
      if(fail)return {error:{status:"UNAVAILABLE",message:"Consulta indisponível"}};
      return {result:{snapshots:data.years.map((year:number)=>({
        year,generatedAt:Date.parse(year+"-05-20T12:00:00Z"),partial:true,cacheStatus:"partial",stale:year===2025,
        sources:[
          {source:"transparencia",status:"ok",message:"Consulta concluída"},
          {source:"siop",status:"not_configured",message:"Configure o acesso"},
          {source:"transferegov",status:"error",message:"Falha no fornecedor"},
          {source:"investsus-fns",status:"partial",message:"Cobertura parcial"}
        ]
      }))}};
    }});
    const footer=page.getByRole("contentinfo");
    const health=footer.getByRole("region",{name:"Saúde das fontes oficiais"});
    await expect(health).toContainText("Portal da Transparência");
    await expect(health).toContainText("Consulta concluída");
    await expect(health).toContainText("Não configurada");
    await expect(health).toContainText("Falha na consulta");
    await expect(health).toContainText("FNS (Saúde)");
    await expect(health).toContainText("Cobertura parcial");
    await expect(health.getByRole("time")).toHaveCount(4);
    await page.getByRole("button", { name: /^Exercícios ·/ }).click();
    await page.getByRole("group",{name:"Exercícios da consulta"}).getByRole("checkbox",{name:"2025",exact:true}).check();
    await page.keyboard.press("Escape");
    await expect(health.getByText("Portal da Transparência",{exact:true})).toHaveCount(2);
    await expect(health).toContainText("Retrato desatualizado");
    expect(await page.locator("html").evaluate(el=>el.scrollWidth)).toBeLessThanOrEqual(width);
    await health.scrollIntoViewIfNeeded();
    await page.screenshot({path:`/tmp/saude-fontes-${width}.png`});
    await page.getByRole("button",{name:"Alternar modo escuro"}).click();
    await health.scrollIntoViewIfNeeded();
    await page.screenshot({path:`/tmp/saude-fontes-dark-${width}.png`});
    fail=true;
    if (width < 640) {
      await page.getByRole("button", { name: /^Exercícios ·/ }).click();
      await page.getByRole("group", { name: "Exercícios da consulta" }).getByRole("checkbox", { name: "2026", exact: true }).uncheck();
      await page.keyboard.press("Escape");
    } else {
      await page.getByRole("button",{name:"Atualizar",exact:true}).click();
    }
    await expect(health.getByRole("alert")).toContainText("Não foi possível ler");
    await expect(health.getByText("Consulta concluída",{exact:true})).toHaveCount(0);
    expect(fixture.calls.some(call=>call.data.action==="sync")).toBe(false);
    await expect(footer.getByText(/Mandato Prime · Exercício/)).toHaveCount(0);
    await page.goto("/meu-perfil");
    await expect(page.getByRole("region",{name:"Saúde das fontes oficiais"})).toHaveCount(0);
  });
}


test('dropdowns mantêm seleção múltipla, busca local e foco ao fechar',async({page})=>{
 await openConsultation(page);
 const states=page.getByRole('button',{name:/^Estados ·/});await states.click();
 let panel=page.getByRole('dialog',{name:/^Estados ·/});await panel.getByRole('searchbox',{name:'Buscar estados'}).fill('RO');
 await expect(panel.getByRole('checkbox',{name:'SP',exact:true})).toBeHidden();await panel.getByRole('checkbox',{name:'RO',exact:true}).check();
 await expect(panel).toBeVisible();await expect(states).toContainText('RO');await panel.getByRole('searchbox').fill('');await panel.getByRole('checkbox',{name:'SP',exact:true}).check();
 await expect(states).toContainText('RO, SP');await page.keyboard.press('Escape');await expect(states).toBeFocused();
 const municipalities=page.getByRole('button',{name:/^Municípios ·/});await municipalities.click();await page.getByRole('searchbox',{name:'Buscar municípios'}).fill('Porto');
 await expect(page.getByRole('dialog',{name:/^Municípios ·/}).getByRole('checkbox',{name:'Campinas/SP',exact:true})).toBeHidden();
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'Limpar filtros',exact:true}).click();await expect(states).toContainText('Todos');
 await expect(page.getByRole('heading',{name:'2 emendas na consulta'})).toBeVisible();
});

test('pendências do cartão são lidas sob demanda sem substituir os modais existentes',async({page})=>{
 const fixture=await openConsultation(page,{respond:(name,data)=>{
  if(name==='manageAmendments'&&data.action==='coveragePage')return {result:{version:1,year:2026,revision:'a'.repeat(64),generatedAt:'2026-12-16T20:00:00Z',readMode:'materialized',compatibility:false,page:1,pageSize:20,total:1,issueCount:1,totalAmendments:2,hasMore:false,options:{sources:['fnas']},general:[],items:[{amendment:data.filter.query,year:2026,type:'individual',confirmed:[{key:'paid',label:'Pago',amount:38671}],issues:[{id:'pending-document',source:'fnas',kind:'document_missing',provider:null,area:'Ordem bancária',reason:'OB não publicada nesta exportação.',reference:'P-2026',preserved:false,evidence:[],checkedAt:null,lastSuccessAt:null,sourcePublishedAt:null}]}]}};
 }});
 await page.getByRole('button',{name:'Expandir todas'}).click();
 const card=page.locator('.report-fidelity').first();
 const pending=card.getByRole('group',{name:/Ações da emenda/}).getByRole('button',{name:'Ver pendências'});
 await expect(pending).toHaveAttribute('aria-expanded','false');
 expect(fixture.calls.some(call=>call.data.action==='coveragePage')).toBe(false);
 await pending.click();
 await expect(pending).toHaveAttribute('aria-expanded','true');
 await expect(card.getByText('OB não publicada nesta exportação.',{exact:false})).toBeVisible();
 await expect(card.locator('p').filter({hasText:'Continua confirmado no retrato'})).toContainText('R$ 38.671,00');
 await expect(card.getByRole('button',{name:'Linha do tempo'})).toBeVisible();
 await pending.click();
 await expect(card.getByText('OB não publicada nesta exportação.',{exact:false})).toBeHidden();
 const request=fixture.calls.find(call=>call.data.action==='coveragePage')!;
 expect(request.data.filter.query).toBe('202641200010');
 expect(request.data.filter.type).toBe('individual');
});

test("benchmark dos modais de votações e CNPJ com e sem prefetch", async ({ browser, baseURL }) => {
  test.skip(!process.env.BENCH_AMENDMENT_MODALS, "Medição optativa em build local de produção.");
  test.setTimeout(120_000);
  const cnpj = "12345678000190";
  const rows = ["202643600009", "202643600010"].map(amendment => ({
    amendment, essential: { year: 2026, rp: "RP6", beneficiaries: [] },
    paymentStatus: "Empenhada", conflicts: [],
    rows: [{ id: "proposal", source: "discricionarias", proposalNumber: "1/2026", operationKind: "proposal",
      objectStage: "proposal", beneficiary: "Entidade de teste", beneficiaryDocument: cnpj, date: "2026-08-15",
      status: "Em análise", object: "Objeto de teste", detail: "Registro sintético de proposta", amount: null }],
  }));
  const delayMs = 400;
  const samples: { mode: string; votesMs: number; companyMs: number }[] = [];
  for (const mode of ["cold", "prefetch"]) {
    const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 850 } });
    try {
      await page.addInitScript(saveData => {
        Object.defineProperty(navigator, "connection", {
          configurable: true, value: { effectiveType: "4g", saveData },
        });
      }, mode === "cold");
      const fixture = await openConsultation(page, { beneficiary: true, respond: async (name, data) => {
        if (name !== "manageAmendments") return;
        if (data.action === "searchSummaries") return { result: { rows } };
        if (data.action === "votes" || data.action === "beneficiaryProfile") {
          await new Promise(resolve => setTimeout(resolve, delayMs));
          if (data.action === "votes") return { result: {
            status: "unavailable", message: "Sem vínculo documental revisado.", votings: [],
          } };
          return { result: { cnpj, year: 2026, company: { cnpj, legalName: "Empresa sintética medida", sourceName: "Fixture" },
            scopeStatus: "materialized", scopePartial: true, amendments: [] } };
        }
      } });
      await page.getByRole("button", { name: "Expandir todas" }).click();
      async function measure(trigger: import("@playwright/test").Locator, text: string, action: string) {
        expect(fixture.calls.filter(c => c.data.action === action)).toHaveLength(0);
        await trigger.hover();
        // Equal dwell before both clicks. In the control, saveData suppresses the read.
        await page.waitForTimeout(800);
        expect(fixture.calls.filter(c => c.data.action === action)).toHaveLength(mode === "prefetch" ? 1 : 0);
        await trigger.evaluate((element, expected) => {
          const target = element as HTMLElement;
          (window as any).modalTiming = undefined;
          target.addEventListener("click", () => {
            const start = performance.now();
            function check() {
              const dialog = document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]');
              if (dialog instanceof HTMLElement && dialog.innerText.includes(expected) &&
                  dialog.getClientRects().length && getComputedStyle(dialog).visibility === "visible") {
                requestAnimationFrame(() => { (window as any).modalTiming = performance.now() - start; });
              } else requestAnimationFrame(check);
            }
            requestAnimationFrame(check);
          }, { once: true, capture: true });
        }, text);
        await trigger.click();
        await expect(page.getByRole("dialog")).toContainText(text);
        await page.waitForFunction(() => typeof (window as any).modalTiming === "number", null, { timeout: 10_000 });
        const elapsed = await page.evaluate(() => (window as any).modalTiming as number);
        expect(fixture.calls.filter(c => c.data.action === action)).toHaveLength(1);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        return Math.round(elapsed);
      }
      const votesMs = await measure(page.getByRole("button", { name: "Votações", exact: true }).first(),
        "Sem vínculo documental revisado.", "votes");
      await page.locator(".amendment-details > summary").first().click();
      const companyMs = await measure(page.getByRole("button", { name: "12.345.678/0001-90" }).first(),
        "Empresa sintética medida", "beneficiaryProfile");
      samples.push({ mode, votesMs, companyMs });
    } finally {
      await page.close();
    }
  }
  console.log("BENCH_AMENDMENT_MODALS", JSON.stringify({ delayMs, samples }));
});
