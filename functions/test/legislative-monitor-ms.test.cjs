const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseMsDiaryItems, collectMsDiarySource } = require('../lib/legislative-monitor-ms');
const { matchExpressions, evaluateSourceResponse } = require('../lib/legislative-monitor-core');

const edition = { id: '30347', number: '3190', day: '2026-11-24' };
const header = 'Diário Oficial ALEMS n. 3190 CAMPO GRANDE – MS, TERÇA-FEIRA, 24 DE NOVEMBRO DE 2026 Página 4\n';
const item = (number, process, body) => `Autor: Autor sintético\nProjeto de Lei nº ${number}/2026\nProcesso nº ${process}/2026\nEmenta sintética.\nArt. 1º ${body}\nArt. 2º Vigência.\n`;
const pages = [
  { num: 4, text: header + 'ORDEM DO DIA\n1 - Projeto de Lei nº 9/2026\nProcesso nº 10/2026\nTema exclusivo da pauta.\nPROJETOS APRESENTADOS\n' + item(202, 350, 'Tema exclusivo alfa.') },
  { num: 5, text: header + 'JUSTIFICATIVA\nContinuação do primeiro projeto.\n' + item(203, 351, 'Tema exclusivo beta.') + 'PROJETOS COM PRAZOS PARA EMENDAS\nTema exclusivo de emendas.' },
];

test('MS delimita publicações individuais e não cruza termos de pauta, outro projeto ou seção seguinte', () => {
  const parsed = parseMsDiaryItems(pages, edition);
  assert.equal(parsed.items.length, 2);
  assert.deepEqual(parsed.items.map(row => [row.number, row.processNumber, row.startPage, row.endPage]), [
    ['202', '350', 4, 5], ['203', '351', 5, 5],
  ]);
  assert.deepEqual(matchExpressions(['alfa', 'beta', 'pauta', 'emendas'], [parsed.items[0].body]), ['alfa']);
  assert.deepEqual(matchExpressions(['alfa', 'beta', 'pauta', 'emendas'], [parsed.items[1].body]), ['beta']);
  assert.ok(parsed.items[0].body.includes('Continuação do primeiro projeto'));
});

test('MS não emite trecho sem fechamento, sem processo, sem artigo ou com identidade duplicada', () => {
  const text = pages.map(p => p.text).join('\n');
  for (const ambiguous of [
    text.replace('PROJETOS COM PRAZOS PARA EMENDAS', 'FIM NÃO COMPROVADO'),
    header + 'PROJETOS APRESENTADOS\nAutor: Sintético\nProjeto de Lei nº 1/2026\nSem processo\nPROJETOS COM PRAZOS PARA EMENDAS',
    header + 'PROJETOS APRESENTADOS\n' + item(202, 350, 'Alfa') + item(202, 350, 'Beta') + 'PROJETOS COM PRAZOS PARA EMENDAS',
    header + 'PROJETOS APRESENTADOS\nAutor: Sintético\nProjeto de Lei nº 1/2026\nProcesso nº 2/2026\nSomente ementa.\nPROJETOS COM PRAZOS PARA EMENDAS',
  ]) assert.equal(parseMsDiaryItems([{ num: 4, text: ambiguous }], edition).items.length, 0);
  assert.equal(parseMsDiaryItems(pages, { ...edition, number: '9999' }).items.length, 0);
});

test('MS recusa seção com lacuna de páginas', () => {
  assert.equal(parseMsDiaryItems([pages[0], { ...pages[1], num: 6 }], edition).items.length, 0);
});

test('MS recusa mudança inesperada de seção dentro de projetos apresentados', () => {
  const changed = pages.map(page => ({ ...page, text: page.text.replace('JUSTIFICATIVA', 'ORDEM DO DIA\nAssunto exclusivo da pauta.') }));
  assert.equal(parseMsDiaryItems(changed, edition).items.length, 0);
});

test('MS não generaliza o formato PL validado para tipos ainda não conferidos', () => {
  const unverified = pages.map(page => ({ ...page, text: page.text.replaceAll('Projeto de Lei nº', 'Projeto de Lei Complementar nº') }));
  assert.equal(parseMsDiaryItems(unverified, edition).items.length, 0);
});

function source(options = {}) {
  const calls = [];
  const fetch = async (resource) => {
    const url = new URL(resource); calls.push(url.href);
    assert.equal(url.origin, 'https://diariooficial.al.ms.gov.br');
    if (url.pathname === '/DiarioOficial/DiarioList') {
      if (options.unavailable) return new Response('indisponível', { status: 503 });
      return Response.json(url.searchParams.get('retDT') === '24/11/2026' && !options.empty ? [{
        id: 30347, dtPub: '24/11/2026', numDiario: 'Diário Oficial Eletrônico nº 3190',
        linkURL: options.foreign ? 'https://example.test/arquivo.pdf' : '/DiarioOficial/DownloadPdf?q=sintetico',
      }] : []);
    }
    assert.equal(url.pathname, '/DiarioOficial/DownloadPdf');
    return new Response('%PDF-sintetico', { headers: { 'content-type': 'application/pdf' } });
  };
  return { calls, fetch };
}

