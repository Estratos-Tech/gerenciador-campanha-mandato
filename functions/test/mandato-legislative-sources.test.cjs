const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createOfficialSourceSearch,
} = require("../lib/legislative-official/official-source-search");
const {
  collectConfiguredLegislativeSources,
  validateLegislativeSourceConfiguration,
  legislativeSourceCatalog,
} = require("../lib/mandato-legislative-sources");
const now = "2026-12-16T12:00:00Z";
const config = { sourceIds: ["camara"], terms: ["Educação"], lookbackDays: 7 };
const event = (id, body = "Educação pública") => ({
  sourceEventId: id,
  subjectId: id,
  kind: "movement",
  title: "Movimentação sintética",
  body,
  occurredOn: "2026-12-15",
  url: "https://www.camara.leg.br/propostas-legislativas/123",
});

test("catálogo recorrente inclui comissões, estados e Executivo e valida seleção explícita", () => {
  const available = legislativeSourceCatalog().sources;
  for (const id of [
    "camara",
    "senado",
    "camara-comissoes",
    "senado-comissoes",
    "executivo-df",
    "executivo-sp",
  ])
    assert.ok(available.includes(id));
  assert.ok(available.some((id) => id.startsWith("assembleia-")));
  assert.deepEqual(
    validateLegislativeSourceConfiguration(["camara"], [" Educação ", "Educação"], 7).terms,
    ["Educação"],
  );
  for (const args of [
    [[], ["Educação"], 7],
    [["invented"], ["Educação"], 7],
    [["camara"], [], 7],
    [["camara"], ["Educação"], 33],
    [["camara", "camara"], ["Educação"], 7],
  ])
    assert.throws(() => validateLegislativeSourceConfiguration(...args), {
      code: "invalid-argument",
    });
});
test("coleta usa expressões, períodos e leitores escolhidos, excluindo órgão incerto", async () => {
  const seen = [];
  const service = createOfficialSourceSearch({
    now: () => now,
    sources: [
      {
        id: "camara",
        collect: async (input) => {
          seen.push(input);
          return {
            status: "ok",
            events: [
              event("a"),
              { ...event("b"), issuerConfirmation: "unconfirmed" },
              event("c", "Outro assunto"),
            ],
          };
        },
      },
    ],
  });
  const result = await collectConfiguredLegislativeSources(config, { now, service });
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].kind, "movement");
  assert.match(result.rows[0].id, /^[a-f0-9]{64}$/);
  assert.ok(result.rows[0].bodySha256);
  assert.ok(seen[0].state);
});
test("limite global não transforma fonte parcial em baseline completa", async () => {
  const service = createOfficialSourceSearch({
    now: () => now,
    sources: [
      { id: "camara", collect: async () => ({ status: "ok", events: [event("a"), event("b")] }) },
    ],
  });
  const result = await collectConfiguredLegislativeSources(config, { now, service, maxRows: 1 });
  assert.equal(result.rows.length, 1);
  assert.equal(result.sources[0].status, "partial");
});
test("pedido de espera encerra o lote sem repetição imediata", async () => {
  let calls = 0,
    closed = false,
    disposed = false;
  const fake = {
    query: async () => {
      calls++;
      return {
        status: "partial",
        rows: [],
        retryAfterMs: 60000,
        canContinue: true,
        cursor: "cursor",
      };
    },
    close: async () => {
      closed = true;
    },
    dispose: () => {
      disposed = true;
    },
  };
  const result = await collectConfiguredLegislativeSources(config, { now, service: fake });
  assert.equal(calls, 1);
  assert.equal(result.sources[0].status, "partial");
  assert.equal(closed, true);
  assert.equal(disposed, true);
});
test('prazo global interrompe a leitura em andamento e conserva cobertura indisponível', async () => {
  let stop;
  const fake = {
    query: async () => new Promise(resolve => { stop = () => resolve({ status: 'error', rows: [], canContinue: false, error: 'Prazo encerrado' }); }),
    close: async () => {},
    dispose: () => { stop?.(); },
  };
  const started = Date.now();
  const result = await collectConfiguredLegislativeSources(config, { now, service: fake, maxElapsedMs: 25 });
  assert.ok(Date.now() - started < 1000);
  assert.equal(result.sources[0].status, 'error');
});
test('lotes preservam a evidência estruturada e respeitam o orçamento global de escrita', async () => {
  const { captureSourcePayloads } = require('../lib/amendments-core');
  let calls = 0;
  const captured = await captureSourcePayloads(() => collectConfiguredLegislativeSources(config, {
    now, runtime: { now: () => now, sources: [{ id: 'camara', collect: async () => {
      calls++;
      return { status: 'partial', sourceCheckpoint: 'pending', events: [event('batch-' + calls)] };
    } }] },
  }));
  assert.equal(captured.error, undefined);
  assert.equal(calls, 64);
  assert.equal(captured.payloads.length, 64);
  assert.equal(captured.result.sources[0].status, 'partial');
  assert.equal(JSON.parse(captured.payloads[0].payload).events[0].sourceEventId, 'batch-1');
  assert.equal(captured.payloads[0].url, 'urn:mandato:legislative-source:camara');
});


test('limite local de evidência bruta preserva cobertura parcial em vez de declarar fonte indisponível', async () => {
  const result = await collectConfiguredLegislativeSources(config, { now, runtime: { now: () => now, sources: [{id:'camara',collect:async()=>({status:'ok',events:[event('large','Educação '+ 'x'.repeat(4*1024*1024))]})}] } });
  assert.equal(result.sources[0].status,'partial');
  assert.match(result.sources[0].message,/limite/i);
  assert.equal(result.rows.length,0);
});
