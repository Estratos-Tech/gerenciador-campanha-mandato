const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectTenantSources } = require('../lib/legislative-monitor-core');
const { collectCamaraSource } = require('../lib/legislative-monitor-camara');
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

test('paginação inicial não oculta movimento com hora oficial posterior à linha de base', async () => {
  let state;
  const occurrences = new Map();
  const store = {
    getSourceState: async () => state,
    getKnownEventIds: async (_, ids) => new Set(ids.filter(id => occurrences.has(id))),
    commitSourceEvaluation: async (_, __, evaluation) => {
      state = evaluation.state;
      evaluation.occurrences.forEach(event => occurrences.set(event.eventId, event));
    },
  };
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname === '/api/v2/proposicoes') {
      const page = Number(url.searchParams.get('pagina') || 1);
      return json({ dados: page === 1 ? Array.from({ length: 100 }, (_, n) => ({ id: n + 1 })) : [{ id: 101 }], links: page === 1 ? [{ rel: 'next', href: 'https://dadosabertos.camara.leg.br/api/v2/proposicoes?pagina=2' }] : [] });
    }
    const id = Number(url.pathname.match(/proposicoes\/(\d+)/)[1]);
    if (url.pathname.endsWith('/tramitacoes')) return json({ dados: id === 101 ? [{ sequencia: 1, dataHora: '2026-11-26T11:00', descricaoTramitacao: 'Novo despacho' }] : [], links: [] });
    return json({ dados: { id, siglaTipo: 'PL', numero: id, ano: 2020, dataApresentacao: '2020-01-01', texto: 'Texto oficial sobre saúde mental.' } });
  };
  const collect = now => collectTenantSources({ tenantId: 'gabinete-ficticio', expressions: ['saúde mental'], interestRevision: 'revision-1', store, now, sources: [{ id: 'camara', collect: input => collectCamaraSource(input, fetcher) }] });
  await collect('2026-11-26T13:00:00Z'); // 10h de São Paulo.
  assert.equal(occurrences.size, 0);
  for (let n = 0; n < 5 && !occurrences.size; n++) await collect('2026-11-26T15:00:00Z'); // 12h; movimento ocorreu às 11h.
  assert.equal(occurrences.size, 1, 'core deve liberar o movimento novo mesmo durante a paginação inicial');
  assert.equal([...occurrences.values()][0].subjectId, '101');
  for (let n = 0; n < 5; n++) await collect('2026-11-26T16:00:00Z');
  assert.equal(occurrences.size, 1, 'a retomada não duplica a ocorrência');
});
