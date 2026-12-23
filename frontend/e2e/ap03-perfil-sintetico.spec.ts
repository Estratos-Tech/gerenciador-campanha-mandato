import { expect, test } from "@playwright/test";
import { persona } from "./support/persona";

const leader = {
  version: 1, id: "lider-ap03", name: "Liderança AP03", active: true, revision: 2,
  officeDeclared: "councillor", partyDeclared: "TESTE", uf: "SP",
  municipalityCodeDeclared: "3550308", municipalityNameDeclared: "São Paulo",
  provenance: "CABINET_DECLARATION", updatedAt: null, contactsAvailable: true,
};

test("AP03 leitor consulta notas sem receber contatos ou dados de módulos não autorizados", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const operator = await persona(page, ["politica.liderancas.read"], ["political.leaders"], false, async (name, data) => {
    if (name === "mandatoPolitical" && data.action === "getLeader") {
      await pending;
      return { result: leader };
    }
    if (name === "mandatoPolitical" && data.action === "listLeaderNotes") return {
      result: { version: 1, items: [{ id: "nota-1", revision: 2, body: "Nota interna AP03" }], nextAfterId: null },
    };
  });
  await operator.login("/liderancas/lider-ap03");
  try {
    await expect.poll(() => operator.calls.filter(call => call.data.action === "listLeaderNotes")).toHaveLength(1);
    await expect(page.getByRole("heading", { name: leader.name })).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole("heading", { name: leader.name })).toBeVisible();
  await expect(page.getByText("Nota interna AP03")).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultar contatos" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Propostas Orçamentárias" }).click();
  await expect(page.getByText("Seu perfil não tem permissão para consultar propostas.")).toBeVisible();
  expect(operator.calls.some(call => call.data.action === "listAttendanceHistory" || call.data.action === "getLeaderContacts" || call.data.action === "listRelations" || call.data.action === "listAmendmentSummaries")).toBe(false);
});

test("AP03 carrega contatos autorizados automaticamente e identifica proposta indisponível", async ({ page }) => {
  const operator = await persona(page, ["politica.liderancas.read", "politica.liderancas.write", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"], false, (name, data) => {
      if (name === "mandatoPolitical" && data.action === "getLeader") return { result: leader };
      if (name === "mandatoPolitical" && data.action === "getLeaderContacts") return {
        result: { version: 1, leaderId: leader.id, verification: "DECLARED", phone: "5500000000000", email: null },
      };
      if (data.action === "listRelations" && !data.active) return {result:{version:1,items:[],nextAfterId:null}};
      if (name === "mandatoPoliticalRelations" && data.action === "listRelations") return {
        result: { version: 1, items: [{ id: "vinculo-1", revision: 2, provenance: "CABINET_DECLARATION", kind: "proposal", active: true, targetState: "unavailable", target: null, officialConfirmation: null }], nextAfterId: null },
      };

  });
  await operator.login("/liderancas/lider-ap03");
  await expect(page.getByText("5500000000000")).toBeVisible();
  await page.getByRole("tab", { name: "Propostas Orçamentárias" }).hover();
  await expect.poll(() => operator.calls.filter(call => call.data.action === "listRelations" && call.data.active)).toHaveLength(1);
  await page.getByRole("tab", { name: "Propostas Orçamentárias" }).click();
  await expect(page.getByRole("heading", { name: "Proposta · Alvo indisponível" })).toBeVisible();
  expect(operator.calls.filter(call => call.data.action === "listRelations" && call.data.active)).toHaveLength(1);
  expect(operator.calls.some(call => call.data.action === "listAmendmentSummaries")).toBe(false);
  await expect(page.getByText(/R\$/)).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "/tmp/ap03-perfil-celular-claro.png", fullPage: true });
});

