import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync} from 'node:fs';
import {dirname, join, delimiter} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = join(homedir(), '.cache/campaign-test-runtime');
const installed = existsSync(runtime) ? readdirSync(runtime).find(name => name.startsWith('jdk-21')) : undefined;
const javaHome = process.env.JAVA_HOME || (installed ? join(runtime, installed, 'Contents/Home') : '');
const env = {...process.env, PATH: [dirname(process.execPath), javaHome && join(javaHome,'bin'), process.env.PATH].filter(Boolean).join(delimiter)};
function run(args) {
  const result = spawnSync(process.execPath,args,{cwd:root,env,stdio:'inherit'});
  if (result.status !== 0) process.exit(result.status || 1);
}
run(['node_modules/typescript/bin/tsc','-p','functions/tsconfig.json']);
const unit = readdirSync(join(root,'functions/test'))
  .filter(name => name.endsWith('.test.cjs') && !['alert-delivery.test.cjs','alert-delivery-test.test.cjs','bb-pix-handler.test.cjs','tenant-rules.test.cjs','whatsapp-assistant-handler.test.cjs','legislative-research-handler.test.cjs','amendments-auth-handler.test.cjs','amendments-tracking-handler.test.cjs','amendments-fnas-firestore.test.cjs'].includes(name))
  .map(name=>`functions/test/${name}`);
run(['--test',...unit,...readdirSync(join(root,'tests')).filter(name=>name.endsWith('.test.mjs')).map(name=>`tests/${name}`)]);
if (spawnSync('java',['-version'],{env,stdio:'ignore'}).status !== 0) {
  console.error('Integração exige Java 21. Configure JAVA_HOME e execute novamente. Nenhum teste deve usar produção.');
  process.exit(1);
}
run(['node_modules/firebase-tools/lib/bin/firebase.js','emulators:exec','--only','firestore',
  '--config','firebase.test.json','--project','demo-campanha-bb',
  'node --test functions/test/alert-delivery.test.cjs functions/test/alert-delivery-test.test.cjs functions/test/bb-pix-handler.test.cjs functions/test/tenant-rules.test.cjs functions/test/whatsapp-assistant-handler.test.cjs functions/test/legislative-research-handler.test.cjs functions/test/amendments-auth-handler.test.cjs functions/test/amendments-tracking-handler.test.cjs functions/test/amendments-fnas-firestore.test.cjs']);
run(['node_modules/vite/bin/vite.js','build','--config','vite.firebase.config.ts']);
