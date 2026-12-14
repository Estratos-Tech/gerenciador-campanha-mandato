import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const excluded = new Set(['alert-delivery.test.cjs','alert-delivery-test.test.cjs','bb-pix-handler.test.cjs','tenant-rules.test.cjs','whatsapp-assistant-handler.test.cjs','legislative-research-handler.test.cjs','amendments-auth-handler.test.cjs','amendments-tracking-handler.test.cjs','amendments-fnas-firestore.test.cjs','amendments-house-quota.test.cjs']);
const files = [...readdirSync('functions/test').filter(n => n.endsWith('.test.cjs') && !excluded.has(n)).map(n => `functions/test/${n}`), ...readdirSync('tests').filter(n => n.endsWith('.test.mjs')).map(n => `tests/${n}`)];
const result = spawnSync(process.execPath, ['--require', './functions/test/helpers/integration-network.cjs',
  '--test', '--test-concurrency=2', '--test-timeout=300000', ...files], {stdio: 'inherit'});
process.exit(result.status ?? 1);
