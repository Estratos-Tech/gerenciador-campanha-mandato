const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { parseMaDiaryItems, collectMaDiarySource } = require('../lib/legislative-monitor-ma');
const { evaluateSourceResponse } = require('../lib/legislative-monitor-core');

const edition = { number: '199', publishedOn: '2026-11-23' };
const page = (num, lines) => ({ num, width: 595.276, height: 841.89, lines });
const line = (x, y, text) => ({ x, y, text });

function samplePages() {
  return [
    page(1, [line(36, 790, 'ANO LIII - Nº 199 - SÃO LUÍS, SEGUNDA-FEIRA, 23 DE NOVEMBRO DE 2026. EDIÇÃO DE HOJE: 10 PÁGINAS')]),
    page(2, [line(36, 780, 'SUMÁRIO')]),
    page(3, [
      line(36, 810, 'DIÁRIO DA ASSEMBLEIA'),
      line(303.6, 289, 'PROJETO DE LEI Nº 311 / 2026'),
      line(36, 700, 'Sessão Ordinária da Quarta Sessão Legislativa da Vigésima Legislatura'),
      line(303.6, 270, 'DISPÕE SOBRE A APURAÇÃO DO VALOR VENAL DOS VEÍCULOS AUTOMOTORES USADOS'),
      line(36, 400, 'MENSAGEM Nº 068 /2026'),
      line(303.6, 250, 'A ASSEMBLEIA LEGISLATIVA DO ESTADO DO MARANHÃO resolve:'),
      line(303.6, 230, 'Art. 1º Para fins de determinação da base de cálculo do IPVA.'),
      line(303.6, 210, '§ 1º Critério geral aplicável aos veículos usados.'),
    ]),
    page(4, [
      line(36, 800, 'DIÁRIO DA ASSEMBLEIA'),
      line(36, 780, 'Art. 2º Em observância ao princípio da publicidade, a Secretaria divulgará quadro comparativo.'),
      line(36, 760, 'Art. 3º A estimativa do impacto orçamentário-financeiro consta do Anexo Único.'),
      line(36, 740, 'Art. 4º Esta Lei entra em vigor na data de sua publicação.'),
      line(36, 720, 'Plenário Deputado Nagib Haickel, em São Luís, 17 de novembro de 2026. Dr. Yglésio - Deputado Estadual'),
      line(36, 700, 'ANEXO ÚNICO — ESTIMATIVA DE IMPACTO ORÇAMENTÁRIO-FINANCEIRO'),
      line(36, 680, 'Redução bruta da arrecadação (20%).'),
      line(303.6, 760, 'JUSTIFICATIVA'),
      line(303.6, 740, 'A arrecadação de IPVA deve observar o valor venal dos veículos.'),
    ]),
    page(5, [
      line(36, 800, 'Continuação da justificativa: responsabilidade fiscal e impacto do projeto.'),
      line(36, 780, 'Pelo exposto, solicito apoio para aprovação deste Projeto de Lei.'),
      line(36, 760, 'Plenário Deputado Nagib Haickel, em São Luís, 17 de novembro de 2026. Dr. Yglésio - Deputado Estadual'),
      line(36, 720, 'REQUERIMENTO Nº 293/2026'),
      line(36, 700, 'Pede urgência para o Projeto de Lei Ordinária nº 309/2026.'),
      line(36, 660, 'REQUERIMENTO Nº 300/2026'),
      line(36, 640, 'Projeto de Lei nº 311/2026, de minha autoria.'),
      line(303.6, 780, 'REQUERIMENTO Nº 301/2026 — conteúdo que continua na coluna direita.'),
    ]),
  ];
}

test('MA delimita o PL formal entre colunas e não mistura mensagem, ata ou requerimentos', () => {
  const parsed = parseMaDiaryItems(samplePages(), edition);
  assert.equal(parsed.items.length, 1);
  const item = parsed.items[0];
  assert.equal(item.type, 'PL');
  assert.equal(item.number, '311');
  assert.equal(item.year, '2026');
  assert.equal(item.startPage, 3);
  assert.equal(item.endPage, 5);
  assert.match(item.body, /Art\. 1º/);
  assert.match(item.body, /JUSTIFICATIVA/);
  assert.doesNotMatch(item.body, /MENSAGEM Nº 068|Sessão Ordinária|REQUERIMENTO Nº|309\/2026/);
});

test('MA recusa PDF com edição divergente ou proposição sem fechamento por próximo ato', () => {
  assert.equal(parseMaDiaryItems(samplePages(), { ...edition, number: '198' }).items.length, 0);
  assert.equal(parseMaDiaryItems(samplePages(), { ...edition, publishedOn: '2026-11-24' }).items.length, 0);
  const unclosed = samplePages().map(current => ({
    ...current,
    lines: current.lines.filter(entry => !entry.text.startsWith('REQUERIMENTO Nº')),
  }));
  assert.equal(parseMaDiaryItems(unclosed, edition).items.length, 0);
});

function listing(html) {
  return '<html><title>Diários – Assembleia Legislativa do Maranhão</title><body>' + html + '</body></html>';
}

