const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectRsSource, rsMonitorSource } = require('../lib/legislative-monitor-rs');

const catalogUrl = 'https://ww4.al.rs.gov.br/legislativo/pesquisa';
const ementasUrl = 'https://ww4.al.rs.gov.br/legislativo/pesquisa/ementas';
const sampleId = '3cf47388-1be5-11f1-a779-3e91954bdd22';

function html(settings) {
  return `<!doctype html><script data-drupal-selector="drupal-settings-json" type="application/json">${JSON.stringify(settings)}</script>`;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const sample = {
  siglaTipoProposicao: 'REQ',
  nroProposicao: 1,
  anoProposicao: 2026,
  proposicaoId: sampleId,
  descricao: 'Entrada',
  codSituacaoProposicao: 'ND',
  dthProtocolo: '09/03/2026',
  dthSituacaoProposicao: '09/03/2026',
  situacoesPorPeriodo: [{ data: '09/03/2026', situacao: 'entrada' }],
};

function listing(rows, total = 5000) {
  return html({ alergs_opine_proposicoes: { proposicoes: rows, totalProposicoes: total } });
}

test('RS usa catálogo limitado, consulta ementa oficial e preserva identidade e datas sem inventar hora', async () => {
  const requests = [];
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    const method = init.method || 'GET';
    requests.push({ url: parsed, method });
    if (parsed.href === catalogUrl && method === 'GET') {
      return new Response(listing([
        { ...sample, proposicaoId: 'older-id', nroProposicao: 2, dthProtocolo: '08/03/2026', dthSituacaoProposicao: '08/03/2026' },
        sample,
      ]), { headers: { 'content-type': 'text/html; charset=UTF-8' } });
    }
    if (parsed.href === ementasUrl && method === 'POST') {
      const body = JSON.parse(init.body);
      assert.equal(body.proposicoes.length, 1);
      assert.deepEqual(body.proposicoes[0], {
        siglaTipoProposicao: 'REQ', nroProposicao: 1, anoProposicao: 2026, proposicaoId: sampleId,
      });
      return json({ ementas: [{
        siglaTipoProposicao: 'REQ', nroProposicao: 1, anoProposicao: 2026,
        proposicaoId: sampleId,
        ementa: 'Leitura e votação do relatório final da comissão especial.',
      }] });
    }
    throw new Error(`Unexpected request ${method} ${parsed.href}`);
  };

  const result = await collectRsSource({ now: '2026-11-25T15:00:00.000Z' }, fetcher, { maxItems: 1 });

  assert.equal(rsMonitorSource.id, 'assembleia-rs');
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /5\.000/);
  assert.match(result.warning, /inteiro teor|arquivos/i);
  assert.deepEqual(requests.map(({ method }) => method), ['GET', 'POST']);
  assert.ok(requests.every(({ url }) => url.origin === 'https://ww4.al.rs.gov.br'));

  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.ok(proposal);
  assert.equal(proposal.subjectId, sampleId);
  assert.equal(proposal.sourceEventId, `proposal:${sampleId}`);
  assert.equal(proposal.title, 'REQ 1/2026');
  assert.equal(proposal.summary, 'Leitura e votação do relatório final da comissão especial.');
  assert.equal(proposal.url, 'https://ww4.al.rs.gov.br/proposicao/REQ/1/2026');
  assert.equal(proposal.occurredOn, '2026-03-09');
  assert.equal(proposal.occurredAt, undefined);
  assert.equal(proposal.evidence.sourceUrl, ementasUrl);
  assert.match(proposal.evidence.contentSha256, /^[a-f0-9]{64}$/);

  const movement = result.events.find(event => event.kind === 'movement');
  assert.ok(movement);
  assert.equal(movement.subjectId, sampleId);
  assert.match(movement.sourceEventId, /^movement:derived:[a-f0-9]{64}$/);
  assert.equal(movement.occurredOn, '2026-03-09');
  assert.equal(movement.occurredAt, undefined);
  assert.equal(movement.content, 'entrada');
  assert.equal(movement.evidence.sourceUrl, catalogUrl);
  assert.equal(movement.rawPayload.movement.identity, 'derived-date-situation');
  assert.ok(result.sourceCheckpoint, 'proposições além do lote ficam na recuperação');
});

