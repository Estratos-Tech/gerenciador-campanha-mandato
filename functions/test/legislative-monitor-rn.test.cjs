const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { collectRnSource, rnMonitorSource } = require(process.env.RN_MONITOR_MODULE || '../lib/legislative-monitor-rn');
const { evaluateSourceResponse, interestRevision, matchExpressions } = require(process.env.RN_MONITOR_CORE_MODULE || '../lib/legislative-monitor-core');

const API = 'https://api-transparencialegislativa.al.rn.leg.br/elegis-api-transp-legislativa';
const input = { now: '2026-11-25T14:00:00.000Z', state: { baselineAt: '2026-11-24T12:00:00.000Z' } };
const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const movement = { id: 536107, origem: { data: '2026-11-24T14:20:07.000Z', setor: { nome: 'MESA DIRETORA' } }, situacaoProcesso: { nome: 'Aprovado em Plenário' } };

function fixture(t, options = {}) {
  t.mock.method(global, 'fetch', async () => { throw Error('Rede real proibida.'); });
  const calls = [];
  const processIds = options.processIds || [64315, 63851];
  const fetcher = async (value, init) => {
    const url = new URL(value);
    calls.push(url.href);
    assert.equal(url.origin, new URL(API).origin);
    assert.equal(init.redirect, 'error');
    assert.ok(init.signal);
    if (url.pathname === '/elegis-api-transp-legislativa/processo') {
      assert.equal(url.searchParams.get('ano'), '2026');
      assert.equal(url.searchParams.get('tamanhoPagina'), '100');
      assert.equal(url.searchParams.has('dataInicio'), false, 'filtro por data não foi comprovado');
      const page = Number(url.searchParams.get('pagina'));
      if (options.failList || options.failSecond && page === 1) return new Response('', { status: 503 });
      if (options.malformed) return json({ dados: null, total: 2 });
      if (options.empty) return json({ dados: [], total: 0 });
      if (options.repeatedPage) return json({ dados: [{ id: 64315 }], total: 3 });
      if (options.badId) return json({ dados: [{ id: '../private' }], total: 1 });
      assert.ok(page >= 0 && page <= Math.max(0, Math.ceil(processIds.length / 100) - 1));
      return json({ dados: processIds.slice(page * 100, (page + 1) * 100).map(id => ({ id })), total: processIds.length });
    }
    const match = url.pathname.match(/^\/elegis-api-transp-legislativa\/processo\/(\d+)(\/(documentos|tramitacao))?$/);
    if (match) {
      const id = Number(match[1]);
      if (!match[3]) {
        if (options.failDetail && id === 64315 || options.failDetailFor?.includes(id)) return new Response('', { status: 503 });
        return json({ id: options.mismatch && id === 64315 ? 999 : id, numero: 3358, ano: 2026,
          dataEntrada: options.dataEntrada || '2026-11-10T00:00:00.000Z', ementa: 'Ementa de controle.',
          propositura: { tipo: { sigla: 'PLC' }, numero: 23, ano: 2026 } });
      }
      if (match[3] === 'tramitacao') {
        if (options.failMovements && id === 64315) return new Response('', { status: 503 });
        return json(id === 64315 ? options.movements || [movement, movement, { ...movement, id: 535125, origem: { data: '2026-11-19T08:45:29.000Z' } }] : []);
      }
      if (options.failDocs && id === 64315) return new Response('', { status: 503 });
      const rows = options.docsFor ? options.docsFor(id) : id === 64315 ? options.docs || [{ id: 1, documento: { id: 308840, publico: true, sigiloso: false } }] : [];
      return json({ dados: rows, total: options.documentTotal ?? rows.length });
    }
    const documentMatch = url.pathname.match(/^\/elegis-api-transp-legislativa\/documento\/(\d+)\/conteudo$/);
    if (documentMatch) {
      const documentId = Number(documentMatch[1]);
      if (options.failBody && documentId === 308840 || options.failBodyFor?.includes(documentId)) return new Response('', { status: 403 });
      if (options.failBodyOnce === documentId && !options.failedBodyOnce) { options.failedBodyOnce = true; return new Response('', { status: 503 }); }
      const payload = options.contentFor ? options.contentFor(documentId) : options.bytes || options.body || '<html><body><p>Expressão somente no corpo público.</p><script>segredo de script</script></body></html>';
      return new Response(payload, {
        headers: { 'content-type': options.type || 'text/html; charset=utf-8' },
      });
    }
    throw Error(`URL inesperada: ${url.href}`);
  };
  return { fetcher, calls, options };
}

