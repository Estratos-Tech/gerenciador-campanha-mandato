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
  return async (url, options) => {
    assert.equal(new Headers(options.headers).get('Accept'), 'text/html');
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

test('confere as edições do índice contra o catálogo certificado sem inferir completude dos atos', async () => {
  const fakeIndex = source(index('DO1', [regular]), index('DO1E,DO1_EXTRA_A', [extraA]));
  const seen = new Map();
  const date = '24-11-2026';
  const catalog = (label, code, totalPages) => `<tr>
    <td><a onclick="redirecionaSelect('../jsp/visualiza/index.jsp?jornal=${code}&amp;pagina=1&amp;data=24/11/2026&amp;totalArquivos=${totalPages}');">${label}</a></td>
    <td><a>220</a></td><td><a>24/11/2026</a></td><td><a>${totalPages}</a></td></tr>`;
  let formCount = 0;
  const fetch = async (url, options) => {
    if (url.pathname === '/inicio') return new Response([
      "jornais['todos'] = [515,600,601];", "jornais['do1'] = [515];",
      "jornais['do1e'] = [600,601];", "jornais['do2'] = [529];", "jornais['do3'] = [530];",
    ].join('\n'));
    if (url.pathname === '/imprensa/core/jornalList.action') {
      formCount += 1;
      assert.equal(options.method, 'POST');
      assert.equal(options.body.get('edicao.dtInicio'), '24/11');
      assert.deepEqual(options.body.getAll('edicao.jornal'), ['515', '600,601']);
      return new Response('<table>'+catalog('Diário Oficial da União - Seção 1', 515, 156)
        +catalog('DOU - Seção 1 - Edição Extra A',600,2)
        +catalog('DOU - Seção 1 - Edição Extra B',601,31)+'</table>');
    }
    return fakeIndex(url, options);
  };
  const results = await runDouCycle({ date, seen, fetch, certified: true });
  assert.equal(formCount, 1);
  assert.equal(results[0].coverage, 'index-sample');
  assert.equal(results[0].certified.status, 'aligned');
  assert.equal(results[0].certified.editions[0].pages, 156);
  assert.equal(results[0].certified.editions[0].indexedStarts, 1);
  assert.equal(results[1].certified.status, 'mismatch');
  assert.deepEqual(results[1].certified.missingInIndex, ['220-B']);
});

test('mantém as amostras do índice quando o catálogo certificado fica indisponível', async () => {
  const fakeIndex = source(index('DO1', [regular]), index('DO1E,DO1_EXTRA_A', [extraA]));
  const fetch = (url, options) => url.pathname === '/inicio'
    ? Promise.resolve(new Response('Manutenção', { status: 503 }))
    : fakeIndex(url, options);
  const result = await runDouCycle({ date, seen: new Map(), fetch, certified: true });
  assert.deepEqual(result.map(report => report.status), ['ok', 'ok']);
  assert.deepEqual(result.map(report => report.certified.status), ['unavailable', 'unavailable']);
  assert.match(result[0].certified.error, /503/);
});
