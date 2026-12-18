const { test } = require("node:test"),
  assert = require("node:assert/strict");
const {
  projectAmendmentCoverage,
  coverageFilter,
  selectCoverage,
  encodeCoverage,
  decodeCoverage,
  coveragePdfBody,
} = require("../lib/amendment-coverage");
const code = (n) => `20264360${String(n).padStart(4, "0")}`;
const record = (n, source, extra = {}) => ({
  amendment: code(n),
  year: 2026,
  source,
  id: `${source}-${n}`,
  beneficiary: "Sintético",
  detail: "",
  date: "",
  status: "Publicado",
  amount: null,
  payment: false,
  ...extra,
});
const source = (name, status = "ok", extra = {}) => ({
  source: name,
  status,
  checkedAt: "2026-12-16T20:00:00Z",
  successAt: "2026-12-15T12:00:00Z",
  sourcePublishedAt: "2026-12-14",
  ...extra,
});
const rows = Array.from({ length: 26 }, (_, i) => ({
  amendment: code(i + 1),
  financial: {
    metrics: {
      paid: { amount: i === 8 ? 38671 : 100, coverage: "confirmed" },
      committed: { amount: 100000, coverage: "confirmed" },
    },
  },
}));
const project = (extra = {}) =>
  projectAmendmentCoverage({
    year: 2026,
    authorCode: "4360",
    generatedAt: new Date("2026-12-16T20:00:00Z"),
    rows,
    records: [],
    sources: [],
    ...extra,
  });

