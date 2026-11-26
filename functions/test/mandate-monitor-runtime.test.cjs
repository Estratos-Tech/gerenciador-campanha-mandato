const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('monitor e boletim seguem a identidade do projeto selecionado e preservam Callable e segredo dedicado', () => {
  for (const projectId of ['campanha-ulissis-lima-hml', 'campanha-ulissis-lima']) {
    const script = `const m=require('./functions/lib/legislative-monitor');const b=require('./functions/lib/mandate-bulletins');console.log(JSON.stringify({monitor:m.manageLegislativeMonitor.__endpoint,poll:m.pollLegislativeMonitor.__endpoint,bulletin:b.createMandateBulletinSchedule({}).__endpoint}));`;
    const result = spawnSync(process.execPath, ['--require', './tests/fixtures/no-external-fetch.cjs', '-e', script], {
      cwd: path.resolve(__dirname, '../..'), encoding: 'utf8',
      env: { ...process.env, GCLOUD_PROJECT: projectId, GOOGLE_CLOUD_PROJECT: projectId, FIREBASE_CONFIG: JSON.stringify({ projectId }), FUNCTIONS_RUNTIME_SERVICE_ACCOUNT: '' },
    });
    assert.equal(result.status, 0, result.stderr);
    const endpoints = JSON.parse(result.stdout.trim());
    for (const endpoint of Object.values(endpoints)) assert.equal(endpoint.serviceAccountEmail, `firebase-adminsdk-fbsvc@${projectId}.iam.gserviceaccount.com`);
    assert.ok(endpoints.monitor.callableTrigger);
    assert.notDeepEqual(endpoints.monitor.callableTrigger.invoker, ['private']);
    assert.deepEqual(endpoints.bulletin.secretEnvironmentVariables.map(item => item.key), ['MANDATE_BULLETIN_GMAIL_OAUTH']);
    assert.equal(endpoints.bulletin.scheduleTrigger.timeZone, 'America/Sao_Paulo');
    assert.equal(endpoints.bulletin.scheduleTrigger.schedule, '0 7,16 * * *');
    assert.equal(endpoints.poll.scheduleTrigger.schedule, 'every 60 minutes');
  }
});
