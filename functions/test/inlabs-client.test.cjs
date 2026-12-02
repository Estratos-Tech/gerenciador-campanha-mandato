const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createInlabsClient } = require('../lib/inlabs-client');

const ORIGIN = 'https://inlabs.in.gov.br';
const fakeCredentials = { email: 'fixture@example.invalid', password: 'fixture-secret-only' };
const zipBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
const indexBytes = Buffer.from('<!doctype html><html><body><main>fixture index</main></body></html>', 'utf8');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const loginResponse = cookie => new Response('', { status: 200, headers: { 'set-cookie': `inlabs_session_cookie=${cookie}; Path=/; HttpOnly` } });
const zipResponse = (bytes = zipBytes) => new Response(bytes, { status: 200, headers: { 'content-type': 'application/zip' } });
const htmlResponse = (bytes = indexBytes, contentType = 'text/html; charset=UTF-8') => new Response(bytes, { status: 200, headers: { 'content-type': contentType } });
const fakeNow = () => Date.parse('2026-11-25T15:00:00.000Z');

test('usa somente endpoints oficiais, autentica em singleflight e devolve arquivo efêmero com hash', async () => {
  const calls = [];
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url) === `${ORIGIN}/logar.php`) return loginResponse('fixture-cookie');
      return zipResponse();
    },
  });
  const [regular, extra] = await Promise.all([
    client.readArchive({ date: '2026-11-25', section: 'DO1' }),
    client.readArchive({ date: '2026-11-25', section: 'DO1E' }),
  ]);
  assert.equal(calls.filter(call => call.url === `${ORIGIN}/logar.php`).length, 1);
  assert.equal(calls.length, 3);
  assert.equal(new URL(calls[1].url).origin, ORIGIN);
  assert.equal(new URL(calls[1].url).pathname, '/index.php');
  assert.equal(new URL(calls[1].url).searchParams.get('p'), '2026-11-25');
  assert.equal(new URL(calls[1].url).searchParams.get('dl'), '2026-11-25-DO1.zip');
  assert.equal(new URL(calls[2].url).searchParams.get('dl'), '2026-11-25-DO1E.zip');
  assert.deepEqual([...new URLSearchParams(calls[0].init.body).keys()].sort(), ['email', 'password']);
  assert.equal(calls[1].init.headers.Cookie, 'inlabs_session_cookie=fixture-cookie');
  assert.equal(calls[1].init.headers.origem, '736372697074');
  assert.equal(regular.bytes.toString('hex'), zipBytes.toString('hex'));
  assert.equal(regular.url, calls[1].url);
  assert.equal(regular.contentSha256, sha(zipBytes));
  assert.equal(regular.capturedAt, '2026-11-25T15:00:00.000Z');
  assert.equal(extra.section, 'DO1E');
});

test('readIndex consulta somente o índice fixo e devolve HTML/hash em memória', async () => {
  const calls = [];
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url) === `${ORIGIN}/logar.php`) return loginResponse('fixture-index-cookie');
      return htmlResponse();
    },
  });
  const index = await client.readIndex('2026-11-23');
  assert.equal(calls.length, 2);
  assert.equal(calls[1].url, `${ORIGIN}/index.php?p=2026-11-23`);
  assert.equal(calls[1].init.method, 'GET');
  assert.match(calls[1].init.headers.Accept, /text\/html/);
  assert.equal(calls[1].init.headers.Cookie, 'inlabs_session_cookie=fixture-index-cookie');
  assert.equal(index.date, '2026-11-23');
  assert.equal(index.url, calls[1].url);
  assert.equal(index.bytes.toString('hex'), indexBytes.toString('hex'));
  assert.equal(index.contentSha256, sha(indexBytes));
  assert.equal(index.contentType, 'text/html');
  assert.equal(index.capturedAt, '2026-11-25T15:00:00.000Z');
  assert.equal(index.bytes.toString().includes(fakeCredentials.password), false);
});

