import test from "node:test";
import assert from "node:assert/strict";
import { consultAmendment, type Observation } from "../src/lib/amendment-consultation";

const record = (id: string, extra: Partial<Observation> = {}): Observation => ({
  id,
  source: "discricionarias",
  beneficiary: "",
  status: "",
  date: "",
  detail: "",
  amount: null,
  ...extra,
});
const proposal = {
  proposalNumber: "15/2026",
  operationKind: "proposal",
  beneficiary: "Hospital Municipal",
  beneficiaryDocument: "12345678000190",
  amount: 700,
  status: "Em análise",
};

test("concilia o número público, preserva valores, homônimos e identidades sem documento", () => {
  const rows = [
    record("a", proposal),
    record("b", { ...proposal, source: "setorial", status: "Em complementação" }),
    record("c", { source: "outra", proposalNumber: proposal.proposalNumber, objectStage: "instrument" }),
    record("d", { ...proposal, proposalNumber: "20/2026", beneficiaryDocument: "22222222000110" }),
    record("e", { beneficiary: proposal.beneficiary, source: "siop" }),
    record("f", { beneficiary: proposal.beneficiary, source: "outra" }),
  ];
  const initial = structuredClone(rows);
  const view = consultAmendment(rows, true);
  assert.equal(view.parties.length, 4);
  const first = view.parties.find((p) => p.document === proposal.beneficiaryDocument)!;
  assert.equal(first.operations.length, 1);
  assert.equal(first.operations[0].records.length, 3);
  assert.deepEqual(first.stages, ["complement"]);
  assert.deepEqual(
    first.operations[0].records.map((r) => r.amount),
    [700, 700, null],
  );
  assert.deepEqual(rows, initial);
  assert.ok(view.summary.some((f) => f.evidence.includes("siop:e") && f.text.includes("pendente de confirmação")));
});

test("separa OB da emenda, OB da programação e líquido da proposta", () => {
  const documents = ["250110000012026OB002570", "250110000012026OB004222"].map((documentCode, i) =>
    record("doc" + i, {
      source: "transparencia",
      documentCode,
      documentAttribution: "membership_only",
      beneficiaryDocument: proposal.beneficiaryDocument,
      date: ["22/07/2026", "18/11/2026"][i],
    }),
  );
  const data = consultAmendment([
    ...documents,
    { ...documents[0], id: "duplicata" },
    record("fnas", {
      source: "fnas",
      operationKind: "fund_transfer",
      instrumentId: "00123",
      proposalId: "777",
      beneficiaryDocument: proposal.beneficiaryDocument,
      amount: 500,
    }),
    record("fns", {
      ...proposal,
      source: "investsus-fns",
      proposalBankOrders: [{ number: "2026OB000001", date: "2026-09-01", amount: 200 }],
    }),
  ]);
  assert.deepEqual(
    data.orders.map((o) => o.number),
    documents.map((r) => r.documentCode),
  );
  assert.ok(data.orders.every((o) => o.amount === null));
  assert.deepEqual(
    data.parties[0].operations.flatMap((op) => op.orders.map((o) => o.amount)),
    [500, 200],
  );
});

test("não atribui linha sem documento a CNPJ ambíguo nem usa histórico como situação vigente", () => {
  const collision = consultAmendment([
    record("a", proposal),
    record("b", { ...proposal, beneficiaryDocument: "22222222000110" }),
    record("c", { proposalNumber: proposal.proposalNumber, objectStage: "instrument" }),
  ]);
  assert.equal(collision.parties.length, 3);
  assert.deepEqual(
    collision.parties.find((p) => !p.document)?.operations[0].records.map((r) => r.id),
    ["c"],
  );
  assert.ok(
    collision.parties
      .filter((p) => p.document)
      .every((p) => p.operations.every((op) => op.records.every((r) => r.id !== "c"))),
  );
  const view = consultAmendment([
    record("old", { ...proposal, date: "10/11/2026", dateKind: "status_transition", status: "Em complementação" }),
    record("new", { ...proposal, date: "01/12/2026", dateKind: "status_transition", status: "Proposta paga" }),
    record("public-plan-history-1", { ...proposal, status: "Impedida" }),
  ]);
  assert.deepEqual(view.parties[0].stages, ["paid"]);
});

test("referência externa de Parcerias só une proposta FNS com número e CNPJ coincidentes", () => {
  const number = "36000000001202600";
  const view = consultAmendment([
    record("fns", { ...proposal, source: "investsus-fns", proposalNumber: number }),
    record("proposta-99", { ...proposal, source: "parcerias", proposalId: "99", proposalNumber: number }),
    record("parceria-10", {
      source: "parcerias",
      proposalId: "99",
      proposalNumber: number,
      objectStage: "instrument",
    }),
    record("proposta-77", {
      ...proposal,
      source: "parcerias",
      proposalId: "77",
      proposalNumber: number,
      beneficiaryDocument: "22222222000110",
    }),
  ]);
  assert.equal(view.parties.length, 2);
  assert.equal(view.parties[0].operations.length, 1);
  assert.equal(view.parties[0].operations[0].records.length, 3);
  assert.equal(view.parties[1].operations[0].number, "");
});
