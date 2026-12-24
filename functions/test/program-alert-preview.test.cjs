const { test } = require("node:test"),
  assert = require("node:assert/strict");
const {
  repairProgramText,
} = require("../lib/amendment-card/program-source-text");
const {
  alertPreviewPage,
  compareAlertEvents,
} = require("../lib/amendment-card/alert-preview");
const {
  amendmentAlertReason,
  isAmendmentChangeAlert,
} = require("../lib/amendment-alert-change");
test("programas recuperam o exemplo, UTF-8 duplamente corrompido e preservam perguntas legítimas", () => {
  const text =
    "Emendas Parlamentares ? 210V ? CV ? Estrutura��o Produtiva, Promo��o e Fortalecimento da Agricultura Familiar e da Agroecologia.";
  const expected =
    "Emendas Parlamentares · 210V · CV · Estruturação Produtiva, Promoção e Fortalecimento da Agricultura Familiar e da Agroecologia.";
  assert.equal(repairProgramText(text), expected);
  assert.equal(repairProgramText(repairProgramText(text)), expected);
  assert.equal(
    repairProgramText("PromoÃ§Ã£o e AÃ§Ãµes; Ângela"),
    "Promoção e Ações; Ângela",
  );
  assert.equal(repairProgramText("PromoÃƒÂ§ÃƒÂ£o"), "Promoção");
  assert.equal(
    repairProgramText("Quem pode participar? O recurso será aplicado?"),
    "Quem pode participar? O recurso será aplicado?",
  );
  assert.equal(
    repairProgramText("Trecho irrecuperável z�q"),
    "Trecho irrecuperável z�q",
  );
});
test('separadores reconhecidos não alteram perguntas sobre convênios',()=>{
 const text='O que significa CV ? Quem pode celebrar CV ? Saiba mais.';
 assert.equal(repairProgramText(text),text);
});
test("somente finanças e situações qualificam; dados desconhecidos não viram zero", () => {
  const row = {
    id: "doc-1",
    source: "transparencia",
    payment: false,
    amount: 100,
    status: "Empenho",
    beneficiary: "A",
  };
  for (const next of [
    { ...row, date: "2026-01-02" },
    { ...row, beneficiary: "B" },
    { ...row, amount: 200 },
  ])
    assert.equal(
      isAmendmentChangeAlert({
        row: next,
        reason: amendmentAlertReason(row, next),
      }),
      false,
    );
  assert.equal(
    isAmendmentChangeAlert({
      row,
      reason: amendmentAlertReason(undefined, row),
    }),
    false,
  );
  for (const field of [
    "committed",
    "settled",
    "paid",
    "remainsPaid",
    "budgetAmount",
    "beneficiaryAmount",
    "documentCommitted",
    "documentPaid",
  ]) {
    const next = { ...row, [field]: 100 },
      reason = amendmentAlertReason(row, next);
    assert.equal(isAmendmentChangeAlert({ row: next, reason }), true);
    assert.equal(reason.changes[0].previous, null);
    assert.match(reason.title, /informad/);
  }
  const payment = { ...row, payment: true, status: "Pagamento" };
  assert.equal(
    isAmendmentChangeAlert({
      row: payment,
      reason: amendmentAlertReason(undefined, payment),
    }),
    true,
  );
});
const event = (origin, i, time) => ({
  origin,
  id: String(i).padStart(4, "0"),
  at: new Date(time).toISOString(),
});
test("prévia combina páginas intercaladas de dez, sem lacunas nem repetição e com busca sob demanda", async () => {
  const full = {
    a: Array.from({ length: 45 }, (_, i) => event("a", i, 100000 - i * 100)),
    b: Array.from({ length: 25 }, (_, i) => event("b", i, 100050 - i * 130)),
  };
  const counts = { a: 20, b: 20 },
    calls = [];
  const load = async (origin) => {
    calls.push(origin);
    counts[origin] += 20;
    return {
      events: full[origin].slice(0, counts[origin]),
      hasNext: counts[origin] < full[origin].length,
    };
  };
  const initial = () =>
    Object.fromEntries(
      Object.keys(full).map((origin) => [
        origin,
        {
          events: full[origin].slice(0, counts[origin]),
          hasNext: counts[origin] < full[origin].length,
        },
      ]),
    );
  const expected = Object.values(full).flat().sort(compareAlertEvents),
    got = [];
  for (let page = 1; page <= 7; page++) {
    const result = await alertPreviewPage(initial(), page, load);
    assert.deepEqual(result.events, expected.slice((page - 1) * 10, page * 10));
    got.push(...result.events);
    if (page === 1) assert.equal(calls.length, 0);
  }
  assert.equal(new Set(got.map((e) => e.origin + e.id)).size, 70);
  assert.ok(calls.length < 6);
});
test("empates e falha isolada preservam cronologia disponível e não repetem cursor", async () => {
  const first = Array.from({ length: 20 }, (_, i) => event("a", 100 - i, 5000));
  const result = await alertPreviewPage(
    {
      a: { events: first, hasNext: true },
      b: { events: [event("b", 200, 5001)], hasNext: false },
    },
    3,
    async () => {
      throw Error("unavailable");
    },
  );
  assert.equal(result.partial, true);
  assert.equal(result.events.length, 1);
  assert.equal(result.hasNext, false);
  const equal = [event("b", 1, 5000), event("a", 1, 5000)].sort(
    compareAlertEvents,
  );
  assert.equal(equal[0].origin, "a");
});
