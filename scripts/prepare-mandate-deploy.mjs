import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { firebaseEnvironments } from '../lib/firebase-environments.mjs';

// This prepares files only. Publishing still requires an explicit CLI command,
// account and project. The full deployment entrypoint remains unchanged.
export function prepareMandateDeployment({ root = process.cwd(), projectId } = {}) {
  const target = firebaseEnvironments.homologacao;
  if (projectId !== target.projectId) throw new Error('Selective mandate publication is restricted to homologacao');
  const source = resolve(root, 'functions');
  const entry = resolve(source, 'lib/mandate-entry.js');
  if (!existsSync(entry)) throw new Error('Build Functions before preparing publication');
  const packageJson = JSON.parse(readFileSync(resolve(source, 'package.json'), 'utf8'));
  if (packageJson.engines?.node !== '22') throw new Error('Expected Node.js 22 runtime');
  const sha = createHash('sha256').update(readFileSync(entry)).digest('hex');
  const dir = resolve(root, '.local', `mandate-deploy-${Date.now()}-${sha.slice(0, 8)}`);
  mkdirSync(resolve(root, '.local'), { recursive: true });
  mkdirSync(dir); // Preserve earlier artifacts and receipts.
  const stagedSource = resolve(dir, 'source');
  mkdirSync(stagedSource);
  cpSync(resolve(source, 'lib'), resolve(stagedSource, 'lib'), { recursive: true });
  cpSync(resolve(source, 'package-lock.json'), resolve(stagedSource, 'package-lock.json'));
  writeFileSync(resolve(stagedSource, 'package.json'), JSON.stringify({ ...packageJson, main: 'lib/mandate-entry.js', scripts: {} }, null, 2) + '\n');
  // Local discovery uses installed dependencies; the upload excludes this link.
  if (existsSync(resolve(source, 'node_modules'))) {
    symlinkSync(resolve(source, 'node_modules'), resolve(stagedSource, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  }
  writeFileSync(resolve(stagedSource, `.env.${projectId}`), `APPLICATION_ORIGIN=https://${target.hostingSites[0]}.web.app\n`);
  const configPath = resolve(dir, 'firebase.json');
  writeFileSync(configPath, JSON.stringify({ functions: [{ source: 'source', codebase: 'default', runtime: 'nodejs22', ignore: ['node_modules', '.git', '**/*.log', '.secret.local', 'bb-sandbox-config.json'] }] }, null, 2) + '\n');
  const receipt = { projectId, functionId: 'mandatePublicData', configPath: relative(root, configPath), main: 'lib/mandate-entry.js', entrySha256: sha, source: 'compiled functions/lib; same mandatePublicData handler', copiedCredentials: false, executesDeployment: false };
  writeFileSync(resolve(dir, 'preparation.json'), JSON.stringify(receipt, null, 2) + '\n');
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { console.log(JSON.stringify(prepareMandateDeployment({ projectId: process.env.FIREBASE_PROJECT_ID }), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
