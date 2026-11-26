const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parsePrDiarySummary, collectPrDiarySource } = require('../lib/legislative-monitor-pr');
const { matchExpressions, evaluateSourceResponse } = require('../lib/legislative-monitor-core');

const entry = (matter, publication, protocol, title) => `<li><span class="file"><a class="linkMateria" identificador="${matter}" data-materia-id="${matter}" data-id="${publication}" data-protocolo="${protocol}">#${protocol} - ${title}</a></span></li>`;
const branch = (folders, children) => folders.reduceRight((child, name) => `<li><span class="folder">${name}</span><ul>${child}</ul></li>`, children);
const summary = `<ul id="tree">${branch(['Sessões Plenárias', 'Sessão Solene', 'Sessão - ALEP'], entry('501', '601', '101/2026', 'Sessão pública sintética'))}
${branch(['Processo Legislativo', 'Comissões Permanentes', 'Ata - ALEP'], entry('502', '602', '102/2026', 'Ata de comissão sintética'))}
${branch(['Publicações Administrativas', 'Atos de Pessoal', 'Portaria - ALEP'], entry('503', '603', '103/2026', 'Portaria administrativa'))}</ul>`;

test('PR usa IDs/protocolos do sumário e exclui publicações administrativas', () => {
  const result = parsePrDiarySummary(summary);
  assert.deepEqual(result.items.map(row => [row.matterId, row.publicationId, row.protocol, row.category]), [
    ['501', '601', '101/2026', 'registro-sessao'], ['502', '602', '102/2026', 'ata-comissao'],
  ]);
  assert.equal(parsePrDiarySummary(summary.replaceAll('data-protocolo=', 'protocolo-invalido=')).items.length, 0);
  assert.equal(parsePrDiarySummary(summary.replace('data-materia-id="501"', 'data-materia-id="999"')).items.length, 1);
});

test('PR não aceita identidade oficial conflitante em duas entradas', () => {
  const repeated = summary.replace('</ul>', entry('504', '601', '104/2026', 'Outro item') + '</ul>');
  assert.equal(parsePrDiarySummary(repeated).items.some(row => row.publicationId === '601'), false);
});

function source(options = {}) {
  const calls = [];
  const fetch = async resource => {
    const url = new URL(resource); calls.push(url.href);
    assert.equal(url.origin, 'https://dioe.pr.gov.br');
    if (url.pathname.includes('edicoes_from_data/')) {
      assert.equal(url.searchParams.get('tipoEdicao'), '10');
      if (options.down) return new Response('indisponível', { status: 503 });
      const day = url.pathname.match(/(\d{4}-\d\d-\d\d)\.json/)[1];
      return Response.json({ erro: false, data: day, itens: day === '2026-11-24' && !options.empty ? [{
        id: 100, numero: 3535, data: '24/11/2026', tipo_edicao_id: options.foreignType ? 3 : 10,
        tipo_edicao_nome: 'Diário Oficial da Assembleia', paginas: 7,
      }] : [] });
    }
    if (url.pathname === '/portal/visualizacoes/view_html_diario/100') return new Response(summary);
    assert.ok(url.pathname.startsWith('/apifront/portal/edicoes/publicacoes_ver_conteudo/'));
    assert.ok(!url.pathname.includes('/503/'));
    const session = url.pathname.endsWith('/501/100');
    if (options.partial && !session) return new Response('falha', { status: 503 });
    if (options.wrongPage) return new Response('<html><body>Portal de consulta indisponível.</body></html>');
    return new Response(`<html><head><style>.tema{font:12px;}</style></head><body><div class="WordSection1"><p>${session ? 'Sessão realizada em 13/05/2026. Tema exclusivo enfermagem.' : 'Ata de comissão realizada em 23/11/2026. Tema exclusivo orçamento.'}</p></div></body></html>`);
  };
  return { calls, fetch };
}

