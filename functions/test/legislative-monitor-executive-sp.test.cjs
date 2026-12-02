const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const modulePath = process.env.MANDATO_EXEC_SP_TEST_MODULE || '../lib/legislative-monitor-executive-sp';
const corePath = process.env.MANDATO_EXEC_SP_CORE_TEST_MODULE || '../lib/legislative-monitor-core';
const { collectExecutiveSpSource } = require(modulePath);
const { matchExpressions, evaluateSourceResponse, UNCONFIRMED_ISSUER_WARNING } = require(corePath);
const { syntheticScannedPdf, nativeTextAndBlankPagePdf } = require('./official-pdf-fixtures.cjs');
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

test('DOE-SP não transforma identidade divergente, anexo não lido nem emissor desconhecido em cobertura confirmada', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(1), row(2)] : url.searchParams.get('JournalId') === EMP ? [row(3, EMP)] : [], 1, url.searchParams.get('JournalId') === EXEC ? 2 : url.searchParams.get('JournalId') === EMP ? 1 : 0, 100));
    const n = Number(url.pathname.split('-').at(-1));
    if (n === 1) return json({ ...detail(1), id: id(99) });
    if (n === 2) return json({ ...detail(2), attachments: [{ url: 'https://doe.sp.gov.br/anexo.pdf' }] });
    return json({ ...detail(3, EMP), section: 'Empresa Particular Ltda', secondLevelSectionName: 'Atos Empresariais' });
  });
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 1);
  assert.equal(result.events[0].subjectId, id(3));
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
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
      if (url.searchParams.get('FromDate') === url.searchParams.get('ToDate')) return json(listing([], 1, 0, 100));
      const p = Number(url.searchParams.get('PageNumber'));
      return json(listing(Array.from({ length: 100 }, (_, n) => row((p - 1) * 100 + n + 1)), p, 300, 100));
    }
    return json(detail(Number(url.pathname.split('-').at(-1))));
  });
  assert.equal(result.events.length, 300);
  assert.equal(result.sourceCheckpoint, '');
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
  const checkpoint = JSON.parse(retry.sourceCheckpoint);
  assert.ok(checkpoint.pending.some(task => task.id === id(1)));
  assert.equal(checkpoint.pending.find(task => task.id === id(1)).progress.lastFailure, 'detail-http-5xx');
});

test('DOE-SP respeita Retry-After oficial em HTTP 429 sem perder a tarefa', async () => {
  let calls = 0;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(50)] : []));
    calls++;
    return calls === 1
      ? new Response('', { status: 429, headers: { 'retry-after': '120' } })
      : json(detail(50));
  };
  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher);
  const pending = JSON.parse(first.sourceCheckpoint).pending[0];
  assert.equal(pending.progress.lastFailure, 'detail-http-429');
  assert.equal(pending.progress.retryAfter, '2026-11-26T16:02:00.000Z');
  const early = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now: '2026-11-26T16:01:59Z' }, fetcher);
  assert.equal(calls, 1);
  const retried = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: early.sourceCheckpoint }, now: '2026-11-26T16:02:00Z' }, fetcher);
  assert.equal(calls, 2);
  assert.ok(retried.events.some(event => event.subjectId === id(50)));
});

test('DOE-SP respeita Retry-After de 429 na paginação diária e preserva a página', async () => {
  let dailyCalls = 0;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const dailyExec = url.searchParams.get('JournalId') === EXEC && url.searchParams.get('FromDate') === url.searchParams.get('ToDate');
      if (dailyExec && ++dailyCalls === 1) return new Response('', { status: 429, headers: { 'retry-after': '120' } });
      return json(listing([], 1, 0, 100));
    }
    throw new Error('Nenhum detalhe esperado.');
  };
  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher);
  assert.equal(JSON.parse(first.sourceCheckpoint).journals[0].daily.retryAfter, '2026-11-26T16:02:00.000Z');
  const early = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now: '2026-11-26T16:01:59Z' }, fetcher);
  assert.equal(dailyCalls, 1);
  assert.ok(JSON.parse(early.sourceCheckpoint).journals[0].daily.retryAfter);
  const resumed = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: early.sourceCheckpoint }, now: '2026-11-26T16:02:00Z' }, fetcher);
  assert.equal(dailyCalls, 2);
  assert.equal(resumed.sourceCheckpoint, '');
});

test('DOE-SP distingue resposta JSON inválida e URL pública inválida na fila', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(60), row(61)] : [], 1, url.searchParams.get('JournalId') === EXEC ? 2 : 0, 100));
    if (url.pathname.endsWith(id(61))) return new Response('{', { headers: { 'content-type': 'application/json' } });
    return json({ ...detail(60), slug: '../fora-do-portal' });
  }, { maxItems: 10 });
  const causes = JSON.parse(result.sourceCheckpoint).pending.map(task => task.progress.lastFailure).sort();
  assert.deepEqual(causes, ['detail-json-invalid', 'detail-url-invalid']);
  assert.match(JSON.parse(result.sourceCheckpoint).pending.find(task => task.id === id(60)).progress.detailEvidence.contentSha256, /^[a-f0-9]{64}$/);
});

