const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { zipSync, strToU8 } = require('fflate');
const { createInlabsSource } = require('../lib/legislative-monitor-inlabs');
const { buildDouActIdentity } = require('../lib/legislative-monitor-dou-identity');
const { InlabsAccessError } = require('../lib/inlabs-client');

test('ausência de configuração e rejeição de autenticação não viram ausência de atos', async () => {
  for (const code of ['credentials-unavailable', 'authentication-failed']) {
    const source = createInlabsSource({
      readIndex: async () => { throw new InlabsAccessError(code); },
      readArchive: async () => { throw new InlabsAccessError(code); },
    }, { collectCertified: unavailablePublicFixture });
    const result = await source.collect({ now: '2026-11-26T14:00:00Z', queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00Z' } });
    assert.equal(result.status, 'partial'); assert.equal(result.events.length, 0);
    assert.match(result.warning, code === 'credentials-unavailable' ? /acesso.*não configurado/i : /autenticação.*recusada/i);
    assert.ok(result.sourceCheckpoint);
  }
});

const xml = ({ id, section = 'DO1', edition = '222', date = '25/11/2026', title = 'PORTARIA GM/MS Nº 12, DE 24 DE NOVEMBRO DE 2026', hierarchy = 'Ministério da Saúde/Gabinete', body = 'O SUS aplica critérios de saúde mental.', matterId }) =>
  `<?xml version="1.0" encoding="UTF-8"?><xml><article id="${id}" ${matterId ? `idMateria="${matterId}"` : ''} pubName="${section}" pubDate="${date}" editionNumber="${edition}" numberPage="4" artType="Portaria" artCategory="${hierarchy}" pdfPage="https://pesquisa.in.gov.br/imprensa/jsp/visualiza/index.jsp?data=${date}&amp;jornal=515&amp;pagina=4"><body><Identifica>${title}</Identifica><Ementa>Estabelece critérios.</Ementa><Texto><![CDATA[<p>${body}</p>]]></Texto></body></article></xml>`;
const zip = (value, date = '2026-11-25') => Buffer.from(zipSync({ [`515_${date.replaceAll('-', '')}_1.xml`]: strToU8(value) }));
const archive = (bytes, section, date = '2026-11-25') => ({ bytes, section, date, url: `https://inlabs.in.gov.br/index.php?p=${date}&dl=${date}-${section}.zip`, contentSha256: createHash('sha256').update(bytes).digest('hex'), capturedAt: '2026-11-26T14:00:00.000Z' });
const NOW = '2026-11-26T14:00:00.000Z';
const indexHtml = (date, sections = ['DO1', 'DO1E']) => {
  const rows = sections.flatMap(section => {
    const pdf = section === 'DO1' ? `${date.replaceAll('-', '_')}_ASSINADO_do1.pdf` : `${date.replaceAll('-', '_')}_ASSINADO_do1_extra_A.pdf`;
    return [
      `<tr><td><a href="/?p=${date}&amp;dl=${pdf}">PDF</a></td><td>1</td><td>data</td></tr>`,
      `<tr><td><a href="/?p=${date}&amp;dl=${date}-${section}.zip">ZIP</a></td><td>1</td><td>data</td></tr>`,
    ];
  }).join('');
  return `<!doctype html><table id="main-table" class="table table-bordered table-hover table-sm bg-white"><thead><tr><th>Nome</th><th>Tamanho</th><th>Modificado</th></tr></thead><tbody>${rows}<tr class="info"><td class="border-0"><a href="/?p=">..</a></td><td class="border-0"></td><td class="border-0"></td><td class="border-0"></td></tr></tbody></table>`;
};
const fakeClient = readArchive => ({
  readIndex: async date => {
    const bytes = Buffer.from(indexHtml(date));
    const url = `https://inlabs.in.gov.br/index.php?p=${date}`;
    return { bytes, date, url, contentSha256: createHash('sha256').update(bytes).digest('hex'), capturedAt: NOW, contentType: 'text/html' };
  },
  readArchive,
});
const unavailablePublicFixture = async () => { throw new Error('fixture público não configurado'); };

test('MonitorSource consulta DO1 e DO1E por data, usa identidade DOU derivada e não inventa hora', async () => {
  const regular = zip(xml({ id: '900000001' }));
  const extra = zip(xml({ id: '900000002', section: 'DO1E', edition: '222-A' }));
  const calls = [];
  const source = createInlabsSource(fakeClient(async request => {
    calls.push(request);
    return archive(Buffer.from(request.section === 'DO1' ? regular : extra), request.section);
  }));
  assert.equal(source.id, 'dou');
  const result = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00.000Z' } });
  assert.deepEqual(calls, [
    { date: '2026-11-25', section: 'DO1' },
    { date: '2026-11-25', section: 'DO1E' },
  ]);
  assert.equal(result.events.length, 2);
  assert.equal(result.status, 'partial');
  const normal = result.events.find(event => event.rawPayload.inlabs.section === 'DO1');
  const identity = buildDouActIdentity({ title: normal.title, date: '2026-11-25', edition: '222', section: 'do1', hierarchy: ['Ministério da Saúde', 'Gabinete'] });
  assert.equal(normal.sourceEventId, identity.id);
  assert.equal(normal.subjectId, identity.id);
  assert.equal(normal.occurredAt, undefined);
  assert.equal(normal.occurredOn, '2026-11-25');
  assert.equal(normal.evidence.rawContentBase64, undefined);
  assert.equal(result.sourceCheckpoint, '');
  assert.doesNotMatch(result.warning, /cobertura do ZIP INLABS permanece não verificada/i);
  assert.match(result.warning, /medidas provisórias/i);
  assert.match(result.warning, /decretos.*regulament/i);
  assert.match(result.warning, /Ministério da Saúde.*SUS/i);
  assert.match(result.warning, /Ministério do Planejamento e Orçamento/i);
});

test('índice autenticado enumerado evita GET de DO1E ausente e não chama fallback por ausência confirmada', async () => {
  const bytes = Buffer.from(indexHtml('2026-11-25', ['DO1']));
  const readArchiveCalls = [];
  let fallbackCalls = 0;
  const indexClient = fakeClient(async request => {
    readArchiveCalls.push(request.section);
    return archive(zip(xml({ id: '900000015' })), request.section);
  });
  indexClient.readIndex = async date => ({
    bytes, date, url: `https://inlabs.in.gov.br/index.php?p=${date}`,
    contentSha256: createHash('sha256').update(bytes).digest('hex'), capturedAt: NOW, contentType: 'text/html',
  });
  const source = createInlabsSource(indexClient, { collectCertified: async () => {
    fallbackCalls++;
    throw new Error('não esperado');
  } });
  const result = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00Z' } });
  assert.deepEqual(readArchiveCalls, ['DO1']);
  assert.equal(fallbackCalls, 0);
  assert.equal(result.sourceCheckpoint, '');
  assert.equal(result.events.length, 1);
});

test('fragmento sem Identifica ligado por idMateria permanece pesquisável sob identidade do ato-pai com proveniência própria', async () => {
  const matterId = '24434216';
  const parent = xml({ id: '900000016', matterId, body: 'Texto principal sobre o SUS.' });
  const fragment = xml({ id: '900000017', matterId, title: '', body: 'CONTINUAÇÃO do SUS: cláusula extraordinária pesquisável.' });
  const regular = Buffer.from(zipSync({ 'parent.xml': strToU8(parent), 'fragment.xml': strToU8(fragment) }));
  const source = createInlabsSource(fakeClient(async ({ section }) => {
    if (section === 'DO1') return archive(Buffer.from(regular), section);
    return archive(zip(xml({ id: '900000018', section: 'DO1E', edition: '222-A' })), section);
  }));
  const result = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00Z' } });
  const event = result.events.find(item => item.rawPayload.inlabs.section === 'DO1');
  assert.match(event.body, /cláusula extraordinária pesquisável/);
  assert.deepEqual(event.rawPayload.inlabs.relatedXmlRecords.map(record => record.id), ['900000017']);
  assert.match(event.rawPayload.inlabs.relatedXmlRecords[0].xmlSha256, /^[a-f0-9]{64}$/);
});

test('falha de uma seção não perde a outra e fica na retomada RAM sem incluir bytes/credenciais', async () => {
  const regular = zip(xml({ id: '900000003' }));
  let extraFails = true;
  const source = createInlabsSource(fakeClient(async ({ date, section }) => {
    if (section === 'DO1E' && extraFails) throw new Error('INLABS indisponível.');
    return archive(Buffer.from(regular), section);
  }), { collectCertified: unavailablePublicFixture });
  const first = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00.000Z' } });
  assert.equal(first.events.length, 1);
  assert.equal(first.status, 'partial');
  const composite = JSON.parse(first.sourceCheckpoint);
  const checkpoint = JSON.parse(composite.inlabs);
  assert.deepEqual(checkpoint.calendar.failedDays, ['2026-11-25']);
  assert.equal(composite.certified, '');
  assert.equal(JSON.stringify(checkpoint).includes('fixture-secret'), false);
  assert.equal(JSON.stringify(checkpoint).includes(Buffer.from(regular).toString('base64')), false);
  extraFails = false;
  const second = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { sourceCheckpoint: first.sourceCheckpoint } });
  assert.equal(second.events.length, 1);
  assert.equal(second.status, 'partial');
  assert.equal(second.sourceCheckpoint, '');
});

