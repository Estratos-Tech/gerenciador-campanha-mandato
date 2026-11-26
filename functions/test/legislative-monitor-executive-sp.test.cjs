const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const modulePath = process.env.MANDATO_EXEC_SP_TEST_MODULE || '../lib/legislative-monitor-executive-sp';
const corePath = process.env.MANDATO_EXEC_SP_CORE_TEST_MODULE || '../lib/legislative-monitor-core';
const { collectExecutiveSpSource } = require(modulePath);
const { matchExpressions, evaluateSourceResponse } = require(corePath);
const now = '2026-11-26T16:00:00Z';
const EXEC = 'ca96256b-6ca1-407f-866e-567ef9430123';
const EMP = '8e1f4298-811b-4e36-0df1-08db6b8c9f7b';
const JUCESP = 'fe4c14dc-e256-4834-b19f-8fd84d664171';
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n, journal = EXEC) => ({ id: id(n), date: '2026-11-23T00:00:00', title: `Ato ${n}`, slug: `executivo/saude/ato-${n}`, hierarchy: journal === EXEC ? 'Executivo > Atos Normativos > Secretaria da Saúde' : 'Empresarial > Atos Empresariais > Companhia do Metropolitano de São Paulo - METRÔ' });
const detail = (n, journal = EXEC) => ({ ...row(n, journal), date: '2026-11-23', journalId: journal, journal: journal === EXEC ? 'Executivo' : 'Empresarial', section: journal === EXEC ? 'Coordenadoria de Saúde' : 'Companhia do Metropolitano de São Paulo - METRÔ', secondLevelSectionName: journal === EXEC ? 'Secretaria da Saúde' : 'Atos Empresariais', firstLevelSectionName: journal === EXEC ? 'Atos Normativos' : 'Atos Empresariais', content: '<p>Saúde mental, SUS e orçamento.</p>', attachments: [], editionPages: [] });
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const listing = (items, page = 1, total = items.length, size = 1) => ({ items, currentPage: page, totalItems: total, totalPages: Math.ceil(total / size), pageSize: size, hasNextPage: page < Math.ceil(total / size) });
const base = () => ({ baselineAt: '2026-11-22T23:00:00-03:00' });

test('DOE-SP retoma todas as páginas e período, lê corpo integral e inclui empresa estadual fora do caderno Executivo', async () => {
  let state = base(); const found = new Map(), pages = [];
  for (let attempt = 0; attempt < 5 && found.size < 4; attempt++) {
    const result = await collectExecutiveSpSource({ state, now }, async input => {
      const url = new URL(input);
      if (url.pathname.includes('advanced-search')) {
        assert.equal(url.searchParams.get('FromDate'), '2026-11-22');
        assert.equal(url.searchParams.get('ToDate'), '2026-11-26');
        assert.equal(url.searchParams.has('Terms'), false, 'prioridades não excluem outros atos');
        const journal = url.searchParams.get('JournalId'), page = Number(url.searchParams.get('PageNumber'));
        if (journal === EXEC) { pages.push(page); return json(listing([row(page)], page, 3)); }
        return json(journal === EMP ? listing([row(10, EMP)]) : listing([]));
      }
      const n = Number(url.pathname.split('/').at(-1).split('-').at(-1));
      return json(detail(n, n === 10 ? EMP : EXEC));
    }, { pageSize: 1, maxItems: 10 });
    for (const event of result.events) found.set(event.subjectId, event);
    state = { ...state, sourceCheckpoint: result.sourceCheckpoint };
  }
  assert.deepEqual(pages.slice(0, 3), [1, 2, 3]);
  assert.equal(found.size, 4);
  assert.equal(found.get(id(10)).kind, 'publication');
  assert.deepEqual(matchExpressions(['saúde mental', 'SUS'], [found.get(id(1)).body]), ['saúde mental', 'SUS']);
  assert.equal(found.get(id(1)).occurredAt, undefined, 'data do catálogo não fornece hora oficial');
  assert.equal(found.get(id(1)).occurredOn, '2026-11-23');
  assert.match(found.get(id(1)).evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(Buffer.from(found.get(id(1)).evidence.rawContentBase64, 'base64').toString().includes('content'), true);
});

test('DOE-SP conserva corpo com erro mesmo quando ato sai da listagem seguinte', async () => {
  let state = base(); let fail = true;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC && fail ? [row(1)] : []));
    return fail ? new Response('', { status: 503 }) : json(detail(1));
  };
  let result = await collectExecutiveSpSource({ state, now }, fetcher);
  assert.equal(result.events.length, 0); assert.match(result.sourceCheckpoint, /000000000001/);
  state.sourceCheckpoint = result.sourceCheckpoint; fail = false;
  result = await collectExecutiveSpSource({ state, now: '2026-11-26T17:00:00Z' }, fetcher);
  assert.equal(result.events.length, 1);
});

