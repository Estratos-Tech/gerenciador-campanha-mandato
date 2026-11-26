const { test } = require('node:test');
const assert = require('node:assert/strict');
const { collectAlbaSource, collectAleseSource, collectAlegoSource } = require('../lib/legislative-monitor-state-api');

test('BA, SE e GO usam a família da ALES com origem fixa e movimentos oficiais', async (t) => {
  const houses = [
    { name: 'Bahia', origin: 'https://albalegis.nopapercloud.com.br', collect: collectAlbaSource },
    { name: 'Sergipe', origin: 'https://aleselegis.al.se.leg.br', collect: collectAleseSource },
    { name: 'Goiás', origin: 'https://alegodigital.al.go.leg.br', collect: collectAlegoSource },
  ];
  for (const house of houses) {
    await t.test(house.name, async () => {
      const calls = [];
      const fetcher = async (url) => {
        const route = new URL(url);
        calls.push(route.href);
        assert.equal(route.origin, house.origin);
        assert.equal(route.pathname, '/api/publico/proposicao/');
        assert.equal(route.searchParams.get('pag'), '1');
        assert.ok(['2026-11-24','2026-11-25'].includes(route.searchParams.get('dataInicio')));
        if(route.searchParams.get('dataInicio')==='2026-11-24')return new Response(JSON.stringify({total:0,Data:[]}),{headers:{'content-type':'application/json'}});
        return new Response(JSON.stringify({
          total: 1,
          Data: [{
            id: 42, sigla: 'PL', numero: 10, ano: 2026, data: '2026-11-25',
            texto: 'Inteiro teor sobre orçamento.', assunto: 'Ementa oficial',
            Tramitacoes: [{ id: 72, fase: 'Recebido', dataRecebimento: '2026-11-25' }],
          }],
        }), { headers: { 'content-type': 'application/json' } });
      };
      const result = await house.collect({ now: '2026-11-25T14:00:00.000Z' }, fetcher);
      assert.equal(result.status, 'partial');
      assert.equal(calls.length, 2);
      assert.deepEqual(calls.map(url=>new URL(url).searchParams.get('dataInicio')).sort(),['2026-11-24','2026-11-25']);
      assert.equal(result.events.length, 2);
      assert.equal(result.events.find(event => event.kind === 'movement').sourceEventId, 'movement:72');
      assert.ok(result.events.every(event => event.url.startsWith(house.origin)));
    });
  }
});
