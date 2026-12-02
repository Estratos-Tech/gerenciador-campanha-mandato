const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zipSync, strToU8 } = require('fflate');
const { createResearchSources } = require('../lib/official-source-runtime');

test('registro da pesquisa conecta DOU ao cliente automático sem credencial no payload', async () => {
  let credentialsRead = 0, logins = 0;
  const xml = `<xml><article id="100" pubName="DO1" pubDate="23/11/2026" editionNumber="219" numberPage="149" pdfPage="https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?pagina=149" artCategory="Ministério da Saúde/Gabinete do Ministro" artType="Portaria"><body><Identifica>PORTARIA GM/MS Nº 12.256, DE 19 DE NOVEMBRO DE 2026</Identifica><Ementa>Institui diretrizes do SUS.</Ementa><Texto>Art. 1º Institui diretrizes de saúde mental no SUS.</Texto></body></article></xml>`;
  const bytes = zipSync({ 'ato.xml': strToU8(xml) });
  const runtime = createResearchSources({ getInlabsCredentials: async () => { credentialsRead++; return { email: 'operator@example.test', password: 'synthetic-only' }; }, fetcher: async input => {
    const url = new URL(input);
    if (url.pathname === '/logar.php') { logins++; return new Response('', { status: 302, headers: { 'set-cookie': 'inlabs_session_cookie=synthetic-session; Path=/; Secure', location: '/index.php?p=' } }); }
    assert.equal(url.hostname, 'inlabs.in.gov.br');
    if (!url.searchParams.has('dl')) {
      const date = url.searchParams.get('p');
      assert.equal(date, '2026-11-23');
      return new Response(`<table id="main-table" class="table table-bordered table-hover table-sm bg-white"><thead><tr><th>Nome</th><th>Tamanho</th><th>Modificado</th></tr></thead><tbody><tr><td><a href="/?p=${date}&amp;dl=${date}-DO1.zip">ZIP</a></td><td>1</td><td>data</td></tr><tr><td><a href="/?p=${date}&amp;dl=${date.replaceAll('-', '_')}_ASSINADO_do1.pdf">PDF</a></td><td>1</td><td>data</td></tr><tr class="info"><td class="border-0"><a href="/?p=">..</a></td><td></td><td></td><td></td></tr></tbody></table>`, { headers: { 'content-type': 'text/html' } });
    }
    return url.searchParams.get('dl')?.endsWith('-DO1.zip') ? new Response(bytes, { headers: { 'content-type': 'application/zip' } }) : new Response('', { status: 404 });
  } });
  assert.equal(runtime.sources.length, 34); assert.equal(credentialsRead, 0);
  const result = await runtime.sources.find(source => source.id === 'dou').collect({ now: '2026-11-24T16:00:00Z', queryThroughDay: '2026-11-23', state: { baselineAt: '2026-11-23T03:00:00Z' } });
  assert.equal(logins, 1); assert.equal(credentialsRead, 1);
  assert.ok(result.events.some(event => /saúde mental/.test(event.body)));
  assert.doesNotMatch(JSON.stringify(result), /operator@example|synthetic-only|synthetic-session/);
  runtime.clearInlabsSession();
});

test('piloto SP no runtime interativo usa o transporte de leitura e não exige credencial do INLABS', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw Error('Rede externa proibida nesta fixture.'); };
  let publicReads = 0, credentialsRead = 0;
  try {
    const runtime = createResearchSources({ getInlabsCredentials: async () => { credentialsRead++; throw Error('Credencial não deve ser pedida por SP.'); }, fetcher: async input => {
      assert.equal(new URL(input).hostname, 'do-api-web-search.doe.sp.gov.br');
      publicReads++; return new Response('{}', { status: 503, headers: { 'content-type': 'application/json' } });
    } });
    const result = await runtime.sources.find(source => source.id === 'executivo-sp').collect({ now: '2026-11-26T16:00:00Z', queryFromDay: '2026-11-25', queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-24T23:59:59Z' } });
    assert.ok(publicReads > 0); assert.equal(credentialsRead, 0); assert.notEqual(result.status, 'ok');
  } finally { globalThis.fetch = originalFetch; }
});

test('SP interativo pesquisa o texto oficial acima de dois milhões de caracteres sem truncar ou duplicar Base64', async () => {
  const journalId = 'ca96256b-6ca1-407f-866e-567ef9430123';
  const item = { id: '00000000-0000-4000-8000-000000000111', date: '2026-11-23', title: 'Ato sintético longo', slug: 'executivo/saude/synthetic-long', hierarchy: 'Executivo > Atos Normativos > Secretaria da Saúde' };
  const body = 'x'.repeat(2_000_000) + ' SUS';
  const runtime = createResearchSources({ fetcher: async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const items = url.searchParams.get('JournalId') === journalId && url.searchParams.get('FromDate') !== '2026-11-26' ? [item] : [];
      return new Response(JSON.stringify({ items, currentPage: 1, totalItems: items.length, totalPages: items.length, pageSize: 100, hasNextPage: false }), { headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ...item, journalId, journal: 'Executivo', section: 'Coordenadoria de Saúde', firstLevelSectionName: 'Atos Normativos', secondLevelSectionName: 'Secretaria da Saúde', content: `<p>${body}</p>`, attachments: [], editionPages: [] }), { headers: { 'content-type': 'application/json' } });
  } });
  const result = await runtime.sources.find(source => source.id === 'executivo-sp').collect({ now: '2026-11-26T16:00:00Z', queryFromDay: '2026-11-23', queryThroughDay: '2026-11-26', state: { baselineAt: '2026-11-22T23:59:59-03:00' } });
  assert.equal(result.events.length, 1);
  const { createHash } = require('node:crypto');
  assert.equal(createHash('sha256').update(result.events[0].body).digest('hex'), createHash('sha256').update(body).digest('hex'));
  assert.equal(result.events[0].evidence.rawContentBase64, undefined);
});
