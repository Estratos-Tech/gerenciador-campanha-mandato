import { expect, test, type Page } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { persona } from "./support/persona";

// Independent audit: no golden snapshots, product CSS overrides or generated UI.
// Download the original Stitch HTML files into AUDIT_DIR/references before running.
const output = process.env.AUDIT_DIR || "/tmp/mandato-ap-visual-audit-20261221";
test.skip(!process.env.AUDIT_DIR, "Independent visual evidence is opt-in; set AUDIT_DIR with original Stitch exports.");
const project = "8312957410390299811";
const permissions = ["politica.liderancas.read", "politica.liderancas.write", "politica.recepcao.read", "politica.eventos.read", "politica.eventos.write", "politica.eventos.ata.read", "politica.eventos.ata.write", "politica.fotos.read", "orcamento.emendas.read"];
const destinations = ["political.leaders", "political.reception", "political.officialAgenda", "political.events", "political.eventCheckIn", "political.photos", "budget.amendments"];
const eventId = "1cb3b53f-bd5a-4fb1-b414-44d7e484c5b1";
const event = { version: 1, id: eventId, active: true, revision: 1, title: "Encontro Regional de Saúde", location: "Campinas / SP", startsAt: "2026-12-20T12:00:00Z", endsAt: "2026-12-20T18:00:00Z", registrationCount: 142, checkInCount: 68, waitingCount: 74, publicRegistrationEnabled: true,
  consentPolicy: { version: "v1", participation: "Participar do evento", whatsapp: "Receber WhatsApp", email: "Receber e-mail", photos: "Autorizar imagem" } };
const leader = { version: 1, id: "audit-leader", name: "Ricardo Nogueira", active: true, revision: 2,
  officeDeclared: "mayor", partyDeclared: "PSD", uf: "SP", municipalityCodeDeclared: "3509502",
  municipalityNameDeclared: "Campinas", provenance: "CABINET_DECLARATION", updatedAt: null, contactsAvailable: true };