test('MS preserva PDF bruto, página, processo, data sem hora e identidade estável por publicação', async () => {
  const fake = source(); const now = '2026-11-24T15:00:00Z';
  const first = await collectMsDiarySource({ now }, fake.fetch, async () => pages);
  const repeated = await collectMsDiarySource({ now }, fake.fetch, async () => pages);
  assert.equal(first.status, 'partial');
  assert.equal(first.events.length, 2);
  assert.equal(first.events[0].sourceEventId, repeated.events[0].sourceEventId);
  assert.notEqual(first.events[0].sourceEventId, first.events[1].sourceEventId);
  const event = first.events[0];
  assert.equal(event.kind, 'publication');
  assert.equal(event.occurredOn, '2026-11-24');
  assert.equal(event.occurredAt, undefined);
  assert.equal(event.rawPayload.process, '350/2026');
  assert.equal(event.rawPayload.startPage, 4);
  assert.equal(event.rawPayload.endPage, 5);
  assert.match(event.evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(Buffer.from(event.evidence.rawContentBase64, 'base64').toString(), '%PDF-sintetico');
  assert.ok(!JSON.stringify(event).includes('q=sintetico'));
  const input = { sourceId: 'diario-ms', expressions: ['alfa', 'beta'], interestRevision: 'r', result: first, now };
  const baseline = evaluateSourceResponse({ ...input, knownEventIds: new Set() });
  assert.equal(baseline.occurrences.length, 0);
  const later = evaluateSourceResponse({ ...input, priorState: { baselineAt: '2026-11-23T15:00:00Z', interestRevision: 'r' }, knownEventIds: new Set() });
  assert.equal(later.occurrences.length, 2);
  assert.equal(evaluateSourceResponse({ ...input, priorState: later.state, knownEventIds: new Set(later.observations.map(row => row.eventId)) }).occurrences.length, 0);
});

test('MS distingue lista válida vazia de fonte indisponível e rejeita URL externa sem acessá-la', async () => {
  const input = { now: '2026-11-24T15:00:00Z' };
  const empty = source({ empty: true });
  assert.equal((await collectMsDiarySource(input, empty.fetch, async () => pages)).status, 'partial');
  const down = source({ unavailable: true });
  assert.equal((await collectMsDiarySource(input, down.fetch, async () => pages)).status, 'error');
  const foreign = source({ foreign: true });
  const result = await collectMsDiarySource(input, foreign.fetch, async () => pages);
  assert.equal(result.events.length, 0);
  assert.equal(foreign.calls.some(url => new URL(url).pathname.includes('DownloadPdf')), false);
});

test('MS recupera datas antigas, quarta edição e falha sem persistir parâmetro opaco de download',async()=>{
 const days=[],downloads=[];let fail=true;
 const f=async resource=>{const u=new URL(resource);if(u.pathname.endsWith('/DiarioList')){const day=u.searchParams.get('retDT');days.push(day);return Response.json(day==='20/11/2026'?Array.from({length:4},(_,n)=>({id:30347+n,dtPub:day,numDiario:`Diário Oficial Eletrônico nº ${3190+n}`,linkURL:`/DiarioOficial/DownloadPdf?q=referencia-${3190+n}`})):[]);}
  const n=Number(u.searchParams.get('q').match(/\d+/)[0]);downloads.push(n);if(fail&&n===3191)return new Response('',{status:503});return new Response('%PDF-'+n,{headers:{'content-type':'application/pdf'}});};
 const extract=async bytes=>pages.map(p=>({...p,text:p.text.replaceAll('3190',bytes.toString().slice(5)).replaceAll('24 DE NOVEMBRO','20 DE NOVEMBRO')}));
 const first=await collectMsDiarySource({now:'2026-11-26T15:00:00Z',state:{baselineAt:'2026-11-20T12:00:00Z'}},f,extract);assert.ok(days.includes('20/11/2026'));assert.ok(first.sourceCheckpoint);assert.equal(downloads.length,3);assert.ok(!first.sourceCheckpoint.includes('referencia-'));
 fail=false;const next=await collectMsDiarySource({now:'2026-11-26T16:00:00Z',state:{sourceCheckpoint:first.sourceCheckpoint}},f,extract);
 assert.ok(downloads.includes(3193));assert.equal(downloads.filter(n=>n===3191).length,2);assert.ok(next.events.some(e=>e.rawPayload.editionNumber==='3193'));
});
