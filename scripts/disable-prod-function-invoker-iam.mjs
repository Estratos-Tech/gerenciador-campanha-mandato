// Explicit administrative operation: only invocation IAM checks on production Functions.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
export const project = "campanha-ulissis-lima";
const folder = new URL("../.local/prod-function-invoker-iam/", import.meta.url);
const backupFile = new URL("backup.json", folder),
  receiptFile = new URL("execution.json", folder);
const stable = (v) =>
  Array.isArray(v)
    ? v.map(stable)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, stable(v[k])]),
        )
      : v;
const hash = (v) =>
  createHash("sha256")
    .update(JSON.stringify(stable(v)))
    .digest("hex");
export function assertService(name) {
  if (
    typeof name !== "string" ||
    !/^projects\/campanha-ulissis-lima\/locations\/[a-z0-9-]+\/services\/[a-z0-9-]+$/.test(name)
  )
    throw Error("Serviço fora do recorte de produção.");
  return name;
}
export function invocationPatch(name, etag) {
  assertService(name);
  if (typeof etag !== "string" || !etag) throw Error("ETag obrigatório.");
  return { name, etag, invokerIamDisabled: true };
}
export function invocationCommand(name) {
  assertService(name);
  const parts = name.split("/");
  return [
    "run",
    "services",
    "update",
    parts[5],
    "--no-invoker-iam-check",
    "--region=" + parts[3],
    "--project=" + project,
    "--quiet",
  ];
}
export function targetsFromInventory(rows) {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (f) =>
        f.environment !== "GEN_2" ||
        f.state !== "ACTIVE" ||
        typeof f.name !== "string" ||
        !f.name.startsWith(`projects/${project}/locations/`) ||
        !f.serviceConfig?.service,
    )
  )
    throw Error("Inventário de Functions requer revisão.");
  return [...new Set(rows.map((f) => assertService(f.serviceConfig.service)))].sort();
}
export const templateDigest = hash;
export async function applyService(before, saved, io) {
  assertService(before.name);
  if (saved.operationName && !saved.completedAt) await io.wait(saved.operationName);
  let current = await io.read(before.name);
  if (current.reconciling || hash(current.template) !== before.templateHash)
    throw Error("Configuração/revisão do serviço mudou; inspecionar antes de prosseguir.");
  if (current.invokerIamDisabled !== true) {
    saved.requestStartedAt = new Date().toISOString();
    saved.mutationMethod = "gcloud-run-services-update";
    io.persist();
    await io.update(before.name);
    saved.changed = true;
    io.persist();
    current = await io.read(before.name);
  }
  if (
    current.invokerIamDisabled !== true ||
    current.reconciling ||
    hash(current.template) !== before.templateHash
  )
    throw Error("A verificação pós-alteração exige inspeção.");
  saved.completedAt = new Date().toISOString();
  saved.verifiedDisabled = true;
  io.persist();
  return saved;
}
export async function main(args = process.argv.slice(2)) {
  if (args.length !== 1 || !["snapshot", "apply", "verify"].includes(args[0]))
    throw Error("Use snapshot, apply ou verify.");
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error("Não executar com emuladores configurados.");
  let credential,
    credentialUntil = 0;
  const token = () => {
    if (Date.now() >= credentialUntil) {
      try {
        credential = execFileSync("gcloud", ["auth", "print-access-token"], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
        }).trim();
      } catch {
        throw Error("Autenticação administrativa GCP indisponível.");
      }
      credentialUntil = Date.now() + 45 * 60000;
    }
    return credential;
  };
  async function api(url, method = "GET", body) {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw Error(`Cloud Run HTTP ${response.status}.`);
    return response.json();
  }
  const inventory = () => {
    try {
      return JSON.parse(
        execFileSync(
          "gcloud",
          [
            "functions",
            "list",
            "--v2",
            "--project=" + project,
            "--format=json(name,environment,state,serviceConfig.service)",
          ],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        ),
      );
    } catch {
      throw Error("Não foi possível conferir o inventário de produção.");
    }
  };
  const service = (name) =>
    api(
      `https://run.googleapis.com/v2/${assertService(name)}?fields=name,etag,invokerIamDisabled,template,reconciling,terminalCondition`,
    );
  const save = (file, data) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, JSON.stringify(data, null, 2) + "\n", { mode: 0o600 });
  };
  const targets = targetsFromInventory(inventory());
  if (args[0] === "snapshot") {
    if (existsSync(backupFile)) throw Error("Backup já existe; não substituir sem revisão.");
    const services = [];
    for (const name of targets) {
      const row = await service(name);
      if (row.reconciling || row.terminalCondition?.state !== "CONDITION_SUCCEEDED")
        throw Error("Serviço em atualização; aguarde e confira novamente.");
      services.push({
        name,
        invokerIamDisabled: row.invokerIamDisabled === true,
        etag: row.etag,
        templateHash: hash(row.template),
      });
    }
    save(backupFile, {
      version: 1,
      project,
      capturedAt: new Date().toISOString(),
      targetHash: hash(targets),
      services,
    });
    console.log(
      JSON.stringify({
        state: "snapshot",
        total: services.length,
        alreadyDisabled: services.filter((s) => s.invokerIamDisabled).length,
        toChange: services.filter((s) => !s.invokerIamDisabled).length,
      }),
    );
    return;
  }
  const backup = JSON.parse(readFileSync(backupFile));
  if (
    backup.version !== 1 ||
    backup.project !== project ||
    backup.targetHash !== hash(targets) ||
    hash(backup.services.map((s) => assertService(s.name)).sort()) !== hash(targets)
  )
    throw Error("Inventário divergiu do backup; nenhuma alteração iniciada.");
  let receipt = existsSync(receiptFile)
    ? JSON.parse(readFileSync(receiptFile))
    : { version: 1, project, targetHash: backup.targetHash, state: "prepared", services: [] };
  if (receipt.project !== project || receipt.targetHash !== backup.targetHash)
    throw Error("Recibo de outra operação.");
  if (args[0] === "apply") {
    receipt.state = "applying";
    save(receiptFile, receipt);
    try {
      for (const before of backup.services) {
        let saved = receipt.services.find((s) => s.name === before.name);
        if (!saved) {
          saved = { name: before.name, previousValue: before.invokerIamDisabled };
          receipt.services.push(saved);
          save(receiptFile, receipt);
        }
        await applyService(before, saved, {
          read: service,
          persist: () => save(receiptFile, receipt),
          wait: async (name) => {
            let op = await api(`https://run.googleapis.com/v2/${name}`);
            while (!op.done) {
              await new Promise((r) => setTimeout(r, 1000));
              op = await api(`https://run.googleapis.com/v2/${name}`);
            }
            if (op.error) throw Error("Operação Cloud Run falhou; inspecionar recibo.");
          },
          update: async (name) => {
            try {
              execFileSync("gcloud", invocationCommand(name), {
                encoding: "utf8",
                stdio: ["ignore", "pipe", "pipe"],
                timeout: 180000,
              });
            } catch (error) {
              saved.commandExitCode = error.status ?? null;
              const diagnostic = String(error.stderr ?? error.message ?? "Falha")
                .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "<identity>")
                .replace(/Bearer\s+\S+/gi, "Bearer <redacted>");
              save(new URL("last-command-error.json", folder), { name, diagnostic });
              save(receiptFile, receipt);
              throw Error("Falha no comando Cloud Run; inspecionar diagnóstico antes de repetir.");
            }
          },
        });
        if (receipt.services.filter((s) => s.verifiedDisabled).length % 10 === 0)
          console.log(
            JSON.stringify({
              state: "applying",
              verified: receipt.services.filter((s) => s.verifiedDisabled).length,
              total: targets.length,
            }),
          );
      }
      receipt.state = "applied";
      receipt.completedAt = new Date().toISOString();
      save(receiptFile, receipt);
    } catch (error) {
      receipt.state = "requires_inspection";
      save(receiptFile, receipt);
      throw error;
    }
  }
  // Fresh inventory and resource reads verify every current Function, with no call to business endpoints.
  const freshTargets = targetsFromInventory(inventory());
  if (hash(freshTargets) !== backup.targetHash) throw Error("Inventário mudou durante a operação.");
  const checks = [];
  for (const before of backup.services) {
    const current = await service(before.name);
    checks.push({
      name: before.name,
      invokerIamDisabled: current.invokerIamDisabled === true,
      templateUnchanged: hash(current.template) === before.templateHash,
      reconciling: current.reconciling === true,
    });
  }
  const success = checks.every(
    (s) => s.invokerIamDisabled && s.templateUnchanged && !s.reconciling,
  );
  save(new URL("verification.json", folder), {
    project,
    checkedAt: new Date().toISOString(),
    success,
    total: checks.length,
    checks,
  });
  if (!success) throw Error("Nem todos os serviços passaram na verificação; consultar relatório.");
  console.log(
    JSON.stringify({
      state: "verified",
      total: checks.length,
      changed: receipt.services.filter((s) => s.changed).length,
      alreadyDisabled: backup.services.filter((s) => s.invokerIamDisabled).length,
      templatesUnchanged: true,
    }),
  );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
