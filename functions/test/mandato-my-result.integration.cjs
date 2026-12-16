const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (
  process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8180" ||
  process.env.GCLOUD_PROJECT !== "demo-campanha-bb"
)
  throw Error("Somente emulador demo local.");
require("firebase-admin/app").initializeApp({ projectId: "demo-campanha-bb" });
const db = require("firebase-admin/firestore").getFirestore();
const { setupV2 } = require("./helpers/mandato-v2-fixture.cjs");
const { handleMandatoMyResult: handle, sumMyResultCosts } = require("../lib/mandato-my-result");
const { electoralBindingKey, parliamentarianKey } = require("../lib/mandato-my-result-identity");
after(() => db.terminate());
const all = [
  "politica.resultados.meu.read",
  "politica.resultados.meu.manage",
  "politica.resultados.custos.read",
  "politica.instagram.read",
];
const binding = { year: 2026, office: 6, uf: "sp", number: "1234", sequence: "123456" };
function race(votes = "20") {
  return {
    ele: "6259",
    t: "1",
    cdabr: "sp",
    dg: "14/12/2026",
    hg: "10:00:00",
    carg: [
      {
        cd: "6",
        agr: [
          {
            par: [
              {
                sg: "TESTE",
                cand: [
                  {
                    n: "1234",
                    sqcand: "123456",
                    nmu: "Candidato Sintético",
                    nm: "Pessoa Sintética",
                    vap: votes,
                    pvapn: "1,2",
                    st: "Eleito",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}
async function fixture(permissions = all) {
  const f = await setupV2(db);
  const profile = await f.custom("result-reader", permissions);
  const uid = await f.user([profile]);
  await db.doc(`tenants/${f.tenant}`).update({ myResultBinding: binding, myResultRevision: 1 });
  const calls = [];
  const options = {
    enabled: true,
    request: async (url) => {
      calls.push(url);
      return new Response(JSON.stringify(race()));
    },
    instagram: async (tenant) => {
      assert.equal(tenant, f.tenant);
      return { state: "not_connected" };
    },
  };
  return {
    ...f,
    uid,
    options,
    calls,
    call: (q = {}) => handle(db, uid, { version: 1, action: "get", ...q }, options),
  };
}
test("resultado resolve candidatura e custos exclusivamente do tenant autenticado", async () => {
  const f = await fixture();
  const batch = db.batch();
  for (const [id, tenantId, status, totalValue] of [
    ["a", f.tenant, "paid", 12.34],
    ["b", f.tenant, "planned", 20],
    ["c", f.tenant, "canceled", 1000],
    ["d", randomUUID(), "paid", 9999],
  ])
    batch.set(db.doc(`campaignExpenses/${f.tenant}-${id}`), { tenantId, status, totalValue });
  await batch.commit();
  const result = await f.call();
  assert.equal(result.election.candidate.votes, 20);
  assert.equal(result.costs.amountCents, 3234);
  assert.equal(result.costs.costPerVoteCents, 162);
  assert.equal(result.instagram.state, "not_connected");
  await assert.rejects(f.call({ tenantId: randomUUID() }), { code: "invalid-argument" });
});
test("permissões financeiras e digitais independentes bloqueiam suas consultas", async () => {
  const f = await fixture([all[0]]);
  f.options.instagram = async () => {
    throw Error("Não deveria consultar");
  };
  const result = await f.call();
  assert.equal(result.costs.state, "forbidden");
  assert.equal(result.instagram.state, "forbidden");
  await assert.rejects(f.call({ action: "searchCandidate", office: 6, uf: "sp", number: "1234" }), {
    code: "permission-denied",
  });
  const other = await f.user([]);
  await assert.rejects(handle(db, other, { version: 1, action: "get" }, f.options), {
    code: "permission-denied",
  });
});
test("falha eleitoral não converte ausência em zero e preserva custo separado", async () => {
  const f = await fixture();
  f.options.request = async () => new Response("", { status: 503 });
  const result = await f.call();
  assert.equal(result.election.state, "unavailable");
  assert.equal(result.costs.amountCents, 0);
  assert.equal(result.costs.costPerVoteCents, null);
  assert.throws(() => sumMyResultCosts([{ totalValue: "inválido" }]));
});
test("salvar vínculo confirma TSE, usa revisão e mantém recibo idempotente", async () => {
  const f = await fixture();
  const selected = await f.call({ action: "searchCandidate", office: 6, uf: "sp", number: "1234" });
  assert.equal(selected.binding.sequence, binding.sequence);
  const q = { action: "saveBinding", binding, expectedRevision: 1, operationId: randomUUID() };
  const receipts = await Promise.all([f.call(q), f.call(q)]);
  assert.deepEqual(receipts[0], receipts[1]);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: q.operationId }),
    receipts[0],
  );
  await assert.rejects(f.call({ ...q, binding: { ...binding, number: "5678" } }), {
    code: "aborted",
  });
  await assert.rejects(f.call({ ...q, operationId: randomUUID() }), { code: "aborted" });
});
test("troca de candidatura ou revogação durante consulta impede retorno", async () => {
  const f = await fixture();
  f.options.request = async () => {
    await db.doc(`tenants/${f.tenant}`).update({ myResultBinding: { ...binding, sequence: "9" } });
    return new Response(JSON.stringify(race()));
  };
  await assert.rejects(f.call(), { code: "aborted" });
  f.options.request = async () => {
    await db.doc(`users/${f.uid}`).update({ active: false });
    return new Response(JSON.stringify(race()));
  };
  await assert.rejects(f.call(), { code: "permission-denied" });
});
test("sem vínculo, gate desligado, recorte divergente e número sem resultado permanecem explícitos", async () => {
  const f = await fixture();
  await assert.rejects(handle(db, f.uid, { version: 1, action: "get" }), {
    code: "failed-precondition",
  });
  f.options.request = async () => new Response(JSON.stringify({ ...race(), cdabr: "rj" }));
  assert.equal((await f.call()).election.state, "unavailable");
  await db.doc(`tenants/${f.tenant}`).update({ myResultBinding: null });
  assert.equal((await f.call()).state, "not_linked");
});
test("distribuição municipal mantém cobertura parcial e origem do recorte", async () => {
  const f = await fixture();
  f.options.request = async (url) => {
    if (url.includes("/config/"))
      return new Response(
        JSON.stringify({
          abr: [
            {
              cd: "sp",
              mu: [
                { cd: "00001", nm: "Local A" },
                { cd: "00002", nm: "Local B" },
              ],
            },
          ],
        }),
      );
    if (url.includes("sp00002")) return new Response("", { status: 503 });
    return new Response(
      JSON.stringify({ ...race(), cdabr: url.includes("sp00001") ? "00001" : "sp" }),
    );
  };
  const result = await f.call({ action: "territory" });
  assert.equal(result.territory.state, "partial");
  assert.equal(result.territory.total, 2);
  assert.equal(result.territory.rows.length, 1);
});

test("mudança de grants durante a fonte externa bloqueia projeção privada", async () => {
  const f = await fixture();
  f.options.request = async () => {
    await f.root
      .collection("profiles")
      .doc("result-reader")
      .update({ permissionIds: [all[0], all[1]].sort() });
    return new Response(JSON.stringify(race()));
  };
  await assert.rejects(f.call(), { code: "aborted" });
});

test("zero confirmado não divide custo e votos ausentes não viram zero", async () => {
  const f = await fixture();
  f.options.request = async () => new Response(JSON.stringify(race("0")));
  assert.equal((await f.call()).costs.costPerVoteCents, null);
  f.options.request = async () => new Response(JSON.stringify(race("")));
  const missing = await f.call();
  assert.equal(missing.election.state, "unavailable");
  assert.equal(missing.costs.costPerVoteCents, null);
});

test("conexão Instagram com tenant divergente é recusada antes de acessar o provedor", async () => {
  const f = await fixture();
  delete f.options.instagram;
  await db
    .doc(`instagramConnections/${f.tenant}`)
    .set({ tenantId: randomUUID(), instagramUserId: "synthetic", accessToken: "synthetic" });
  const result = await f.call();
  assert.equal(result.instagram.state, "unavailable");
  assert.equal(JSON.stringify(result).includes("accessToken"), false);
});

const parliamentarian = { source: "camara", id: "123456", name: "Parlamentar sintético", uf: "sp" };
const defaultFor = (b) => ({
  binding: b,
  evidence: {
    version: 2,
    identityKey: parliamentarianKey(parliamentarian),
    bindingKey: electoralBindingKey(b),
    identitySource: "https://dadosabertos.camara.leg.br/api/v2/deputados/123456",
    registrationSource: `https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/consulta_cand_${b.year}.zip`,
    registrationUpdatedAt: null,
    checkedAt: new Date().toISOString(),
    unavailableYears: [],
  },
});
test("mudança de cargo em 2026 atualiza o padrão antigo e apresenta a candidatura oficial", async () => {
  const f = await fixture();
  const senator = { ...binding, office: 5, year: 2026, number: "221" };
  await db.doc(`tenants/${f.tenant}`).update({
    parliamentarian,
    myResultBinding: { ...binding, year: 2022 },
    myResultIdentityEvidence: { ...defaultFor({ ...binding, year: 2022 }).evidence, version: 1 },
  });
  f.options.resolveDefault = async (_identity, _request, year) => {
    assert.equal(year, undefined);
    return defaultFor(senator);
  };
  f.options.request = async () => new Response(JSON.stringify({ ...race("57"), carg: [{ cd: "5", agr: [{ par: [{ sg: "TESTE", cand: [{ n: senator.number, sqcand: senator.sequence, nmu: "Candidatura sintética", vap: "57", pvapn: "31,97" }] }] }] }] }));
  const result = await f.call();
  assert.equal(result.binding.office, 5);
  assert.equal(result.binding.year, 2026);
  assert.equal(result.election.candidate.percent, 31.97);
});
test("parlamentar do gabinete define número por padrão, inclusive para leitor sem gestão", async () => {
  const f = await fixture([all[0]]);
  await db
    .doc(`tenants/${f.tenant}`)
    .update({ parliamentarian, myResultBinding: { ...binding, number: "9999" } });
  let resolves = 0;
  f.options.resolveDefault = async (p) => {
    assert.deepEqual(p, parliamentarian);
    resolves++;
    return defaultFor(binding);
  };
  const results = await Promise.all([f.call(), f.call()]);
  assert.ok(
    results.every(
      (r) => r.binding.number === binding.number && r.parliamentarian.id === parliamentarian.id,
    ),
  );
  const tenant = (await db.doc(`tenants/${f.tenant}`).get()).data();
  assert.equal(tenant.tseCandidateNumber, binding.number);
  assert.equal(tenant.myResultRevision, 2);
  assert.equal(
    (await db.collection(`mandatoMyResultOperations/${f.tenant}/defaultBindings`).get()).size,
    1,
  );
  const before = resolves;
  await f.call();
  assert.equal(resolves, before);
});
test("exercícios são independentes e seleção histórica não muda o padrão mais recente", async () => {
  const f = await fixture();
  await db.doc(`tenants/${f.tenant}`).update({ parliamentarian });
  f.options.resolveDefault = async (_p, _r, year) =>
    defaultFor({ ...binding, year: year ?? 2026, number: year === 2022 ? "4321" : binding.number });
  await f.call();
  f.options.historicalValidVotes = async () => ({ votes: 400, source: "https://cdn.tse.jus.br/estatistica/sead/odsele/detalhe_votacao_munzona/detalhe_votacao_munzona_2022.zip", contentHash: "a".repeat(64) });
  f.options.request = async (url) =>
    new Response(
      JSON.stringify(
        url.includes("/2022/")
          ? {
              year: 2022,
              rows: [
                {
                  id: binding.sequence,
                  year: 2022,
                  uf: "sp",
                  office: "Deputado federal",
                  name: "Candidatura de 2022",
                  votes: 42,
                  voteYear: 2022,
                  voteTurn: 1,
                  voteType: "nominal",
                  voteSource:
                    "https://cdn.tse.jus.br/estatistica/sead/odsele/votacao_candidato_munzona/votacao_candidato_munzona_2022.zip",
                },
              ],
            }
          : race(),
      ),
    );
  const historical = await f.call({ year: 2022 });
  assert.equal(historical.binding.number, "4321");
  assert.equal(historical.election.candidate.votes, 42);
  assert.equal(historical.election.candidate.percent, 10.5);
  assert.equal(historical.election.percentEvidence.validVotes, 400);
  f.options.historicalValidVotes = async () => { throw Error("Fonte sintética indisponível."); };
  const noPercent = await f.call({ year: 2022 });
  assert.equal(noPercent.election.candidate.votes, 42);
  assert.equal(noPercent.election.candidate.percent, null);
  assert.equal((await f.call()).binding.year, 2026);
  const tenant = (await db.doc(`tenants/${f.tenant}`).get()).data();
  assert.equal(tenant.tseYear, 2026);
  assert.ok(tenant.myResultElections["2022"]);
  f.options.resolveDefault = async () => null;
  const missing = await f.call({ year: 2018 });
  assert.equal(missing.state, "identity_pending");
  assert.equal(missing.year, 2018);
  assert.equal(missing.election, undefined);
  await assert.rejects(f.call({ action: "searchCandidate", office: 6, uf: "sp", number: "9999" }), {
    code: "failed-precondition",
  });
  await assert.rejects(
    f.call({ action: "saveBinding", binding, expectedRevision: 3, operationId: randomUUID() }),
    { code: "failed-precondition" },
  );
});
test("falha de identidade não usa vínculo manual anterior; troca de gabinete e revogação impedem gravação", async () => {
  const f = await fixture();
  await db.doc(`tenants/${f.tenant}`).update({ parliamentarian });
  f.options.resolveDefault = async () => {
    throw Error("Fonte indisponível");
  };
  const missing = await f.call();
  assert.equal(missing.state, "identity_pending");
  assert.equal(missing.election, undefined);
  assert.equal((await db.doc(`tenants/${f.tenant}`).get()).get("myResultRevision"), 1);
  f.options.resolveDefault = async () => {
    await db.doc(`tenants/${f.tenant}`).update({ "parliamentarian.id": "654321" });
    return defaultFor(binding);
  };
  await assert.rejects(f.call(), { code: "aborted" });
  f.options.resolveDefault = async () => {
    await db.doc(`users/${f.uid}`).update({ active: false });
    return defaultFor(binding);
  };
  await assert.rejects(f.call(), { code: "permission-denied" });
  assert.equal((await db.doc(`tenants/${f.tenant}`).get()).get("myResultRevision"), 1);
});

test("Meu Resultado recusa ações de conversa destinadas ao AI Mandato Coach", async () => {
  const f = await fixture();
  for (const action of ["chat", "chatHistory", "clearChat"])
    await assert.rejects(f.call({ action }), { code: "invalid-argument" });
});
test("análise pontual do Instagram é idempotente e não recebe o agregado financeiro", async () => {
  const f = await fixture();
  let calls = 0;
  f.options.instagram = async () => ({
    state: "available",
    followers: 100,
    period: { start: "2026-10-01", end: "2026-10-31" },
  });
  f.options.model = async (instructions) => {
    calls++;
    assert.equal(instructions.includes("amountCents"), false);
    return "Análise sintética dos indicadores.";
  };
  const query = {
    action: "analyzeInstagram",
    operationId: randomUUID(),
    start: "2026-10-01",
    end: "2026-10-31",
  };
  const first = await f.call(query);
  assert.deepEqual(await f.call(query), first);
  assert.equal(calls, 1);
  assert.deepEqual(
    await f.call({ action: "inspectOperation", operationId: query.operationId }),
    first,
  );
  assert.equal(
    (await db.collection(`mandatoMyResultOperations/${f.tenant}/conversations`).get()).size,
    0,
  );
  await f.root
    .collection("profiles")
    .doc("result-reader")
    .update({ permissionIds: [all[0], all[1], all[2]].sort() });
  await assert.rejects(f.call({ action: "inspectOperation", operationId: query.operationId }), {
    code: "permission-denied",
  });
});
test("falha do modelo não reenvia a mesma operação; datas inválidas e falta de grant bloqueiam inferência", async () => {
  const f = await fixture();
  let calls = 0;
  f.options.instagram = async () => ({ state: "available", followers: 100 });
  f.options.model = async () => {
    calls++;
    throw Error("Indisponibilidade sintética");
  };
  const query = { action: "analyzeInstagram", operationId: randomUUID() };
  await assert.rejects(f.call(query), { code: "unavailable" });
  assert.equal((await f.call(query)).status, "uncertain");
  assert.equal(calls, 1);
  await assert.rejects(
    f.call({ ...query, operationId: randomUUID(), start: "2026-02-30", end: "2026-03-01" }),
    { code: "invalid-argument" },
  );
  const limited = await fixture([all[0], all[1]]);
  limited.options.model = async () => assert.fail("Não deve inferir");
  await assert.rejects(limited.call(query), { code: "permission-denied" });
});
test("leitura C02 do Instagram reaproveita a Meta sem chamar o snapshot legado restrito", async () => {
  const f = await fixture();
  const original = global.fetch;
  await db
    .doc(`instagramConnections/${f.tenant}`)
    .set({
      tenantId: f.tenant,
      instagramUserId: "synthetic-id",
      accessToken: "test-only",
      username: "synthetic",
    });
  global.fetch = async (input) => {
    const url = new URL(input);
    assert.equal(url.hostname, "graph.instagram.com");
    const data = url.pathname.endsWith("/me")
      ? { followers_count: 100, username: "synthetic" }
      : url.pathname.endsWith("/media")
        ? {
            data: [
              {
                id: "1",
                media_product_type: "REELS",
                timestamp: "2026-10-15T12:00:00Z",
                like_count: 8,
                comments_count: 2,
              },
            ],
          }
        : { data: [{ values: [{ value: 2 }, { value: 3 }] }] };
    return new Response(JSON.stringify(data));
  };
  try {
    const { readMyResultInstagram } = require("../lib/instagram-analytics");
    const result = await readMyResultInstagram(f.tenant, "2026-10-01", "2026-10-31");
    assert.equal(result.state, "available");
    assert.equal(result.followersGained, 5);
    assert.equal(result.reels, 1);
    assert.equal(result.likes, 8);
    assert.equal(
      (await db.collection("instagramFollowerSnapshots").where("tenantId", "==", f.tenant).get())
        .empty,
      true,
    );
    assert.equal(JSON.stringify(result).includes("test-only"), false);
  } finally {
    global.fetch = original;
  }
});
test("OAuth C02 é vinculado ao operador, recusa callback alheio e concilia sem trocar código duas vezes", async () => {
  const f = await fixture([...all, "gabinete.integracoes.read", "gabinete.integracoes.manage"]);
  let exchanges = 0;
  f.options.oauth = {
    authorize: async (state, redirect) =>
      `https://www.instagram.com/oauth/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirect)}`,
    exchange: async () => {
      exchanges++;
      return {
        instagramUserId: randomUUID(),
        accessToken: "test-only",
        username: "synthetic",
        accountType: "BUSINESS",
        expiresAt: require("firebase-admin/firestore").Timestamp.fromMillis(Date.now() + 3600000),
        tokenKind: "long",
      };
    },
  };
  const begin = {
    action: "beginInstagram",
    returnUrl: "http://127.0.0.1:5173/meu-resultado",
    operationId: randomUUID(),
  };
  const started = await f.call(begin);
  assert.equal((await f.call(begin)).url, started.url);
  await assert.rejects(
    f.call({
      ...begin,
      operationId: randomUUID(),
      returnUrl: "https://example.invalid/meu-resultado",
    }),
    { code: "invalid-argument" },
  );
  const state = new URL(started.url).searchParams.get("state");
  const q = {
    action: "completeInstagram",
    returnUrl: begin.returnUrl,
    state,
    code: "synthetic-code",
  };
  const other = await f.user([
    await f.custom("integration-other", [
      ...all,
      "gabinete.integracoes.read",
      "gabinete.integracoes.manage",
    ]),
  ]);
  await assert.rejects(handle(db, other, { version: 1, ...q }, f.options), {
    code: "permission-denied",
  });
  const first = await f.call(q);
  assert.deepEqual(await f.call(q), first);
  assert.equal(exchanges, 1);
  assert.equal(first.connected, true);
  assert.equal(JSON.stringify(first).includes("test-only"), false);
});

test("OAuth recusa falta de gestão, conta de outro gabinete e revogação antes da persistência", async () => {
  const limited = await fixture();
  await assert.rejects(
    limited.call({
      action: "beginInstagram",
      operationId: randomUUID(),
      returnUrl: "http://127.0.0.1:5173/meu-resultado",
    }),
    { code: "permission-denied" },
  );
  for (const mode of ["foreign", "revoked"]) {
    const f = await fixture([...all, "gabinete.integracoes.read", "gabinete.integracoes.manage"]);
    const account = randomUUID();
    if (mode === "foreign")
      await db
        .doc(`instagramConnections/${randomUUID()}`)
        .set({ tenantId: randomUUID(), instagramUserId: account });
    f.options.oauth = {
      authorize: async (state) => `https://www.instagram.com/oauth/authorize?state=${state}`,
      exchange: async () => {
        if (mode === "revoked") await db.doc(`users/${f.uid}`).update({ active: false });
        return {
          instagramUserId: account,
          accessToken: "test-only",
          username: "synthetic",
          accountType: "BUSINESS",
          expiresAt: require("firebase-admin/firestore").Timestamp.fromMillis(Date.now() + 3600000),
          tokenKind: "long",
        };
      },
    };
    const started = await f.call({
      action: "beginInstagram",
      operationId: randomUUID(),
      returnUrl: "http://127.0.0.1:5173/meu-resultado",
    });
    await assert.rejects(
      f.call({
        action: "completeInstagram",
        state: new URL(started.url).searchParams.get("state"),
        code: "synthetic-code",
        returnUrl: "http://127.0.0.1:5173/meu-resultado",
      }),
      { code: mode === "foreign" ? "failed-precondition" : "permission-denied" },
    );
    assert.equal((await db.doc(`instagramConnections/${f.tenant}`).get()).exists, false);
  }
});
