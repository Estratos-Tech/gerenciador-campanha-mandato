const { test } = require("node:test");
const assert = require("node:assert/strict");
const { zipSync, strToU8 } = require("fflate");
const {
  createHistoricalVoteAccumulator,
  readHistoricalVoteOrigins,
  createHistoricalValidVoteAccumulator,
} = require("../lib/mandato-my-result-territory");
const { projectMyResultInstagram } = require("../lib/instagram-analytics");
const binding = { year: 2022, office: 6, uf: "sp", number: "1234", sequence: "1234567" };
const base = {
  ANO_ELEICAO: "2022",
  NR_TURNO: "1",
  SG_UF: "SP",
  CD_CARGO: "6",
  NM_TIPO_ELEICAO: "Eleição Ordinária",
  CD_ELEICAO: "1",
  CD_MUNICIPIO: "337",
  NM_MUNICIPIO: "Município sintético",
  NR_ZONA: "18",
  SQ_CANDIDATO: binding.sequence,
  NR_CANDIDATO: "1234",
  QT_VOTOS_NOMINAIS_VALIDOS: "10",
};
test("percentual histórico soma o denominador oficial do mesmo cargo e turno", () => {
  const a = createHistoricalValidVoteAccumulator(binding, 1);
  const row = { ...base, QT_TOTAL_VOTOS_VALIDOS: "100", CD_ELEICAO: "546" };
  a.accept(row);
  a.accept({ ...row, NR_ZONA: "19", QT_TOTAL_VOTOS_VALIDOS: "200" });
  a.accept({ ...row, CD_CARGO: "3", QT_TOTAL_VOTOS_VALIDOS: "999" });
  a.accept({ ...row, NR_TURNO: "2", QT_TOTAL_VOTOS_VALIDOS: "999" });
  assert.equal(a.result(), 300);
  assert.throws(() => a.accept(row));
  const bad = createHistoricalValidVoteAccumulator(binding, 1);
  assert.throws(() => bad.accept({ ...row, QT_TOTAL_VOTOS_VALIDOS: "" }));
});
test("municípios históricos somam zonas, normalizam códigos e não duplicam registro repetido", () => {
  const accumulator = createHistoricalVoteAccumulator(binding, 1, 25);
  accumulator.accept(base);
  accumulator.accept(base);
  accumulator.accept({ ...base, NR_ZONA: "19", QT_VOTOS_NOMINAIS_VALIDOS: "15" });
  accumulator.accept({
    ...base,
    SQ_CANDIDATO: "9",
    CD_MUNICIPIO: "620",
    NM_MUNICIPIO: "Outro município",
  });
  accumulator.accept({ ...base, ANO_ELEICAO: "2018", QT_VOTOS_NOMINAIS_VALIDOS: "999" });
  const result = accumulator.result();
  assert.equal(result.state, "available");
  assert.equal(result.confirmedVotes, 25);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[1].votes, 0);
  assert.throws(() => accumulator.accept({ ...base, QT_VOTOS_NOMINAIS_VALIDOS: "11" }));
});
test("falta de candidatura não vira zero e divergência mantém cobertura parcial", () => {
  const empty = createHistoricalVoteAccumulator(binding, 1, 1);
  empty.accept({ ...base, SQ_CANDIDATO: "9" });
  assert.throws(() => empty.result());
  const partial = createHistoricalVoteAccumulator(binding, 1, 999);
  partial.accept(base);
  assert.equal(partial.result().state, "partial");
  assert.throws(() => partial.accept({ ...base, NR_ZONA: "2", QT_VOTOS_NOMINAIS_VALIDOS: "" }));
});
test("scanner ZIP lê somente a UF e preserva hash da fonte sem armazenar o CSV inteiro", async () => {
  const row = { ...base, NM_TIPO_ELEICAO: "Eleicao Ordinaria" };
  const csv = [Object.keys(row).join(";"), Object.values(row).join(";")].join("\n");
  const zip = zipSync({ "votacao_candidato_munzona_2022_SP.csv": strToU8(csv) });
  const request = async (_url, init) => {
    const [, start, end] = /^bytes=(\d*)-(\d*)$/.exec(init.headers.Range);
    return new Response(
      start
        ? zip.slice(Number(start), Number(end) + 1)
        : zip.slice(Math.max(0, zip.length - Number(end))),
      { status: 206 },
    );
  };
  const result = await readHistoricalVoteOrigins(binding, 1, 10, request);
  assert.equal(result.state, "available");
  assert.equal(result.confirmedVotes, 10);
  assert.match(result.contentHash, /^[a-f0-9]{64}$/);
  await assert.rejects(readHistoricalVoteOrigins({ ...binding, uf: "df" }, 1, 10, request));
});
test("projeção social contém os seis indicadores e exclui links inseguros e campos privados", () => {
  const result = projectMyResultInstagram({
    period: { start: "2026-10-01", end: "2026-10-31" },
    account: {
      username: "synthetic",
      followers: 100,
      followersGained: -2,
      accessToken: "test-only",
    },
    totals: { posts: 2, reels: 1, likes: 10, comments: 3 },
    byType: [{ type: "Reel", count: 1, totalInteractions: 13 }],
    topContent: [
      {
        id: "1",
        type: "Reel",
        caption: "Prévia sintética",
        permalink: "javascript:alert(1)",
        likes: 10,
        comments: 3,
      },
    ],
    notes: { interactions: "Período sintético", followers: "" },
  });
  assert.equal(result.followersGained, -2);
  assert.equal(result.posts, 2);
  assert.equal(result.reels, 1);
  assert.equal(result.topContent[0].permalink, null);
  assert.equal(JSON.stringify(result).includes("test-only"), false);
  assert.throws(() => projectMyResultInstagram({ account: { followers: NaN }, totals: {} }));
});