async function collectAll(inputValue, fetcher, limits = {}) {
  const events = new Map(), documents = new Map(), warnings = new Set();
  let state = inputValue.state || {};
  let result;
  for (let run = 0; run < 25; run++) {
    result = await collectRnSource({ ...inputValue, state }, fetcher, limits);
    for (const event of result.events) events.set(`${event.subjectId}:${event.sourceEventId}`, event);
    for (const document of result.documents || []) documents.set(document.id, document);
    for (const warning of (result.warning || '').split(/(?<=\.)\s+/).filter(Boolean)) warnings.add(warning);
    if (result.status === 'error' || !result.sourceCheckpoint?.trim().startsWith('{')) break;
    state = { ...state, sourceCheckpoint: result.sourceCheckpoint };
  }
  return { ...result, events: [...events.values()], documents: [...documents.values()], warning: [...warnings].join(' ') };
}

test('listagem anual preserva processos, movimentos, datas e corpo público sem duplicar IDs', async t => {
  const { fetcher, calls } = fixture(t);
  const result = await collectAll(input, fetcher);
  assert.equal(rnMonitorSource.id, 'rn');
  assert.equal(typeof rnMonitorSource.collect, 'function');
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /anual|ano/i);
  assert.match(result.warning, /antig|anteriores/i);
  assert.equal(result.nextCursor, undefined, 'não declarar avanço completo da cobertura anual');
  assert.equal(calls.filter(u => new URL(u).pathname.endsWith('/processo')).length, 1);
  assert.deepEqual(result.events.map(e => e.sourceEventId).sort(), ['proposal:64315', 'proposal:63851', 'movement:536107', 'movement:535125'].sort());
  const event = result.events.find(e => e.sourceEventId === 'movement:536107');
  assert.equal(event.subjectId, '64315');
  assert.equal(event.occurredAt, movement.origem.data);
  assert.equal(event.url, `${API}/processo/64315/tramitacao`);
  assert.equal(event.title, 'PLC 23/2026');
  assert.match(event.content, /Aprovado em Plenário/);
  assert.match(event.body, /Expressão somente no corpo público/);
  assert.doesNotMatch(event.body, /segredo de script/);
  const proposal = result.events.find(e => e.sourceEventId === 'proposal:64315');
  assert.equal(proposal.occurredAt, '2026-11-10T00:00:00.000Z');
  assert.equal(proposal.url, `${API}/processo/64315`);
  assert.match(proposal.body, /Expressão somente no corpo público/);
  assert.match(result.events.find(e => e.sourceEventId === 'movement:536107').body, /Expressão somente no corpo público/);
  const document = result.documents.find(doc => doc.metadata.documentId === '308840');
  assert.equal(document.kind, 'act-attachment');
  assert.equal(document.metadata.public, true); assert.equal(document.metadata.confidential, false);
  assert.equal(document.sourceUrl, `${API}/documento/308840/conteudo`);
  assert.equal(document.capturedAt, input.now);
  const raw = Buffer.from(document.rawContentBase64, 'base64');
  assert.equal(document.contentSha256, createHash('sha256').update(raw).digest('hex'));
  assert.equal(event.rawPayload.movement.id, 536107);
});

