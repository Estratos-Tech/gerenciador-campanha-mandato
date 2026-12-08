import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';
import { createLocalApi, makeRestrictedFetch } from '../scripts/local-preview/real-api.mjs';
const req = createRequire(import.meta.url);
const { createOfficialSourceSearch } = req('../functions/lib/official-source-search');
const { matchExpressions, occurrenceIdFor } = req('../functions/lib/legislative-monitor-core');
const originalFetch = globalThis.fetch;

test('o transporte permite o orçamento de 400 leituras do conector SP sem fabricar falha antes do adaptador', async () => {
  let requests = 0;
  const transport = makeRestrictedFetch(async () => { requests++; return new Response('synthetic'); }, { kind: 'official' });
  for (let i = 0; i < 400; i++) await transport('https://do-api-web-search.doe.sp.gov.br/v2/publications/synthetic');
  assert.equal(requests, 400);
});
const middleware = createLocalApi({ createOfficialSourceSearch, matchExpressions, occurrenceIdFor,
  buildLegislativeSources: () => ({ sources: [{ id: 'camara', collect: async () => ({ status: 'partial', events: [{ sourceEventId: '1', subjectId: 'p1', kind: 'publication', occurredOn: '2026-11-30', title: 'Publicação de teste', body: 'mobilidade urbana', url: 'https://www.camara.leg.br/propostas-legislativas/1' }] }) }] }),
});
function request(data, origin = 'http://127.0.0.1:4175', api = middleware, host = '127.0.0.1:4175', path = '/__preview/research') {
  return new Promise((resolve, reject) => {
    const input = Object.assign(Readable.from([Buffer.from(JSON.stringify(data))]), { method: 'POST', url: path, headers: { host, origin, 'content-type': 'application/json' } });
    const response = { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } };
    Promise.resolve(api(input, response, () => reject(Error('Unexpected route')))).catch(reject);
  });
}
function get(path, api = middleware) {
  return new Promise((resolve, reject) => {
    const input = Object.assign(Readable.from([]), { method: 'GET', url: path, headers: { host: '127.0.0.1:4175' } });
    const response = { statusCode: 200, setHeader() {}, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } };
    Promise.resolve(api(input, response, () => reject(Error('Unexpected route')))).catch(reject);
  });
}

test('a prévia usa configuração técnica protegida sem pedir novo login por expiração da tela', async () => {
  globalThis.fetch = originalFetch;
  const credentials = { status: () => ({ configured: true, expiresAt: null, source: 'protected-local-configuration' }), get: async () => ({ email: 'operator@example.test', password: 'synthetic-only' }), clear: async () => {} };
  const api = createLocalApi({ createOfficialSourceSearch, buildLegislativeSources: () => ({ sources: [] }) }, { credentials });
  const result = await get('/__preview/inlabs-status', api);
  assert.equal(result.body.configured, true); assert.equal(result.body.expiresAt, null);
  assert.doesNotMatch(JSON.stringify(result.body), /operator@example|synthetic-only/);
});
test('o componente real da área do candidato consulta fonte real pelo mesmo contrato, sem Firebase', async () => {
  const result = await request({ action: 'legislativeResearch', researchAction: 'officialSearch', sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['mobilidade urbana'] });
  assert.equal(result.status, 200); assert.equal(result.body.total, 1); assert.equal(result.body.rows[0].matchedTerms[0], 'mobilidade urbana');
});
test('a API local recusa origem externa e ações de escrita no namespace de pesquisa', async () => {
  const external = await request({ researchAction: 'officialSources' }, 'https://attacker.test'); assert.equal(external.status, 403);
  const write = await request({ action: 'legislativeResearch', researchAction: 'saveInterests' }); assert.equal(write.status, 400);
});
test.after(() => { globalThis.fetch = originalFetch; });

test('o site integrado exige autorização e revalida o proprietário depois da consulta', async () => {
  globalThis.fetch = originalFetch;
  let checks = 0, deny = false;
  const api = createLocalApi({ createOfficialSourceSearch, buildLegislativeSources: () => ({ sources: [] }) }, {
    authorizeResearch: async () => { checks++; if (deny) throw Object.assign(Error('Acesso negado.'), { httpStatus: 403 }); return 'tenant-a:user-a'; },
  });
  const catalog = await request({ action: 'legislativeResearch', researchAction: 'officialSources' }, undefined, api);
  assert.equal(catalog.status, 200); assert.equal(checks, 2);
  deny = true;
  assert.equal((await request({ action: 'legislativeResearch', researchAction: 'officialSources' }, undefined, api)).status, 403);
});