test('XML rejeitado não some como consulta vazia e ato sem identidade derivada recebe apenas ID nativo', async () => {
  const source = createInlabsSource(fakeClient(async ({ section }) => archive(zip(xml({ id: '900000004', title: 'ATO SEM IDENTIDADE SUPORTADA' })), section)));
  const result = await source.collect({ now: NOW, queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00.000Z' } });
  assert.equal(result.events.length, 0);
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /parcial|rejeitad|identidade/i);
});

test('falha do INLABS usa alternativa pública certificada e não retorna documentos brutos', async () => {
  const publicEvent = {
    sourceEventId: 'derived:public-fixture', subjectId: 'derived:public-fixture', kind: 'publication',
    title: 'PORTARIA GM/MS Nº 12, DE 22 DE NOVEMBRO DE 2026', summary: 'Estabelece critérios.',
    body: 'Texto público alternativo.', url: 'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer',
    occurredOn: '2026-11-23', rawPayload: { identity: { id: 'derived:public-fixture' } },
    evidence: { sourceUrl: 'https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer', capturedAt: NOW, contentSha256: 'a'.repeat(64), contentType: 'application/pdf' },
  };
  const seen = [];
  const privateDocument = { id: 'private-doc', rawContentBase64: 'cHJpdmF0ZS1wZGY=' };
  const source = createInlabsSource(fakeClient(async () => { throw new Error('seção não fornecida'); }), {
    collectCertified: async input => {
      seen.push(input);
      return {
        events: [publicEvent], documents: [privateDocument],
        checkpoint: JSON.stringify({ version: 1, editions: [], pendingCatalogDays: [], continuations: [] }),
        remainingPages: 0, pendingActPages: 0, warning: 'Catálogo público conferido.',
      };
    },
  });
  const result = await source.collect({
    now: NOW, queryFromDay: '2026-11-23', queryThroughDay: '2026-11-23',
    state: { baselineAt: '2026-11-20T12:00:00.000Z' },
  });
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].days, ['2026-11-23']);
  assert.equal(result.events.some(event => event.sourceEventId === publicEvent.sourceEventId), true);
  assert.equal(result.sourceCheckpoint, '');
  assert.equal(JSON.stringify(result).includes('cHJpdmF0ZS1wZGY='), false);
  assert.equal(privateDocument.rawContentBase64, '');
  assert.match(result.warning, /Catálogo público conferido/);
});