const { version: _version, contactsAvailable: _contacts, ...directoryLeader } = leader;
const leaders = [directoryLeader, ...["Helena Prado", "Marcos Tavares", "Ana Almeida", "Paulo Costa", "Maria Santos"].map((name, i) => ({ ...directoryLeader, id: `audit-${i}`, name, officeDeclared: i % 2 ? "community" : "councillor" }))];
const windowOf = (items: unknown[]) => ({ version: 1, items, nextAfterId: null, scanned: items.length, total: null, filterScope: "SCAN_WINDOW" });
let issuedLinkExpiresAt: unknown = "2027-12-21T00:00:00Z";
function respond(name: string, data: Record<string, unknown>) {
  if (name === "mandatoIntake" && data.action === "listLinks") return { result: { version: 1, items: [], nextAfterLinkId: null } };
  if (name === "mandatoIntake" && data.action === "getLink") return { result: { version: 1, linkId: "a".repeat(64), token: "b".repeat(43), createdAt: "2026-12-21T12:00:00Z", expiresAt: issuedLinkExpiresAt, state: "active" } };
  if (name === "mandatoIntake" && data.action === "listCaptures") return { result: windowOf([{ id: "audit-capture", name: "Pessoa sintética", state: "received", createdAt: "2026-12-21T12:00:00Z" }]) };
  if (name === "mandatoIntake" && data.action === "createLink") {
    issuedLinkExpiresAt = data.expiresAt;
    return { result: { version: 1, status: "completed", operationId: data.operationId, linkId: "a".repeat(64), token: "b".repeat(43), expiresAt: data.expiresAt, state: "active" } };
  }
  if (name === "mandatoIntake" && data.action === "getPublicForm") return { result: { version: 1, consentPolicy: { version: "intake_v1", service: "Usar dados para atendimento.", whatsapp: "Receber por WhatsApp.", email: "Receber por e-mail." } } };
  if (name === "mandatoOfficialAgenda" && data.action === "getCommitment") return { result: { item: { id: "audit-commitment", revision: "revision-existing-01", title: "Compromisso sintético do gabinete", startsAt: "2026-12-21T12:00:00Z", endsAt: null, address: "Gabinete", allDay: false, calendarType: "ulissis", status: "scheduled", notes: null, churchCommunityId: null, churchType: null, churchName: null, churchAddress: null, churchRegion: null, needsFilmmaker: false, needsCoverageTeam: false } } };
  if (name === "mandatoOfficialAgenda" && data.action === "listCommitments") return { result: { items: [{ id: "audit-commitment", revision: "revision-existing-01", title: "Compromisso sintético do gabinete", startsAt: "2026-12-21T12:00:00Z", endsAt: null, address: "Gabinete", allDay: false, calendarType: "ulissis", status: "scheduled", notes: null, churchCommunityId: null, churchType: null, churchName: null, churchAddress: null, churchRegion: null, needsFilmmaker: false, needsCoverageTeam: false }], nextCursor: null, coverage: "partial" } };
  if (name === "mandatoOfficialAgenda" && data.action === "publicAgenda") return { result: { source: data.source, date: data.date, days: data.days, rows: [], warnings: [], coverage: "complete", checkedAt: "2026-12-21T12:00:00Z" } };
  if (name === "mandatoEvents" && data.action === "getEvent") return { result: event };
  if (name === "mandatoEvents" && data.action === "getPublicEvent") return { result: { version: 1, id: event.id, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt, location: event.location, consentPolicy: event.consentPolicy } };
  if (name === "mandatoEvents" && data.action === "listEvents") return { result: windowOf([event]) };
  if (name === "mandatoEvents" && data.action === "listMinuteBlocks") return { result: windowOf([{ id: "00000000-0000-4000-8000-000000000010", kind: "text", text: "Bloco sintético da ata do evento", completed: false, revision: 1, authorUid: "persona", updatedByUid: "persona", createdAt: "2026-12-20T12:00:00Z", updatedAt: "2026-12-20T12:00:00Z" }]) };
  if (name === "mandatoEvents" && data.action === "listRegistrations") return { result: windowOf(["Ricardo Nogueira", "Helena Prado", "Marcos Tavares", "Ana Almeida"].map((name, i) => ({ id: `93ca25b5-27ef-4928-9b02-f44669df731${i}`, name, state: "registered", checkedAt: i === 1 ? "2026-12-20T12:15:00Z" : null }))) };
  if (name === "mandatoEventMedia" && data.action === "listPhotos") return { result: windowOf(Array.from({ length: 4 }, (_, i) => ({ id: `1cb3b53f-bd5a-4fb1-b414-44d7e484c5b${i}`, createdAt: "2026-12-20T12:15:00Z", subjectCount: i, size: 123456 }))) };
  if (name === "mandatoEventMedia" && data.action === "getPhotoLink") return { result: { url: `https://audit.example.invalid/photos/${data.photoId}`, expiresAt: "2027-12-21T00:00:00Z" } };
  if (name === "mandatoPolitical" && data.action === "listLeaders") return { result: windowOf(leaders) };
  if (name === "mandatoPolitical" && data.action === "getLeader") return { result: leader };
  if (name === "mandatoPolitical" && data.action === "getLeaderContacts") return { result: { version: 1, leaderId: leader.id, verification: "DECLARED", phone: "5500000000000", email: "audit@example.invalid" } };
  if (name === "mandatoPolitical" && data.action === "listAttendanceHistory") return { result: { ...windowOf([{ id: "audit-attendance-change", attendanceId: "audit-attendance", fromState: "called", toState: "withdrawn", reason: "Remarcou o atendimento", revision: 3, createdAt: "2026-12-20T12:15:00Z" }]), leaderId: leader.id } };
  if (name === "mandatoPolitical" && data.action === "listReception") return { result: windowOf([{ id: leader.id, name: leader.name }]) };
  if (name === "mandatoPolitical" && data.action === "listAttendance") return { result: windowOf(["waiting", "called", "withdrawn"].map((state, i) => ({ id: `audit-attendance-${i}`, leaderId: leader.id, name: i === 0 ? leader.name : i === 1 ? "Helena Prado" : "Marcos Tavares", kind: "visit", state, revision: 1, createdAt: "2026-12-21T12:00:00Z" }))) };
  if (name === "mandatoPolitical" && data.action === "listLeaderNotes") return { result: windowOf([{ id: "audit-note", revision: 1, body: "Reunião com a equipe municipal", createdAt: "2026-11-28T18:00:00Z" }]) };
  if (name === "mandatoPoliticalRelations" && data.action === "listRelations") return { result: windowOf([]) };
  if (name === "mandatoPolitical" && ["listVisits", "listDemands", "listLeaderPhotos"].includes(String(data.action))) return { result: { ...windowOf([]), total: 0 } };
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const visible = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const selectors = ["body", "header", "aside", "main", "h1", "h2", "button", "input", "select", "textarea", "[role=tab]", "article", "main section"];
    const elements = selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(visible).slice(0, 12).map(e => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      return { selector, tag: e.tagName, text: (e.textContent || (e as HTMLInputElement).placeholder || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ").slice(0, 100),
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        style: Object.fromEntries(["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "color", "backgroundColor", "backgroundImage", "borderColor", "borderRadius", "borderWidth", "boxShadow", "padding", "gap", "display", "position"].map(k => [k, s[k as keyof CSSStyleDeclaration]])) };
    }));
    return { url: location.href, viewport: { width: innerWidth, height: innerHeight }, scrollWidth: document.documentElement.scrollWidth,
      theme: document.documentElement.className, fonts: [...document.fonts].map(f => ({ family: f.family, status: f.status })),
      navigation: performance.getEntriesByType("navigation").map(e => { const n = e as PerformanceNavigationTiming; return { ttfbMs: n.responseStart - n.requestStart, domContentLoadedMs: n.domContentLoadedEventEnd, loadMs: n.loadEventEnd }; }), elements };
  });
}