test("FNS individualiza os quatro adiados, sem estender a falha às demais emendas", () => {
  const report = project({
    sources: [
      source("investsus-fns", "partial", {
        deferredTargets: [1, 2, 3, 4].map((n) => ({ code: code(n) })),
      }),
    ],
  });
  assert.deepEqual(
    report.items.map((item) => item.amendment),
    [1, 2, 3, 4].map(code),
  );
  assert.ok(report.items.every((item) => item.issues[0].kind === "deferred"));
  assert.equal(report.totalAmendments, 26);
  assert.equal(report.items[0].confirmed.find((item) => item.key === "paid").amount, 100);
});
test("FNAS relaciona as sete programações sem OB, deduplica e preserva o pago confirmado", () => {
  const records = Array.from({ length: 7 }, (_, i) =>
    record(9, "fnas", {
      id: `program-${i}`,
      operationKind: "fund_programming",
      proposalNumber: `P-${i}`,
      coverageStatus: "partial",
    }),
  );
  const before = structuredClone(rows);
  const report = project({
    records: [...records, records[0]],
    sources: [source("fnas", "partial")],
  });
  assert.equal(report.items.length, 1);
  assert.equal(
    report.items[0].issues.filter((issue) => issue.kind === "document_missing").length,
    7,
  );
  assert.equal(report.items[0].confirmed.find((item) => item.key === "paid").amount, 38671);
  assert.match(
    report.items[0].issues.find((issue) => issue.kind === "document_missing").reason,
    /não confirma ausência de pagamento/,
  );
  assert.deepEqual(rows, before);
});
test("falhas gerais, contexto histórico e vínculo coletivo saudável não contaminam emendas", () => {
  const report = project({
    sources: [
      source("parcerias", "error", {
        message: "Fonte respondeu HTTP 500. password=private-should-not-leak",
      }),
      source("fnde", "not_connected"),
      source("impedimentos-publicos", "ok", { sourcePublishedAt: "2026-05-20" }),
      source("coletivas", "partial", {
        coverageSources: [
          {
            source: "Portal da Transparência",
            status: "pending",
            message: "Informe a chave do Portal",
          },
        ],
      }),
    ],
    records: [
      {
        ...record(1, "coletivas"),
        amendment: "202671140001",
        coverageProvider: "SIOP",
        coverageDetails: [],
      },
    ],
  });
  assert.equal(report.items.length, 0);
  assert.ok(!report.general.some(item=>item.source==="fnde"));
  assert.equal(
    report.general.find((item) => item.source === "impedimentos-publicos").kind,
    "historical",
  );
  assert.equal(
    report.general.find((item) => item.source === "impedimentos-publicos").sourcePublishedAt,
    "2026-05-20",
  );
  assert.match(report.general.find((item) => item.source === "parcerias").reason, /HTTP 500/);
  assert.doesNotMatch(JSON.stringify(report), /private-should-not-leak/);
  const legacy = {...report, general: [...report.general, {source:"fnde",kind:"coverage_limit",reason:"Sem integração",checkedAt:null,sourcePublishedAt:null}]};
  const selected = selectCoverage(legacy, coverageFilter({}));
  assert.ok(!selected.general.some(item=>item.source==="fnde"));
  assert.ok(!selected.options.sources.includes("fnde"));
  assert.doesNotMatch(coveragePdfBody(legacy,coverageFilter({})), /FNDE|fnde/);
});
test("coletivas antigas declaram limite de individualização; detalhes novos mantêm o provedor", () => {
  const report = project({
    compatibility: true,
    sources: [source("coletivas", "partial")],
    records: [
      { ...record(1, "coletivas"), amendment: "202671140001", coverageStatus: "partial" },
      {
        ...record(2, "coletivas"),
        amendment: "202671140002",
        coverageProvider: "Portal",
        coverageDetails: [{ source: "Portal", status: "pending" }],
      },
    ],
  });
  assert.equal(report.items[0].type, "collective");
  assert.match(report.items[0].issues[0].reason, /não individualiza/);
  assert.equal(report.items[1].issues[0].provider, "Portal");
  assert.ok(report.general.some((item) => item.kind === "legacy"));
});
test("filtros e contagens cobrem o recorte inteiro, inclusive além da página inicial", () => {
  const report = project({
    sources: [source("fnas", "partial")],
    records: rows.map((row, i) =>
      record(i + 1, "fnas", { operationKind: "fund_programming", proposalNumber: `P-${i}` }),
    ),
  });
  const filter = coverageFilter({ query: code(26), source: "fnas", kind: "document_missing" });
  const selected = selectCoverage(report, filter);
  assert.equal(selected.total, 1);
  assert.equal(selected.items[0].amendment, code(26));
  assert.equal(selected.issues, 1);
  assert.equal(selectCoverage(report, coverageFilter({ type: "collective" })).total, 0);
  assert.throws(() => coverageFilter({ query: "secret", year: 2026 }));
  assert.throws(() => coverageFilter({ source: "private/token" }));
  const encoded = encodeCoverage(report);
  assert.deepEqual(decodeCoverage(encoded.parts, encoded.hash), report);
  assert.throws(() => decodeCoverage(encoded.parts, "0".repeat(64)));
  assert.match(coveragePdfBody(report, coverageFilter()), new RegExp(code(26)));
});
test("escopos alheios são excluídos e ausência financeira não é fabricada como zero", () => {
  const report = project({
    records: [
      { ...record(1, "fnas"), amendment: "202699990001", operationKind: "fund_programming" },
      { ...record(1, "fnas"), year: 2025, operationKind: "fund_programming" },
    ],
    sources: [source("fnas", "partial")],
  });
  assert.equal(report.items.length, 0);
  assert.equal(report.general.length, 1);
});

test("vínculos não confirmados e falhas de consulta mantêm a emenda exata e os erros públicos são sanitizados", () => {
  const { safeCoverageMessage } = require("../lib/amendment-coverage");
  const report = project({
    sources: [
      source("investsus-fns", "partial", {
        failedTargets: [
          { code: code(5), reason: "not_linked" },
          { code: code(6), reason: "unavailable" },
        ],
      }),
    ],
  });
  assert.equal(
    report.items.find((item) => item.amendment === code(5)).issues[0].kind,
    "unconfirmed_link",
  );
  assert.equal(
    report.items.find((item) => item.amendment === code(6)).issues[0].kind,
    "query_failed",
  );
  assert.equal(report.items.length, 2);
  for (const message of [
    "HTTP 401 Authorization: private-fixture",
    "password=private-fixture",
    "https://api.example.invalid/?token=private-fixture",
    "aborted due to timeout private-fixture",
  ])
    assert.doesNotMatch(safeCoverageMessage(message), /private-fixture|https:/);
});
