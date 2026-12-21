import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { persona } from "./support/persona";
import { summaryFixture, samplePortfolio } from "./support/amendment-snapshot";

// The production build uses the demo project; only the server calls this fixture.
test.skip(process.env.BUDGET_SSR_TEST !== "1", "Exige build demo e Functions SSR em 127.0.0.1:18733.");
test("documento autorizado, hidratação, revogação e acesso anônimo", async ({ page, request, baseURL }) => {
  const permissions = ["orcamento.emendas.read"], destinations = ["budget.dashboard", "budget.amendments"];
  const summary = summaryFixture(samplePortfolio, { page: 1 }).result;
  const context = { years: [2026], identityKey: "fixture", name: "Gabinete de teste" };
  let allowed = true;
  let navigationTenant = "demo-office";
  let policyRevision: number | null = 1;
  let budgetReads = 0;
  let release!: () => void;
  const holdDashboard = new Promise<void>(resolve => { release = resolve; });
  const fixture = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", new URL(baseURL!).origin);
    res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] || "content-type");
    if (req.method === "OPTIONS") { res.writeHead(204).end(); return; }
    if (req.url?.includes("accounts:lookup")) {
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ users: [{ localId: "persona", emailVerified: true }] }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { data } = JSON.parse(Buffer.concat(chunks).toString());
    const name = req.url?.split("/").pop();
    let result;
    if (req.headers.authorization?.startsWith("Bearer ") && allowed) {
      if (name === "getMandatoAccess") result = { version: 1, uid: "persona", capabilities: ["workspace.enter"], workspace: { tenantId: "demo-office", authorizationMode: "c02-v2" } };
      if (name === "mandatoTeam") result = { version: 2, tenantId: navigationTenant, memberRevision: 1, policyRevision, destinationIds: destinations, effectivePermissionIds: permissions };
      if (name === "manageAmendments" && data.tenantId === "demo-office") {
        budgetReads++;
        if (data.action === "context") result = context;
        if (data.action === "searchSummaries") result = summary;
        if (data.action === "savedDashboard") await holdDashboard;
        if (data.action === "savedDashboard") result = { cacheStatus: "fresh", executiveSummary: { metrics: [{ key: "paid", amount: 98765, coverage: "confirmed" }] } };
      }
    }
    res.writeHead(result ? 200 : 403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ result }));
  });
  await new Promise<void>((ok, fail) => fixture.once("error", fail).listen(18733, "127.0.0.1", ok));
  try {
    // A buffered HTTP client cannot establish whether the shell arrived first.
    const response = await fetch(new URL("/", baseURL), {
      headers: { Authorization: "Bearer synthetic", "User-Agent": "Mozilla/5.0 Chrome/131.0" },
      signal: AbortSignal.timeout(6000),
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    const stream = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let html = "";
    try {
      while (!html.includes("Carregando orçamento")) {
        const chunk = await stream.read();
        if (chunk.done) break;
        html += chunk.value;
      }
      expect(html).toContain("Carregando orçamento");
      expect(html).not.toContain("98.765,00");
    } finally { release(); }
    for (;;) {
      const chunk = await stream.read();
      if (chunk.done) break;
      html += chunk.value;
    }
    expect(html).toContain("98.765,00");
    for (const path of ["/dashboard", "/dashboard-executivo"]) {
      const doc = await request.get(path, { headers: { Authorization: "Bearer synthetic" } });
      expect(doc.headers()["cache-control"]).toContain("no-store");
      expect(await doc.text()).toContain("98.765,00");
    }
    expect(await (await request.get("/")).text()).not.toContain("98.765,00");
    expect(await (await request.get("/dashboard")).text()).not.toContain("98.765,00");
    navigationTenant = "outro-gabinete";
    const initialReads = budgetReads;
    expect(await (await request.get("/dashboard", { headers: { Authorization: "Bearer synthetic" } })).text()).not.toContain("98.765,00");
    expect(budgetReads).toBe(initialReads);
    navigationTenant = "demo-office";
    policyRevision = null;
    const headers = { Authorization: "Bearer synthetic" };
    expect(await (await request.get("/", { headers })).text()).not.toContain("98.765,00");
    policyRevision = 1;
    const prefetchHeaders: Record<string, string>[] = [
      { purpose: "prefetch" },
      { "sec-purpose": "prefetch" },
      { rsc: "1", "next-router-prefetch": "1" },
    ];
    for (const extra of prefetchHeaders) {
      const prefetch = await request.get("/", { headers: { ...headers, ...extra } });
      expect((await prefetch.text()).includes("98.765,00")).toBe(false);
    }
    expect(budgetReads).toBe(initialReads);
    const client = await persona(page, permissions, destinations, false, (name, data) => {
      if (name === "manageAmendments" && data.action === "context") return { result: context };
      if (name === "manageAmendments" && data.action === "searchSummaries") return summaryFixture(samplePortfolio, { page: data.page });
    });
    await client.login("/consulta-emendas");
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(page.getByRole("heading", {name: /emendas na consulta/i}).first()).toBeVisible();
    // The second page may be prefetched while the document reloads.
    const firstPageReads = () => client.calls.filter(c => c.data.action === "searchSummaries" && c.data.page === 1);
    expect(firstPageReads()).toHaveLength(1);
    const doc = await page.reload();
    expect(doc?.fromServiceWorker()).toBe(true);
    expect((await doc!.text()).includes("<strong>" + summary.rows[0].code + "</strong>")).toBe(true);
    await expect(page.getByRole("button", {name: /filtros/i}).first()).toBeVisible();
    expect(firstPageReads()).toHaveLength(1);
    const home = await page.goto("/");
    expect(home?.fromServiceWorker()).toBe(true);
    await expect(page).toHaveURL(/\/meu-perfil$/);
    expect(await home!.text()).not.toContain("98.765,00");
    allowed = false;
    expect(await (await request.get("/consulta-emendas", { headers: { Authorization: "Bearer synthetic" } })).text()).not.toContain(summary.rows[0].code);
    allowed = true;
    await page.getByRole("button", { name: "Encerrar sessão", exact: true }).click();
    await expect(page.getByRole("button", { name: "Encerrar sessão", exact: true })).toHaveCount(0);
    const signedOut = await page.goto("/consulta-emendas");
    expect(await signedOut!.text()).not.toContain(summary.rows[0].code);
  } finally {
    release();
    fixture.closeAllConnections();
    await new Promise<void>(ok => fixture.close(() => ok()));
  }
});