test('tramitação oficial usa o mesmo backend local autenticado sem liberar ações de cadastro', async () => {
  globalThis.fetch = originalFetch;
  let checks = 0, calls = 0;
  const api = createLocalApi({ createOfficialSourceSearch, buildLegislativeSources: () => ({ sources: [] }),
    searchLegislativePropositions: async input => { calls++; assert.equal(input.house, 'camara'); return { rows: [], status: 'partial' }; },
    readLegislativeProposition: async () => ({ movements: [] }),
  }, { authorizeResearch: async () => { checks++; return 'tenant-a:user-a'; } });
  const result = await request({ action: 'legislativeResearch', researchAction: 'propositionSearch', house: 'camara', tenantId: 'tenant-a', year: 2026 }, undefined, api);
  assert.equal(result.status, 200); assert.equal(calls, 1); assert.equal(checks, 2);
  const write = await request({ action: 'legislativeResearch', researchAction: 'saveProposition', tenantId: 'tenant-a' }, undefined, api);
  assert.equal(write.status, 400);
});

test('o formulário exclusivo do operador é servido em loopback com resposta sem cache', async () => {
  const input = Object.assign(Readable.from([]), { method: 'GET', url: '/__preview/operator', headers: { host: '127.0.0.1:4175' } });
  const headers = {};
  const result = await new Promise((resolve, reject) => {
    const response = { statusCode: 200, setHeader(key, value) { headers[key] = value; }, end(body) { resolve({ status: this.statusCode, body }); } };
    Promise.resolve(middleware(input, response, () => reject(Error('Unexpected route')))).catch(reject);
  });
  assert.equal(result.status, 200); assert.match(headers['Content-Type'], /text\/html/); assert.equal(headers['Cache-Control'], 'no-store');
  assert.match(result.body, /type="password"/); assert.match(result.body, /form\.reset\(\)/);
});

test('configuração de operador fica somente em RAM, não ecoa credenciais e exige a origem local', async () => {
  const input = { email: 'operator@example.test', password: 'synthetic-only-secret' };
  const configured = await request(input, undefined, middleware, undefined, '/__preview/inlabs-configure');
  assert.equal(configured.status, 200); assert.equal(configured.body.configured, true);
  assert.doesNotMatch(JSON.stringify(configured.body), /operator@example|synthetic-only/);
  const rejected = await request(input, 'https://attacker.test', middleware, undefined, '/__preview/inlabs-configure'); assert.equal(rejected.status, 403);
  const invalid = await request({ email: input.email }, undefined, middleware, undefined, '/__preview/inlabs-configure'); assert.equal(invalid.status, 400); assert.doesNotMatch(JSON.stringify(invalid.body), /operator@example/);
  assert.equal((await get('/__preview/inlabs-status')).body.configured, false);
  const cleared = await request({ clear: true }, undefined, middleware, undefined, '/__preview/inlabs-configure'); assert.equal(cleared.body.configured, false);
});

test('diagnóstico legado não cria mais arquivo de resultados nem job com retenção', async () => {
  const job = await request({ sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['mobilidade urbana'] }, undefined, middleware, undefined, '/__preview/collect');
  assert.equal(job.status, 410);
  assert.equal((await get('/__preview/job?id=synthetic-retired')).status, 410);
});

test('a rota do componente permite descartar uma consulta sem devolver seu conteúdo', async () => {
  const result = await request({ action: 'legislativeResearch', researchAction: 'officialClose', cursor: '66666666-6666-4666-8666-666666666666' });
  assert.equal(result.status, 200); assert.deepEqual(result.body, { closed: true });
});

test('uma instância local em outra porta continua fechada para outra origem', async () => {
  globalThis.fetch = originalFetch;
  const api = createLocalApi({ createOfficialSourceSearch, matchExpressions, occurrenceIdFor, buildLegislativeSources: () => ({ sources: [] }) }, { origin: 'http://127.0.0.1:4176' });
  const data = { action: 'legislativeResearch', researchAction: 'officialSources' };
  assert.equal((await request(data, 'http://127.0.0.1:4176', api, '127.0.0.1:4176')).status, 200);
  assert.equal((await request(data, 'http://127.0.0.1:4175', api, '127.0.0.1:4176')).status, 403);
});