test("AP03 publica anotação no Feed e mantém o resumo ao lado do compositor", async ({ page, browser }) => {
  let note = "";
  const operator = await persona(page, ["politica.liderancas.read", "politica.liderancas.write", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"], false, (_, data) => {
      if (data.action === "getLeader") return { result: { ...leader, revision: note ? 3 : 2 } };
      if (data.action === "getLeaderContacts") return {result:{version:1,leaderId:leader.id,verification:"DECLARED",phone:"5500000000000",email:"teste@example.test"}};
      if (data.action === "listLeaderPhotos") return {result:{version:1,total:0,items:[],nextAfterId:null}};
      if (data.action === "addLeaderNote") {
        note = String(data.body);
        return { result: { version: 1, operationId: data.operationId, status: "completed", resourceId: leader.id, revision: 3 } };
      }
      if (["listVisits", "listDemands", "listRelations", "listLeaderNotes"].includes(String(data.action))) return {
        result: { version: 1, nextAfterId: null, items: data.action === "listLeaderNotes" ? [
          { id: "nota", revision: 2, body: "Reunião com a equipe municipal", createdAt: "2026-11-28T18:00:00Z" },
          ...(note ? [{ id: "nova", revision: 3, body: note }] : []),
        ] : [] },
      };
    });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await operator.login("/liderancas/lider-ap03");
  const input = page.getByRole("textbox", { name: "Atualização de relacionamento" });
  await expect(page.getByText("Reunião com a equipe municipal")).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar Dossiê PDF" })).toBeDisabled();
  await expect(page.getByRole("tab")).toHaveCount(4);
  const summary = page.getByRole("heading", { name: "Resumo de Relacionamento" });
  await expect(summary).toBeVisible();
  expect(Math.abs((await input.boundingBox())!.y - (await summary.boundingBox())!.y)).toBeLessThan(3);
  if (process.env.AP03_CAPTURE) {
    const reference = await browser.newPage({ ignoreHTTPSErrors: true });
    for (const width of [1440, 390]) for (const dark of [false, true]) {
      if (!dark) {
        const file = width === 390 ? "PerfilRelacionamentoMobile" : "PerfilRelacionamento";
        await reference.goto(new URL("../docs/references/stitch/perfil-lideranca/"+file+".html", "file://" + process.cwd() + "/").href);
        await reference.waitForFunction(() => ["grid","flex"].includes(getComputedStyle(document.querySelector("#ppanel-feed")!).display));
      }
      for (const [name, view] of [["stitch", reference], ["app", page]] as const) {
        await view.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await view.evaluate(async enabled => {
          document.documentElement.classList.toggle("dark", enabled);
          await document.fonts.ready;
        }, dark);
        await view.screenshot({ path: `/tmp/ap03-${name}-${width}-${dark ? "dark" : "light"}.png`, animations: "disabled", fullPage: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await reference.close();
  }
  await input.fill("Anotação de teste");
  await page.getByRole("button", { name: "Publicar no Histórico" }).click();
  await expect(page.getByText("Anotação de teste", { exact: true })).toBeVisible();
  await expect(input).toHaveValue("");
});

test("AP03 busca e vincula propostas de uma mesma emenda em lote", async ({page, browser}) => {
  const options = ["Saúde", "Educação"].map((object, i) => ({
    object, id: String(i).repeat(64), amendment: "202612340001", source: "discricionarias",
    title: "00" + (i+1), beneficiary: i ? "Campinas" : "São Paulo",
  }));
  let linked = false, amount = 1250, removed = false;
  const operator = await persona(page, ["politica.liderancas.read", "politica.liderancas.write", "orcamento.emendas.read"],
    ["political.leaders", "budget.amendments"], false, (_, data) => {
      if (data.action === "getLeader") return {result: {...leader, revision: linked ? 3 : 2}};
      if (data.action === "savedDetail") {
        const rows = options.slice(removed ? 1 : 0).map((item, i) => ({
          id: item.id, source: item.source, objectStage: "proposal", proposalNumber: item.title,
          beneficiary: item.beneficiary, beneficiaryDocument: "00000000000000", status: "Empenhada",
          date: "2026-12-01", amount: null, amendmentAttributedAmount: i ? 3900 : amount, detail: item.object,
        }));
        return { result: { revision: String(amount), row: { amendment: options[0].amendment, rows,
          essential: {year:2026, rp:"RP6", beneficiaries:[], totalPaid:null}, conflicts:[], paymentStatus:"Empenhada",
          financial:{metrics:{}}, programIdentities:[] } } };
      }
      if (data.action === "listProposalOptions") return {result: {version: 1, items: options, next: null}};
      if (data.action === "linkProposals") {
        linked = true;
        return {result:{version:1, operationId:data.operationId, status:"completed", resourceId:"batch", leaderId:leader.id, revision:3}};
      }
      if (!["listVisits", "listDemands", "listRelations", "listLeaderNotes"].includes(String(data.action))) return;
      return {result:{version:1, items: linked && data.active && data.kind === "proposal" ? options.map(item => ({
        id:item.id, revision:3, provenance:"CABINET_DECLARATION", kind:"proposal", active:true,
        createdAt: item.title === "001" ? "2026-12-01T12:00:00Z" : "2026-12-02T12:00:00Z",
        targetState:"available", target:{kind:"proposal", ...item}, officialConfirmation:null,
      })) : [], nextAfterId:null}};
    });
  await operator.login("/liderancas/lider-ap03");
  await page.getByRole("button", {name:"Vincular propostas"}).click();
  const picker = page.getByRole("form", {name:"Vincular propostas orçamentárias"});
  const search = picker.getByRole("combobox", { name: "Buscar proposta" });
  const optionsPanel = page.getByRole("dialog", { name: "Buscar proposta opções" });
  await search.fill("saude");
  await optionsPanel.getByRole("option").first().click({ force: true });
  await search.fill("campinas");
  await optionsPanel.getByRole("option").first().click({ force: true });
  await picker.getByRole("button", {name:/Remover seleção: 002/}).click({ force: true });
  await expect(picker.getByRole("button", {name:/Remover seleção: 002/})).toHaveCount(0);
  await search.fill("campinas");
  await optionsPanel.getByRole("option").first().click({ force: true });
  await page.screenshot({path:"/tmp/ap03-propostas.png", fullPage:true});
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole("dialog", {name:"Vincular propostas"}).getByRole("button", {name:"Vincular propostas"}).click();
  await expect(picker).toHaveCount(0);
  await expect(page.getByRole("heading", {name:/Proposta Orçamentária 001/})).toBeVisible();
  const cards = page.locator("article").filter({has:page.getByRole("button",{name:"Ver detalhes"})});
  await expect(cards.first()).toContainText("Proposta Orçamentária 002");
  await expect(cards.first()).toContainText("02/12/2026");
  const card = cards.filter({hasText:"Proposta Orçamentária 001"});
  await expect(card).toContainText("Saúde");
  await expect(card.getByRole("link",{name:"Emenda #202612340001"})).toHaveAttribute("href","/detalhe-emenda?codigo=202612340001");
  const details = card.getByRole("button",{name:"Ver detalhes"});
  await details.click();
  const modal = page.getByRole("dialog");
  await expect(modal.locator("dt")).toHaveCount(9);
  await expect(modal).toContainText("1.250,00");
  await expect(modal).not.toContainText("3.900,00");
  if (process.env.AP03_CAPTURE) {
    const reference = await browser.newPage({ignoreHTTPSErrors:true});
    await reference.goto(new URL("../docs/references/stitch/perfil-lideranca/PerfilPropostaDetalhe.html", "file://" + process.cwd() + "/").href);
    for (const width of [1280,390]) for (const dark of [false,true]) {
      for (const [name, view] of [["stitch",reference],["app",page]] as const) {
        await view.setViewportSize({width,height:width===390?844:1000});
        await view.evaluate(async enabled => { document.documentElement.classList.toggle("dark",enabled); await document.fonts.ready; },dark);
        await view.screenshot({path:`/tmp/proposta-${name}-${width}-${dark}.png`,animations:"disabled"});
      }
      expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
    }
    await reference.close();
  }
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  amount = 2500;
  await details.click();
  await expect(modal).toContainText("2.500,00");
  await expect(modal).not.toContainText("1.250,00");
  await modal.getByRole("button",{name:"Fechar",exact:true}).click();
  removed = true;
  await details.click();
  await expect(modal).toContainText("Proposta indisponível");
  await expect(modal).not.toContainText("2.500,00");
  expect(operator.calls.filter(call=>call.data.action==="savedDetail").every(call=>call.data.amendment==="202612340001" && !call.data.revision)).toBeTruthy();
  expect(operator.calls.filter(call => call.data.action === "linkProposals").map(call => call.data.proposals))
    .toEqual([options.map(({id, amendment}) => ({id, amendment}))]);
});

test("AP03 atendimento em modal, foto privada, edição e remoção da nota",async({page})=>{
  let revision=2, body="", photo="", visit=false;
  const id="a".repeat(64);
  const operator=await persona(page,["politica.liderancas.read","politica.liderancas.write"],["political.leaders"],false,(_,data)=>{
    const items=(items:unknown[])=>({result:{version:1,items,nextAfterId:null,total:items.length}});
    if(data.action==="getLeader")return {result:{...leader,revision,contactsAvailable:false}};
    if(data.action==="listDemands")return items([]);
    if(data.action==="listVisits")return items(visit?[{id:"visit",revision:3,provenance:"CABINET_DECLARATION",officialConfirmation:null,
      createdAt:"2026-01-12T14:00:00Z",fields:{subject:"Visita ao bairro",status:"recorded",date:"2026-01-10",body:"Relato"}}]:[]);
    if(data.action==="listLeaderNotes")return items(body?[{id,body,revision,createdAt:"2026-03-01T14:00:00Z",hasPhoto:!!photo}]:[]);
    if(data.action==="listLeaderPhotos") return items(photo?[{id,createdAt:"2026-03-01T14:00:00Z"}]:[]);
    if(data.action==="getLeaderPhoto") return {result:{version:1,noteId:id,base64:photo}};
    if(data.action==="saveVisit")visit=true;
    else if(data.action==="addLeaderNote"){body=String(data.body);photo=String(data.photo);}
    else if(data.action==="editLeaderNote")body=String(data.body);
    else if(data.action==="removeLeaderNote"){body="";photo="";}
    else return;
    return {result:{version:1,revision:++revision,operationId:data.operationId,resourceId:leader.id,leaderId:leader.id,status:"completed"}};
  });
  await operator.login("/liderancas/lider-ap03");
  await page.getByRole("button",{name:"Registrar Atendimento"}).click();
  const modal=page.getByRole("dialog");
  await expect(modal).toBeVisible();
  await modal.getByLabel("Assunto").fill("Visita ao bairro");
  await modal.getByLabel("Data da visita").fill("2026-01-10");
  await modal.getByLabel("Situação").selectOption("recorded");
  await modal.getByLabel("Descrição").fill("Relato");
  await modal.screenshot({path:"/tmp/rel-atendimento.png"});
  await modal.getByText("Salvar",{exact:true}).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("10/01/2026",{exact:true})).toBeVisible();
  const preview=await page.screenshot({clip:{x:0,y:0,width:20,height:20}});
  await page.locator('input[type=file]').setInputFiles({name:"foto.png",mimeType:"image/png",buffer:preview});
  await expect(page.getByAltText("Prévia da foto")).toBeVisible();
  await page.getByLabel("Atualização de relacionamento").fill("Anotação com foto");
  await page.getByText("Publicar no Histórico").click();
  await expect(page.getByAltText("Foto anexada à anotação")).toBeVisible();
  expect(photo).toMatch(/^\/9j/);
  await page.getByRole("tab",{name:/Fotos Junto/}).click();
  await expect(page.getByRole("figure")).toHaveCount(1);
  await page.getByRole("tab",{name:/Feed/}).click();
  await page.getByRole("button",{name:"Editar",exact:true}).click();
  await modal.getByLabel("Anotação",{exact:true}).fill("Texto corrigido");
  await modal.getByText("Salvar",{exact:true}).click();
  await expect(page.getByText("Texto corrigido")).toBeVisible();
  await page.getByRole("button",{name:"Remover anotação"}).click();
  await modal.getByText("Confirmar remoção").click();
  await expect(page.getByText("Texto corrigido")).toHaveCount(0);
  await expect(page.getByRole("tab",{name:"Fotos Junto (0)"})).toBeVisible();
});

test("AP03 soma todas as páginas, pagina o Feed e desvincula uma proposta",async({page})=>{
  let linked=true;
  const operator=await persona(page,["politica.liderancas.read","politica.liderancas.write","orcamento.emendas.read"],
    ["political.leaders","budget.amendments"],false,(_,data)=>{
      if(data.action==="getLeader")return {result:{...leader,revision:linked?2:3,contactsAvailable:false}};
      if(data.action==="unlinkRelation"){
        linked=false;
        return {result:{version:1,revision:3,operationId:data.operationId,resourceId:data.relationId,leaderId:leader.id,status:"completed"}};
      }
      if(data.action==="listRelations"){
        const records=Array.from({length:21},(_,i)=>({id:"p"+i,active:linked || i!==0,revision:1,kind:"proposal",
          targetState: linked || i!==0 ? "available" : "unlinked",
          updatedAt: !linked && i===0 ? "2026-02-15T12:00:00Z" : undefined,
          createdAt:new Date(Date.UTC(2026,0,21-i)).toISOString(),provenance:"CABINET_DECLARATION",officialConfirmation:null,
          target:{id:"p"+i,kind:"proposal",source:"discricionarias",title:"Proposta-"+i,object:"Reforma de unidade de saúde",beneficiary:"Município de teste",amendment:"202612340001",amounts:{registered:100,paid:10}}})).filter(r=>r.active===data.active);
        const start=records.findIndex(r=>r.id===data.afterId)+1;
        const items=records.slice(start,start+20);
        return {result:{version:1,items,nextAfterId:start+20<records.length?items.at(-1)?.id:null}};
      }
      if(String(data.action).startsWith("list"))return {result:{version:1,items:[],nextAfterId:null,total:0}};
    });
  await operator.login("/liderancas/lider-ap03");
  await expect(page.getByText(/2\.100,00/)).toHaveCount(2);
  await expect(page.getByText(/210,00/)).toBeVisible();
  const pager=page.getByRole("navigation",{name:"Páginas do Feed"});
  await pager.getByText("Próxima").click();
  await expect(page.getByRole("heading",{name:/Proposta-3$/})).toBeVisible();
  await pager.getByText("Anterior").click();
  await page.getByRole("button",{name:"Desvincular"}).first().click();
  await page.getByRole("dialog").getByText("Confirmar desvinculação").click();
  await expect(page.getByText(/2\.000,00/)).toHaveCount(2);
  const removed = page.getByRole("article").filter({hasText:"Proposta-0"});
  async function verifyHistory() {
    await expect(removed.getByText("Desvinculada",{exact:true})).toBeVisible();
    await expect(removed).toContainText("15/02/2026");
    await expect(removed).toContainText("100,00");
    await expect(removed).toContainText("Reforma de unidade de saúde");
    await expect(removed).toContainText("Município de teste");
    await expect(removed.getByRole("link",{name:/Emenda/})).toHaveAttribute("href","/detalhe-emenda?codigo=202612340001");
    await expect(removed.getByRole("button",{name:"Ver detalhes"})).toBeVisible();
    await expect(removed.getByRole("button",{name:"Desvincular"})).toHaveCount(0);
  }
  await verifyHistory();
  await pager.getByText("Próxima").click();
  await expect(page.getByRole("heading",{name:/Proposta-3$/})).toBeVisible();
  await expect(removed).toHaveCount(0);
  await pager.getByText("Anterior").click();
  await verifyHistory();
  await page.getByRole("tab",{name:/Propostas Orçamentárias/}).click();
  await expect(page.getByRole("heading",{name:"Proposta-0"})).toHaveCount(0);
  await page.getByRole("button",{name:"Desvinculados"}).click();
  await verifyHistory();
  await expect(removed.getByRole("button",{name:"Ver versões"})).toBeVisible();
  await removed.screenshot({path:"/tmp/ap03-desvinculada.png"});
});

test("AP03 histórico da recepção exige permissão e preserva justificativas distintas",async({page})=>{
  const actor=await persona(page,["politica.liderancas.read","politica.recepcao.history.read"],["political.leaders"],false,(_,data)=>{
    if(data.action==="getLeader")return {result:leader};
    if(data.action==="listAttendanceHistory") return {result:{version:1,leaderId:leader.id,nextAfterId:null,
      items:["Reagendamento solicitado","Ausência no horário"].map((reason,index)=>({
        id:"mov-"+index,attendanceId:"atendimento-1",fromState:"waiting",toState:"withdrawn",reason,
        revision:index===0?4:2,createdAt:"2026-12-20T10:00:00Z",
      }))}};
  });
  await actor.login("/liderancas/"+leader.id);
  const history=page.getByRole("region",{name:"Histórico da recepção"});
  await expect(history.getByText("Reagendamento solicitado")).toBeVisible();
  await expect(history.getByText("Ausência no horário")).toBeVisible();
  await page.reload();
  await expect(history.getByText("Ausência no horário")).toBeVisible();
});
