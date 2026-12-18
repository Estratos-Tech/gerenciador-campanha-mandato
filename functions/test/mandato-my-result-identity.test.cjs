const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveMandateDefault, readMandateHistoricalResult } = require('../lib/mandato-my-result-identity');
const { matchMandateRegistration, archiveMandateCandidate } = require('../lib/tse-proposal-archive');
const identity = { source: 'camara', id: '123456', uf: 'sp', name: 'Parlamentar sintético' };
const detail = { dados: { id: 123456, nomeCivil: 'Pessoa Sintética Completa', dataNascimento: '1980-02-03', ultimoStatus: { siglaUf: 'SP' } } };
const request = async url => { assert.equal(url, 'https://dadosabertos.camara.leg.br/api/v2/deputados/123456'); return new Response(JSON.stringify(detail)); };
const registration = year => ({ binding: { year, office: 6, uf: 'sp', number: '1234', sequence: '1234567' }, source: `https://cdn.tse.jus.br/estatistica/sead/odsele/consulta_cand/consulta_cand_${year}.zip`, sourceUpdatedAt: '01/01/2026' });

test('vínculo automático usa identidade oficial e escolhe a candidatura mais recente confirmada', async () => {
  const years = [];
  const result = await resolveMandateDefault(identity, request, undefined, async input => {
    assert.equal(input.legalName, detail.dados.nomeCivil);
    assert.equal(input.birthDate, detail.dados.dataNascimento);
    years.push(input.year);
    return input.year === 2022 ? registration(2022) : null;
  });
  assert.deepEqual(years, [2026, 2022]);
  assert.equal(result.binding.year, 2022);
  assert.doesNotMatch(JSON.stringify(result), /1980-02-03|Pessoa Sintética Completa/);
});
test('deputado vinculado pode ter candidatura ao Senado em 2026 sem trocar a identidade do gabinete', async () => {
  const result = await resolveMandateDefault(identity, request, 2026, async input => {
    assert.deepEqual(input.office, [5, 6]);
    return { ...registration(2026), binding: { ...registration(2026).binding, office: 5, number: '221' } };
  });
  assert.equal(result.binding.office, 5);
  assert.equal(result.binding.year, 2026);
  assert.doesNotMatch(JSON.stringify(result), /1980-02-03|Pessoa Sintética Completa/);
});
test('exercício explícito não busca outro ano; indisponibilidade no padrão mantém cobertura explícita', async () => {
  const years = [];
  const result = await resolveMandateDefault(identity, request, 2018, async input => { years.push(input.year); return null; });
  assert.equal(result, null);
  assert.deepEqual(years, [2018]);
  const partial = await resolveMandateDefault(identity, request, undefined, async input => {
    if (input.year === 2026) throw Error('Fonte indisponível');
    return registration(input.year);
  });
  assert.deepEqual(partial.evidence.unavailableYears, [2026]);
  await assert.rejects(resolveMandateDefault(identity, request, 2026, async () => { throw Error('Fonte indisponível'); }));
});
test('identidade divergente ou incompleta não chega ao cadastro TSE', async () => {
  for (const dados of [{ ...detail.dados, id: 9 }, { ...detail.dados, ultimoStatus: { siglaUf: 'RJ' } }, { ...detail.dados, dataNascimento: null }]) {
    await assert.rejects(resolveMandateDefault(identity, async () => new Response(JSON.stringify({ dados })), undefined, async () => { assert.fail('Não deve consultar cadastro'); }));
  }
});
test('registro TSE exige nome civil completo, nascimento, UF, cargo e ano exatos', () => {
  const row = { ANO_ELEICAO: '2022', CD_CARGO: '6', SG_UF: 'SP', NM_TIPO_ELEICAO: 'ELEIÇÃO ORDINÁRIA', NM_CANDIDATO: 'PESSOA SINTETICA COMPLETA', DT_NASCIMENTO: '03/02/1980', NR_CANDIDATO: '1234', SQ_CANDIDATO: '1234567' };
  const match = { year: 2022, uf: 'sp', office: 6, legalName: detail.dados.nomeCivil, birthDate: detail.dados.dataNascimento };
  assert.equal(matchMandateRegistration(row, match).number, '1234');
  for (const change of [{ DT_NASCIMENTO: '04/02/1980' }, { NM_CANDIDATO: 'PESSOA SINTETICA' }, { SG_UF: 'RJ' }, { CD_CARGO: '5' }, { ANO_ELEICAO: '2018' }, { NM_TIPO_ELEICAO: 'ELEIÇÃO SUPLEMENTAR' }]) assert.equal(matchMandateRegistration({ ...row, ...change }, match), null);
});
test('histórico exige sequência e votação do exercício escolhido, sem converter falta em zero', async () => {
  const binding = registration(2022).binding;
  const row = { id: binding.sequence, year: 2022, uf: 'sp', office: 'Deputado federal', name: 'Candidatura sintética', party: 'TESTE', status: 'Eleito em 2022', votes: 20, voteYear: 2022, voteTurn: 1, voteType: 'nominal', voteSource: 'https://cdn.tse.jus.br/estatistica/sead/odsele/votacao_candidato_munzona/votacao_candidato_munzona_2022.zip' };
  const result = await readMandateHistoricalResult(binding, async () => ({ year: 2022, rows: [row] }));
  assert.equal(result.candidate.number, '1234');
  assert.equal(result.candidate.votes, 20);
  for (const change of [{ id: '9' }, { votes: undefined }, { voteYear: 2026 }, { voteTurn: 2 }, { voteSource: 'https://example.invalid/' }]) await assert.rejects(readMandateHistoricalResult(binding, async () => ({ year: 2022, rows: [{ ...row, ...change }] })));
});
test('suplente do Senado não recebe número e votos do titular', async () => {
  const result = await resolveMandateDefault({ source: 'senado', id: '123', uf: 'sp', name: 'Suplente sintético' }, async url => new Response(JSON.stringify(url.endsWith('/123.json') ? { DetalheParlamentar: { Parlamentar: { IdentificacaoParlamentar: { CodigoParlamentar: '123' } } } } : { ListaParlamentarEmExercicio: { Parlamentares: { Parlamentar: [{ IdentificacaoParlamentar: { CodigoParlamentar: '123' }, Mandato: { UfParlamentar: 'SP', DescricaoParticipacao: 'Suplente' } }] } } })), undefined, async () => assert.fail('Não deve herdar candidatura'));
  assert.equal(result, null);
});

