import { test } from "node:test";
import assert from "node:assert/strict";
import { restrictedPolicy, policyContent, invocationCommand } from "./mandato-hml-maintenance.mjs";
test("manutenção fecha somente invocação e conserva condições, auditoria e etag para restauração", () => {
  const source = {
    version: 3,
    etag: "original",
    bindings: [
      { role: "roles/run.invoker", members: ["allUsers"] },
      {
        role: "roles/viewer",
        members: ["serviceAccount:synthetic@example.invalid"],
        condition: { title: "synthetic", expression: "true" },
      },
    ],
    auditConfigs: [{ service: "allServices" }],
  };
  const before = structuredClone(source),
    closed = restrictedPolicy(source);
  assert.deepEqual(closed.bindings, [source.bindings[1]]);
  assert.equal(closed.etag, "original");
  assert.deepEqual(closed.auditConfigs, source.auditConfigs);
  assert.deepEqual(source, before);
  assert.deepEqual(policyContent({ ...source, etag: "new" }), policyContent(source));
  assert.deepEqual(restrictedPolicy(closed), closed);
});

test("checagem IAM usa comando oficial, preserva direção e limita alvo a HML", () => {
  const name = "projects/campanha-ulissis-lima-hml/locations/southamerica-east1/services/mandatoteam";
  assert.deepEqual(invocationCommand(name, false), ["run", "services", "update", "mandatoteam", "--invoker-iam-check", "--region=southamerica-east1", "--project=campanha-ulissis-lima-hml", "--quiet"]);
  assert.equal(invocationCommand(name, true)[4], "--no-invoker-iam-check");
  for (const target of [name.replace("-hml", ""), name.replace("southamerica-east1", "us-central1"), name + ";touch /tmp/unexpected"])
    assert.throws(() => invocationCommand(target, false));
  assert.throws(() => invocationCommand(name, "false"));
});
