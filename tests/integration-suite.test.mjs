import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { integrationPlan, integrationResetUrl } from "../scripts/integration-suite.mjs";
test("a suíte inclui toda integração descoberta e mantém governança em projeto isolado", () => {
  const names = readdirSync("functions/test").filter((n) => /\.(?:test|integration)\.cjs$/.test(n)),
    plan = integrationPlan(names),
    files = Object.values(plan).flat();
  assert.equal(new Set(files).size, files.length);
  for (const name of names.filter((n) => n.endsWith(".integration.cjs")))
    assert.ok(files.includes(`functions/test/${name}`), name);
  assert.ok(plan["demo-campanha-bb"].includes("functions/test/mandato-intake.integration.cjs"));
  assert.ok(
    plan["demo-campanha-bb"].includes("functions/test/mandato-auth-lifecycle.integration.cjs"),
  );
  assert.ok(
    plan["demo-campanha-bb"].includes("functions/test/mandato-event-surveys.integration.cjs"),
  );
  assert.ok(
    plan["demo-mandato-governance"].includes("functions/test/mandato-platform.integration.cjs"),
  );
  assert.throws(() => integrationPlan(names.filter((n) => n !== "mandato-team.integration.cjs")));
  assert.throws(() => integrationPlan([...names, names[0]]));
  assert.throws(() => integrationPlan([...names, "../escape.integration.cjs"]));
});
test("limpeza de fixtures só pode atingir porta loopback e projeto demo conhecidos", () => {
  for (const [project, host] of [
    ["demo-campanha-bb", "127.0.0.1:8180"],
    ["demo-mandato-governance", "127.0.0.1:8288"],
  ]) {
    const env = { GCLOUD_PROJECT: project, FIRESTORE_EMULATOR_HOST: host };
    assert.equal(
      integrationResetUrl(project, env),
      `http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`,
    );
    for (const change of [
      { GCLOUD_PROJECT: "production" },
      { FIRESTORE_EMULATOR_HOST: "firestore.googleapis.com:443" },
      { FIRESTORE_EMULATOR_HOST: "192.168.0.1:8180" },
      { FIRESTORE_EMULATOR_HOST: "127.0.0.1:9999" },
      { FIRESTORE_EMULATOR_HOST: undefined },
    ])
      assert.throws(() => integrationResetUrl(project, { ...env, ...change }));
  }
  for (const project of [
    "production",
    "demo-other",
    "__proto__",
    "constructor",
    "demo-campanha-bb/../../other",
  ])
    assert.throws(() =>
      integrationResetUrl(project, {
        GCLOUD_PROJECT: project,
        FIRESTORE_EMULATOR_HOST: "127.0.0.1:8180",
      }),
    );
});