test('DOE-SP codifica acentos e espaços de slug oficial sem rejeitar o ato', async () => {
  const catalog = { ...row(62), slug: 'executivo/saúde/ato com espaço' };
  const article = { ...detail(62), slug: catalog.slug };
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    return json(article);
  }, { maxItems: 10 });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].url, 'https://doe.sp.gov.br/executivo/sa%C3%BAde/ato%20com%20espa%C3%A7o');
});

test('DOE-SP registra limites exatos de 12 MB do detalhe e 10 MB do PDF sem descartar tarefas', async () => {
  const detailBody = { ...detail(70), content: `<p>${'x'.repeat(12_000_000)}</p>` };
  const oversizedPdf = Buffer.alloc(10_000_001, 0x20);
  Buffer.from('%PDF-1.4').copy(oversizedPdf);
  const catalog = [row(70), { ...row(71), attachments: [{ id: id(71), name: 'grande.pdf', position: 0 }] }];
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? catalog : [], 1, url.searchParams.get('JournalId') === EXEC ? 2 : 0, 100));
    if (url.pathname.includes('downloadattachment')) return new Response(oversizedPdf, { headers: { 'content-type': 'application/pdf', 'content-length': String(oversizedPdf.length) } });
    return url.pathname.endsWith(id(70)) ? json(detailBody) : json({ ...detail(71), attachments: [{ id: id(71), name: 'grande.pdf', position: 0 }] });
  }, { maxItems: 10 });
  const pending = JSON.parse(result.sourceCheckpoint).pending;
  const causes = pending.map(task => task.progress.lastFailure).sort();
  assert.deepEqual(causes, ['attachment-file-over-10mb', 'detail-source-over-12mb']);
  assert.equal(pending.find(task => task.id === id(71)).progress.attachmentFailures[0].declaredContentLength, oversizedPdf.length);
});

test('DOE-SP mede o bundle JSON integral de anexos sem stringify repetido nem truncamento', async () => {
  const catalog = { ...row(75), title: 'Ato com dois anexos de teste' };
  const binary = pdf('Texto SUS');
  const attachments = [id(750), id(751)].map((attachmentId, position) => ({ id: attachmentId, name: `anexo-${position}.pdf`, position }));
  const documents = attachments.map(attachment => ({
    id: attachment.id,
    url: `https://do-api-web-search.doe.sp.gov.br/v2/publications/attachment/downloadattachment/${attachment.id}`,
    contentType: 'application/pdf',
    contentSha256: createHash('sha256').update(binary).digest('hex'),
    rawContentBase64: binary.toString('base64'),
  }));
  const observedBytes = Buffer.byteLength(JSON.stringify(documents));
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(75), title: catalog.title, content: '<p>Texto oficial.</p>', attachments });
  }, { maxItems: 10, maxAttachmentEvidenceBytes: observedBytes - 1 });
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  const task = checkpoint.pending.find(item => item.id === id(75));
  assert.ok(task, JSON.stringify({ pendingIds: checkpoint.pending.map(item => item.id), eventCount: result.events.length, docs: result.events[0]?.rawPayload?.documents?.length, actualBytes: result.events[0]?.evidence?.rawContentBase64?.length }));
  assert.equal(task.progress.lastFailure, 'attachment-bundle-over-10mb');
  assert.equal(task.progress.attachmentFailures[0].observedEvidenceBytes, observedBytes);
  assert.equal(task.progress.attachmentFailures[0].maxEvidenceBytes, observedBytes - 1);
});

test('DOE-SP mede o bloco que ultrapassa o limite em resposta sem Content-Length', async () => {
  const catalog = { ...row(72), title: 'Ato de teste com anexo' };
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(new ReadableStream({
      start(controller) { controller.enqueue(Buffer.from('%PDF')); controller.enqueue(Buffer.from('-1.4')); controller.close(); },
    }), { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(72), title: catalog.title, attachments: [{ id: id(72), name: 'ato.pdf', position: 0 }] });
  }, { maxItems: 10, maxAttachmentBytes: 5 });
  const task = JSON.parse(result.sourceCheckpoint).pending.find(item => item.id === id(72));
  assert.equal(task.progress.lastFailure, 'attachment-file-over-10mb');
  assert.equal(task.progress.attachmentFailures[0].observedBytes, 8);
  assert.equal(task.progress.attachmentFailures[0].declaredContentLength, undefined);
});