test('buffers dos ZIPs são zerados após o parse da consulta em memória', async () => {
  const returnedBuffers = [];
  const source = createInlabsSource(fakeClient(async ({ section }) => {
    const bytes = zip(xml({ id: section === 'DO1' ? '900000011' : '900000012', section,
      edition: section === 'DO1' ? '222' : '222-A' }));
    returnedBuffers.push(bytes);
    return archive(bytes, section);
  }));
  await source.collect({ now: NOW, queryFromDay: '2026-11-25', queryThroughDay: '2026-11-25', state: { baselineAt: '2026-11-25T12:00:00Z' } });
  assert.equal(returnedBuffers.length, 2);
  assert.ok(returnedBuffers.every(bytes => bytes.every(byte => byte === 0)));
});

test('janela de datas maior que um lote retoma do checkpoint e sinaliza conclusão em RAM', async () => {
  const calls = [];
  const source = createInlabsSource(fakeClient(async ({ date, section }) => {
    calls.push(`${date}:${section}`);
    const [year, month, day] = date.split('-');
    const dateText = `${day}/${month}/${year}`;
    const id = date.replaceAll('-', '');
    const bytes = zip(xml({ id, date: dateText, title: 'PORTARIA GM/MS Nº 12, DE 1 DE NOVEMBRO DE 2026' }), date);
    return archive(bytes, section, date);
  }));
  const input = { now: '2026-11-27T15:00:00.000Z', queryThroughDay: '2026-11-26', state: { baselineAt: '2026-11-19T12:00:00.000Z' } };
  const first = await source.collect(input);
  assert.equal(calls.length, 10);
  assert.equal(typeof first.sourceCheckpoint, 'string');
  assert.ok(first.sourceCheckpoint.startsWith('{'));
  assert.ok(first.events.some(event => event.occurredOn === '2026-11-19'));
  const next = await source.collect({ ...input, state: { sourceCheckpoint: first.sourceCheckpoint } });
  assert.equal(calls.length, 20);
  assert.equal(next.sourceCheckpoint, '');
  assert.equal(next.status, 'partial');
  assert.ok(next.events.some(event => event.occurredOn === '2026-11-26'));
});

test('consulta explícita começa no primeiro dia pedido e não lê o dia anterior ao recorte', async () => {
  const calls = [];
  const source = createInlabsSource(fakeClient(async ({ date, section }) => {
    calls.push({ date, section });
    const [year, month, day] = date.split('-');
    const dateText = `${day}/${month}/${year}`;
    const suffix = section === 'DO1' ? '1' : '2';
    const bytes = zip(xml({ id: `${date.replaceAll('-', '')}${suffix}`, section,
      edition: section === 'DO1' ? '222' : '222-A', date: dateText }), date);
    return archive(bytes, section, date);
  }));
  const result = await source.collect({
    now: '2026-11-27T15:00:00.000Z',
    queryFromDay: '2026-11-23',
    queryThroughDay: '2026-11-26',
    state: { baselineAt: '2026-11-20T12:00:00.000Z' },
  });
  assert.deepEqual([...new Set(calls.map(call => call.date))].sort(), [
    '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26',
  ]);
  assert.equal(calls.some(call => call.date === '2026-11-22'), false);
  assert.equal(result.sourceCheckpoint, '');
});
