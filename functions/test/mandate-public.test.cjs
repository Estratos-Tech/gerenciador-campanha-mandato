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