test('DOE-SP registra MIME e classe do detalhe inválido sem guardar corpo nem mensagem', async () => {
  const catalog = { ...row(73), title: 'Ato de resposta HTML' };
  const body = '<html>resposta inválida</html>';
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    if (url.pathname.endsWith(id(73))) return new Response(body, { headers: { 'content-type': 'text/html', 'content-length': String(Buffer.byteLength(body)) } });
    return json(detail(73));
  }, { maxItems: 10 });
  const task = JSON.parse(result.sourceCheckpoint).pending.find(item => item.id === id(73));
  assert.equal(task.progress.lastFailure, 'detail-json-invalid');
  assert.equal(task.progress.detailEvidence.contentType, 'text/html');
  assert.equal(task.progress.detailEvidence.declaredContentLength, Buffer.byteLength(body));
  assert.equal(task.progress.detailEvidence.errorName, 'SourceResponseError');
  assert.equal(Object.hasOwn(task.progress.detailEvidence, 'message'), false);
});

test('DOE-SP registra o comprimento completo do texto retido sem truncá-lo', async () => {
  const catalog = { ...row(74), title: 'Ato com texto acima do limite de teste' };
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    return json({ ...detail(74), title: catalog.title, content: '<p>123456</p>', attachments: [] });
  }, { maxItems: 10, maxEventBodyCharacters: 5 });
  const task = JSON.parse(result.sourceCheckpoint).pending.find(item => item.id === id(74));
  assert.equal(task.progress.lastFailure, 'detail-text-over-2m-characters');
  assert.equal(task.progress.detailEvidence.bodyCharacters, 6);
  assert.equal(task.progress.detailEvidence.maxBodyCharacters, 5);
});

test('DOE-SP mede evidência total do ato em bytes e conserva a causa da pendência', async () => {
  const catalog = { ...row(76), title: 'Ato com evidência acima do limite de ensaio' };
  const detailData = { ...detail(76), title: catalog.title };
  const serialized = JSON.stringify(detailData);
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    return json(detailData);
  }, { maxItems: 10, maxEventEvidenceBytes: 100 });
  const task = JSON.parse(result.sourceCheckpoint).pending.find(item => item.id === id(76));
  assert.equal(task.progress.lastFailure, 'detail-evidence-over-12mb');
  assert.equal(task.progress.detailEvidence.observedEvidenceBytes, Buffer.byteLength(serialized));
  assert.equal(task.progress.detailEvidence.maxEvidenceBytes, 100);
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

test('DOE-SP usa a hierarquia oficial da listagem quando o detalhe do ato omite os campos do órgão', async () => {
  const catalog = { ...row(41), hierarchy: 'Executivo > Atos Normativos > Secretaria da Saúde' };
  const article = { ...detail(41) };
  delete article.firstLevelSectionName;
  delete article.secondLevelSectionName;
  delete article.section;
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [catalog] : []));
    return json(article);
  }, { maxItems: 10 });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].subjectId, id(41));
  assert.equal(result.events[0].occurredOn, '2026-11-23');
});

