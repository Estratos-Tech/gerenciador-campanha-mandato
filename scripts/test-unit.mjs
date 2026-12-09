import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const excluded = new Set(['bb-pix-handler.test.cjs','tenant-rules.test.cjs','whatsapp-assistant-handler.test.cjs','legislative-research-handler.test.cjs','official-source-handler.integration.test.cjs','amendments-auth-handler.test.cjs','legislative-monitor-handler.test.cjs','mandate-bulletin-firestore.test.cjs','mandate-alerts-flow.integration.test.cjs','mandate-bulletin-reconciliation.test.cjs']);
excluded.add('chat-runtime.integration.test.cjs');
const files = [...readdirSync('functions/test').filter(n => (n.endsWith('.test.cjs') || n.endsWith('.test.mjs')) && !excluded.has(n)).map(n => `functions/test/${n}`), ...readdirSync('tests').filter(n => n.endsWith('.test.mjs')).map(n => `tests/${n}`)];
const result = spawnSync(process.execPath, ['--require', fileURLToPath(new URL('../tests/fixtures/no-external-fetch.cjs', import.meta.url)), '--test', ...files], {stdio: 'inherit'});
process.exit(result.status ?? 1);