test('DOE-SP não transforma empresa privada, identidade divergente nem anexo não lido em cobertura integral', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1), row(2)] : url.searchParams.get('JournalId') === EMP ? [row(3, EMP)] : [], 1, url.searchParams.get('JournalId') === EXEC ? 2 : url.searchParams.get('JournalId') === EMP ? 1 : 0, 100));
    const n = Number(url.pathname.split('-').at(-1));
    if (n === 1) return json({ ...detail(1), id: id(99) });
    if (n === 2) return json({ ...detail(2), attachments: [{ url: 'https://doe.sp.gov.br/anexo.pdf' }] });
    return json({ ...detail(3, EMP), section: 'Empresa Particular Ltda', secondLevelSectionName: 'Atos Empresariais' });
  });
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 0);
  assert.match(result.sourceCheckpoint, /000000000001/); assert.match(result.sourceCheckpoint, /000000000002/);
  assert.match(result.warning, /anex|identidade|classifica/i);
});

test('DOE-SP última página vazia com total positivo e página repetida não avançam como sucesso', async () => {
  let state = base();
  for (let i = 0; i < 2; i++) {
    const result = await collectExecutiveSpSource({ state, now }, async input => {
      const url = new URL(input);
      if (!url.pathname.includes('advanced-search')) return json(detail(1));
      const n = Number(url.searchParams.get('PageNumber'));
      return json(url.searchParams.get('JournalId') === EXEC ? listing(n === 1 ? [row(1)] : [], n, 2) : listing([]));
    }, { pageSize: 1 });
    state.sourceCheckpoint = result.sourceCheckpoint;
    if (i) { assert.equal(result.status, 'partial', result.error || result.warning); assert.match(result.warning, /página|total/i); assert.equal(JSON.parse(result.sourceCheckpoint).journals[0].page, 2); }
  }
});

test('DOE-SP data civil posterior recuperada gera uma ocorrência e o mesmo dia da linha de base não recebe hora inventada', async () => {
  const event = { sourceEventId: 'publication:x', subjectId: 'x', kind: 'publication', title: 'SUS', url: 'https://doe.sp.gov.br/ato', occurredOn: '2026-11-23' };
  const evaluate = baselineAt => evaluateSourceResponse({ sourceId: 'executivo-sp', priorState: { baselineAt, interestRevision: 'r' }, expressions: ['SUS'], interestRevision: 'r', result: { status: 'partial', events: [event], warning: 'Piloto' }, now, knownEventIds: new Set() });
  assert.equal(evaluate('2026-11-22T23:00:00-03:00').occurrences.length, 1);
  assert.equal(evaluate('2026-11-23T10:00:00-03:00').occurrences.length, 0);
});

