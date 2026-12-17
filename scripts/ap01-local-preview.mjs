import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("..", import.meta.url));
const frontend = join(root, "frontend");
const ap03 = process.argv.includes("--ap03");
const project = ap03 ? "demo-mandato-ap03" : "demo-mandato-ap01";
const host = "127.0.0.1";
const ports = ap03 ? { site: 5195, functions: 5089, auth: 9189, firestore: 8289, hub: 4489, logging: 4589 }
  : { site: 5191, functions: 5087, auth: 9187, firestore: 8287, hub: 4487, logging: 4587 };
const children = new Set();
const runtime = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(NEXT_PUBLIC_|GOOGLE_|GCLOUD_|GCP_|FIREBASE_|FUNCTIONS_|MANDATO_|INTEGRATION_|APP_URL$|NODE_OPTIONS$)/i.test(name)));
const endpoints = {
  GCLOUD_PROJECT: project,
  FIREBASE_AUTH_EMULATOR_HOST: `${host}:${ports.auth}`,
  FIRESTORE_EMULATOR_HOST: `${host}:${ports.firestore}`,
};

function start(file, args, cwd, env) {
  const child = spawn(process.execPath, [file, ...args], { cwd, env, stdio: "inherit", windowsHide: true });
  children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}

async function run(file, args, cwd, env) {
  const [code] = await once(start(file, args, cwd, env), "exit");
  if (code !== 0) throw new Error(`O processo ${file} saiu com código ${code}.`);
}

const socketReady = port => new Promise(resolve => {
  const socket = connect({ host, port, timeout: 500 });
  const finish = result => { socket.destroy(); resolve(result); };
  socket.once("connect", () => finish(true));
  socket.once("error", () => finish(false));
  socket.once("timeout", () => finish(false));
});

async function waitForPorts(required, child) {
  const deadline = Date.now() + 90_000;
  while (child.exitCode === null && child.signalCode === null && Date.now() < deadline) {
    if ((await Promise.all(required.map(socketReady))).every(Boolean)) return;
    await delay(400);
  }
  throw new Error("Um serviço do AP01 não iniciou nas portas locais esperadas.");
}

async function prepareFunctionsEnvironment() {
  const file = join(root, "functions/.env.local");
  const flags = ["MANDATO_TEAM_V2_ENABLED", "MANDATO_POLITICAL_ENABLED"];
  if (!existsSync(file)) {
    await writeFile(file, flags.map(flag => `${flag}=true`).join("\n") + "\n", { flag: "wx" });
  }
  const local = await readFile(file, "utf8");
  const configured = local.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (configured.some(line => !/^MANDATO_[A-Z0-9_]+_ENABLED=(true|false)$/.test(line)) ||
      !flags.every(flag => configured.includes(`${flag}=true`))) {
    throw new Error("Ative MANDATO_TEAM_V2_ENABLED e MANDATO_POLITICAL_ENABLED em functions/.env.local deste checkout fictício.");
  }
  const override = join(root, "functions/.secret.local");
  if (!existsSync(override)) {
    await writeFile(override, `MANDATO_GOVERNANCE_CURSOR_KEY=${randomBytes(32).toString("base64url")}\n`,
      { flag: "wx", mode: 0o600 });
  }
}

function stop() {
  for (const child of children) child.kill();
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);

try {
  const occupied = (await Promise.all(Object.values(ports).map(async port => (await socketReady(port)) ? port : null))).filter(Boolean);
  if (occupied.length) throw new Error(`Portas locais ocupadas: ${occupied.join(", ")}.`);
  const tsc = join(root, "functions/node_modules/typescript/bin/tsc");
  if (!existsSync(tsc)) throw new Error("Instale as dependências das Functions antes de iniciar o AP01.");
  await prepareFunctionsEnvironment();
  await run(tsc, ["--project", "functions/tsconfig.json"], root, runtime);
  const emulator = start(join(root, "node_modules/firebase-tools/lib/bin/firebase.js"),
    ["emulators:start", "--project", project, "--config", ap03 ? "firebase.ap03.local.json" : "firebase.ap01.local.json", "--only", "auth,firestore,functions"],
    root, {
      ...runtime, ...endpoints, CI: "true", FUNCTIONS_DISCOVERY_TIMEOUT: "60",
    });
  await waitForPorts([ports.auth, ports.firestore, ports.functions], emulator);
  await run("functions/test/helpers/ap01-demo-seed.cjs", [], root, { ...runtime, ...endpoints });
  const site = start(join(frontend, "node_modules/next/dist/bin/next"),
    ["dev", "-p", String(ports.site), "-H", host], frontend, {
      ...runtime,
      NEXT_DIST_DIR: ".next-ap01",
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_USE_EMULATORS: "true",
      NEXT_PUBLIC_FIREBASE_API_KEY: "demo-ap01",
      NEXT_PUBLIC_FIREBASE_APP_ID: "1:123456:web:ap01",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: project,
      NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: `${project}.firebaseapp.com`,
      NEXT_PUBLIC_FIREBASE_FUNCTIONS_REGION: "southamerica-east1",
      NEXT_PUBLIC_AUTH_EMULATOR_URL: `http://${host}:${ports.auth}`,
      NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST: `${host}:${ports.firestore}`,
      NEXT_PUBLIC_FUNCTIONS_EMULATOR_HOST: host,
      NEXT_PUBLIC_FUNCTIONS_EMULATOR_PORT: String(ports.functions),
    });
  await waitForPorts([ports.site], site);
  console.log(`Prévia local: http://${host}:${ports.site}${ap03 ? "/liderancas/ap03-lideranca" : "/diretorio-liderancas"}`);
  console.log("Acessos fictícios gerados em .local/ap01-acessos-ficticios.json.");
  await Promise.race([once(emulator, "exit"), once(site, "exit")]);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  stop();
}