test('DOE-SP exclui emissor privado e exibe órgão não confirmado em grupo separado', async () => {
  const catalog = [
    { ...row(42, EMP), hierarchy: 'Empresarial > Atos Empresariais > Empresa privada de exemplo' },
    { ...row(43, EMP), hierarchy: 'Empresarial > Atos Empresariais > Agência Estadual de Inovação' },
  ];
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EMP ? catalog : [], 1, url.searchParams.get('JournalId') === EMP ? 2 : 0, 2));
    const n = url.pathname.endsWith(id(42)) ? 42 : 43;
    return json({ ...detail(n, EMP), firstLevelSectionName: 'Atos Empresariais', secondLevelSectionName: n === 42 ? 'Empresa privada de exemplo' : 'Agência Estadual de Inovação', section: n === 42 ? 'Empresa privada de exemplo' : 'Diretoria de projetos' });
  };
  const result = await collectExecutiveSpSource({ state: base(), now }, fetcher, { maxItems: 10 });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].subjectId, id(43));
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
  assert.ok(result.events[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  assert.match(result.events[0].url, /^https:\/\/doe\.sp\.gov\.br\//);
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.ok(checkpoint.seen.some(value => value.includes(id(42))));
  assert.deepEqual(checkpoint.pending, []);
});

test('DOE-SP exclui outro Poder e emite ato de órgão não confirmado sem afirmar Executivo', async () => {
  const catalog = [1, 2].map(n => ({ ...row(n), date: '2026-11-26T12:00:00' }));
  catalog[1].hierarchy = 'Executivo > Atos Normativos > Agência Estadual de Inovação';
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
  assert.equal(first.events.length, 1);
  assert.equal(first.events[0].subjectId, id(2));
  assert.equal(first.events[0].issuerConfirmation, 'unconfirmed');
  assert.ok(first.events[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  assert.equal(first.sourceCheckpoint, '');
  assert.equal(first.events.some(event => event.subjectId === id(1)), false);

  const second = await collectExecutiveSpSource({
    state: base(),
    now: '2026-11-26T18:00:00Z',
  }, fetcher, { maxItems: 10 });
  assert.equal(second.events.length, 1);
  assert.equal(second.events[0].issuerConfirmation, 'unconfirmed');
  assert.equal(detailRequests.get(1), 2, 'out-of-scope acts do not become events in later on-demand queries');
  assert.equal(detailRequests.get(2), 2, 'unconfirmed acts are re-evaluated as new on-demand results');
  assert.equal(second.sourceCheckpoint, '');
});

test('DOE-SP mantém pendentes texto vazio e anexo ilegível mesmo com órgão não confirmado', async () => {
  const catalog = [77, 78].map(n => ({ ...row(n), hierarchy: 'Executivo > Atos Normativos > Agência Estadual de Inovação' }));
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? catalog : [], 1, url.searchParams.get('JournalId') === EXEC ? 2 : 0, 100));
    if (url.pathname.includes('downloadattachment')) return new Response('', { status: 503, headers: { 'content-type': 'text/plain' } });
    const n = url.pathname.endsWith(id(77)) ? 77 : 78;
    return json({
      ...detail(n),
      title: `Ato ${n}`,
      secondLevelSectionName: 'Agência Estadual de Inovação',
      section: 'Diretoria de projetos',
      content: n === 77 ? '' : '<p>Texto administrativo confirmado no ato.</p>',
      attachments: n === 78 ? [{ id: id(780), name: 'anexo.pdf', position: 0 }] : [],
    });
  };
  const result = await collectExecutiveSpSource({ state: base(), now }, fetcher, { maxItems: 10 });
  const checkpoint = JSON.parse(result.sourceCheckpoint);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].subjectId, id(78));
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
  assert.deepEqual(checkpoint.pending.map(task => [task.id, task.progress.lastFailure]).sort(), [
    [id(77), 'detail-text-empty'],
    [id(78), 'attachment-http-5xx'],
  ]);
});

test('DOE-SP encerra paginação com cursor vazio quando catálogo e fila terminam mesmo com aviso de escopo', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const rows = url.searchParams.get('JournalId') === EXEC ? [{ ...row(44), date: '2026-11-26T12:00:00' }] : [];
      return json(listing(rows, 1, rows.length, 100));
    }
    return json({ ...detail(44), date: '2026-11-26', secondLevelSectionName: 'Tribunal de Justiça de São Paulo', section: 'Tribunal de Justiça' });
  }, { maxListPages: 3 });
  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, '');
  assert.match(result.warning, /associação|outro Poder/);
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

test('DOE-SP mantém a página diária quando a fonte devolve os mesmos IDs em outra ordem', async () => {
  const hashIds = ids => createHash('sha256').update(JSON.stringify(ids)).digest('hex');
  const dailyIds = [1, 2, 3, 4, 5, 6].map(id);
  const sourceCheckpoint = JSON.stringify({
    version: 1,
    source: 'executivo-sp',
    from: '2026-11-23',
    through: '2026-11-26',
    page: 0,
    seen: [],
    listingComplete: false,
    pending: [],
    journals: [
      {
        id: EXEC,
        page: 1,
        total: 0,
        pages: 0,
        hashes: [],
        ids: [],
        complete: false,
        from: '2026-11-23',
        through: '2026-11-26',
        ranges: [],
        windowIds: [],
        daily: {
          day: '2026-11-26',
          page: 3,
          total: 6,
          pages: 3,
          firstPageIds: dailyIds.slice(0, 2),
          hashes: [hashIds(dailyIds.slice(0, 2)), hashIds(dailyIds.slice(2, 4))],
          ids: dailyIds.slice(0, 4),
          complete: false,
        },
      },
      ...[EMP, JUCESP].map(id => ({ id, page: 1, hashes: [], ids: [], complete: true, from: '2026-11-23', through: '2026-11-26', ranges: [], windowIds: [] })),
    ],
  });
  const result = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint }, now }, async input => {
    const url = new URL(input);
    if (!url.pathname.includes('advanced-search')) return json(detail(5));
    if (url.searchParams.get('FromDate') === '2026-11-26' && url.searchParams.get('ToDate') === '2026-11-26') {
      if (url.searchParams.get('JournalId') === EXEC && url.searchParams.get('PageNumber') === '1') {
        return json(listing(dailyIds.slice(0, 2).reverse().map(value => ({ ...row(Number(value.slice(-2))), date: '2026-11-26T00:00:00' })), 1, 6, 2));
      }
      if (url.searchParams.get('JournalId') === EXEC && url.searchParams.get('PageNumber') === '3') {
        return json(listing(dailyIds.slice(4).map(value => ({ ...row(Number(value.slice(-2))), date: '2026-11-26T00:00:00' })), 3, 6, 2));
      }
      return json(listing([], 1, 0, 2));
    }
    return json(listing([], 1, 0, 2));
  }, { pageSize: 2, maxListPages: 2, maxItems: 0 });
  const saved = JSON.parse(result.sourceCheckpoint).journals.find(journal => journal.id === EXEC).daily;
  assert.equal(saved.complete, true);
  assert.equal(saved.ids.length, 6);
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
  const firstTask = JSON.parse(first.sourceCheckpoint).pending.find(task => task.id === id(77));
  assert.ok(firstTask);
  assert.equal(firstTask.progress.lastFailure, 'attachment-http-5xx');
  assert.equal(firstTask.progress.attachmentFailures[0].capturedAt, now);
  assert.equal(firstTask.progress.attachmentFailures[0].code, 'attachment-http-5xx');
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
  const pending = JSON.parse(result.sourceCheckpoint).pending.find(task => task.id === id(1));
  assert.ok(pending);
  assert.equal(pending.progress.lastFailure, 'attachment-mime-invalid');
});

