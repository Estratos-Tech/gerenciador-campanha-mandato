import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const namePattern = /^[A-Za-z][A-Za-z0-9_]*$/;

export function firebaseDeployTargets(exports, { functionsOnly = false } = {}) {
  if (!exports || typeof exports !== 'object') throw new Error('Compiled Functions exports are unavailable');
  const names = Object.entries(exports)
    .filter(([, value]) => typeof value === 'function' && value.__endpoint)
    .map(([name]) => name);
  if (!names.length || names.some((name) => !namePattern.test(name))) {
    throw new Error('Compiled Functions must expose valid named endpoints');
  }
  const resources = functionsOnly ? [] : ['firestore:rules', 'firestore:indexes'];
  return [...resources, ...names.map((name) => `functions:${name}`)].join(',');
}

export function main() {
  const require = createRequire(import.meta.url);
  const functions = require('../functions/lib/index.js');
  process.stdout.write(`${firebaseDeployTargets(functions)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
