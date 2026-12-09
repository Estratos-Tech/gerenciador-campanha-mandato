import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/postcss";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
const executeFile = promisify(execFile);

export async function buildIsolatedMandatoFixture(kind, stage) {
  // Tailwind's native scanner retains process-wide state between different roots.
  const { stdout } = await executeFile(
    process.execPath,
    [fileURLToPath(import.meta.url), "--build", kind, stage],
    { cwd: repositoryRoot, maxBuffer: 1024 * 1024 },
  );
  return JSON.parse(stdout);
}
const definitions = {
  "governance-v2": {entry:"mandato-governance-v2.tsx",title:"Mandato Prime · Estrutura Stitch e perfis C02 v2 · Simulação",routes:["/","/gabinete/equipe","/integracoes","/propostas","/propostas/minutas","/propostas/monitores","/emendas","/emendas/consulta","/emendas/consulta/detalhe","/emendas/acompanhamento","/liderancas","/recepcao","/eventos","/eventos/portaria","/agenda","/relatorios","/coach"]},
  legislative: { entry: "mandato-legislative.tsx", title: "Mandato Prime · Gabinete · Prévia C06–C09", routes: ["/", "/propostas", "/propostas/minutas", "/propostas/monitores", "/liderancas", "/recepcao", "/eventos", "/inscricao", "/relatorios", "/coach", "/emendas", "/emendas/acompanhamento", "/integracoes"] },
  budget: { entry: "mandato-budget.tsx", title: "Mandato Prime · Resumo executivo · Prévia C05", routes: ["/", "/emendas", "/emendas/acompanhamento", "/integracoes"] },
  tracking: { entry: "mandato-tracking.tsx", title: "Mandato Prime · Acompanhamento · Prévia C04", routes: ["/", "/emendas/acompanhamento", "/integracoes"] },
  navigation: {
    entry: "mandato-navigation.tsx", title: "Mandato Prime · Navegação · Fixture",
    routes: ["/", "/mapa-territorial", "/agenda", "/configuracoes", "/integracoes"],
  },
  integrations: {
    entry: "mandato-integrations.tsx",
    title: "Mandato Prime · Integrações · Prévia C03",
    routes: ["/", "/integracoes", "/emendas/acompanhamento"],
  },
  login: {
    entry: "mandato-login.tsx",
    title: "Mandato Prime · Login · Fixture C01",
    routes: ["/", "/login", "/emendas"],
  },
  console: {
    entry: "mandato-console.tsx",
    title: "Mandato Prime · Console Superadmin · Prévia C02",
    routes: ["/", "/administracao-plataforma"],
  },
  "platform-admin": {
    entry: "mandato-platform-admin.tsx",
    title: "Mandato Prime · Administração da plataforma · Fixture C10",
    routes: ["/administracao-plataforma", "/administracao-plataforma/planos", "/administracao-plataforma/faturamento", "/administracao-plataforma/suporte"],
  },
};
const mime = {
  ".js": "application/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".html": "text/html",
};

export async function buildMandatoFixture(
  kind,
  { stage = path.join(repositoryRoot, ".local", `mandato-${kind}`), quiet = true } = {},
) {
  const definition = definitions[kind];
  if (!definition) throw Error(`Unknown fixture: ${kind}`);
  const bundle = path.join(stage, "bundle");
  await mkdir(stage, { recursive: true });
  const entry = path
    .relative(stage, path.join(repositoryRoot, "tests/fixtures", definition.entry))
    .split(path.sep)
    .join("/");
  await writeFile(
    path.join(stage, "index.html"),
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${definition.title}</title></head><body><div id="root"></div><script type="module" src="${entry}"></script></body></html>`,
  );
  const environment = path.join(repositoryRoot, "tests/fixtures/mandato-login-environment.ts");
  const aliases =
    kind === "login"
      ? [
          { find: "@/lib/firebase-mandato-session", replacement: environment },
          { find: "@/lib/firebase", replacement: environment },
          { find: "firebase/firestore", replacement: environment },
        ]
      : [];
  await build({
    configFile: false,
    root: stage,
    publicDir: false,
    logLevel: quiet ? "error" : "info",
    plugins: [react()],
    resolve: { alias: [...aliases, { find: "@", replacement: repositoryRoot }] },
    css: { postcss: { plugins: [tailwindcss()] } },
    build: { outDir: bundle, emptyOutDir: true },
  });
  return { kind, stage, bundle, routes: definition.routes, origin: `https://mandato-${kind}.test` };
}

export async function readFixtureAsset(fixture, pathname) {
  let name;
  try {
    name = fixture.routes.includes(pathname)
      ? "index.html"
      : decodeURIComponent(pathname).replace(/^\//, "");
  } catch {
    return null;
  }
  for (const base of [fixture.bundle, path.join(repositoryRoot, "public")]) {
    const target = path.resolve(base, name);
    if (!target.startsWith(path.resolve(base) + path.sep)) continue;
    try {
      return {
        body: await readFile(target),
        contentType: mime[path.extname(target)] || "application/octet-stream",
      };
    } catch {
      /* Only fixture/public files are served. */
    }
  }
  return null;
}

export function serveMandatoFixture(fixture, port) {
  return createServer(async (req, res) => {
    const asset = await readFixtureAsset(fixture, new URL(req.url, "http://127.0.0.1").pathname);
    if (!asset) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader("Content-Type", asset.contentType);
    res.end(asset.body);
  }).listen(port, "127.0.0.1", () =>
    console.log(
      `Prévia sintética: http://127.0.0.1:${port}${fixture.kind === "console" ? "/administracao-plataforma" : "/"}`,
    ),
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) &&
  process.argv[2] === "--build"
) {
  const fixture = await buildMandatoFixture(process.argv[3], { stage: process.argv[4] });
  process.stdout.write(JSON.stringify(fixture));
}