test('DOE-SP diagnostica PDF válido sem texto extraível nem imagem raster', async () => {
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(80)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(pdf(''), { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(80), attachments: [{ id: id(80), name: 'ato.pdf', position: 0 }] });
  });
  const task = JSON.parse(result.sourceCheckpoint).pending.find(item => item.id === id(80));
  assert.equal(task.progress.lastFailure, 'attachment-no-text-no-images');
});

test('DOE-SP mantém OCR opt-in e preserva PDF, hash e aviso de OCR quando ativado', async () => {
  const binary = syntheticScannedPdf();
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(81)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(81), content: '<p>Texto administrativo sem o termo.</p>', attachments: [{ id: id(81), name: 'escaneado.pdf', position: 0 }] });
  };
  const legacy = await collectExecutiveSpSource({ state: base(), now }, fetcher);
  assert.doesNotMatch(legacy.events[0].body, /SUS/);
  const pending = JSON.parse(legacy.sourceCheckpoint).pending.find(task => task.id === id(81));
  assert.equal(pending.progress.lastFailure, 'attachment-image-only-no-text');

  const result = await collectExecutiveSpSource({ state: base(), now }, fetcher, { enableOcr: true });
  assert.match(result.events[0].body, /SUS/);
  assert.ok(result.events[0].coverageWarnings.some(value => /OCR local.*inexatidões/i.test(value)));
  assert.equal(result.events[0].issuerConfirmation, undefined);
  const completed = JSON.parse(result.sourceCheckpoint);
  assert.equal(completed.pending.some(task => task.id === id(81)), false, 'anexo OCR reconhecido sai da fila, mesmo que a paginação diária mantenha checkpoint');
  const attachment = result.events[0].rawPayload.documents[0];
  assert.equal(attachment.contentSha256, createHash('sha256').update(binary).digest('hex'));
  const ocrPage = result.events[0].rawPayload.ocrPages[0];
  assert.equal(ocrPage.attachmentId, id(81));
  assert.equal(ocrPage.pageNumber, 1);
  assert.match(ocrPage.modelSha256, /^[a-f0-9]{64}$/);
  const evidence = JSON.parse(Buffer.from(result.events[0].evidence.rawContentBase64, 'base64'));
  assert.equal(Buffer.from(evidence.documents[0].rawContentBase64, 'base64').equals(binary), true);
  assert.equal(evidence.ocrPages[0].modelSha256, ocrPage.modelSha256);
});

test('DOE-SP conserva páginas OCR em RAM e retoma o PDF após atingir o orçamento por consulta', async () => {
  const binary = syntheticScannedPdf('SAUDE SUS', 3);
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(82)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(82), content: '<p>Texto administrativo sem o termo.</p>', attachments: [{ id: id(82), name: 'escaneado.pdf', position: 0 }] });
  };
  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { enableOcr: true });
  assert.match(first.events[0].body, /SUS/);
  assert.ok(first.events[0].coverageWarnings.some(value => /OCR local.*inexatidões/i.test(value)));
  const firstCheckpoint = JSON.parse(first.sourceCheckpoint);
  const pending = firstCheckpoint.pending.find(task => task.id === id(82));
  assert.ok(pending);
  assert.deepEqual(Object.keys(pending.progress.ocrPagesByAttachment[id(82)].pages).sort(), ['1', '2']);

  const next = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now: '2026-11-26T16:01:00Z' }, fetcher, { enableOcr: true });
  assert.match(next.events[0].body, /SUS/);
  const nextCheckpoint = JSON.parse(next.sourceCheckpoint);
  assert.equal(nextCheckpoint.pending.some(task => task.id === id(82)), false);
  assert.equal(next.events[0].sourceEventId, first.events[0].sourceEventId);
  assert.equal(next.events[0].rawPayload.ocrPages.length, 3);
});

