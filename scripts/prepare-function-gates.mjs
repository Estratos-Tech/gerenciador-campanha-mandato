import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const PROJECT = 'campanha-ulissis-lima-hml';
const REGION = 'southamerica-east1';
export const deploymentGates = Object.freeze([
  'MANDATO_PLATFORM_IAM_ENABLED',
  'MANDATO_PLATFORM_ENABLED',
  'MANDATO_INTEGRATIONS_ENABLED',
  'MANDATO_SELF_ENABLED',
  'MANDATO_TEAM_V2_ENABLED',
  'MANDATO_LEGISLATIVE_ENABLED',
  'MANDATO_POLITICAL_ENABLED',
  'MANDATO_EVENTS_ENABLED',
  'MANDATO_BRIEFS_ENABLED',
]);

export function deployedGateEnv(functions, project = PROJECT) {
  if (project !== PROJECT || !Array.isArray(functions) || !functions.length) {
    throw new Error('A leitura dos gates exige Functions existentes do projeto HML fixado.');
  }
  const active = functions.filter(fn => fn?.project === project && fn.region === REGION && fn.state === 'ACTIVE');
  if (!active.some(fn => fn.id === 'mandatoPlatformBilling')) {
    throw new Error('A Function de referência dos gates não está ativa em HML.');
  }
  return `${deploymentGates.map(gate => {
    const values = new Set(active.map(fn => fn.environmentVariables?.[gate]));
    if (values.size !== 1 || !['true', 'false'].includes([...values][0])) {
      throw new Error(`Gate ${gate} ausente, inválido ou divergente nas Functions HML.`);
    }
    return `${gate}=${[...values][0]}`;
  }).join('\n')}\n`;
}

export function main(env = process.env) {
  if (env.FIREBASE_PROJECT_ID !== PROJECT) throw new Error('Destino dos gates fora do projeto HML fixado.');
  const cli = fileURLToPath(new URL('../node_modules/firebase-tools/lib/bin/firebase.js', import.meta.url));
  let response;
  try {
    response = execFileSync(process.execPath, [cli, 'functions:list', '--project', PROJECT, '--json'], {
      encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    throw new Error('Não foi possível consultar as Functions implantadas em HML.');
  }
  const { result } = JSON.parse(response);
  writeFileSync(`functions/.env.${PROJECT}`, deployedGateEnv(result), { flag: 'wx', mode: 0o600 });
  console.log(`Preservados ${deploymentGates.length} gates das Functions ativas em HML.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(`Preparação dos gates rejeitada: ${error.message}`); process.exitCode = 1; }
}
