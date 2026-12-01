#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

const usage = 'Uso: npm run secret:set -- NOME_DO_SEGREDO --env homologacao|producao\n' +
  '  ou: npm run secret:set -- NOME_DO_SEGREDO --project ID_DO_PROJETO';

export function firebaseSecretSetArguments(argv) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) return { help: true };
  const [name, ...options] = argv;
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name || '')) throw new Error(usage);
  if (options.length !== 2 || !['--env', '--project'].includes(options[0]) || !options[1])
    throw new Error(usage);
  const [selector, value] = options;
  let projectId;
  if (selector === '--env') {
    projectId = firebaseEnvironments[value]?.projectId;
    if (!projectId) throw new Error(`Ambiente desconhecido: ${value}. Use --project para outro projeto.`);
  } else {
    if (!/^[a-z][a-z0-9-]{4,29}$/.test(value)) throw new Error('ID de projeto Firebase inválido.');
    projectId = value;
  }
  return { projectId, name, args: ['functions:secrets:set', name, '--project', projectId] };
}

export async function main(argv = process.argv.slice(2)) {
  const command = firebaseSecretSetArguments(argv);
  if (command.help) { console.log(usage); return; }
  if (command.projectId === firebaseEnvironments.homologacao.projectId)
    console.warn('Atenção: integrações deste app em HML leem credenciais do Firestore protegido; este segredo no Secret Manager HML não será usado por elas.');
  const child = spawn('firebase', command.args, { stdio: 'inherit' });
  const code = await new Promise((accept, reject) => {
    child.once('error', reject);
    child.once('exit', (status, signal) => accept(signal ? 1 : status ?? 1));
  });
  if (code !== 0) process.exitCode = code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