test('DOE-SP mantém página com texto nativo quando outra página sem raster não tem camada extraível', async () => {
  const binary = nativeTextAndBlankPagePdf('TEXTO NATIVO');
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(83)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(83), content: '<p>Cabecalho do ato.</p>', attachments: [{ id: id(83), name: 'misto.pdf', position: 0 }] });
  }, { enableOcr: true });
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].body, /TEXTO NATIVO/);
  assert.ok(result.events[0].coverageWarnings.some(value => /ocr-page-text-unavailable-without-raster/.test(value)));
  const pending = JSON.parse(result.sourceCheckpoint).pending.find(task => task.id === id(83));
  assert.equal(pending.progress.lastFailure, 'attachment-ocr-pending');
});

test('DOE-SP retém todas as páginas OCR reconhecidas ao retomar um anexo com cinco páginas', async () => {
  const binary = syntheticScannedPdf('SAUDE SUS', 5);
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(96)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(96), content: '<p>Texto administrativo.</p>', attachments: [{ id: id(96), name: 'cinco-paginas.pdf', position: 0 }] });
  };
  let state = base(), latest;
  for (let batch = 1; batch <= 3; batch++) {
    latest = await collectExecutiveSpSource({ state, now: `2026-11-26T16:0${batch}:00Z` }, fetcher, { enableOcr: true });
    const checkpoint = JSON.parse(latest.sourceCheckpoint);
    const pending = checkpoint.pending.find(task => task.id === id(96));
    if (batch < 3) assert.equal(Object.keys(pending.progress.ocrPagesByAttachment[id(96)].pages).length, batch * 2);
    else assert.equal(pending, undefined, 'a quinta página deve encerrar o anexo, sem refazer as páginas 3 e 4');
    state = { ...base(), sourceCheckpoint: latest.sourceCheckpoint };
  }
  assert.equal(latest.events[0].rawPayload.ocrPages.length, 5);
});

test('DOE-SP retoma OCR sem esperar uma hora quando o lote acaba antes da primeira página e o ato não tem HTML', async () => {
  const binary = syntheticScannedPdf('SAUDE SUS');
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(84)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(84), content: '', attachments: [{ id: id(84), name: 'escaneado.pdf', position: 0 }] });
  };
  const ocr = require('../lib/official-pdf-ocr');
  const original = ocr.createOfficialPdfOcrSession;
  let first;
  try {
    ocr.createOfficialPdfOcrSession = () => ({ recognizePage: async (_parser, pageNumber) => ({ status: 'page-budget', pageNumber, reason: 'orçamento já consumido por outro ato' }), close: async () => {} });
    first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { enableOcr: true });
  } finally { ocr.createOfficialPdfOcrSession = original; }
  assert.equal(first.events.length, 0);
  const pending = JSON.parse(first.sourceCheckpoint).pending.find(task => task.id === id(84));
  assert.ok(!pending.progress.retryAfter || Date.parse(pending.progress.retryAfter) <= Date.parse(now));
  assert.equal(pending.progress.lastFailure, 'attachment-ocr-pending');
  const next = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now: '2026-11-26T16:01:00Z' }, fetcher, { enableOcr: true });
  assert.ok(next.events.some(event => /SUS/.test(event.body)));
});

test('consulta efêmera processa PDF maior sem duplicar binário na evidência e preserva hash e texto', async () => {
  const original = pdf('SUS no anexo oficial.').toString('latin1');
  const xrefAt = original.indexOf('xref\n'), padding = '%' + 'x'.repeat(15_000_000) + '\n';
  const padded = original.slice(0, xrefAt) + padding + original.slice(xrefAt);
  const binary = Buffer.from(padded.replace(/startxref\n\d+/, () => 'startxref\n' + (xrefAt + padding.length)), 'latin1');
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(85)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf', 'content-length': String(binary.length) } });
    return json({ ...detail(85), content: '<p>Texto administrativo.</p>', attachments: [{ id: id(85), name: 'grande.pdf', position: 0 }] });
  }, { includeRawEvidence: false, maxAttachmentBytes: 24_000_000, maxAttachmentEvidenceBytes: 10_000 });
  assert.equal(result.events.length, 1); assert.match(result.events[0].body, /SUS no anexo/);
  assert.equal(result.events[0].evidence.rawContentBase64, undefined);
  assert.equal(result.events[0].rawPayload.documents[0].contentSha256, createHash('sha256').update(binary).digest('hex'));
  assert.match(result.events[0].rawPayload.documents[0].url, /^https:\/\//);
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === id(85)), false);
});