test('readIndex rejeita data inválida, 404, MIME não HTML e corpo acima do limite', async () => {
  let calls = 0;
  const makeClient = (fetcher, options = {}) => createInlabsClient({
    getCredentials: async () => fakeCredentials,
    fetcher: async (...args) => { calls++; return fetcher(...args); },
    ...options,
  });
  const invalidDateClient = makeClient(async () => htmlResponse());
  await assert.rejects(invalidDateClient.readIndex('2026-02-30'), /data.*inválida/i);
  assert.equal(calls, 0);

  const unavailable = makeClient(async url => String(url).endsWith('/logar.php')
    ? loginResponse('fixture-index-404')
    : new Response('', { status: 404 }));
  await assert.rejects(unavailable.readIndex('2026-11-23'), /indisponível/i);

  const wrongMime = makeClient(async url => String(url).endsWith('/logar.php')
    ? loginResponse('fixture-index-mime')
    : zipResponse());
  await assert.rejects(wrongMime.readIndex('2026-11-23'), /HTML|tipo/i);

  const tooLarge = makeClient(async url => String(url).endsWith('/logar.php')
    ? loginResponse('fixture-index-large')
    : htmlResponse(Buffer.alloc(32, 0x61)), { maxIndexBytes: 16 });
  await assert.rejects(tooLarge.readIndex('2026-11-23'), /limite|tamanho/i);
});

test('readIndex sanitiza timeout e não revela erros do transporte', async () => {
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    fetcher: async url => {
      if (String(url).endsWith('/logar.php')) return loginResponse('fixture-index-timeout');
      const error = new Error(`${fakeCredentials.email} ${fakeCredentials.password}`);
      error.name = 'TimeoutError';
      throw error;
    },
  });
  await assert.rejects(client.readIndex('2026-11-23'), error => {
    const message = String(error);
    return /tempo limite/i.test(message) && !message.includes(fakeCredentials.email) && !message.includes(fakeCredentials.password);
  });
});

test('credencial inválida não entra em loop nem aparece em erro', async () => {
  let calls = 0;
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async () => { calls++; return new Response('login recusado', { status: 200, headers: { 'content-type': 'text/html' } }); },
  });
  let first;
  try { await client.readArchive({ date: '2026-11-25', section: 'DO1' }); } catch (error) { first = String(error); }
  assert.match(first, /autentica/i);
  assert.equal(first.includes(fakeCredentials.email), false);
  assert.equal(first.includes(fakeCredentials.password), false);
  await assert.rejects(client.readArchive({ date: '2026-11-25', section: 'DO1E' }), /aguarde|autentica/i);
  assert.equal(calls, 1);
});

test('sessão expirada por 401 renova uma vez e HTML 200 nunca é tratado como ZIP ou login confirmado', async () => {
  let logins = 0, downloads = 0;
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async url => {
      if (String(url).endsWith('/logar.php')) return loginResponse(`fixture-cookie-${++logins}`);
      downloads++;
      if (downloads === 1) return new Response('auth', { status: 401 });
      return zipResponse();
    },
  });
  await client.readArchive({ date: '2026-11-25', section: 'DO1' });
  assert.equal(logins, 2);
  assert.equal(downloads, 2);

  let htmlLogins = 0, htmlDownloads = 0;
  const htmlExpiryClient = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async url => {
      if (String(url).endsWith('/logar.php')) return loginResponse(`fixture-html-expiry-${++htmlLogins}`);
      htmlDownloads++;
      return htmlDownloads === 1
        ? new Response('<html>login required</html>', { status: 200, headers: { 'content-type': 'text/html' } })
        : zipResponse();
    },
  });
  await assert.rejects(htmlExpiryClient.readArchive({ date: '2026-11-25', section: 'DO1' }), /ZIP|tipo/i);
  assert.equal(htmlLogins, 1);
  assert.equal(htmlDownloads, 1);

  const htmlClient = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async url => String(url).endsWith('/logar.php')
      ? loginResponse('fixture-html-cookie')
      : new Response('<html>not a ZIP</html>', { status: 200, headers: { 'content-type': 'text/html' } }),
  });
  await assert.rejects(htmlClient.readArchive({ date: '2026-11-25', section: 'DO1' }), /ZIP|arquivo/i);
});