test('cadastro com duas sequências para a mesma identidade não escolhe uma arbitrariamente', async () => {
  const fields = ['ANO_ELEICAO', 'CD_CARGO', 'SG_UF', 'NM_TIPO_ELEICAO', 'NM_CANDIDATO', 'DT_NASCIMENTO', 'NR_CANDIDATO', 'SQ_CANDIDATO'];
  const rows = ['111111', '222222'].map(sequence => ['2018', '6', 'SP', 'ELEICAO ORDINARIA', 'PESSOA SINTETICA COMPLETA', '03/02/1980', '1234', sequence].join(';'));
  const { zipSync, strToU8 } = require('fflate');
  const zip = zipSync({ 'consulta_cand_2018_SP.csv': strToU8([fields.join(';'), ...rows].join('\n')) });
  const request = async (_url, init) => {
    const range = init.headers.Range;
    const [, start, end] = /^bytes=(\d*)-(\d*)$/.exec(range);
    const bytes = start ? zip.slice(Number(start), Number(end) + 1) : zip.slice(Math.max(0, zip.length - Number(end)));
    return new Response(bytes, { status: 206 });
  };
  const result = await archiveMandateCandidate({ year: 2018, uf: 'sp', office: 6, legalName: detail.dados.nomeCivil, birthDate: detail.dados.dataNascimento }, request);
  assert.equal(result, null);
});
test('cadastro com dois cargos no mesmo exercício não escolhe um arbitrariamente', async () => {
  const fields = ['ANO_ELEICAO', 'CD_CARGO', 'SG_UF', 'NM_TIPO_ELEICAO', 'NM_CANDIDATO', 'DT_NASCIMENTO', 'NR_CANDIDATO', 'SQ_CANDIDATO'];
  const rows = [['5', '221', '111111'], ['6', '1234', '222222']].map(([office, number, sequence]) => ['2026', office, 'SP', 'ELEICAO ORDINARIA', 'PESSOA SINTETICA COMPLETA', '03/02/1980', number, sequence].join(';'));
  const { zipSync, strToU8 } = require('fflate');
  const zip = zipSync({ 'consulta_cand_2026_SP.csv': strToU8([fields.join(';'), ...rows].join('\n')) });
  const request = async (_url, init) => {
    const [, start, end] = /^bytes=(\d*)-(\d*)$/.exec(init.headers.Range);
    return new Response(start ? zip.slice(Number(start), Number(end) + 1) : zip.slice(Math.max(0, zip.length - Number(end))), { status: 206 });
  };
  const result = await archiveMandateCandidate({ year: 2026, uf: 'sp', office: [5, 6], legalName: detail.dados.nomeCivil, birthDate: detail.dados.dataNascimento }, request);
  assert.equal(result, null);
});
