import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runDouCycle } from '../scripts/dou-homologacao.mjs';

const date = '24-11-2026';
const regular = { pubName: 'DO1', editionNumber: '220', urlTitle: 'portaria-gm/ms-n-12.306-*-100' };
const extraA = { pubName: 'DO1_EXTRA_A', editionNumber: '220-A', urlTitle: 'medida-provisoria-101' };
const extraB = { pubName: 'DO1_EXTRA_B', editionNumber: '220-B', urlTitle: 'portaria-sof/mpo-102' };

function index(section, rows, hasExtras = true) {
  const jsonArray = rows.map((row) => ({ ...row, pubDate: '24/11/2026', numberPage: '1' }));
  return `<script type="application/json" id="params">${JSON.stringify({
    dateUrl: date, section, typeNormDay: { DO1E: hasExtras }, jsonArray,
  })}</script>`;
}

function source(regularHtml, extraHtml, article = '<div class="texto-dou"><p>Art. 1º Texto de teste com conteúdo integral da publicação.</p></div>') {
  return async (url) => {
    assert.equal(url.origin, 'https://www.in.gov.br');
    if (url.pathname !== '/leiturajornal') return new Response(article);
    assert.equal(url.searchParams.get('data'), date);
    return new Response(url.searchParams.get('secao') === 'do1' ? regularHtml : extraHtml);
  };
}

test('descobre regular e múltiplas extras e identifica reentrega em outro ciclo', async () => {
  const seen = new Map();
  const fetch = source(index('DO1', [regular]), index('DO1E,DO1_EXTRA_A,DO1_EXTRA_B', [extraB, extraA, extraA]));
  const first = await runDouCycle({ date, seen, fetch });
  assert.deepEqual(first.map(({ status, baseline, discovered, repeated }) => ({ status, baseline, discovered, repeated })), [
    { status: 'ok', baseline: true, discovered: 1, repeated: 0 },
    { status: 'ok', baseline: true, discovered: 2, repeated: 0 },
  ]);
  assert.deepEqual(first[1].editions.map(({ edition }) => edition), ['220-B', '220-A']);
  assert.match(first[1].editions[0].sha256, /^[a-f0-9]{64}$/);
  const second = await runDouCycle({ date, seen, fetch });
  assert.deepEqual(second.map(({ baseline, discovered, repeated }) => [baseline, discovered, repeated]), [[false, 0, 1], [false, 0, 2]]);
});

test('distingue ausência explícita de extra de índice indisponível', async () => {
  const seen = new Map();
  const fetch = source('<html>Manutenção Programada</html>', index('DO1E', [], false));
  const [normal, extra] = await runDouCycle({ date, seen, fetch });
  assert.equal(normal.status, 'error');
  assert.equal(seen.has('do1'), false);
  assert.equal(extra.status, 'empty');
  const [, newExtra] = await runDouCycle({
    date, seen, fetch: source(index('DO1', [regular]), index('DO1E,DO1_EXTRA_A', [extraA])),
  });
  assert.equal(newExtra.baseline, false);
  assert.equal(newExtra.discovered, 1);
});

test('registra cobertura parcial quando o artigo está indisponível', async () => {
  const seen = new Map();
  const fetch = source(index('DO1', [regular]), index('DO1E,DO1_EXTRA_A', [extraA]), '<html>Manutenção</html>');
  const results = await runDouCycle({ date, seen, fetch });
  assert.deepEqual(results.map(({ status }) => status), ['partial', 'partial']);
  assert.equal(results[0].editions[0].id, '100');
  assert.equal(results[0].editions[0].sha256, undefined);
});