test('ementa indisponível mantém a proposição e as situações confirmadas com cobertura parcial', async () => {
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.href === catalogUrl && (init.method || 'GET') === 'GET') {
      return new Response(listing([sample], 1), { headers: { 'content-type': 'text/html; charset=UTF-8' } });
    }
    if (parsed.href === ementasUrl && init.method === 'POST') return new Response('temporarily unavailable', { status: 503 });
    throw new Error(`Unexpected request ${parsed.href}`);
  };

  const result = await collectRsSource({ now: '2026-11-25T15:00:00.000Z' }, fetcher);

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /ementa/i);
  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.ok(proposal);
  assert.equal(proposal.summary, undefined);
  assert.ok(result.events.some(event => event.kind === 'movement'));
});


test('RS emite somente a situação atual confirmada quando a linha do tempo oficial está vazia', async () => {
  const current = { ...sample, descricao: 'Entrada', situacoesPorPeriodo: [], linkTexto: 'ND' };
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    if (parsed.href === catalogUrl && (init.method || 'GET') === 'GET') {
      return new Response(listing([current], 1), { headers: { 'content-type': 'text/html; charset=UTF-8' } });
    }
    if (parsed.href === ementasUrl && init.method === 'POST') {
      return json({ ementas: [{
        siglaTipoProposicao: 'REQ', nroProposicao: 1, anoProposicao: 2026, proposicaoId: sampleId,
        ementa: 'Situação de teste.',
      }] });
    }
    throw new Error(`Unexpected request ${parsed.href}`);
  };

  const result = await collectRsSource({ now: '2026-11-25T15:00:00.000Z' }, fetcher, { maxItems: 1 });
  const movement = result.events.find(event => event.kind === 'movement');

  assert.ok(movement);
  assert.equal(movement.content, 'Entrada');
  assert.equal(movement.occurredOn, '2026-03-09');
  assert.equal(movement.rawPayload.movement.identity, 'derived-current-situation');
  assert.equal(JSON.stringify(result.events).includes('linkTexto'), false);
});

test('RS recupera o catálogo além do primeiro lote e mantém falha mesmo após sair da lista', async () => {
  let state, fail = true; const found = new Set();
  for (let cycle = 0; cycle < 4; cycle++) {
    const result = await collectRsSource({ state, now: '2026-11-26T15:00:00Z' }, async (url, init = {}) => {
      if (String(url) === catalogUrl) {
        const rows = cycle === 0 ? Array.from({ length: 3 }, (_, n) => ({ ...sample, proposicaoId: `fictional-${n}`, nroProposicao: n + 1 })) : [];
        return new Response(listing(rows, rows.length), { headers: { 'content-type': 'text/html' } });
      }
      const rows = JSON.parse(init.body).proposicoes;
      if (fail) { fail = false; return json({}, 503); }
      return json({ ementas: rows.map(row => ({ ...row, ementa: 'Texto oficial fictício de saúde mental.' })) });
    }, { maxItems: 1 });
    for (const e of result.events) if (e.summary) found.add(e.subjectId);
    state = { sourceCheckpoint: result.sourceCheckpoint };
  }
  assert.deepEqual([...found].sort(), ['fictional-0', 'fictional-1', 'fictional-2']);
});

test('RS compara toda ementa dentro do orçamento, inclusive termo após 80 mil caracteres', async () => {
  const body = 'texto administrativo '.repeat(5000) + ' saúde mental';
  const result = await collectRsSource({ now: '2026-11-26T15:00:00Z' }, async (url) => String(url) === catalogUrl ? new Response(listing([sample], 1), { headers: { 'content-type': 'text/html' } }) : json({ ementas: [{ ...sample, ementa: body }] }));
  assert.ok(result.events.find(e => e.kind === 'proposal').summary.includes('saúde mental'));
});