const screens = [
  { id: "AP01", route: "/diretorio-liderancas", heading: "Recepção e Carômetro", reference: "ap01-operational", stitch: "node_53257262096405679", mobileReference: "ap01-mobile", mobileStitch: "node_4018907424191186220" },
  { id: "AP02", route: "/cadastro-lideranca", heading: "Cadastro de Nova Liderança", reference: "ap02-operational", stitch: "node_12548123919122226707", mobileReference: "ap02-mobile", mobileStitch: "node_11909078000159137952" },
  { id: "AP03", route: "/liderancas/audit-leader", heading: "Ricardo Nogueira", reference: "ap03", stitch: "node_17828139827591902304", mobileReference: "ap03-mobile", mobileStitch: "node_4745489669240348498" },
  { id: "AP03Recepcao", route: "/liderancas/audit-leader", heading: "Ricardo Nogueira", reference: "ap03-reception", stitch: "node_7422717147805820362", extraPermissions: ["politica.recepcao.history.read"] },
  { id: "AP04", route: "/cartao-qr-assessor", heading: "Cartão Privado do Assessor & Capturas", reference: "ap04", stitch: "node_8375278117418186670", mobileReference: "ap04-mobile", mobileStitch: "node_15078177065394629276" },
  { id: "AP04Publica", route: `/captacao/${"b".repeat(43)}`, heading: "Cadastro para atendimento do gabinete", reference: "ap04-public", stitch: "node_2233385149263966039", mobileReference: "ap04-public-mobile", mobileStitch: "node_6159654555845167373", public: true },
  { id: "AP05", route: "/modo-recepcao", heading: "Registrar Liderança na Fila", reference: "ap05", stitch: "node_15735017392814686250", mobileReference: "ap05-mobile", mobileStitch: "node_11380200464574666711", extraPermissions: ["politica.atendimentos.create", "politica.recepcao.manage", "politica.recepcao.history.read"] },
  { id: "AP06", route: "/agenda-oficial", heading: "Agenda Oficial & Fontes Públicas", reference: "ap06", stitch: "node_5368243500004285711", mobileReference: "ap06-mobile", mobileStitch: "node_217844261278992460", extraPermissions: ["politica.agenda.read", "politica.agenda.write"] },
  { id: "AP07", route: "/eventos", heading: "Agenda de Eventos do Mandato", reference: "ap07", stitch: "node_17884679137803253220" },
  { id: "AP08", route: "/cadastro-evento", heading: "Cadastro de Evento", reference: "ap08", stitch: "node_4549147911275553059" },
  { id: "AP09", route: `/eventos/detalhe?event=${eventId}`, heading: event.title, reference: "ap09", stitch: "node_16126106444040768976" },
  { id: "AP09Publica", route: `/inscricao-publica?token=${"A".repeat(43)}`, heading: event.title, reference: "ap09-public", stitch: "node_6905440013746692660", public: true },
  { id: "AP10", route: `/anotacoes-evento?event=${eventId}`, heading: "Anotações e Encaminhamentos do Evento", reference: "ap10", stitch: "node_4630648147485979991" },
  { id: "AP11", route: `/eventos/acervo?event=${eventId}`, heading: `Acervo de Fotos — ${event.title}`, reference: "ap11", stitch: "node_3268316154629439449" },
  { id: "AP12", route: `/eventos/portaria?event=${eventId}`, heading: event.title, reference: "ap12", stitch: "node_11628137919048215566" },
];