test('HTML 200 ambíguo de uma seção não invalida a sessão das seções seguintes', async () => {
  let logins = 0;
  const downloads = [];
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async (url, init) => {
      const target = new URL(String(url));
      if (target.pathname === '/logar.php') return loginResponse(`fixture-ambiguous-${++logins}`);
      const section = target.searchParams.get('dl').includes('DO1E') ? 'DO1E' : 'DO1';
      downloads.push({ section, cookie: init.headers.Cookie });
      if (section === 'DO1E') return new Response('<html><body>Arquivo indisponível</body></html>', {
        status: 200, headers: { 'content-type': 'text/html; charset=UTF-8' },
      });
      return zipResponse();
    },
  });
  await assert.rejects(client.readArchive({ date: '2026-11-25', section: 'DO1E' }), /ZIP|HTML|tipo/i);
  const regular = await client.readArchive({ date: '2026-11-25', section: 'DO1' });
  assert.equal(regular.bytes.toString('hex'), zipBytes.toString('hex'));
  assert.equal(logins, 1);
  assert.deepEqual(downloads.map(call => call.section), ['DO1E', 'DO1']);
  assert.equal(downloads[0].cookie, downloads[1].cookie);
});

test('erros de rede são sanitizados mesmo quando o fetcher inclui texto de credencial', async () => {
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    fetcher: async () => { throw new Error(`${fakeCredentials.email} ${fakeCredentials.password} fixture-cookie`); },
  });
  await assert.rejects(client.readArchive({ date: '2026-11-25', section: 'DO1' }), error => {
    const text = String(error);
    return !text.includes(fakeCredentials.email) && !text.includes(fakeCredentials.password) && !text.includes('fixture-cookie');
  });
});

test('clearSession invalida cookie RAM ao substituir ou remover credenciais', async () => {
  let logins = 0;
  const client = createInlabsClient({
    getCredentials: async () => fakeCredentials,
    now: fakeNow,
    fetcher: async url => String(url).endsWith('/logar.php') ? loginResponse(`fixture-clear-${++logins}`) : zipResponse(),
  });
  await client.readArchive({ date: '2026-11-25', section: 'DO1' });
  client.clearSession();
  await client.readArchive({ date: '2026-11-25', section: 'DO1E' });
  assert.equal(logins, 2);
});

test('entrada não escolhe host, data inválida, redirecionamento, MIME ou tamanho inválidos são recusados', async () => {
  const calls = [];
  const client = createInlabsClient({ getCredentials: async () => fakeCredentials, fetcher: async url => { calls.push(String(url)); return loginResponse('fixture'); } });
  await assert.rejects(client.readArchive({ date: '2026-02-30', section: 'DO1' }));
  await assert.rejects(client.readArchive({ date: '2026-11-25', section: 'DO1', url: 'https://example.invalid/' }));
  assert.equal(calls.length, 2);
  assert.ok(calls.every(url => new URL(url).origin === ORIGIN));

  const redirectClient = createInlabsClient({ getCredentials: async () => fakeCredentials, fetcher: async url => String(url).endsWith('/logar.php') ? loginResponse('fixture') : new Response(null, { status: 302, headers: { location: 'https://example.invalid/collect' } }) });
  await assert.rejects(redirectClient.readArchive({ date: '2026-11-25', section: 'DO1' }), /redirecion/i);

  const mimeClient = createInlabsClient({ getCredentials: async () => fakeCredentials, fetcher: async url => String(url).endsWith('/logar.php') ? loginResponse('fixture') : new Response(zipBytes, { status: 200, headers: { 'content-type': 'application/pdf' } }) });
  await assert.rejects(mimeClient.readArchive({ date: '2026-11-25', section: 'DO1' }), /ZIP|tipo/i);

  const hugeClient = createInlabsClient({ getCredentials: async () => fakeCredentials, maxBytes: 4, fetcher: async url => String(url).endsWith('/logar.php') ? loginResponse('fixture') : zipResponse() });
  await assert.rejects(hugeClient.readArchive({ date: '2026-11-25', section: 'DO1' }), /limite|tamanho/i);
});