test('PR separa cada matéria, preserva evidência e não transforma realização antiga em evento de hoje', async () => {
  const fake = source(); const now = '2026-11-24T15:00:00Z';
  const first = await collectPrDiarySource({ now }, fake.fetch);
  const repeated = await collectPrDiarySource({ now }, fake.fetch);
  assert.equal(first.status, 'partial');
  assert.equal(first.events.length, 2);
  const [session, ata] = first.events;
  assert.ok(first.events.every(event => event.body.includes(event.title)), 'Título pesquisável deve ser trecho do corpo oficial, sem rótulo sintético');
  assert.equal(session.sourceEventId, repeated.events[0].sourceEventId);
  assert.notEqual(session.sourceEventId, ata.sourceEventId);
  assert.deepEqual(matchExpressions(['enfermagem', 'orçamento', 'administrativa'], [session.body]), ['enfermagem']);
  assert.deepEqual(matchExpressions(['enfermagem', 'orçamento', 'administrativa'], [ata.body]), ['orçamento']);
  assert.equal(session.kind, 'publication');
  assert.equal(session.occurredOn, '2026-11-24');
  assert.equal(session.occurredAt, undefined);
  assert.ok(session.body.includes('13/05/2026'));
  assert.match(session.evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.ok(Buffer.from(session.evidence.rawContentBase64, 'base64').toString().includes('WordSection1'));
  assert.equal(session.rawPayload.publication.protocol, '101/2026');
  const base = { sourceId: 'diario-pr', expressions: ['enfermagem'], interestRevision: 'r', result: first, now };
  assert.equal(evaluateSourceResponse({ ...base, knownEventIds: new Set() }).occurrences.length, 0);
  const next = evaluateSourceResponse({ ...base, priorState: { baselineAt: '2026-11-23T15:00:00Z', interestRevision: 'r' }, knownEventIds: new Set() });
  assert.equal(next.occurrences.length, 1);
  assert.equal(evaluateSourceResponse({ ...base, priorState: next.state, knownEventIds: new Set(next.observations.map(row => row.eventId)) }).occurrences.length, 0);
});

test('PR mantém positivos quando uma matéria falha e recusa página genérica em lugar do corpo', async () => {
  const partial = source({ partial: true });
  const result = await collectPrDiarySource({ now: '2026-11-24T15:00:00Z' }, partial.fetch);
  assert.equal(result.status, 'partial'); assert.equal(result.events.length, 1);
  const wrong = source({ wrongPage: true });
  assert.equal((await collectPrDiarySource({ now: '2026-11-24T15:00:00Z' }, wrong.fetch)).events.length, 0);
});

test('PR distingue lista vazia de indisponibilidade e exige categoria legislativa oficial', async () => {
  const input = { now: '2026-11-24T15:00:00Z' };
  const empty = source({ empty: true });
  assert.equal((await collectPrDiarySource(input, empty.fetch)).status, 'partial');
  const down = source({ down: true });
  assert.equal((await collectPrDiarySource(input, down.fetch)).status, 'error');
  const foreign = source({ foreignType: true });
  assert.equal((await collectPrDiarySource(input, foreign.fetch)).events.length, 0);
  assert.ok(foreign.calls.every(url => !url.includes('view_html_diario')));
});

test('PR recupera período antigo e matéria além do primeiro lote após falha',async()=>{
 let fail=true;const days=[];const all=`<ul id="tree">${branch(['Sessões Plenárias','Sessão Solene','Sessão - ALEP'],Array.from({length:21},(_,n)=>entry(String(500+n),String(600+n),`${100+n}/2026`,'Sessão de teste')).join(''))}</ul>`;
 const f=async resource=>{const u=new URL(resource);if(u.pathname.includes('edicoes_from_data/')){const day=u.pathname.match(/(\d{4}-\d\d-\d\d)\.json/)[1];days.push(day);return Response.json({erro:false,data:day,itens:day==='2026-11-20'?[{id:100,numero:3535,data:'20/11/2026',tipo_edicao_id:10,tipo_edicao_nome:'Diário Oficial da Assembleia'}]:[]});}
 if(u.pathname.includes('view_html_diario'))return new Response(all);
 if(fail&&u.pathname.endsWith('/500/100'))return new Response('',{status:503});
 return new Response('<html><body><div class="WordSection1">Conteúdo extenso oficial sobre orçamento da comissão.</div></body></html>');};
 const first=await collectPrDiarySource({now:'2026-11-26T15:00:00Z',state:{baselineAt:'2026-11-20T12:00:00Z'}},f);assert.ok(days.includes('2026-11-20'));assert.ok(first.sourceCheckpoint);assert.equal(first.events.length,19);
 fail=false;const second=await collectPrDiarySource({now:'2026-11-26T16:00:00Z',state:{sourceCheckpoint:first.sourceCheckpoint}},f);
 assert.ok(second.events.some(e=>e.rawPayload.publication.matterId==='520'));assert.ok(second.events.some(e=>e.rawPayload.publication.matterId==='500'));
});