test('recarga de código mantém acesso privado em RAM e usa o backend novo sem devolver credenciais', async () => {
  globalThis.fetch = originalFetch;
  const fake = version => ({ createOfficialSourceSearch, matchExpressions, occurrenceIdFor, createResearchSources: options => ({ sources: [{ id: 'camara', collect: async () => {
    assert.equal((await options.getInlabsCredentials()).password, 'synthetic-only-secret');
    return { status: 'ok', events: [{ sourceEventId: version, subjectId: version, kind: 'publication', occurredOn: '2026-11-30', title: version, body: 'SUS', url: 'https://www.camara.leg.br/propostas-legislativas/1' }] };
  } }], clearInlabsSession() {} }) });
  const api = createLocalApi(fake('old'), { loadBackend: async () => fake('new') });
  const setup = await request({ email: 'operator@example.test', password: 'synthetic-only-secret' }, undefined, api, undefined, '/__preview/inlabs-configure');
  const loaded = await request({}, undefined, api, undefined, '/__preview/reload-backend');
  assert.equal(loaded.status, 200); assert.equal(loaded.body.reloaded, true); assert.equal(loaded.body.configured, true);
  assert.equal(loaded.body.expiresAt, setup.body.expiresAt);
  const result = await request({ action: 'legislativeResearch', researchAction: 'officialSearch', sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['SUS'] }, undefined, api);
  assert.equal(result.body.rows[0].title, 'new'); assert.doesNotMatch(JSON.stringify(result), /synthetic-only-secret|operator@example/);
});

test('diagnóstico local do índice devolve só estrutura e arquivos oficiais, sem HTML ou campos privados', async () => {
  globalThis.fetch = originalFetch;
  const api = createLocalApi({ createOfficialSourceSearch, createResearchSources: options => ({ sources: [], clearInlabsSession() {}, inspectInlabsIndex: async date => {
    assert.equal((await options.getInlabsCredentials()).password, 'synthetic-only-secret');
    return { date, url: 'https://inlabs.in.gov.br/index.php?p=' + date, bytes: Buffer.from('<html><h1>2026-11-25</h1><input value="private-marker"><table><tr><th>Arquivo</th></tr><tr><td><a href="index.php?p=2026-11-25&amp;dl=2026-11-25-DO1.zip">2026-11-25-DO1.zip</a></td></tr></table><a href="/?p=2026-11-25&amp;dl=2026_11_25_ASSINADO_do1.pdf">PDF</a><a href="/?p=2026-11-25&amp;dl=2026_11_25_ASSINADO_do1_extra_A.pdf">PDF extra</a><a href="https://other.example/?token=private-marker">externo</a></html>'), capturedAt: '2026-12-01T20:00:00Z', contentSha256: 'a'.repeat(64) };
  } }) });
  await request({ email: 'operator@example.test', password: 'synthetic-only-secret' }, undefined, api, undefined, '/__preview/inlabs-configure');
  const response = await request({ date: '2026-11-25' }, undefined, api, undefined, '/__preview/inlabs-index');
  assert.equal(response.status, 200); assert.deepEqual(response.body.files, ['2026-11-25-DO1.zip', '2026_11_25_ASSINADO_do1.pdf', '2026_11_25_ASSINADO_do1_extra_A.pdf']); assert.equal(response.body.tableCount, 1);
  assert.doesNotMatch(JSON.stringify(response.body), /private-marker|<html|synthetic-only-secret|operator@example|other.example/);
});

test('recarga cancela a leitura antiga e elimina sua sessão antes de trocar o backend', async () => {
  globalThis.fetch = originalFetch;
  let started, aborted = false;
  const ready = new Promise(resolve => { started = resolve; });
  const old = { createOfficialSourceSearch, createResearchSources: () => ({ sources: [{ id: 'camara', collect: async ({ signal }) => {
    started(); await new Promise(resolve => signal.addEventListener('abort', () => { aborted = true; resolve(); }, { once: true }));
    return { status: 'ok', events: [] };
  } }] }) };
  const next = { createOfficialSourceSearch, createResearchSources: () => ({ sources: [] }) };
  const api = createLocalApi(old, { loadBackend: async () => next });
  const pending = request({ action: 'legislativeResearch', researchAction: 'officialSearch', sourceId: 'camara', start: '2026-11-24', end: '2026-12-01', terms: ['SUS'] }, undefined, api);
  await ready;
  assert.equal((await request({}, undefined, api, undefined, '/__preview/reload-backend')).status, 200);
  assert.equal(aborted, true); assert.equal((await pending).status, 400);
});