test('DOE-SP recupera uma falha de conexão transitória sem omitir o ato nem ampliar o orçamento', async () => {
  let detailReads = 0;
  const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(86)] : []));
    if (!detailReads++) throw new TypeError('fetch failed');
    return json(detail(86));
  });
  assert.equal(detailReads, 2); assert.equal(result.events.length, 1);
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === id(86)), false);
});

test('DOE-SP só encerra a janela depois de ler a última página diária, mesmo com histórico completo', async () => {
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const page = Number(url.searchParams.get('PageNumber'));
      if (url.searchParams.get('JournalId') !== EXEC) return json(listing([], page, 0, 1));
      if (url.searchParams.get('FromDate') === '2026-11-26') return json(listing([{ ...row(100 + page), date: '2026-11-26T00:00:00' }], page, 4, 1));
      return json(listing([row(1)], 1, 1, 1));
    }
    const number = Number(url.pathname.split('-').at(-1));
    return json({ ...detail(number), ...(number > 100 ? { date: '2026-11-26' } : {}) });
  };
  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { pageSize: 1, maxListPages: 3, maxItems: 10 });
  assert.ok(first.sourceCheckpoint, 'a quarta página diária ainda não foi lida');
  const daily = JSON.parse(first.sourceCheckpoint).journals.find(journal => journal.id === EXEC).daily;
  assert.equal(daily.complete, false); assert.equal(daily.page, 4);
  const next = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now: '2026-11-26T16:01:00Z' }, fetcher, { pageSize: 1, maxListPages: 3, maxItems: 10 });
  assert.ok(next.events.some(event => event.subjectId === id(104)));
  assert.equal(next.sourceCheckpoint, '');
});

test('DOE-SP cancela corpos de erro HTTP e de MIME inválido antes de liberar o transporte', async () => {
  for (const invalid of [{ status: 503, type: 'application/json' }, { status: 200, type: 'text/html' }]) {
    let returned = 0, cancelled = 0;
    await collectExecutiveSpSource({ state: base(), now }, async () => {
      returned++;
      const response = new Response('synthetic-error', { status: invalid.status, headers: { 'content-type': invalid.type } });
      response.body.cancel = async () => { cancelled++; };
      return response;
    });
    assert.ok(returned > 0); assert.equal(cancelled, returned);
  }
});

test('DOE-SP retoma orçamento interno no lote seguinte sem converter a tarefa em falha HTTP por uma hora', async () => {
  let requests = 0;
  const rows = Array.from({ length: 350 }, (_, index) => row(1000 + index));
  const fetcher = async input => {
    requests++;
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      const items = url.searchParams.get('JournalId') === EXEC && url.searchParams.get('FromDate') !== '2026-11-26' ? rows : [];
      const page = Number(url.searchParams.get('PageNumber'));
      return json(listing(items.slice((page - 1) * 100, page * 100), page, items.length, 100));
    }
    if (url.pathname.includes('downloadattachment')) return new Response('synthetic-unavailable', { status: 503 });
    const n = Number(url.pathname.split('/').at(-1).slice(-12));
    return json({ ...detail(n), attachments: [{ id: id(n), name: 'synthetic.pdf', position: 0 }] });
  };
  const first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { maxItems: 350, pageSize: 100 });
  const pending = JSON.parse(first.sourceCheckpoint).pending;
  const budgetTasks = pending.filter(task => task.progress.lastFailure === 'detail-execution-budget' || task.progress.lastFailure === 'attachment-execution-budget');
  assert.equal(requests, 400);
  assert.ok(budgetTasks.length > 0, 'esgotar o lote é diferente de erro da fonte');
  assert.ok(budgetTasks.every(task => !task.progress.retryAfter));
  assert.ok(pending.filter(task => task.progress.lastFailure === 'attachment-http-5xx').every(task => Date.parse(task.progress.retryAfter) > Date.parse(now)));
  const next = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now }, fetcher, { maxItems: 350, pageSize: 100 });
  const remaining = JSON.parse(next.sourceCheckpoint).pending;
  assert.ok(budgetTasks.every(task => !remaining.some(item => item.id === task.id && /execution-budget/.test(item.progress.lastFailure || ''))));
});

test('DOE-SP pode reconhecer até oito páginas por lote interativo mantendo o orçamento padrão separado', async () => {
  const binary = syntheticScannedPdf('SAUDE SUS', 7);
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(97)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(97), attachments: [{ id: id(97), name: 'sete-paginas.pdf', position: 0 }] });
  };
  const result = await collectExecutiveSpSource({ state: base(), now }, fetcher, { enableOcr: true, maxOcrPages: 8 });
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === id(97)), false);
  assert.equal(result.events[0].rawPayload.ocrPages.length, 7);
});

