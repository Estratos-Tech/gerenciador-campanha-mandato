const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGmailBulletinTransport } = require('../lib/mandate-gmail');

const config = {
  enabled: true,
  clientId: 'client-id',
  clientSecret: 'client-secret',
  refreshToken: 'refresh-token',
  senderAddress: 'sender@example.invalid',
  testRecipient: 'test@example.invalid',
};
const PRODUCTION_PROJECT_ID = 'campanha-ulissis-lima';
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status, body = {}) => ({ ok: false, status, json: async () => body });

test('renova a credencial e envia o MIME ao Gmail; só retorna aceito com ID do provedor', async () => {
  const requests = [];
  const transport = createGmailBulletinTransport({ getConfig: async () => config, projectId: PRODUCTION_PROJECT_ID, fetchImpl: async (url, init) => {
    requests.push({ url: String(url), init });
    return requests.length === 1 ? ok({ access_token: 'access-token' }) : ok({ id: 'gmail-message-1' });
  } });
  const result = await transport.send({ to: 'dest@example.invalid', subject: 'Resumo às 07h', text: 'Nova matéria', html: '<p>Nova matéria</p>' });
  assert.deepEqual(result, { status: 'accepted', providerMessageId: 'gmail-message-1' });
  assert.match(requests[0].url, /oauth2\.googleapis\.com\/token$/);
  assert.match(requests[1].url, /gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/send$/);
  assert.match(requests[1].init.headers.Authorization, /^Bearer access-token$/);
  assert.ok(requests.every(request => request.init.signal instanceof AbortSignal));
  const raw = JSON.parse(requests[1].init.body).raw;
  const mime = Buffer.from(raw, 'base64url').toString('utf8');
  assert.match(mime, /To: dest@example\.invalid/);
  assert.ok(mime.includes(`=?UTF-8?B?${Buffer.from('Resumo às 07h').toString('base64')}?=`));
  assert.ok(mime.includes(Buffer.from('Nova matéria').toString('base64')));
});

test('HML falha fechado sem destino de teste e força testRecipient quando configurado', async () => {
  let sends = 0;
  const hml = createGmailBulletinTransport({ getConfig: async () => ({ ...config, testRecipient: undefined }), projectId: 'campanha-ulissis-lima-hml', fetchImpl: async () => { sends++; return ok({}); } });
  assert.deepEqual(await hml.send({ to: 'real@example.invalid', subject: 'Resumo', text: 'x', html: '<p>x</p>' }), { status: 'failed', code: 'test-recipient-required' });
  assert.equal(sends, 0);
  const requests = [];
  const routed = createGmailBulletinTransport({ getConfig: async () => config, projectId: 'campanha-ulissis-lima-hml', fetchImpl: async (url, init) => {
    requests.push({ url: String(url), init }); return requests.length === 1 ? ok({ access_token: 'access-token' }) : ok({ id: 'hml-message' });
  } });
  assert.equal((await routed.send({ to: 'real@example.invalid', subject: 'Resumo', text: 'x', html: '<p>x</p>' })).status, 'accepted');
  const mime = Buffer.from(JSON.parse(requests[1].init.body).raw, 'base64url').toString('utf8');
  assert.match(mime, /To: test@example\.invalid/);
  assert.doesNotMatch(mime, /To: real@example\.invalid/);
});

test('projeto ausente ou desconhecido falha fechado antes de acessar Gmail', async () => {
  let calls = 0;
  for (const projectId of ['', 'unknown-project']) {
    const transport = createGmailBulletinTransport({ getConfig: async () => config, projectId, fetchImpl: async () => { calls++; return ok({}); } });
    assert.deepEqual(await transport.send({ to: 'dest@example.invalid', subject: 'Resumo', text: 'x', html: '<p>x</p>' }),
      { status: 'failed', code: 'mail-project-unsupported' });
  }
  assert.equal(calls, 0);
});

test('classifica throttling, falha antes do envio e resultado incerto sem reenvio', async () => {
  const throttled = createGmailBulletinTransport({ getConfig: async () => config, projectId: PRODUCTION_PROJECT_ID, fetchImpl: async () => fail(429) });
  assert.deepEqual(await throttled.send({ to: 'dest@example.invalid', subject: 'Resumo', text: 'x', html: '<p>x</p>' }), { status: 'retryable', code: 'gmail-token-throttled' });

  let count = 0;
  const uncertain = createGmailBulletinTransport({ getConfig: async () => config, projectId: PRODUCTION_PROJECT_ID, fetchImpl: async () => {
    count++;
    if (count === 1) return ok({ access_token: 'access-token' });
    throw new Error('network ended after send request');
  } });
  assert.deepEqual(await uncertain.send({ to: 'dest@example.invalid', subject: 'Resumo', text: 'x', html: '<p>x</p>' }), { status: 'uncertain', code: 'gmail-send-response-unknown' });
  assert.equal(count, 2);
});
