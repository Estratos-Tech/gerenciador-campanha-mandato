const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  senateSessions,
  senateMeetings,
  electedRows,
  queryMandatePublicData,
} = require('../lib/mandate-public');
test('agenda vazia não cria sessão fictícia', () =>
  assert.deepEqual(senateSessions({ AgendaPlenario: { Metadados: {} } }), []));
test('Senado aceita retorno singular e preserva cancelamento', () => {
  const rows = senateSessions({
    AgendaPlenario: {
      Sessoes: {
        Sessao: {
          CodigoSessao: 4,
          Data: '2026-10-20',
          Hora: '14:00',
          TipoSessao: ' Sessão ',
          SituacaoSessao: 'Cancelada',
        },
      },
    },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'Cancelada');
  assert.equal(rows[0].start, '2026-10-20T14:00');
});
test('comissões não expõem reuniões secretas ou ocultas', () => {
  const rows = senateMeetings({
    AgendaReuniao: {
      reunioes: {
        reuniao: [
          { codigo: 1, secreta: true },
          { codigo: 2, isExibirNoPortal: false },
          {
            codigo: 3,
            secreta: false,
            isExibirNoPortal: true,
            dataInicio: '2026-10-20',
          },
        ],
      },
    },
  });
  assert.deepEqual(
    rows.map((r) => r.id),
    ['comissao-3'],
  );
});
test('catálogo municipal inclui vice apenas de chapa eleita', () => {
  const rows = electedRows(
    {
      carg: [
        {
          agr: [
            {
              par: [
                {
                  sg: 'X',
                  cand: [
                    {
                      sqcand: '1',
                      nmu: 'Eleita',
                      e: 's',
                      vs: [{ sqcand: '2', nmu: 'Vice' }],
                    },
                    {
                      sqcand: '3',
                      nmu: 'Não eleito',
                      e: 'n',
                      vs: [{ sqcand: '4', nmu: 'Outro vice' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    'Prefeito',
    2024,
    'https://resultados.tse.jus.br',
  );
  assert.deepEqual(
    rows.map((r) => r.id),
    ['1', '2'],
  );
  assert.equal(rows[1].office, 'Vice-prefeito');
});
test('DF não permite consulta de prefeito ou vereador por município', async () => {
  await assert.rejects(
    queryMandatePublicData({
      action: 'politicians',
      uf: 'df',
      municipality: '5300108',
    }),
    (e) => e.code === 'invalid-argument',
  );
});
test('UF e fonte inválidas são recusadas antes de consultar', async () => {
  await assert.rejects(
    queryMandatePublicData({ action: 'politicians', uf: '../' }),
    (e) => e.code === 'invalid-argument',
  );
  await assert.rejects(
    queryMandatePublicData({
      action: 'agenda',
      source: 'http://example.org',
      date: '2026-10-20',
    }),
    (e) => e.code === 'invalid-argument',
  );
});
test('catálogo estadual contém governador do AM e não inclui identificadores pessoais', () => {
  const data = require('../src/data/mandate-elected-2022.json');
  assert.ok(data.rows.some((r) => r.uf === 'am' && r.office === 'Governador'));
  for (const r of data.rows) {
    assert.deepEqual(
      Object.keys(r).sort(),
      [
        'id',
        'uf',
        'name',
        'party',
        'office',
        'status',
        'url',
        'photoUrl',
        'votes',
        'voteYear',
        'voteTurn',
        'voteType',
        'voteSource',
      ].sort(),
    );
  }
  assert.equal(new Set(data.rows.map((r) => r.id)).size, data.rows.length);
});
test('fotos municipais usam o identificador de cada titular e vice, inclusive no segundo turno', () => {
  const rows = electedRows(
    {
      carg: [
        {
          agr: [
            {
              par: [
                {
                  sg: 'X',
                  cand: [
                    {
                      sqcand: '40002302549',
                      e: 's',
                      vs: [{ sqcand: '40002302550' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    'Prefeito',
    2024,
    'https://resultados.tse.jus.br/oficial/ele2024/620/dados/am/am02097-c0011-e000620-u.json',
  );
  assert.equal(
    rows[0].photoUrl,
    'https://resultados.tse.jus.br/oficial/ele2024/619/fotos/am/40002302549.jpeg',
  );
  assert.equal(
    rows[1].photoUrl,
    'https://resultados.tse.jus.br/oficial/ele2024/619/fotos/am/40002302550.jpeg',
  );
});

test('fallback da foto usa eleição oficial de 2024 e código municipal, não ID presumido', async () => {
  const original = global.fetch;
  let requested;
  global.fetch = async (url) => {
    requested = String(url);
    return new Response(Buffer.from([255, 216, 255]), {
      headers: { 'content-type': 'image/jpeg' },
    });
  };
  try {
    const r = await queryMandatePublicData({
      action: 'photo',
      id: '40002302550',
      year: 2024,
      uf: 'am',
      territory: '02097',
    });
    assert.match(requested, /arquivo\/img\/2045202024\/40002302550\/02097$/);
    assert.ok(r.photoUrl.startsWith('data:image/jpeg;base64,'));
  } finally {
    global.fetch = original;
  }
});
test('foto histórica aceita identificador curto e rejeita território arbitrário', async () => {
  await assert.rejects(
    () =>
      queryMandatePublicData({
        action: 'photo',
        id: '141',
        year: 2004,
        uf: 'am',
        territory: 'https://example.org',
      }),
    /Território/,
  );
});

test('eleições gerais consultam cargos em paralelo, compartilham chamadas e usam catálogo presidencial e segundo turno', async () => {
  const original = global.fetch;
  const requests = [];
  let stateRequests = 0;
  let active = 0, peak = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const candidate = (name, elected = 's') => ({ t: '1', carg: [{ agr: [{ par: [{ sg: 'X', cand: [{ sqcand: '123', nmu: name, e: elected, vap: '321' }] }] }] }] });
  const catalog = { pl: [{ c: 'ele2026', e: [
    { cd: '6257', cdt2: '6258', t: '1', abr: [{ cp: [{ cd: '1' }] }] },
    { cd: '6259', cdt2: '6260', t: '1', abr: [{ cp: ['3','5','6','7','8'].map(cd => ({ cd })) }] },
  ] }] };
  global.fetch = async (url) => {
    const path = String(url); requests.push(path);
    if (path.endsWith('ele-c.json')) return Response.json(catalog);
    if (path.includes('/dados/rr/')) {
      stateRequests++; active++; peak = Math.max(peak, active);
      if (stateRequests === 4) release();
      await gate; active--;
      return Response.json(candidate('Eleito RR'));
    }
    if (path.includes('/6257/')) { const raw = candidate('Ainda em disputa'); raw.carg[0].agr[0].par[0].cand[0].st = '2º turno'; return Response.json(raw); }
    if (path.includes('/6258/')) return Response.json({ ...candidate('Presidente eleito'), t: '2' });
    throw Error('URL inesperada: ' + path);
  };
  const watchdog = setTimeout(() => release(), 1500);
  try {
    const input = { action: 'politicians', period: '2026', uf: 'rr' };
    const [a, b] = await Promise.all([queryMandatePublicData(input), queryMandatePublicData(input)]);
    assert.equal(stateRequests, 4, 'requisições simultâneas são deduplicadas');
    assert.equal(peak, 4, 'todos os cargos são consultados em paralelo');
    assert.equal(a.rows.length, 4);
    // checkedAt belongs to each response; shared source requests can finish across a millisecond boundary.
    const { checkedAt: firstCheckedAt, ...firstResult } = a;
    const { checkedAt: secondCheckedAt, ...secondResult } = b;
    assert.deepEqual(firstResult, secondResult);
    for (const checkedAt of [firstCheckedAt, secondCheckedAt]) assert.equal(new Date(checkedAt).toISOString(), checkedAt);
    assert.deepEqual(a.warnings, []);
    const president = await queryMandatePublicData({ ...input, uf: 'br' });
    assert.equal(president.rows[0].name, 'Presidente eleito');
    assert.equal(president.rows[0].voteTurn, 2);
    assert.match(president.rows[0].url, /6258\/dados\/br/);
    assert.equal(requests.filter(url => url.endsWith('ele-c.json')).length, 1);
    assert.ok(!requests.some(url => /camara|senado/.test(url)));
  } finally { clearTimeout(watchdog); global.fetch = original; }
});