for (const screen of screens) test(`${screen.id} independent visual evidence`, async ({ page, browser }) => {
  test.setTimeout(180_000);
  await mkdir(join(output, screen.id), { recursive: true });
  const operator = await persona(page, [...permissions, ...(screen.extraPermissions || [])], destinations, false, respond);
  if (screen.id === "AP11") {
    const html = await readFile(join(output, "references", "ap11.html"), "utf8");
    const images = [...html.matchAll(/src="data:image\/(jpeg|png);base64,([^"]+)"/g)];
    await page.route("https://audit.example.invalid/photos/*", route => {
      const index = Number(route.request().url().at(-1)) || 0;
      const match = images[index % images.length];
      return match ? route.fulfill({ contentType: `image/${match[1]}`, body: Buffer.from(match[2], "base64") }) : route.abort();
    });
  }
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  if (screen.public) await page.goto(screen.route); else await operator.login(screen.route);
  await expect(page.getByRole("heading", { name: screen.heading, exact: true })).toBeVisible();
  if (screen.id === "AP01") await expect(page.getByRole("link", { name: /Abrir perfil de Ricardo Nogueira/ })).toBeVisible();
  if (screen.id === "AP03") await expect(page.getByText("Reunião com a equipe municipal", { exact: true })).toBeVisible();
  if (screen.id === "AP03Recepcao") await expect(page.getByText("Remarcou o atendimento", { exact: true })).toBeVisible();
  if (screen.id === "AP04") {
    await page.getByRole("button", { name: "Emitir link", exact: true }).click();
    await page.getByRole("checkbox", { name: "Confirmo a exibição" }).check();
    await expect(page.getByRole("img", { name: "QR Code do link de captação emitido" })).toBeVisible();
  }
  if (screen.id === "AP04Publica") await expect(page.getByRole("textbox", { name: "Nome completo" })).toBeVisible();
  if (screen.id === "AP05") {
    await expect(page.getByRole("heading", { name: leader.name, exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Ver histórico", exact: true }).first().click();
    await expect(page.getByText("Remarcou o atendimento", { exact: true })).toBeVisible();
  }
  if (screen.id === "AP06") {
    await expect(page.getByText("Compromisso sintético do gabinete", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Editar compromisso", exact: true }).click();
    await expect(page.getByLabel("Título", { exact: true })).toHaveValue("Compromisso sintético do gabinete");
  }
  if (screen.id === "AP07") await expect(page.getByRole("heading", { name: event.title, exact: true })).toBeVisible();
  if (screen.id === "AP09Publica") await expect(page.getByLabel("Nome completo")).toBeVisible();
  if (screen.id === "AP10") await expect(page.getByText("Bloco sintético da ata do evento", { exact: true })).toBeVisible();
  if (screen.id === "AP11") await expect(page.getByRole("img").first()).toBeVisible();
  if (screen.id === "AP12") await expect(page.getByText("Ricardo Nogueira", { exact: true })).toBeVisible();
  const reference = await browser.newPage({ ignoreHTTPSErrors: true });
  const referenceErrors: string[] = [];
  reference.on("pageerror", e => referenceErrors.push(e.message));
  reference.on("requestfailed", r => referenceErrors.push(`${r.url()}: ${r.failure()?.errorText}`));
  const evidence: unknown[] = [];
  try {
    for (const width of [1440, 390]) {
      const height = width === 1440 ? 900 : 844;
      const slug = width === 390 && screen.mobileReference ? screen.mobileReference : screen.reference;
      const source = join(output, "references", `${slug}.html`);
      const original = await readFile(source);
      await reference.goto(pathToFileURL(source).href);
      await reference.waitForFunction(() => getComputedStyle(document.body).fontFamily.includes("Inter"));
      // A failed Google Fonts stylesheet otherwise produces cropped ligature text as icons.
      const fontsLoaded = () => reference.waitForFunction(() => ["Inter", "Plus Jakarta Sans", "Material Symbols Outlined"].every(name =>
        [...document.fonts].some(font => font.family.replaceAll('"', "") === name && font.status === "loaded")), undefined, { timeout: 15_000 });
      try { await fontsLoaded(); }
      catch { await reference.reload(); await fontsLoaded(); }
      if (screen.id === "AP04") {
        await reference.locator('[onclick="issueNewLink()"]').click();
        await reference.locator("#qr-confirm-checkbox").check();
      }
      for (const dark of [false, true]) {
        const theme = dark ? "dark" : "light";
        const pair: Record<string, unknown> = { project, screen: screen.id, route: screen.route, stitchId: width === 390 && screen.mobileStitch ? screen.mobileStitch : screen.stitch,
          source, sha256: createHash("sha256").update(original).digest("hex"), viewport: { width, height }, theme,
          content: "Authorized persona fixture; reference retains original synthetic demonstration content.", authorization: { public: Boolean(screen.public), permissions: [...permissions, ...(screen.extraPermissions || [])], destinations }, renderMode: "local Next development server; timing diagnostic only" };
        for (const [label, view] of [["reference", reference], ["implementation", page]] as const) {
          await view.setViewportSize({ width, height });
          await view.evaluate(async enabled => {
            document.documentElement.classList.toggle("dark", enabled);
            await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 10_000))]);
            window.scrollTo({ top: 0, left: 0, behavior: "instant" });
          }, dark);
          await view.waitForTimeout(300);
          const stem = `${width}-${theme}-${label}`;
          await view.screenshot({ path: join(output, screen.id, `${stem}.png`), animations: "disabled", timeout: 20_000 });
          await view.screenshot({ path: join(output, screen.id, `${stem}-full.png`), animations: "disabled", fullPage: true, timeout: 20_000 });
          pair[label] = await measure(view);
        }
        evidence.push(pair);
      }
    }
  } finally {
    await reference.close();
    await writeFile(join(output, screen.id, "evidence.json"), JSON.stringify({ capturedAt: new Date().toISOString(), evidence, errors, referenceErrors, calls: operator.calls }, null, 2));
  }
  expect(errors).toEqual([]);
});
