import { expect, test } from "@playwright/test";
import {summaryFixture} from "./support/amendment-snapshot";
import { persona } from "./support/persona";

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
    return summaryFixture(rows,data);
  });
  await fixture.login("/consulta-emendas");
  await expect(page.getByRole("heading", { name: "2 emendas na consulta" })).toBeVisible();
  return fixture;
}

test("consulta aplica o HTML aos registros e mantém valores ausentes, filtros e tabela", async ({ page }) => {
  await openConsultation(page);
  await page.getByRole("button", { name: "Expandir todas" }).click();
  await expect(page.getByText("Não informado", {exact:true}).first()).toBeVisible();
  const card = page.locator(".report-fidelity").first();
  await expect(card).toHaveCSS("border-left-width", "4px");
  await expect(card).toHaveCSS("border-radius", "12px");
  await expect(card.locator(".amendment-values > .amendment-value")).toHaveCount(6);
  await expect(card.locator(".sc-secondary-metric")).toHaveCount(0);
  await page.getByRole("button", { name: "Info sobre programa e objetos" }).first().click();
  await expect(page.getByRole("dialog")).toContainText("Objeto de teste publicado");
  await page.keyboard.press("Escape");
  await page.getByRole("group", { name: "Estados inteiros" }).getByRole("checkbox", { name: "RO", exact: true }).check();
  await expect(page.getByRole("heading", { name: "1 emendas na consulta" })).toBeVisible();
  await page.getByRole("button", { name: "Tabela (9 col.)" }).click();
  await expect(page.getByRole("columnheader")).toHaveCount(9);
  await expect(page.getByRole("table")).toContainText("Porto Velho");
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page.getByRole("heading", { name: "2 emendas na consulta" })).toBeVisible();
  await page.getByRole("button", { name: "Cartões", exact: true }).click();
  await page.getByRole("button", { name: "Expandir todas" }).click();
  await page.screenshot({ path: "/tmp/consulta-emendas-desktop.png", fullPage: true });
  await page.getByRole("button", { name: "Alternar modo escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: "/tmp/consulta-emendas-dark.png", fullPage: true });
});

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
  await expect(page.getByRole("progressbar", { name: "Progresso da atualização do retrato" })).toHaveAttribute("value", "3");
  await expect(page.getByRole("button", { name: "Atualizar fontes", exact: true })).toBeDisabled();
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
    await expect(section.getByRole("heading",{name:"Documentos da emenda"})).toBeVisible();
    await expect(section.getByText("250110000012026OB004222",{exact:true})).toHaveCount(1);
    await records.click();
    const info=page.getByRole("button",{name:"Info sobre programa e objetos"}).first();
    await info.click();
    const dialog=page.getByRole("dialog");
    await expect(dialog).toContainText("Aquisição publicada");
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

    const quick=table.getByRole("button",{name:"12.345.678/0001-90"});
    await quick.click();
    await expect(dialog.getByRole("heading",{name:"Hospital de teste"})).toBeVisible();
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
  await openConsultation(page,{respond:async(name,data)=>{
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
  await card.getByRole("button",{name:"Votações",exact:true}).click();
  await expect(card.getByLabel(/Vínculo legislativo/)).toContainText("Sem vínculo documental revisado.");
});

test("primeiro acesso apresenta skeletons enquanto o retrato é resolvido",async({page})=>{
  let release!:()=>void;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  const opening=openConsultation(page,{respond:async(name,data)=>{
    if(name==="manageAmendments" && data.action==="searchSummaries")await pending;
  }});
  await expect(page.locator('[data-loading-skeleton="amendments"]')).toBeVisible();
  await expect(page.locator(".amendment-card-skeleton")).toHaveCount(2);
  release();await opening;
  await expect(page.locator('[data-loading-skeleton="amendments"]')).toHaveCount(0);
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
