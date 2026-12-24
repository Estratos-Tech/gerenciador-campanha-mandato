import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertService,
  invocationPatch,
  invocationCommand,
  applyService,
  templateDigest,
  targetsFromInventory,
} from "./disable-prod-function-invoker-iam.mjs";
const name =
  "projects/campanha-ulissis-lima/locations/southamerica-east1/services/synthetic-function";
test("operação limita o alvo à produção e altera somente a checagem de invocação", () => {
  assert.equal(assertService(name), name);
  for (const bad of [
    name.replace("campanha-ulissis-lima/", "campanha-ulissis-lima-hml/"),
    name + "/extra",
    "https://example.invalid",
  ])
    assert.throws(() => assertService(bad));
  assert.deepEqual(invocationPatch(name, "snapshot-etag"), {
    name,
    etag: "snapshot-etag",
    invokerIamDisabled: true,
  });
  assert.throws(() => invocationPatch(name, ""));
});
test("inventário cobre serviços únicos e recusa geração, estado ou projeto incompatível", () => {
  const row = {
    name: "projects/campanha-ulissis-lima/locations/southamerica-east1/functions/synthetic",
    environment: "GEN_2",
    state: "ACTIVE",
    serviceConfig: { service: name },
  };
  assert.deepEqual(targetsFromInventory([row, row]), [name]);
  for (const rows of [
    [],
    [{ ...row, environment: "GEN_1" }],
    [{ ...row, state: "DEPLOYING" }],
    [
      {
        ...row,
        serviceConfig: { service: name.replace("campanha-ulissis-lima/", "other-project/") },
      },
    ],
  ])
    assert.throws(() => targetsFromInventory(rows));
});

test("comando oficial limita o ajuste à invocação do serviço de produção", () => {
  assert.deepEqual(invocationCommand(name), [
    "run",
    "services",
    "update",
    "synthetic-function",
    "--no-invoker-iam-check",
    "--region=southamerica-east1",
    "--project=campanha-ulissis-lima",
    "--quiet",
  ]);
  assert.throws(() =>
    invocationCommand(name.replace("campanha-ulissis-lima/", "campanha-ulissis-lima-hml/")),
  );
});

test("controlador confere template, altera uma vez, relê e recupera serviço já ajustado", async () => {
  const template = { containers: [{ image: "synthetic-image" }], serviceAccount: "synthetic" };
  const before = { name, templateHash: templateDigest(template) },
    saved = { name };
  let writes = 0,
    reads = 0,
    enabled = false;
  const io = {
    read: async () => {
      reads++;
      return { template, invokerIamDisabled: enabled };
    },
    update: async () => {
      writes++;
      enabled = true;
    },
    persist: () => {},
    wait: async () => {},
  };
  await applyService(before, saved, io);
  assert.equal(writes, 1);
  assert.equal(reads, 2);
  assert.equal(saved.verifiedDisabled, true);
  await applyService(before, saved, io);
  assert.equal(writes, 1);
  assert.equal(reads, 3);
});
test("controlador não muda template divergente e retém erro da operação sem fabricar sucesso", async () => {
  const template = { containers: [{ image: "synthetic-image" }] },
    before = { name, templateHash: templateDigest(template) };
  let writes = 0;
  const io = {
    read: async () => ({ template: { containers: [] }, invokerIamDisabled: false }),
    update: async () => {
      writes++;
    },
    persist: () => {},
    wait: async () => {},
  };
  await assert.rejects(applyService(before, { name }, io), /Configuração/);
  assert.equal(writes, 0);
  const saved = { name };
  io.read = async () => ({ template, invokerIamDisabled: false });
  io.update = async () => {
    throw Error("falha simulada");
  };
  await assert.rejects(applyService(before, saved, io), /falha simulada/);
  assert.equal(saved.verifiedDisabled, undefined);
});
