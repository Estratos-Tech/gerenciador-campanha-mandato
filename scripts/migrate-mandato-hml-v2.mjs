// Administrative HML adapter. No deploy, gate change, Auth mutation or implicit apply.
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const rootRequire = createRequire(new URL("../package.json", import.meta.url));
const functionsRequire = createRequire(new URL("../functions/package.json", import.meta.url));
const project = "campanha-ulissis-lima-hml",
  location = "southamerica-east1";
const sourceFiles = [
  "index",
  "mandato-authorization",
  "mandato-policy-v2",
  "mandato-policy",
  "legacy-staff-access",
  "legacy-platform-bootstrap",
  "legacy-tenant-isolation",
  "integration-credentials",
  "instagram-analytics",
];
export const legacyFunctions = [
  "createStaff",
  "manageAmendments",
  "registerPublic",
  "queueAssistantPaymentAlerts",
  "processSundayMassAuditBatch",
  "syncCompletedContractToFinance",
  "provisionTenantAdmin",
  "bootstrapTenantIsolation",
  "auditMusicEvents",
  "sendMandateAlertEmails",
  "trackGroupClick",
  "createGroup",
  "bootstrapAdmin",
  "reviewFinanceDuplicate",
  "assistantWhatsAppWebhook",
  "reconcileBbPaymentWebhook",
  "queueMandateAlertDeliveries",
  "processMusicAuditBatch",
  "scheduleMandateAlerts",
  "manageMusicEvents",
  "manageBbBankSettings",
  "pollAmendments",
  "createPerson",
  "snapshotInstagramAnalytics",
  "getInvitation",
  "processWeekdayMassAuditBatch",
  "manageMandateAlerts",
  "manageAlertDeliveryTest",
  "manageBbPixSandbox",
  "receiveBbPaymentsWebhook",
  "processAssistantWhatsApp",
  "processMusicAuditBatchV2",
  "processMandateAlertJobs",
  "mandatePublicData",
];
const sha = (v) => createHash("sha256").update(v).digest("hex");
export function compareSource(archive, expected) {
  return Object.entries(expected)
    .filter(([path, hash]) => !archive[path] || sha(archive[path]) !== hash)
    .map(([path]) => path);
}
export function parseArgs(args) {
  const q = { action: "preview" };
  for (const arg of args) {
    if (
      arg === "--preview" ||
      arg === "--apply" ||
      arg === "--rollback" ||
      arg === "--observe-maintenance"
    ) {
      if (q.selected) throw Error("Escolha uma única ação.");
      q.action = arg.slice(2);
      q.selected = true;
    } else if (arg.startsWith("--operation-id=")) {
      if (q.operationId) throw Error("Operação duplicada.");
      q.operationId = arg.slice(15);
    } else if (arg.startsWith("--source-hash=")) {
      if (q.expectedSourceHash) throw Error("Hash duplicado.");
      q.expectedSourceHash = arg.slice(14);
    } else
      throw Error(
        "Argumento não permitido. Use --preview, --apply ou --rollback; --observe-maintenance, --operation-id=UUID e --source-hash=SHA256.",
      );
  }
  if (
    !["preview", "observe-maintenance"].includes(q.action) &&
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      q.operationId ?? "",
    )
  )
    throw Error("UUID de operação obrigatório.");
  if (q.action === "apply" && !/^[a-f0-9]{64}$/.test(q.expectedSourceHash ?? ""))
    throw Error("Hash da prévia obrigatório.");
  if (
    (q.action !== "apply" && q.expectedSourceHash) ||
    (["preview", "observe-maintenance"].includes(q.action) && q.operationId)
  )
    throw Error("Campos incompatíveis com a ação.");
  return q;
}
export async function main(args = process.argv.slice(2)) {
  const q = parseArgs(args);
  if (
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].some((p) => p && p !== project)
  )
    throw Error("Somente HML remoto.");
  const cli = rootRequire("firebase-tools/lib/auth"),
    api = rootRequire("firebase-tools/lib/api");
  const account = cli.getProjectDefaultAccount(process.cwd()) || cli.getGlobalDefaultAccount();
  if (!account?.tokens?.refresh_token || !account.user?.email)
    throw Error("Identidade administrativa Firebase CLI indisponível.");
  cli.setRefreshToken(account.tokens.refresh_token);
  async function request(url) {
    const token = await rootRequire("firebase-tools/lib/apiv2").getAccessToken();
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw Error(
        `Pré-requisito remoto indisponível: HTTP ${response.status} (${new URL(url).hostname}).`,
      );
    return response;
  }
  const json = async (url) => (await request(url)).json();
  const list = async (url, key) => {
    let rows = [],
      pageToken = "";
    do {
      const u = new URL(url);
      if (pageToken) u.searchParams.set("pageToken", pageToken);
      const data = await json(u);
      rows.push(...(data[key] ?? []));
      pageToken = data.nextPageToken ?? "";
    } while (pageToken);
    return rows;
  };
  const deployed = await list(
    `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/${location}/functions?pageSize=1000`,
    "functions",
  );
  const team = deployed.find((f) => f.name.endsWith("/mandatoTeam"));
  const gateDisabled =
    team?.serviceConfig?.environmentVariables?.MANDATO_TEAM_V2_ENABLED === "false";
  if (!gateDisabled) throw Error("HML_GATE_MUST_BE_DISABLED");
  let audit;
  if (q.action !== "rollback") {
    const expected = Object.fromEntries(
      sourceFiles.map((n) => [
        `lib/${n}.js`,
        sha(readFileSync(new URL(`../functions/lib/${n}.js`, import.meta.url))),
      ]),
    );
    const grouped = new Map(),
      mismatches = [];
    for (const name of legacyFunctions) {
      const f = deployed.find((row) => row.name.endsWith("/" + name)),
        s = f?.buildConfig?.source?.storageSource;
      if (!s?.bucket || !s.object || !s.generation) {
        mismatches.push({ function: name, reason: "source_unavailable" });
        continue;
      }
      // Never treat a weak transport checksum as proof that two deployments are identical.
      const key = JSON.stringify([s.bucket, s.object, s.generation]);
      const group = grouped.get(key) ?? { source: s, names: [] };
      group.names.push(name);
      grouped.set(key, group);
    }
    const { unzipSync } = functionsRequire("fflate");
    const hashes = [];
    const pending = [...grouped.values()];
    await Promise.all(
      Array.from({ length: Math.min(4, pending.length) }, async () => {
        while (pending.length) {
          const group = pending.shift();
          const s = group.source,
            url = `https://storage.googleapis.com/download/storage/v1/b/${encodeURIComponent(s.bucket)}/o/${encodeURIComponent(s.object)}?generation=${s.generation}&alt=media`;
          const bytes = new Uint8Array(await (await request(url)).arrayBuffer()),
            archive = unzipSync(bytes);
          hashes.push([group.names.sort(), sha(bytes)]);
          const files = compareSource(archive, expected);
          if (files.length)
            for (const name of group.names)
              mismatches.push({ function: name, reason: "deployed_security_code_differs", files });
        }
      }),
    );
    const release = await json(
      `https://firebaserules.googleapis.com/v1/projects/${project}/releases/cloud.firestore`,
    );
    const rules = await json(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
    const published = rules.source?.files?.find((f) => f.name === "firestore.rules")?.content;
    const rulesMatch =
      typeof published === "string" &&
      sha(published) === sha(readFileSync(new URL("../firestore.rules", import.meta.url)));
    const evidence = {
      functions: mismatches.sort((a, b) => a.function.localeCompare(b.function)),
      rulesMatch,
      sourceGroups: hashes.sort(),
      ruleset: release.rulesetName,
    };
    audit = {
      compatible: !mismatches.length && rulesMatch,
      revision: sha(JSON.stringify(evidence)),
      ...evidence,
    };
  }
  const { Firestore } = functionsRequire("@google-cloud/firestore");
  const db = new Firestore({
    projectId: project,
    preferRest: true,
    credentials: {
      client_id: api.clientId(),
      client_secret: api.clientSecret(),
      refresh_token: account.tokens.refresh_token,
      type: "authorized_user",
    },
  });
  try {
    const { migrateMandatoHmlSingleton: run } = functionsRequire("./lib/mandato-hml-migration");
    const maintenancePath = new URL(
      "../.local/stitch-c02-readiness/maintenance-observation.json",
      import.meta.url,
    );
    const observe = async () => {
      const jobs = await list(
        `https://cloudscheduler.googleapis.com/v1/projects/${project}/locations/${location}/jobs`,
        "jobs",
      );
      const queues = await list(
        `https://cloudtasks.googleapis.com/v2/projects/${project}/locations/${location}/queues`,
        "queues",
      );
      if (
        jobs.some((j) => j.state !== "PAUSED") ||
        queues.some((queue) => queue.state !== "PAUSED")
      )
        throw Error("HML_MAINTENANCE_REQUIRED: agendamentos/filas ainda ativos.");
      const services = [
          ...new Set(deployed.map((f) => f.serviceConfig?.service).filter(Boolean)),
        ].sort(),
        policies = [];
      for (const name of services) {
        const service = await json(
          `https://run.googleapis.com/v2/${name}?fields=name,invokerIamDisabled`,
        );
        if (service.invokerIamDisabled === true)
          throw Error("HML_MAINTENANCE_REQUIRED: verificação IAM de invocação desabilitada.");
        const policy = await json(
          `https://run.googleapis.com/v2/${name}:getIamPolicy?options.requestedPolicyVersion=3`,
        );
        if (policy.bindings?.some((b) => b.role === "roles/run.invoker" && b.members?.length))
          throw Error("HML_MAINTENANCE_REQUIRED: entradas de invocação ainda abertas.");
        policies.push([name, sha(JSON.stringify(policy))]);
      }
      const maxSeconds = Math.max(
        ...deployed.map(
          (f) =>
            Number.parseInt(
              f.serviceConfig?.timeoutSeconds ?? f.serviceConfig?.timeout ?? "540",
              10,
            ) || 540,
        ),
      );
      return {
        fingerprint: sha(
          JSON.stringify([
            jobs.map((j) => [j.name, j.state]).sort(),
            queues.map((queue) => [queue.name, queue.state]).sort(),
            policies,
          ]),
        ),
        maxSeconds,
      };
    };
    if (q.action === "preview" || q.action === "observe-maintenance") {
      const preview = await run(db, { action: "preview" });
      if (q.action === "observe-maintenance") {
        if (!audit.compatible)
          throw Error("HML_DEPLOYMENT_NOT_CONVERGED: manutenção não registrada.");
        const observed = await observe();
        mkdirSync(new URL("../.local/stitch-c02-readiness/", import.meta.url), { recursive: true });
        writeFileSync(
          maintenancePath,
          JSON.stringify({
            version: 1,
            project,
            checkedAt: Date.now(),
            sourceHash: preview.sourceHash,
            deploymentRevision: audit.revision,
            ...observed,
          }),
          { mode: 0o600 },
        );
        console.log(
          JSON.stringify({
            project,
            state: "maintenance_observed",
            waitSeconds: observed.maxSeconds + 60,
            activation: "not_performed",
          }),
        );
        return;
      }
      console.log(
        JSON.stringify(
          {
            project,
            ...preview,
            deployment: audit,
            readyForMaintenance: audit.compatible,
            readyForCutover: false,
            maintenance: "not_started",
          },
          null,
          2,
        ),
      );
      return;
    }
    const options = {
      enabled: true,
      operatorHash: sha(account.user.email),
      convergence: {
        revision: audit?.revision,
        checkedAt: Date.now(),
        gateDisabled,
        drained: false,
      },
    };
    if (q.action === "apply") {
      if (!audit.compatible)
        throw Error(
          "HML_DEPLOYMENT_NOT_CONVERGED: execute --preview para conferir o recorte de implantação necessário. Nenhuma escrita realizada.",
        );
      const current = await observe();
      let recorded;
      try {
        recorded = JSON.parse(readFileSync(maintenancePath));
      } catch {
        throw Error("HML_DRAIN_REQUIRED: executar --observe-maintenance após fechar as entradas.");
      }
      if (
        recorded.version !== 1 ||
        recorded.project !== project ||
        recorded.sourceHash !== q.expectedSourceHash ||
        recorded.deploymentRevision !== audit.revision ||
        recorded.fingerprint !== current.fingerprint ||
        recorded.checkedAt > Date.now() ||
        !Number.isFinite(recorded.checkedAt) ||
        Date.now() - recorded.checkedAt <
          (Math.max(current.maxSeconds, recorded.maxSeconds) + 60) * 1000 ||
        Date.now() - recorded.checkedAt > 86400000
      )
        throw Error(
          "HML_DRAIN_REQUIRED: a observação precisa permanecer válida pelo timeout máximo mais 60 segundos.",
        );
      options.convergence.drained = true;
    }
    const result = await run(
      db,
      {
        action: q.action,
        operationId: q.operationId,
        ...(q.expectedSourceHash ? { expectedSourceHash: q.expectedSourceHash } : {}),
      },
      options,
    );
    console.log(JSON.stringify({ project, ...result }, null, 2));
  } finally {
    await db.terminate();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