test('DOE-SP escoa mais de uma página por hora sem truncar a fila ao centésimo ato', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      if (url.searchParams.get('JournalId') !== EXEC) return json(listing([], 1, 0, 100));
      const p = Number(url.searchParams.get('PageNumber'));
      return json(listing(Array.from({ length: 100 }, (_, n) => row((p - 1) * 100 + n + 1)), p, 300, 100));
    }
    return json(detail(Number(url.pathname.split('-').at(-1))));
  });
  assert.equal(result.events.length, 300);
  assert.equal(result.sourceCheckpoint, '2026-11-26');
});

function pdf(value) {
  const stream = `BT /F1 12 Tf 72 720 Td (${value}) Tj ET\n`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let text = '%PDF-1.4\n'; const offsets = [0];
  for (let n = 0; n < objects.length; n++) { offsets.push(Buffer.byteLength(text)); text += `${n + 1} 0 obj ${objects[n]} endobj\n`; }
  const at = Buffer.byteLength(text);
  text += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(v => `${String(v).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  return Buffer.from(text);
}

test('DOE-SP lê anexo PDF pelo identificador vinculado ao ato e encontra termo ausente do HTML', async () => {
  const binary = pdf('Programa SUS no anexo oficial.');
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    if (url.pathname.includes('downloadattachment')) {
      assert.equal(url.origin, 'https://do-api-web-search.doe.sp.gov.br');
      assert.equal(url.pathname.split('/').at(-1), id(20));
      return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    }
    return json({ ...detail(1), content: '<p>Somente texto administrativo.</p>', attachments: [{ id: id(20), name: 'Anexo ficticio.pdf', position: 0, createdAt: '2026-11-22T12:00:00Z' }] });
  });
  assert.equal(result.events.length, 1);
  assert.deepEqual(matchExpressions(['SUS'], [result.events[0].body]), ['SUS']);
  const evidence = JSON.parse(Buffer.from(result.events[0].evidence.rawContentBase64, 'base64'));
  assert.equal(evidence.documents[0].id, id(20));
  assert.equal(Buffer.from(evidence.documents[0].rawContentBase64, 'base64').equals(binary), true);
  assert.equal(result.events[0].occurredAt, undefined, 'createdAt do anexo não é hora da publicação');
});

test('DOE-SP sobreposição de itens entre páginas não confirma catálogo completo com um ato omitido', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (!url.pathname.includes('advanced-search')) return json(detail(Number(url.pathname.split('-').at(-1))));
    if (url.searchParams.get('JournalId') !== EXEC) return json(listing([], 1, 0, 2));
    const page = Number(url.searchParams.get('PageNumber'));
    return json(listing(page === 1 ? [row(1), row(2)] : [row(2), row(3)], page, 4, 2));
  }, { pageSize: 2 });
  assert.match(result.warning, /sobrepos|repetid|reconcil/i);
  const cp = JSON.parse(result.sourceCheckpoint);
  assert.equal(cp.listingComplete, false);
  assert.equal(cp.journals[0].page, 1);
});

test('DOE-SP retentativas aguardam próximo ciclo horário, sem gastar o orçamento numa falha repetida', async () => {
  let state = base(), details = 0;
  const fetcher = async input => {
    const u = new URL(input);
    if (u.pathname.includes('advanced-search')) return json(listing(u.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    details++; return new Response('', { status: 503 });
  };
  for (let i = 0; i < 2; i++) {
    const r = await collectExecutiveSpSource({ state, now }, fetcher);
    state.sourceCheckpoint = r.sourceCheckpoint;
  }
  assert.equal(details, 1);
  const retry = await collectExecutiveSpSource({ state, now: '2026-11-26T17:00:00Z' }, fetcher);
  assert.equal(details, 2, retry.error || retry.warning);
  assert.match(retry.sourceCheckpoint, /000000000001/);
});

test('DOE-SP caderno Executivo sozinho não comprova vínculo de órgão de outro Poder', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const u = new URL(input);
    if (u.pathname.includes('advanced-search')) return json(listing(u.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    return json({ ...detail(1), secondLevelSectionName: 'Ministério Público do Estado de São Paulo', section: 'Procuradoria-Geral de Justiça' });
  });
  assert.equal(result.events.length, 0);
  assert.match(result.warning, /institucional|emissor|outro Poder/);
});

test('DOE-SP exclui outro Poder explícito com evidência e mantém emissor desconhecido na retomada', async () => {
  const catalog = [1, 2].map(n => ({ ...row(n), date: '2026-11-26T12:00:00' }));
  const explicit = { ...detail(1), date: '2026-11-26', secondLevelSectionName: 'Tribunal de Justiça do Estado de São Paulo', section: 'Tribunal de Justiça' };
  const unknown = { ...detail(2), date: '2026-11-26', secondLevelSectionName: 'Agência Estadual de Inovação', section: 'Diretoria de projetos' };
  const detailRequests = new Map();
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      return json(listing(url.searchParams.get('JournalId') === EXEC ? catalog : [], 1, url.searchParams.get('JournalId') === EXEC ? catalog.length : 0, 100));
    }
    const articleId = url.pathname.endsWith(id(1)) ? 1 : 2;
    detailRequests.set(articleId, (detailRequests.get(articleId) || 0) + 1);
    return json(articleId === 1 ? explicit : unknown);
  };

  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { maxItems: 10 });
  const firstCheckpoint = JSON.parse(first.sourceCheckpoint);
  assert.equal(first.events.length, 0);
  assert.deepEqual(firstCheckpoint.pending.map(task => task.id), [id(2)]);
  const evidenceHash = createHash('sha256').update(JSON.stringify(explicit)).digest('hex');
  assert.ok(firstCheckpoint.seen.some(marker => marker.includes(id(1)) && marker.includes(EXEC) && marker.includes(evidenceHash)));

  const second = await collectExecutiveSpSource({
    state: { ...base(), sourceCheckpoint: first.sourceCheckpoint },
    now: '2026-11-26T18:00:00Z',
  }, fetcher, { maxItems: 10 });
  const secondCheckpoint = JSON.parse(second.sourceCheckpoint);
  assert.equal(second.events.length, 0);
  assert.equal(detailRequests.get(1), 1, 'excluded act is not fetched again when the daily listing repeats it');
  assert.equal(detailRequests.get(2), 2, 'unknown issuer remains pending and is retried after its cooldown');
  assert.deepEqual(secondCheckpoint.pending.map(task => task.id), [id(2)]);
  assert.equal(secondCheckpoint.seen.length, 1);
});

test('DOE-SP divide intervalos com mais de 10 mil atos, recuperando o restante sem aceitar teto como cobertura', async () => {
  let state = base(); const windows = [], found = new Set();
  for (let i = 0; i < 12 && found.size < 2; i++) {
    const r = await collectExecutiveSpSource({ state, now }, async input => {
      const u = new URL(input);
      if (!u.pathname.includes('advanced-search')) return json({ ...detail(Number(u.pathname.split('-').at(-1))), date: Number(u.pathname.split('-').at(-1)) === 1 ? '2026-11-23' : '2026-11-26' });
      if (u.searchParams.get('JournalId') !== EXEC) return json(listing([], 1, 0, 100));
      const from = u.searchParams.get('FromDate'), to = u.searchParams.get('ToDate'); windows.push([from, to]);
      if (from === '2026-11-22' && to === '2026-11-26') return json({ items: Array.from({ length: 100 }, (_, n) => row(100+n)), currentPage: 1, totalItems: 10001, totalPages: 101, pageSize: 100, hasNextPage: true });
      const n = to < '2026-11-26' ? 1 : 2;
      return json(listing([{ ...row(n), date: n === 1 ? '2026-11-23' : '2026-11-26' }], 1, 1, 100));
    });
    for (const event of r.events) found.add(event.subjectId);
    state.sourceCheckpoint = r.sourceCheckpoint;
  }
  assert.deepEqual([...found].sort(), [id(1), id(2)]);
  assert.ok(windows.some(([from,to]) => from > '2026-11-22' || to < '2026-11-26'));
});

test('DOE-SP consulta hoje mesmo com intervalos históricos ainda em retomada', async () => {
  const journals = [EXEC, EMP, JUCESP].map(id => ({ id, page: 1, hashes: [], ids: [], complete: false, from: '2026-11-22', through: '2026-11-26', ranges: [], windowIds: [] }));
  const sourceCheckpoint = JSON.stringify({ version: 1, source: 'executivo-sp', from: '2026-11-22', through: '2026-11-26', page: 0, seen: [], listingComplete: false, pending: [], journals });
  const today = { ...row(999), date: '2026-11-27T00:00:00', title: 'Ato 999 de Saúde', hierarchy: 'Executivo > Atos Normativos > Secretaria da Saúde' };
  const todayDetail = { ...detail(999), date: '2026-11-27', title: today.title };
  const requested = [];
  const result = await collectExecutiveSpSource({ state: { baselineAt: '2026-11-22T23:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const from = url.searchParams.get('FromDate'), to = url.searchParams.get('ToDate');
      requested.push([from, to]);
      const journal = url.searchParams.get('JournalId');
      if (from === '2026-11-27' && to === '2026-11-27' && journal === EXEC) return json(listing([today]));
      return json(listing([], Number(url.searchParams.get('PageNumber')) || 1, 0, 100));
    }
    return json(todayDetail);
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(requested.some(([from, to]) => from === '2026-11-27' && to === '2026-11-27'));
  assert.ok(result.events.some(event => event.subjectId === id(999)));
});

test('DOE-SP descobre e prioriza hoje mesmo com mais de 600 atos históricos pendentes', async () => {
  const journals = [EXEC, EMP, JUCESP].map(id => ({ id, page: 1, hashes: [], ids: [], complete: false, from: '2026-11-22', through: '2026-11-27', ranges: [], windowIds: [] }));
  const pending = Array.from({ length: 601 }, (_, index) => ({ id: id(10000 + index), seed: { date: '2026-11-25', title: `Ato histórico ${index}`, journalId: EXEC }, progress: {} }));
  const sourceCheckpoint = JSON.stringify({ version: 1, source: 'executivo-sp', from: '2026-11-22', through: '2026-11-27', page: 0, seen: [], listingComplete: false, pending, journals });
  const today = { ...row(999), date: '2026-11-27T00:00:00', title: 'Ato atual de Saúde' };
  const todayDetail = { ...detail(999), date: '2026-11-27', title: today.title };
  const requested = [];
  const result = await collectExecutiveSpSource({ state: { baselineAt: '2026-11-22T23:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const from = url.searchParams.get('FromDate'), to = url.searchParams.get('ToDate'), journal = url.searchParams.get('JournalId');
      requested.push([from, to, journal]);
      if (from === '2026-11-27' && to === '2026-11-27' && journal === EXEC) return json(listing([today]));
      return json(listing([], Number(url.searchParams.get('PageNumber')) || 1, 0, 100));
    }
    return json(todayDetail);
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(requested.some(([from, to, journal]) => from === '2026-11-27' && to === '2026-11-27' && journal === EXEC));
  assert.ok(result.events.some(event => event.subjectId === id(999)));
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.length, 601);
});

test('DOE-SP reconsulta a página 1 diária mesmo com a janela histórica em página posterior e fila curta', async () => {
  const journals = [EXEC, EMP, JUCESP].map(id => ({ id, page: 2, hashes: [], ids: [], complete: false, from: '2026-11-26', through: '2026-11-27', ranges: [], windowIds: [] }));
  const sourceCheckpoint = JSON.stringify({ version: 1, source: 'executivo-sp', from: '2026-11-26', through: '2026-11-27', page: 0, seen: [], listingComplete: false, pending: [], journals });
  const today = { ...row(901), date: '2026-11-27T00:00:00', title: 'Ato novo de Saúde' };
  const requested = [];
  const result = await collectExecutiveSpSource({ state: { baselineAt: '2026-11-26T00:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const from = url.searchParams.get('FromDate'), to = url.searchParams.get('ToDate'), page = Number(url.searchParams.get('PageNumber'));
      requested.push([from, to, page]);
      if (from === '2026-11-27' && to === '2026-11-27' && page === 1 && url.searchParams.get('JournalId') === EXEC) return json(listing([today]));
      return json(listing([], page, 0, 100));
    }
    return json({ ...detail(901), date: '2026-11-27', title: today.title });
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(requested.some(([from, to, page]) => from === '2026-11-27' && to === '2026-11-27' && page === 1));
  assert.ok(result.events.some(event => event.subjectId === id(901)));
});

test('DOE-SP divide leituras de hoje e históricas para não bloquear a fila antiga', async () => {
  const todayRows = [1, 2, 3].map(n => ({ ...row(n), date: '2026-11-27T00:00:00', title: `Ato atual ${n}` }));
  const oldRows = [10, 11].map(n => ({ ...row(n), date: '2026-11-25', title: `Ato antigo ${n}` }));
  const journals = [EXEC, EMP, JUCESP].map(id => ({ id, page: 1, hashes: [], ids: [], complete: false, from: '2026-11-27', through: '2026-11-27', ranges: [], windowIds: [] }));
  const pending = oldRows.map(item => ({ id: item.id, seed: { ...item, journalId: EXEC }, progress: {} }));
  const sourceCheckpoint = JSON.stringify({ version: 1, source: 'executivo-sp', from: '2026-11-27', through: '2026-11-27', page: 0, seen: [], listingComplete: false, pending, journals });
  const result = await collectExecutiveSpSource({ state: { baselineAt: '2026-11-22T23:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const page = Number(url.searchParams.get('PageNumber'));
      return json(url.searchParams.get('JournalId') === EXEC ? listing([todayRows[page - 1]].filter(Boolean), page, 3, 1) : listing([], page, 0, 1));
    }
    const itemId = url.pathname.split('/').at(-1);
    const item = [...todayRows, ...oldRows].find(candidate => candidate.id === itemId);
    return json({ ...detail(Number(itemId.slice(-1))), ...item, date: item.date.slice(0, 10), journalId: EXEC });
  }, { pageSize: 1, maxListPages: 3, maxItems: 2 });
  const subjects = result.events.map(event => event.subjectId);
  assert.equal(subjects.length, 2);
  assert.ok(subjects.some(subject => subject === todayRows[0].id));
  assert.ok(subjects.some(subject => subject === oldRows[0].id));
});

test('DOE-SP aceita PDF oficial com MIME genérico somente quando a assinatura binária é PDF', async () => {
  const binary = pdf('Texto oficial Saúde Mental em PDF.');
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/octet-stream' } });
    return json({ ...detail(1), attachments: [{ id: id(20), name: 'anexo-oficial.pdf', position: 0 }] });
  });
  assert.equal(result.events.length, 1);
  assert.deepEqual(matchExpressions(['Saúde Mental'], [result.events[0].body]), ['Saúde Mental']);
  const evidence = JSON.parse(Buffer.from(result.events[0].evidence.rawContentBase64, 'base64'));
  assert.equal(evidence.documents[0].contentType, 'application/octet-stream');
  assert.equal(Buffer.from(evidence.documents[0].rawContentBase64, 'base64').subarray(0, 5).toString(), '%PDF-');
});

test('DOE-SP normaliza Secretaria de Estado DA/DO portfólio oficial sem ampliar emissor desconhecido', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    return json({ ...detail(1), firstLevelSectionName: 'Executivo', secondLevelSectionName: 'Secretaria de Estado da Saúde', section: 'Atos Normativos' });
  });
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].body, /Saúde mental/);
});

test('DOE-SP publica HTML confirmado quando anexo falha e retoma o mesmo ato após recuperar o PDF', async () => {
  const article = { ...detail(77), title: 'Portaria de saúde', content: '<p>O programa SUS mantém atendimento.</p>', attachments: [{ id: id(70), name: 'ato.pdf', position: 0 }] };
  let state = base();
  const first = await collectExecutiveSpSource({ state, now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [{ ...row(77), title: article.title }] : []));
    if (url.pathname.includes('downloadattachment')) return new Response('', { status: 503 });
    return json(article);
  });
  assert.equal(first.events.length, 1);
  assert.match(first.events[0].body, /SUS/);
  assert.ok(first.events[0].coverageWarnings?.some(warning => /anexo|inteiro teor/i.test(warning)));
  assert.ok(JSON.parse(first.sourceCheckpoint).pending.some(task => task.id === id(77)));
  assert.equal(first.status, 'partial');

  const initial = evaluateSourceResponse({ sourceId: 'executivo-sp', priorState: { ...base(), interestRevision: 'r' }, expressions: ['SUS'], interestRevision: 'r', result: first, knownEventIds: new Set(), now });
  assert.equal(initial.occurrences.length, 1);
  state = { ...base(), interestRevision: 'r', sourceCheckpoint: first.sourceCheckpoint };
  const recovered = await collectExecutiveSpSource({ state, now: '2026-11-26T17:00:00Z' }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [{ ...row(77), title: article.title }] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(pdf('SUS from the recovered official attachment.'), { headers: { 'content-type': 'application/octet-stream' } });
    return json(article);
  });
  assert.equal(recovered.events.length, 1);
  assert.equal(recovered.events[0].sourceEventId, first.events[0].sourceEventId);
  assert.match(recovered.events[0].body, /SUS from the recovered official attachment/);
  const repeated = evaluateSourceResponse({ sourceId: 'executivo-sp', priorState: initial.state, expressions: ['SUS'], interestRevision: 'r', result: recovered, knownEventIds: new Set(initial.occurrences.map(event => event.eventId)), now: '2026-11-26T17:00:00Z' });
  assert.equal(repeated.occurrences.length, 0);
});

test('DOE-SP deixa observação HTML sem termo elegível e cria ocorrência quando o PDF recuperado contém o termo', () => {
  const priorState = { baselineAt: '2026-11-22T23:00:00-03:00', interestRevision: 'r' };
  const htmlOnly = { sourceEventId: 'publication:stable', subjectId: 'stable', kind: 'publication', title: 'Portaria', url: 'https://doe.sp.gov.br/ato', occurredOn: '2026-11-23', body: 'Texto administrativo.', coverageWarnings: ['Anexo pendente.'] };
  const observed = evaluateSourceResponse({ sourceId: 'executivo-sp', priorState, expressions: ['SUS'], interestRevision: 'r', result: { status: 'partial', events: [htmlOnly], warning: 'Anexo pendente.' }, knownEventIds: new Set(), now });
  assert.equal(observed.observations.length, 1);
  assert.equal(observed.occurrences.length, 0);
  const withPdf = evaluateSourceResponse({ sourceId: 'executivo-sp', priorState: observed.state, expressions: ['SUS'], interestRevision: 'r', result: { status: 'partial', events: [{ ...htmlOnly, body: 'Texto administrativo. Programa SUS no PDF.' }] }, knownEventIds: new Set(), now: '2026-11-26T17:00:00Z' });
  assert.equal(withPdf.occurrences.length, 1);
  assert.equal(withPdf.occurrences[0].eventId, observed.observations[0].eventId);
});

test('DOE-SP não interpreta bytes PDF com MIME HTML como anexo legível', async () => {
  const binary = pdf('Termo SUS fora do HTML.');
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'text/html' } });
    return json({ ...detail(1), attachments: [{ id: id(20), name: 'anexo.pdf', position: 0 }] });
  });
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].body, /Saúde mental/);
  assert.doesNotMatch(result.events[0].body, /Termo SUS/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === id(1)));
});