test('não baixa documentos não públicos, sigilosos, sem flags ou com ID inválido', async t => {
  const docs = [
    { documento: { id: 1, publico: false, sigiloso: false, url: 'https://example.invalid/secret' } },
    { documento: { id: 2, publico: true, sigiloso: true } },
    { documento: { id: 3, publico: true } },
    { documento: { id: '../secret', publico: true, sigiloso: false } },
  ];
  const { fetcher, calls } = fixture(t, { docs });
  const result = await collectAll(input, fetcher);
  assert.equal(calls.some(u => u.includes('/conteudo')), false);
  assert.equal(result.events.find(e => e.subjectId === '64315').body, '');
  assert.match(result.warning, /públic|sigilo|identificador/i);
});

test('texto simples público é extraído e mantém o original', async t => {
  const { fetcher } = fixture(t, { type: 'text/plain; charset=utf-8', body: 'Texto público\ncom expressão literal.' });
  const result = await collectAll(input, fetcher);
  const proposal = result.events.find(e => e.sourceEventId === 'proposal:64315');
  assert.match(proposal.body, /com expressão literal/);
  assert.equal(Buffer.from(result.documents[0].rawContentBase64, 'base64').toString(), 'Texto público\ncom expressão literal.');
});

function pdf(text) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
  let value = '%PDF-1.4\n'; const offsets = [0];
  for (const [i, object] of objects.entries()) { offsets.push(Buffer.byteLength(value)); value += `${i + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(value);
  value += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(value);
}

test('PDF digital público usa extração real de texto, hash e bytes', async t => {
  const bytes = pdf('Public legislative body');
  const { fetcher } = fixture(t, { bytes, type: 'application/pdf' });
  const result = await collectAll(input, fetcher);
  assert.match(result.events.find(e => e.sourceEventId === 'proposal:64315').body, /Public legislative body/);
  assert.equal(result.documents[0].contentSha256, createHash('sha256').update(bytes).digest('hex'));
});

for (const [name, options, warning] of [
  ['PDF ilegível', { type: 'application/pdf', bytes: Buffer.from('%PDF-invalid') }, /extrair|ilegível/i],
  ['HTML sem texto', { body: '<html><body><script>não usar</script></body></html>' }, /texto/i],
  ['formato não suportado', { type: 'application/octet-stream', bytes: Buffer.from([0, 1, 2]) }, /formato/i],
  ['download proibido', { failBody: true }, /documento|inteiro teor/i],
  ['listagem documental parcial', { documentTotal: 10 }, /documentos|documental/i],
]) test(`${name} mantém eventos confirmados com lacuna explícita`, async t => {
  const { fetcher } = fixture(t, options);
  const result = await collectAll(input, fetcher);
  assert.equal(result.status, 'partial');
  assert.ok(result.events.some(e => e.sourceEventId === 'proposal:64315'));
  assert.match(result.warning, warning);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length,'texto ou enumeração ainda incompletos permanecem na retomada');
  if(options.documentTotal)assert.ok(result.documents.some(doc=>doc.metadata.documentId==='308840'),'parte enumerada e pública continua sendo lida, apesar do total parcial');
});

test('ano sem registros é parcial, não erro nem cobertura histórica integral', async t => {
  const { fetcher } = fixture(t, { empty: true });
  const result = await collectRnSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.deepEqual(result.events, []);
});

for (const [name, options] of [['falha da lista', { failList: true }], ['formato inválido', { malformed: true }], ['ID inválido', { badId: true }]]) {
  test(name, async t => {
    const { fetcher } = fixture(t, options);
    const result = await collectRnSource(input, fetcher);
    assert.equal(result.status, 'error'); assert.deepEqual(result.events, []); assert.ok(result.error);
  });
}

test('falha da segunda página preserva os eventos da primeira', async t => {
  const { fetcher } = fixture(t, { failSecond: true, processIds: Array.from({ length: 101 }, (_, index) => index + 1) });
  const result = await collectRnSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.ok(result.events.length);
  assert.match(result.warning, /pagin/i);
  assert.equal(JSON.parse(result.sourceCheckpoint).page, 1);
});

test('página repetida termina sem declarar enumeração completa', async t => {
  const { fetcher, calls } = fixture(t, { repeatedPage: true });
  const result = await collectRnSource(input, fetcher);
  assert.equal(result.status, 'partial'); assert.match(result.warning, /pagin|repet/i);
  assert.ok(calls.length < 12);
});

for (const options of [{ failDetail: true }, { mismatch: true }, { failDocs: true }, { failMovements: true }]) {
  test(`falha isolada preserva os demais dados: ${JSON.stringify(options)}`, async t => {
    const { fetcher } = fixture(t, options);
    const result = await collectAll(input, fetcher);
    assert.equal(result.status, 'partial');
    assert.ok(result.events.some(e => e.subjectId === '63851'));
    if (options.failDetail || options.mismatch) assert.ok(result.events.every(e => e.subjectId !== '64315'));
    if (options.failDocs || options.failMovements) {
      const pending = JSON.parse(result.sourceCheckpoint).pending;
      assert.ok(pending.some(task => task.seed.kind === (options.failDocs ? 'documents' : 'movements')));
    }
  });
}

test('movimento sem data não recebe horário fabricado e outro movimento permanece', async t => {
  const { fetcher } = fixture(t, { movements: [{ ...movement, origem: { data: 'impossível' } }, { ...movement, id: 7 }] });
  const result = await collectAll(input, fetcher);
  assert.equal(result.events.find(e => e.sourceEventId === 'movement:536107').occurredAt, undefined);
  assert.equal(result.events.find(e => e.sourceEventId === 'movement:7').occurredAt, movement.origem.data);
  assert.match(result.warning, /data/i);
});

test('relógio inválido falha antes de qualquer GET', async () => {
  const result = await collectRnSource({ now: 'inválido' }, async () => { assert.fail('não deve acessar rede'); });
  assert.equal(result.status, 'error'); assert.deepEqual(result.events, []);
});

test('janela anual usa o ano de São Paulo na virada UTC', async () => {
  const result = await collectRnSource({ now: '2026-01-01T01:00:00.000Z' }, async url => {
    assert.equal(new URL(url).searchParams.get('ano'), '2025');
    return json({ dados: [], total: 0 });
  });
  assert.equal(result.status, 'partial'); assert.match(result.warning, /2025/);
});

test('processa mais de cem processos e mantém os detalhes que ainda não couberam na fila da execução', async () => {
  let lists = 0;
  const ids = Array.from({ length: 101 }, (_, index) => index + 1);
  const result = await collectRnSource(input, async url => {
    const u = new URL(url);
    if (u.pathname.endsWith('/processo')) {
      lists++;
      assert.equal(u.searchParams.get('ano'), '2026');
      const page = Number(u.searchParams.get('pagina'));
      return json({ dados: ids.slice(page * 100, page * 100 + 100).map(id => ({ id })), total: ids.length });
    }
    const match = u.pathname.match(/\/processo\/(\d+)(?:\/(documentos|tramitacao))?$/);
    if (match?.[2] === 'documentos') return json({ dados: [], total: 0 });
    if (match?.[2] === 'tramitacao') return json([]);
    if (match) return json({ id: Number(match[1]), ementa: 'Ementa de controle.', propositura: { tipo: { sigla: 'PLC' }, numero: 1, ano: 2026 } });
    return new Response('', { status: 503 });
  }, { maxPages: 2, maxItems: 101 });
  assert.equal(lists, 2); assert.equal(result.status, 'partial');
  assert.equal(result.events.filter(e => e.kind === 'proposal').length, 101);
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.filter(task => task.seed.kind === 'movements' || task.seed.kind === 'documents').length, 202);
});

test('mais de dez documentos públicos viram tarefas retomáveis e bytes separados', async t => {
  const docs = Array.from({ length: 12 }, (_, index) => ({ rowId: index + 1, documentId: 308840 + index }));
  const { fetcher } = fixture(t, {
    docsFor: processId => processId === 64315 ? docs.map(({ rowId, documentId }) => ({ id: rowId, documento: { id: documentId, publico: true, sigiloso: false } })) : [],
    contentFor: documentId => `Texto público ${documentId}`,
    type: 'text/plain; charset=utf-8',
  });
  const result = await collectAll(input, fetcher);
  assert.equal(result.documents.length, 12);
  assert.equal(result.events.filter(e => e.kind === 'publication').length, 0);
  assert.match(result.events.find(e => e.sourceEventId === 'proposal:64315').body, /Texto público/);
  assert.equal(new Set(result.documents.map(doc => doc.id)).size, 12);
  assert.ok(result.documents.every(doc => doc.kind === 'act-attachment' && doc.rawContentBase64));
});

test('vários documentos consolidados mantêm corpos, identidades originais e referências completas', async t => {
  const { fetcher } = fixture(t, {
    docsFor: processId => processId === 64315 ? [
      { id: 1, documento: { id: 308840, publico: true, sigiloso: false } },
      { id: 2, documento: { id: 308841, publico: true, sigiloso: false } },
    ] : [],
    contentFor: documentId => documentId === 308840 ? 'saúde' : 'mental',
    type: 'text/plain; charset=utf-8',
    dataEntrada: '2026-11-24T13:00:00.000Z',
    movements: [],
  });
  const first = await collectRnSource(input, fetcher);
  let state = { ...input.state, sourceCheckpoint: first.sourceCheckpoint };
  const listing = await collectRnSource({ ...input, state }, fetcher);
  state = { ...state, sourceCheckpoint: listing.sourceCheckpoint };
  const result = await collectRnSource({ ...input, state }, fetcher, { maxDocuments: 2 });
  const proposal = result.events.find(event => event.sourceEventId === 'proposal:64315');
  const moves = result.events.filter(event => event.subjectId === '64315' && event.kind === 'movement');
  assert.match(proposal.body, /saúde\s+—\s+mental/);
  assert.equal(proposal.occurredAt, '2026-11-24T13:00:00.000Z');
  assert.equal(proposal.rawPayload.bodyDerivedFrom, 'act-attachment');
  assert.deepEqual(new Set(proposal.rawPayload.relatedDocuments.map(ref => ref.sourceDocumentId)), new Set(result.documents.map(doc => doc.id)));
  assert.deepEqual(new Set(proposal.rawPayload.relatedDocuments.map(ref => ref.contentSha256)), new Set(result.documents.map(doc => doc.contentSha256)));
  assert.equal(moves.length, 0);
  assert.equal(matchExpressions(['saúde', 'mental'], [proposal.body]).length, 2);
  assert.deepEqual(matchExpressions(['saúde mental'], [proposal.body]), []);
  const revision = interestRevision(['saúde', 'mental']);
  const evaluation = evaluateSourceResponse({ sourceId: 'rn', priorState: { baselineAt: '2026-11-24T12:00:00.000Z', interestRevision: revision },
    expressions: ['saúde', 'mental'], interestRevision: revision, result, knownEventIds: new Set(), now: input.now });
  assert.equal(evaluation.occurrences.length, 1);
  assert.equal(evaluation.occurrences[0].matchedTerms.length, 2);
});

test('falha de documento permanece na fila mesmo quando some da próxima listagem anual', async t => {
  const { fetcher, calls, options } = fixture(t, { failBodyOnce: 308840 });
  const first = await collectRnSource(input, fetcher);
  let state = { ...input.state, sourceCheckpoint: first.sourceCheckpoint };
  const second = await collectRnSource({ ...input, state }, fetcher);
  state = { ...state, sourceCheckpoint: second.sourceCheckpoint };
  const third = await collectRnSource({ ...input, state }, fetcher);
  assert.ok(JSON.parse(third.sourceCheckpoint).pending.some(task => task.seed.kind === 'document' && task.seed.documentId === '308840'));
  const listingCalls = calls.filter(call => new URL(call).pathname.endsWith('/processo')).length;
  options.empty = true;
  const fourth = await collectRnSource({ ...input, state: { ...state, sourceCheckpoint: third.sourceCheckpoint } }, fetcher);
  assert.equal(calls.filter(call => new URL(call).pathname.endsWith('/processo')).length, listingCalls);
  assert.ok(fourth.documents?.some(doc => doc.metadata.documentId === '308840'));
  assert.ok(fourth.events.some(event => event.sourceEventId === 'proposal:64315'));
});

test('falha de detalhe mantém o processo na fila depois que ele some da listagem', async t => {
  const { fetcher, calls, options } = fixture(t, { failDetail: true });
  const first = await collectRnSource(input, fetcher);
  let state = { ...input.state, sourceCheckpoint: first.sourceCheckpoint };
  const listingCalls = calls.filter(call => new URL(call).pathname.endsWith('/processo')).length;
  options.empty = true;
  options.failDetail = false;
  const resumed = await collectRnSource({ ...input, state }, fetcher);
  state = { ...state, sourceCheckpoint: resumed.sourceCheckpoint };
  await collectRnSource({ ...input, state }, fetcher);
  assert.ok(resumed.events.some(event => event.subjectId === '64315' && event.kind === 'proposal'));
  assert.equal(calls.filter(call => new URL(call).pathname.endsWith('/processo')).length, listingCalls);
});

test('ano da paginação permanece congelado ao retomar depois da virada do ano', async () => {
  const ids = Array.from({ length: 101 }, (_, index) => index + 1);
  let lists = 0;
  const fetcher = async url => {
    const u = new URL(url);
    if (u.pathname.endsWith('/processo')) {
      lists++;
      assert.equal(u.searchParams.get('ano'), '2026');
      const page = Number(u.searchParams.get('pagina'));
      return json({ dados: ids.slice(page * 100, page * 100 + 100).map(id => ({ id })), total: ids.length });
    }
    if (/\/processo\/\d+$/.test(u.pathname)) return new Response('', { status: 503 });
    throw Error(`URL inesperada ${u.href}`);
  };
  const first = await collectRnSource(input, fetcher, { maxPages: 1, maxItems: 1 });
  assert.equal(JSON.parse(first.sourceCheckpoint).annualYear, '2026');
  await collectRnSource({ now: '2027-01-01T14:00:00.000Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, fetcher, { maxPages: 1, maxItems: 1 });
  assert.equal(lists, 2);
});

test('checkpoint adulterado não baixa documento sem flags públicas confirmadas', async t => {
  const { fetcher, calls } = fixture(t);
  const checkpoint = JSON.stringify({ version: 1, source: 'rn', from: '2026-11-24', through: '2026-11-25', page: 0, seen: [], listingComplete: true,
    pending: [{ id: 'document:64315:308840', seed: { kind: 'document', processId: '64315', documentId: '308840', annualYear: '2026' }, progress: {} }] });
  await collectRnSource({ ...input, state: { ...input.state, sourceCheckpoint: checkpoint } }, fetcher);
  assert.equal(calls.some(call => call.includes('/conteudo')), false);
});

test('corpo público acima de 80 mil caracteres permanece integral com documento bruto separado', async t => {
  const { fetcher } = fixture(t, { type: 'text/plain', body: 'a'.repeat(300_000) });
  const result = await collectAll(input, fetcher);
  const event = result.events.find(e => e.sourceEventId === 'proposal:64315');
  assert.equal(event.body.length, 300_000);
  assert.equal(Buffer.from(result.documents[0].rawContentBase64, 'base64').length, 300_000);
  assert.equal(result.documents[0].contentSha256, createHash('sha256').update('a'.repeat(300_000)).digest('hex'));
  assert.doesNotMatch(result.warning, /truncado|orçamento.*inline/i);
});

test('não interpreta texto público com bytes UTF-8 ilegíveis', async t => {
  const { fetcher } = fixture(t, { type: 'text/plain; charset=utf-8', bytes: Buffer.from([0xc3, 0x28]) });
  const result = await collectAll(input, fetcher);
  const event = result.events.find(e => e.sourceEventId === 'proposal:64315');
  assert.equal(event.body, ''); assert.match(result.warning, /extrair|ilegível/i);
  assert.equal(result.documents[0].contentSha256, createHash('sha256').update(Buffer.from([0xc3, 0x28])).digest('hex'));
  assert.equal(Buffer.from(result.documents[0].rawContentBase64, 'base64').toString('hex'), 'c328');
});

test('PDF posterior enriquece a proposta com a mesma identidade e gera uma ocorrência deduplicável', async t => {
  const term = 'exclusive legislative expression';
  const revision = interestRevision([term]);
  const { fetcher } = fixture(t, { dataEntrada: '2026-11-24T13:00:00.000Z', movements: [], type: 'text/plain', body: `Public ${term}.` });
  let state = { baselineAt: '2026-11-24T12:00:00.000Z', interestRevision: revision };
  const knownEventIds = new Set();
  const collectAndEvaluate = async () => {
    const result = await collectRnSource({ ...input, state }, fetcher);
    const evaluation = evaluateSourceResponse({ sourceId: 'rn', priorState: state, expressions: [term], interestRevision: revision,
      result, knownEventIds, now: input.now });
    state = evaluation.state;
    for (const occurrence of evaluation.occurrences) knownEventIds.add(occurrence.eventId);
    return { result, evaluation };
  };

  const first = await collectAndEvaluate();
  const original = first.result.events.find(event => event.sourceEventId === 'proposal:64315');
  assert.equal(original.body, '');
  assert.equal(first.evaluation.occurrences.length, 0);

  const second = await collectAndEvaluate();
  assert.equal(second.evaluation.occurrences.length, 0);
  const enriched = await collectAndEvaluate();
  const matched = enriched.result.events.find(event => event.subjectId === '64315' && event.sourceEventId === 'proposal:64315');
  assert.equal(matched.body, `Public ${term}.`);
  assert.equal(matched.occurredAt, '2026-11-24T13:00:00.000Z');
  assert.equal(enriched.evaluation.occurrences.length, 1);
  assert.equal(enriched.evaluation.occurrences[0].sourceEventId, original.sourceEventId);

  const repeated = await collectAndEvaluate();
  assert.equal(repeated.evaluation.occurrences.length, 0);
});

test('fila RN cheia não marca como visto um processo que não conseguiu enfileirar',async()=>{
 const ids=Array.from({length:50_000},(_,n)=>String(n+1));
 const state={version:1,source:'rn',from:'2026-11-24',through:'2026-11-25',page:0,seen:ids,listingComplete:false,pending:ids.map(processId=>({id:`proposal:${processId}`,seed:{kind:'proposal',processId,annualYear:'2026'},progress:{}}))};
 const result=await collectRnSource({...input,state:{sourceCheckpoint:JSON.stringify(state)}},async url=>new URL(url).pathname.endsWith('/processo')?json({dados:[{id:900001}],total:50_001}):new Response('',{status:503}),{maxItems:1,maxPages:1,maxRequests:2});
 const saved=JSON.parse(result.sourceCheckpoint);
 assert.ok(!saved.seen.includes('900001')||saved.pending.some(task=>task.seed.processId==='900001'),'processo omitido não pode ser promovido a já visto');
 assert.equal(saved.pending.length,50_000);
});

test('expansão RN de dois processos em subtarefas não ultrapassa o teto nem perde os pais',async()=>{
 const ids=Array.from({length:50_000},(_,n)=>String(n+1));
 const state={version:1,source:'rn',from:'2026-11-24',through:'2026-11-25',page:0,seen:ids,listingComplete:true,pending:ids.map(processId=>({id:`proposal:${processId}`,seed:{kind:'proposal',processId,annualYear:'2026'},progress:{}}))};
 const r=await collectRnSource({...input,state:{sourceCheckpoint:JSON.stringify(state)}},async url=>{const id=Number(new URL(url).pathname.match(/\/processo\/(\d+)$/)?.[1]);assert.ok(id);return json({id,dataEntrada:'2026-11-25T13:00:00Z',ementa:'Ementa pública',propositura:{tipo:{sigla:'PL'},numero:id,ano:2026}});},{maxItems:2});
 const pending=JSON.parse(r.sourceCheckpoint).pending;assert.equal(pending.length,50_000);assert.ok(pending.some(t=>t.id==='proposal:1'));assert.ok(pending.some(t=>t.id==='proposal:2'));
});
