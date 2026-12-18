import assert from "node:assert/strict";
import test from "node:test";
import { officialProgramUrl, programCsv, type TransferProgram } from "../src/lib/backend/programs";

test("links oficiais recusam esquema executável e domínios semelhantes", () => {
  assert.equal(officialProgramUrl("javascript:alert(1)"), null);
  assert.equal(
    officialProgramUrl("https://api-publica.transferegov.gestao.gov.br.evil.invalid/"),
    null,
  );
  assert.equal(officialProgramUrl("http://api-publica.transferegov.gestao.gov.br/"), null);
  assert.ok(
    officialProgramUrl(
      "https://api-publica.transferegov.gestao.gov.br/discricionarias/todos-programas?id_programa=123",
    ),
  );
});
test("CSV neutraliza fórmulas e preserva campos ausentes, aspas e evidência RP", () => {
  const row = {
    code: "5500020260005",
    name: ' =HYPERLINK("exemplo")',
    year: 2026,
    ministry: "@SUM(1)",
    instrument: "Convênio",
    eligibilities: [],
    rps: ["RP2"],
    rpEvidence: "RP inferido; sem vínculo confirmado",
    windowLabel: "Voluntária",
    startDate: "",
    endDate: "",
    status: "unknown",
    daysToDeadline: null,
    sourceUrl: "javascript:alert(1)",
  } as TransferProgram;
  const csv = programCsv([row]);
  assert.match(csv, /' =HYPERLINK\(""exemplo""\)/);
  assert.match(csv, /'@SUM\(1\)/);
  assert.match(csv, /RP inferido; sem vínculo confirmado/);
  assert.doesNotMatch(csv, /javascript:/);
  assert.match(csv, /"Não informada";"";""$/);
});
