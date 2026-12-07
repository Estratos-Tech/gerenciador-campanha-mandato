const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180") throw Error("Somente emulador.");
process.env.GCLOUD_PROJECT = "demo-campanha-bb";
const {
  handleLegislativeResearch,
  analyzeLegislativeResearch,
  officialJson,
} = require("../lib/legislative-research");
const { HttpsError } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");
const db = getFirestore();
const prefix = "leg-" + Date.now(),
  a = prefix + "a",
  b = prefix + "b",
  uid = prefix + "u";
const req = (data) => ({
  auth: { uid, token: { email: "test@example.test" } },
  data: { tenantId: a, ...data },
});
before(async () => {
  await db.collection("users").doc(uid).set({ active: true, role: "admin", tenantId: a });
  for (const id of [a, b]) await db.collection("tenants").doc(id).set({ status: "active" });
});
after(() => db.terminate());
test("histórico e leitura isolados; cliente não controla documentos analisados", async () => {
  await db
    .collection("legislativeResearchClients")
    .doc(b)
    .collection("searches")
    .doc("private")
    .set({ topic: "Outro cliente", createdAt: new Date() });
  await assert.rejects(
    handleLegislativeResearch(req({ researchAction: "get", searchId: "private" })),
    { code: "not-found" },
  );
  await assert.rejects(handleLegislativeResearch(req({ tenantId: b, researchAction: "history" })), {
    code: "permission-denied",
  });
  assert.deepEqual(
    (await handleLegislativeResearch(req({ researchAction: "history" }))).history,
    [],
  );
});
test("busca seguida de análise funciona sem espera; repetição de cada ação mantém limite próprio", async () => {
  const original = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("senado")) throw Error("Offline");
    return {
      ok: true,
      json: async () => ({
        dados: [
          { id: 1, siglaTipo: "PL", numero: 1, ano: 2025, ementa: "Acessibilidade no transporte" },
        ],
        links: [],
      }),
    };
  };
  try {
    const r = await handleLegislativeResearch(
      req({ researchAction: "search", topic: "transporte" }),
    );
    assert.equal(r.rows.length, 1);
    assert.equal(r.sources[1].status, "error");
    assert.equal(
      (await handleLegislativeResearch(req({ researchAction: "get", searchId: r.id }))).topic,
      "transporte",
    );
    const infer = async () =>
      JSON.stringify({
        ideas: [
          {
            title: "Acesso ao transporte",
            gap: "Falta de atendimento acessível em rotas escolares a verificar.",
            proposal: "Exigir plano de acessibilidade nas rotas.",
            differences: "Comparar com o PL 1/2025.",
            review: "Conferir inteiro teor e competência federal.",
            evidenceIds: ["camara-1"],
          },
        ],
      });
    const analyzed = await handleLegislativeResearch(
      req({ researchAction: "analyze", searchId: r.id }),
      infer,
    );
    assert.equal(analyzed.analysis.ideas.length, 1);
    await assert.rejects(
      handleLegislativeResearch(req({ researchAction: "analyze", searchId: r.id }), infer),
      { code: "resource-exhausted", message: "Aguarde 10 segundos entre análises." },
    );
    await assert.rejects(
      handleLegislativeResearch(req({ researchAction: "search", topic: "transporte" })),
      { code: "resource-exhausted", message: "Aguarde 10 segundos entre pesquisas." },
    );
  } finally {
    global.fetch = original;
  }
});
test("análise preserva erro de configuração da IA e não o converte em 503", async () => {
  const document = {
    topic: "transporte",
    limits: "Revisão necessária",
    sources: [],
    rows: [
      {
        id: "camara-1",
        source: "Câmara",
        kind: "projeto",
        title: "PL 1/2025",
        summary: "Transporte",
        status: "Em análise",
        url: "https://www.camara.leg.br/propostas-legislativas/1",
      },
    ],
  };
  let attempts = 0;
  await assert.rejects(
    analyzeLegislativeResearch(document, async () => {
      attempts++;
      throw new HttpsError(
        "failed-precondition",
        "Configure a conta e o token Workers AI em Configurações.",
      );
    }),
    (error) => error.code === "failed-precondition" && /Configure a conta/.test(error.message),
  );
  assert.equal(attempts, 1);
});
test("análise informa recusa de credencial e limite do Workers AI", async () => {
  const document = {
    topic: "transporte",
    limits: "Revisão necessária",
    sources: [],
    rows: [
      {
        id: "camara-1",
        source: "Câmara",
        kind: "projeto",
        title: "PL 1/2025",
        summary: "Transporte",
        status: "Em análise",
        url: "https://www.camara.leg.br/propostas-legislativas/1",
      },
    ],
  };
  for (const [status, code, message] of [
    ["401", "failed-precondition", /credenciais/],
    ["429", "resource-exhausted", /limite de uso/],
  ]) {
    let attempts = 0;
    await assert.rejects(
      analyzeLegislativeResearch(document, async () => {
        attempts++;
        throw Error(`Cloudflare HTTP ${status}`);
      }),
      (error) => error.code === code && message.test(error.message),
    );
    assert.equal(attempts, 1);
  }
});
test("consulta oficial repete falhas transitórias sem esconder erros permanentes", async () => {
  let calls = 0;
  const delays = [];
  const value = await officialJson(
    "https://dadosabertos.camara.leg.br/api/v2/proposicoes",
    async () =>
      ++calls === 1
        ? new Response("", { status: 503 })
        : new Response(JSON.stringify({ dados: [] })),
    async (delay) => {
      delays.push(delay);
    },
  );
  assert.deepEqual(value, { dados: [] });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [250]);
  await assert.rejects(
    () =>
      officialJson(
        "https://dadosabertos.camara.leg.br/api/v2/proposicoes",
        async () => new Response("", { status: 400 }),
        async () => {},
      ),
    /HTTP 400/,
  );
});
