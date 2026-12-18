// Scoped maintenance for the explicitly authorized HML C02 cutover; never production.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const project = "campanha-ulissis-lima-hml",
  location = "southamerica-east1";
const folder = new URL("../.local/stitch-c02-readiness/", import.meta.url),
  file = new URL("maintenance-backup.json", folder);
const require = createRequire(new URL("../package.json", import.meta.url));
export function invocationCommand(name, disabled) {
  if (!/^projects\/campanha-ulissis-lima-hml\/locations\/southamerica-east1\/services\/[a-z0-9-]+$/.test(name) || typeof disabled !== "boolean")
    throw Error("Serviço fora do recorte HML.");
  return ["run", "services", "update", name.split("/").at(-1),
    disabled ? "--no-invoker-iam-check" : "--invoker-iam-check",
    "--region=" + location, "--project=" + project, "--quiet"];
}
export function policyContent(policy) {
  return {
    version: policy.version ?? 1,
    bindings: (policy.bindings ?? [])
      .map((b) => ({ ...b, members: [...(b.members ?? [])].sort() }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    auditConfigs: policy.auditConfigs ?? [],
  };
}
export function restrictedPolicy(policy) {
  return {
    ...policy,
    bindings: (policy.bindings ?? []).filter((b) => b.role !== "roles/run.invoker"),
  };
}
const hash = (p) =>
  createHash("sha256")
    .update(JSON.stringify(policyContent(p)))
    .digest("hex");
const same = (a, b) => hash(a) === hash(b);
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || !["snapshot", "pause", "restore", "status"].includes(args[0]))
    throw Error("Use snapshot, pause, restore ou status.");
  if (
    process.env.FIRESTORE_EMULATOR_HOST ||
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||
    [process.env.GCLOUD_PROJECT, process.env.GOOGLE_CLOUD_PROJECT].some((p) => p && p !== project)
  )
    throw Error("Somente HML remoto.");
  const cli = require("firebase-tools/lib/auth"),
    a = cli.getProjectDefaultAccount(process.cwd()) || cli.getGlobalDefaultAccount();
  if (!a?.tokens?.refresh_token) throw Error("Identidade administrativa indisponível.");
  cli.setRefreshToken(a.tokens.refresh_token);
  async function api(url, method = "GET", body) {
    const token = await require("firebase-tools/lib/apiv2").getAccessToken();
    const r = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok) throw Error("API HTTP " + r.status);
    return r.json();
  }
  async function list(url, key) {
    let rows = [],
      pageToken = "";
    do {
      const u = new URL(url);
      if (pageToken) u.searchParams.set("pageToken", pageToken);
      const d = await api(u);
      rows.push(...(d[key] ?? []));
      pageToken = d.nextPageToken ?? "";
    } while (pageToken);
    return rows;
  }
  const policyUrl = (name) =>
    `https://run.googleapis.com/v2/${name}:getIamPolicy?options.requestedPolicyVersion=3`;
  const save = (state) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 });
  };
  if (args[0] === "snapshot") {
    if (existsSync(file))
      throw Error("Snapshot de manutenção já existe; inspecionar antes de substituir.");
    const functions = await list(
      `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/${location}/functions?pageSize=1000`,
      "functions",
    );
    if (
      functions.find((f) => f.name.endsWith("/mandatoTeam"))?.serviceConfig?.environmentVariables
        ?.MANDATO_TEAM_V2_ENABLED !== "false"
    )
      throw Error("Gate C02 precisa permanecer desligado.");
    const jobs = await list(
      `https://cloudscheduler.googleapis.com/v1/projects/${project}/locations/${location}/jobs`,
      "jobs",
    );
    const queues = await list(
      `https://cloudtasks.googleapis.com/v2/projects/${project}/locations/${location}/queues`,
      "queues",
    );
    if (
      jobs.some((j) => !["ENABLED", "PAUSED"].includes(j.state)) ||
      queues.some((q) => !["RUNNING", "PAUSED"].includes(q.state))
    )
      throw Error("Estado de agendamento/fila requer revisão.");
    const services = [];
    for (const name of [
      ...new Set(functions.map((f) => f.serviceConfig?.service).filter(Boolean)),
    ].sort()) {
      if (!name.startsWith(`projects/${project}/locations/${location}/services/`))
        throw Error("Serviço fora do recorte HML.");
      const service = await api(
        `https://run.googleapis.com/v2/${name}?fields=name,invokerIamDisabled`,
      );
      services.push({
        name,
        invokerIamDisabled: service.invokerIamDisabled === true,
        policy: await api(policyUrl(name)),
      });
    }
    save({
      version: 1,
      project,
      id: randomUUID(),
      state: "snapshot",
      capturedAt: new Date().toISOString(),
      jobs: jobs.map((j) => ({ name: j.name, originalState: j.state })),
      queues: queues.map((q) => ({ name: q.name, originalState: q.state })),
      services,
    });
    console.log(
      JSON.stringify({
        state: "snapshot",
        services: services.length,
        jobs: jobs.length,
        queues: queues.length,
      }),
    );
    return;
  }
  const state = JSON.parse(readFileSync(file));
  if (
    state.version !== 1 ||
    state.project !== project ||
    !["snapshot", "pausing", "paused", "restoring", "restored", "requires_inspection"].includes(
      state.state,
    )
  )
    throw Error("Snapshot de manutenção inválido.");
  for (const row of [...state.services, ...state.jobs, ...state.queues])
    if (!row.name.startsWith(`projects/${project}/locations/${location}/`))
      throw Error("Recurso fora do recorte HML.");
  if (args[0] === "status") {
    console.log(
      JSON.stringify({
        state: state.state,
        services: state.services.length,
        jobs: state.jobs.length,
        queues: state.queues.length,
        pausedAt: state.pausedAt,
      }),
    );
    return;
  }
  const restoring = args[0] === "restore";
  if (!restoring && state.state === "restored")
    throw Error("Manutenção já encerrada; requer novo snapshot.");
  state.state = restoring ? "restoring" : "pausing";
  save(state);
  try {
    const toggleSchedules = async () => {
      for (const row of state.jobs) {
        if (row.originalState !== "ENABLED") continue;
        const url = `https://cloudscheduler.googleapis.com/v1/${row.name}`,
          current = await api(url);
        const desired = restoring ? "ENABLED" : "PAUSED";
        if (current.state !== desired)
          await api(url + (restoring ? ":resume" : ":pause"), "POST", {});
        row.paused = !restoring;
        save(state);
      }
      for (const row of state.queues) {
        if (row.originalState !== "RUNNING") continue;
        const url = `https://cloudtasks.googleapis.com/v2/${row.name}`,
          current = await api(url);
        const desired = restoring ? "RUNNING" : "PAUSED";
        if (current.state !== desired)
          await api(url + (restoring ? ":resume" : ":pause"), "POST", {});
        row.paused = !restoring;
        save(state);
      }
    };
    if (!restoring) await toggleSchedules();
    let count = 0;
    for (const row of state.services) {
      const current = await api(policyUrl(row.name)),
        restricted = restrictedPolicy(row.policy),
        desired = restoring ? row.policy : restricted;
      if (!same(current, row.policy) && !same(current, restricted))
        throw Error("Política IAM divergiu; recuperação exige revisão.");
      if (!same(current, desired))
        await api(`https://run.googleapis.com/v2/${row.name}:setIamPolicy`, "POST", {
          policy: { ...desired, etag: current.etag },
        });
      const service = await api(
        `https://run.googleapis.com/v2/${row.name}?fields=name,invokerIamDisabled,etag`,
      );
      const desiredDisabled = restoring ? row.invokerIamDisabled === true : false;
      if ((service.invokerIamDisabled === true) !== desiredDisabled) {
        const before = await api(`https://run.googleapis.com/v2/${row.name}?fields=template,reconciling`);
        if (before.reconciling) throw Error("Serviço em reconciliação; inspecionar antes de prosseguir.");
        try {
          execFileSync("gcloud", invocationCommand(row.name, desiredDisabled), {
            encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 180000,
          });
        } catch {
          throw Error("Comando de invocação falhou; conferir serviço antes de repetir.");
        }
        const after = await api(`https://run.googleapis.com/v2/${row.name}?fields=template,reconciling,invokerIamDisabled`);
        if (after.reconciling || (after.invokerIamDisabled === true) !== desiredDisabled ||
            JSON.stringify(after.template) !== JSON.stringify(before.template))
          throw Error("Verificação da invocação divergiu; recuperação exige revisão.");
      }
      row.restricted = !restoring;
      save(state);
      if (++count % 10 === 0)
        console.log(JSON.stringify({ phase: state.state, servicesChecked: count }));
    }
    if (restoring) await toggleSchedules();
    state.state = restoring ? "restored" : "paused";
    state[restoring ? "restoredAt" : "pausedAt"] = new Date().toISOString();
    save(state);
    console.log(
      JSON.stringify({
        state: state.state,
        services: state.services.length,
        jobs: state.jobs.length,
        queues: state.queues.length,
      }),
    );
  } catch (error) {
    state.state = "requires_inspection";
    state.failedAt = new Date().toISOString();
    save(state);
    throw error;
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