function mockedSource(options = {}) {
  const calls = [];
  const pdf = Buffer.from('%PDF-amostra-ma');
  const html = options.invalidListing ? '<html><title>Erro</title><body>Diários indisponíveis</body></html>' :
    listing(options.emptyListing ? '' :
      '<a href="https://www.al.ma.leg.br/sitealema/wp-content/uploads/2026/11/Diario_199_23_11_2026-1.pdf">Diário nº199 - 23/11/26</a>' +
      '<a href="https://example.test/arquivo.pdf">Diário nº198 - 19/11/26</a>');
  const fetcher = async (resource, init = {}) => {
    const url = new URL(resource);
    calls.push(url.href);
    assert.equal(url.origin, 'https://www.al.ma.leg.br');
    assert.equal(init.redirect, 'error');
    if (url.pathname === '/sitealema/diarios/') {
      return options.listUnavailable ? new Response('indisponível', { status: 503 }) :
        new Response(html, { headers: { 'content-type': 'text/html' } });
    }
    assert.equal(url.pathname, '/sitealema/wp-content/uploads/2026/11/Diario_199_23_11_2026-1.pdf');
    return new Response(options.pdfUnavailable ? 'indisponível' : pdf, {
      status: options.pdfUnavailable ? 503 : 200,
      headers: { 'content-type': 'application/pdf' },
    });
  };
  return { calls, pdf, fetcher };
}

test('MA coleta somente PDF oficial, preserva evidência e deixa baseline sem alertas retroativos', async () => {
  const source = mockedSource();
  const input = { now: '2026-11-25T12:00:00.000Z' };
  const first = await collectMaDiarySource(input, source.fetcher, async () => samplePages());
  const repeated = await collectMaDiarySource(input, source.fetcher, async () => samplePages());
  assert.equal(first.status, 'partial');
  assert.equal(first.events.length, 1);
  assert.equal(first.events[0].sourceEventId, repeated.events[0].sourceEventId);
  assert.equal(first.events[0].subjectId, 'PL:311/2026');
  assert.equal(first.events[0].kind, 'publication');
  assert.equal(first.events[0].occurredOn, '2026-11-23');
  assert.equal(first.events[0].occurredAt, undefined);
  assert.equal(first.events[0].evidence.contentSha256, createHash('sha256').update(source.pdf).digest('hex'));
  assert.equal(Buffer.from(first.events[0].evidence.rawContentBase64, 'base64').toString(), source.pdf.toString());
  assert.equal(source.calls.some(url => new URL(url).hostname === 'example.test'), false);
  const evaluation = evaluateSourceResponse({
    sourceId: 'diario-ma',
    expressions: ['valor venal'],
    interestRevision: 'revision-1',
    result: first,
    knownEventIds: new Set(),
    now: input.now,
  });
  assert.equal(evaluation.baselineEstablished, true);
  assert.equal(evaluation.occurrences.length, 0);
});

test('MA diferencia consulta sem novidade de listagem oficial indisponível', async () => {
  const emptySource = mockedSource();
  const noItems = samplePages().map(current => ({
    ...current,
    lines: current.lines.filter(entry => !entry.text.startsWith('PROJETO DE LEI Nº 311 / 2026')),
  }));
  const empty = await collectMaDiarySource({ now: '2026-11-25T12:00:00.000Z' }, emptySource.fetcher, async () => noItems);
  assert.equal(empty.status, 'partial');
  assert.equal(empty.events.length, 0);

  const unavailable = mockedSource({ listUnavailable: true });
  const failed = await collectMaDiarySource({ now: '2026-11-25T12:00:00.000Z' }, unavailable.fetcher, async () => samplePages());
  assert.equal(failed.status, 'error');
  assert.equal(failed.events.length, 0);

  const validEmpty = mockedSource({ emptyListing: true });
  const emptyListingResult = await collectMaDiarySource({ now: '2026-11-25T12:00:00.000Z' }, validEmpty.fetcher, async () => samplePages());
  assert.equal(emptyListingResult.status, 'partial');
  assert.equal(emptyListingResult.events.length, 0);

  const malformed = mockedSource({ invalidListing: true });
  const malformedResult = await collectMaDiarySource({ now: '2026-11-25T12:00:00.000Z' }, malformed.fetcher, async () => samplePages());
  assert.equal(malformedResult.status, 'error');
  assert.equal(malformedResult.events.length, 0);
});

test('MA retoma a quarta edição e mantém PDF falho quando seu link sai da listagem',async()=>{
 const links=Array.from({length:4},(_,n)=>`<a href="https://www.al.ma.leg.br/sitealema/wp-content/uploads/2026/11/Diario_${199-n}_23_11_2026.pdf">Diário nº${199-n} - 23/11/26</a>`);
 const attempts=[];let failed=true,round=0;
 const f=async url=>{const u=new URL(url);if(u.pathname==='/sitealema/diarios/')return new Response(listing(round===0?links.join(''):links[0]),{headers:{'content-type':'text/html'}});const n=u.pathname.match(/Diario_(\d+)_/)[1];attempts.push(n);if(n==='198'&&failed)return new Response('',{status:503});return new Response(Buffer.from('%PDF-'+n),{headers:{'content-type':'application/pdf'}});};
 const extract=async bytes=>{const n=bytes.toString().slice(5);const pages=samplePages();pages[0].lines[0].text=pages[0].lines[0].text.replace('Nº 199','Nº '+n);return pages;};
 let state;const first=await collectMaDiarySource({now:'2026-11-25T15:00:00Z',state},f,extract);assert.ok(first.sourceCheckpoint);assert.equal(attempts.length,3);
 failed=false;round++;const next=await collectMaDiarySource({now:'2026-11-25T16:00:00Z',state:{sourceCheckpoint:first.sourceCheckpoint}},f,extract);
 assert.ok(attempts.includes('196'));assert.equal(attempts.filter(n=>n==='198').length,2);assert.ok(next.events.some(e=>e.rawPayload.editionNumber==='198'));
});