test('DOE-SP não reinicia o catálogo de uma consulta concluída enquanto resta anexo aguardando retentativa', async () => {
  let listings = 0, details = 0;
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) {
      listings++;
      const rows = url.searchParams.get('JournalId') === EXEC && url.searchParams.get('FromDate') <= '2026-11-23' ? [row(98)] : [];
      return json(listing(rows));
    }
    if (url.pathname.includes('downloadattachment')) return new Response('synthetic-unavailable', { status: 503 });
    details++; return json({ ...detail(98), attachments: [{ id: id(98), name: 'unavailable.pdf', position: 0 }] });
  };
  const query = { queryFromDay: '2026-11-23', queryThroughDay: '2026-11-26', now };
  const first = await collectExecutiveSpSource({ ...query, state: base() }, fetcher);
  const firstState = JSON.parse(first.sourceCheckpoint);
  assert.equal(firstState.listingComplete, true);
  const firstListings = listings;
  const next = await collectExecutiveSpSource({ ...query, state: { ...base(), sourceCheckpoint: first.sourceCheckpoint } }, fetcher);
  const nextState = JSON.parse(next.sourceCheckpoint);
  assert.equal(nextState.from, '2026-11-23'); assert.equal(nextState.listingComplete, true);
  assert.equal(details, 1); assert.equal(listings, firstListings, 'continuar a mesma consulta não faz outra enumeração');
  assert.equal(next.events.length, 0); assert.equal(nextState.pending.length, 1);
});

test('DOE-SP usa renderização OCR quando o inventário de imagens falha, sem perder o texto oficial', async () => {
  const reader = require('../lib/official-pdf-reader');
  const original = reader.createBoundedOfficialPdfReader;
  reader.createBoundedOfficialPdfReader = async (...args) => { const parser = await original(...args); parser.getImage = async () => { throw Error('synthetic-image-inventory-failure'); }; return parser; };
  const binary = syntheticScannedPdf();
  try {
    const result = await collectExecutiveSpSource({ state: base(), now }, async input => {
      const url = new URL(input);
      if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(99)] : []));
      if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
      return json({ ...detail(99), content: '<p>Texto administrativo.</p>', attachments: [{ id: id(99), name: 'fallback.pdf', position: 0 }] });
    }, { enableOcr: true });
    assert.match(result.events[0].body, /SUS/);
    assert.equal(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === id(99)), false);
    assert.ok(result.events[0].coverageWarnings.some(text => /inventário.*renderiza/i.test(text)));
  } finally { reader.createBoundedOfficialPdfReader = original; }
});

test('DOE-SP continua depois de OCR vazio e recupera as páginas posteriores sem validar a página vazia', async () => {
  const helper = require('../lib/official-pdf-ocr');
  const original = helper.createOfficialPdfOcrSession;
  helper.createOfficialPdfOcrSession = options => {
    const session = original(options);
    return { ...session, recognizePage: async (...args) => { const result = await session.recognizePage(...args); return args[1] === 1 && result.status === 'recognized' ? { ...result, text: '', confidence: 0 } : result; } };
  };
  const binary = syntheticScannedPdf('SAUDE SUS', 3);
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.includes('advanced-search')) return json(listing(url.searchParams.get('JournalId') === EXEC ? [row(100)] : []));
    if (url.pathname.includes('downloadattachment')) return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
    return json({ ...detail(100), content: '<p>Texto administrativo.</p>', attachments: [{ id: id(100), name: 'partial-ocr.pdf', position: 0 }] });
  };
  try {
    const first = await collectExecutiveSpSource({ state: base(), now }, fetcher, { enableOcr: true });
    assert.match(first.events[0].body, /SUS/, 'o OCR vazio da primeira página não elimina o texto da segunda');
    const pending = JSON.parse(first.sourceCheckpoint).pending.find(task => task.id === id(100));
    assert.equal(pending.progress.ocrPagesByAttachment[id(100)].pages['1'].empty, true);
    assert.equal(pending.progress.retryAfter, undefined, 'a terceira página ainda precisa ser lida no próximo lote');
    const next = await collectExecutiveSpSource({ state: { ...base(), sourceCheckpoint: first.sourceCheckpoint }, now }, fetcher, { enableOcr: true });
    assert.deepEqual(next.events[0].rawPayload.ocrPages.map(page => page.pageNumber), [2, 3]);
    assert.ok(next.events[0].coverageWarnings.some(text => /ocr-empty-text/.test(text)));
  } finally { helper.createOfficialPdfOcrSession = original; }
});
