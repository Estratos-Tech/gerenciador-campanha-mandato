import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { parseArgs, compareSource } from "./migrate-mandato-hml-v2.mjs";
test("transporte não admite projeto arbitrário, force, hash ausente ou ações contraditórias", () => {
  assert.equal(parseArgs([]).action, "preview");
  assert.equal(parseArgs(["--observe-maintenance"]).action, "observe-maintenance");
  for (const args of [
    ["--project=producao"],
    ["--force"],
    ["--apply"],
    ["--preview", "--apply"],
    ["--rollback", "--operation-id=" + randomUUID(), "--source-hash=" + "a".repeat(64)],
    ["--preview", "--maintenance-since=2026-12-09"],
  ])
    assert.throws(() => parseArgs(args));
  const id = randomUUID(),
    hash = "a".repeat(64);
  assert.equal(
    parseArgs(["--apply", "--operation-id=" + id, "--source-hash=" + hash]).expectedSourceHash,
    hash,
  );
});
test("convergência rejeita pacote sem barreira e conteúdo diferente, mesmo com arquivo presente", () => {
  const content = Buffer.from("barreira canônica"),
    hash = createHash("sha256").update(content).digest("hex"),
    expected = { "lib/mandato-authorization.js": hash };
  assert.deepEqual(compareSource({}, expected), ["lib/mandato-authorization.js"]);
  assert.deepEqual(
    compareSource({ "lib/mandato-authorization.js": Buffer.from("legado") }, expected),
    ["lib/mandato-authorization.js"],
  );
  assert.deepEqual(compareSource({ "lib/mandato-authorization.js": content }, expected), []);
});
