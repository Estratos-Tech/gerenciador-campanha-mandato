import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const classic = [
  "alert-delivery.test.cjs",
  "alert-delivery-test.test.cjs",
  "bb-pix-handler.test.cjs",
  "tenant-rules.test.cjs",
  "whatsapp-assistant-handler.test.cjs",
  "legislative-research-handler.test.cjs",
  "amendments-auth-handler.test.cjs",
  "amendments-tracking-handler.test.cjs",
  "amendments-fnas-firestore.test.cjs",
  "amendments-house-quota.test.cjs",
];
const governance = new Set([
  "legacy-platform-bootstrap.integration.cjs",
  "legacy-tenant-isolation.integration.cjs",
  "legacy-staff.integration.cjs",
  "mandato-platform.integration.cjs",
  "mandato-activation.integration.cjs",
  "mandato-team.integration.cjs",
  "mandato-integration-health.integration.cjs",
]);
const billingCatalog = "functions/test/mandato-platform-billing.integration.cjs";
const targets = Object.freeze({
  "demo-campanha-bb": {
    host: "127.0.0.1:8180",
    config: "firebase.test.json",
    emulators: "firestore,auth",
  },
  "demo-mandato-governance": { host: "127.0.0.1:8288", config: "firebase.governance.test.json" },
});

export function integrationPlan(names) {
  if (
    !Array.isArray(names) ||
    names.some((n) => typeof n !== "string" || !/^[a-z0-9-]+\.(?:test|integration)\.cjs$/.test(n))
  )
    throw Error("Inventário de testes inválido.");
  const unique = new Set(names);
  if (unique.size !== names.length || [...classic, ...governance].some((n) => !unique.has(n)))
    throw Error("Suíte obrigatória ausente ou duplicada.");
  const added = names.filter((n) => n.endsWith(".integration.cjs")).sort();
  return {
    "demo-campanha-bb": [...classic, ...added.filter((n) => !governance.has(n))].map(
      (n) => `functions/test/${n}`,
    ),
    "demo-mandato-governance": added
      .filter((n) => governance.has(n))
      .map((n) => `functions/test/${n}`),
  };
}

/** This URL can never address a deployed database or an arbitrary emulator/project. */
export function integrationResetUrl(project, env) {
  const target = targets[project];
  if (
    !Object.hasOwn(targets, project) ||
    env.GCLOUD_PROJECT !== project ||
    env.FIRESTORE_EMULATOR_HOST !== target.host
  )
    throw Error("Reset permitido somente no emulador e projeto demo fixados.");
  return `http://${target.host}/emulator/v1/projects/${project}/databases/(default)/documents`;
}
function run(args, env = process.env) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (result.error || result.status !== 0) process.exit(result.status ?? 1);
}
async function main() {
  const names = readdirSync("functions/test").filter((n) => /\.(?:test|integration)\.cjs$/.test(n));
  const plan = integrationPlan(names),
    project = process.argv[3];
  if (process.argv[2] === "--inside") {
    const url = integrationResetUrl(project, process.env),
      files = plan[project];
    const reset = async () => {
      const response = await fetch(url, {
        method: "DELETE",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok)
        throw Error("Falha ao limpar exclusivamente o banco sintético do emulador.");
    };
    const nodeArgs = [
      "--require",
      "./functions/test/helpers/integration-network.cjs",
      "--test",
      "--test-concurrency=2",
    ];
    if (project === "demo-mandato-governance") {
      // Global catalog/migration tests must each start from their own fixture set.
      for (const file of files) {
        await reset();
        run([...nodeArgs, file]);
      }
    } else {
      await reset();
      run([...nodeArgs, ...files.filter((file) => file !== billingCatalog)]);
      // Billing lists the entire catalog. Finance fixtures intentionally seed partial agreements.
      if (files.includes(billingCatalog)) {
        await reset();
        run([...nodeArgs, billingCatalog]);
      }
    }
    return;
  }
  if (process.argv.length !== 2 || process.env.FIRESTORE_EMULATOR_HOST)
    throw Error("Inicie a suíte sem apontar para instância Firestore existente.");
  for (const [id, target] of Object.entries(targets)) {
    const command = `GCLOUD_PROJECT=${id} node --require ./functions/test/helpers/integration-network.cjs scripts/integration-suite.mjs --inside ${id}`;
    run([
      "./node_modules/firebase-tools/lib/bin/firebase.js",
      "emulators:exec",
      "--only",
      target.emulators ?? "firestore",
      "--config",
      target.config,
      "--project",
      id,
      command,
    ]);
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
