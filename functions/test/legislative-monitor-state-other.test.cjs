const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { collectCeSource } = require('../lib/legislative-monitor-state-other');

function pdfWithText(value) {
  const escaped = value.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
  const stream = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let content = '%PDF-1.4\n';
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(content, 'binary'));
    content += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(content, 'binary');
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) content += `${String(offset).padStart(10, '0')} 00000 n \n`;
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(content, 'binary');
}

function record({ number, year, entered, summary, url, movements }) {
  return `<center>
    <table><tbody><tr><td>Nº do Proj.:${number}/${year}</td><td>Autor: Deputado</td><td>Entrada:${entered}</td></tr></tbody></table>
    <table><tbody><tr><td><b>Ementa:</b><br><a href="${url}">${summary}</a></td></tr></tbody></table>
    <table><tbody><tr><td><b>Distribuição/Comissões:</b>CCJR <b>Localização:</b>CCJR${movements.map(item => `<br>Em ${item.date} - ${item.description}`).join('')}</td></tr></tbody></table>
    <table><tbody><tr><td>Anexo:- OBS:TRAMITANDO</td></tr></tbody></table>
  </center>`;
}

function page(number, totalPages, records, total = 2) {
  const first = (number - 1) * 20 + 1;
  const last = Math.min(number * 20, 2);
  return `\uFEFF<!doctype html><html><body>
    <table><tr><td>Exibindo registros ${first} á ${last} (de ${total}) Página ${number} de ${totalPages}:</td></tr></table>
    ${records.join('\n')}
  </body></html>`;
}

test('CE pagina a listagem oficial e preserva proposições, eventos, PDF e proveniência', async () => {
  const base = 'https://www2.al.ce.gov.br';
  const documents = new Map([
    [`${base}/legislativo/tramit2026/pl7_26.pdf`, 'Texto integral sete sobre vacinacao.'],
    [`${base}/legislativo/tramit2026/pl8_26.pdf`, 'Texto integral oito sobre saude publica.'],
  ]);
  const pages = new Map([
    [1, page(1, 2, [record({
      number: '7', year: '26', entered: '25.11.26', summary: 'Dispõe sobre vacinação.',
      url: `${base}/legislativo/tramit2026/pl7_26.pdf`,
      movements: [
        { date: '25.11.26', description: 'Recebido na Comissão de Saúde.' },
        { date: '25.11.26', description: 'Distribuído para relatoria.' },
      ],
    })])],
    [2, page(2, 2, [record({
      number: '8', year: '26', entered: '24.11.26', summary: 'Institui medida de saúde pública.',
      url: `${base}/legislativo/tramit2026/pl8_26.pdf`,
      movements: [{ date: '25.11.26', description: 'Parecer aprovado.' }],
    })])],
  ]);
  const requests = [];
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    requests.push({ url: parsed, init });
    assert.equal(parsed.origin, base);
    assert.equal(init.method || 'GET', 'GET');
    assert.equal(init.redirect, 'error');
    if (parsed.pathname === '/legislativo/proposicoes/numero.php') {
      return new Response(pages.get(Number(parsed.searchParams.get('absolutepage'))), {
        headers: { 'content-type': 'text/html; charset=ISO-8859-1' },
      });
    }
    const text = documents.get(parsed.href);
    if (text) return new Response(pdfWithText(text), { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectCeSource({
    now: '2026-11-25T15:00:00.000Z',
    state: { baselineAt: '2026-11-23T12:00:00.000Z', lastAttemptAt: '2026-11-24T12:00:00.000Z' },
  }, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 5, JSON.stringify({ warning: result.warning, events: result.events.map(event => [event.sourceEventId, event.kind, event.subjectId]) }));
  assert.deepEqual(requests.filter(item => item.url.pathname === '/legislativo/proposicoes/numero.php')
    .map(item => item.url.searchParams.get('absolutepage')), ['1', '2']);
  assert.ok(result.warning.includes('Projetos de Lei'));
  assert.ok(result.warning.includes('ID oficial'));

  const proposal = result.events.find(event => event.sourceEventId === 'proposal:PL:7/2026');
  assert.ok(proposal);
  assert.equal(proposal.subjectId, 'PL:7/2026');
  assert.equal(proposal.occurredOn, '2026-11-25');
  assert.equal(proposal.occurredAt, undefined);
  assert.match(proposal.body, /Texto integral sete sobre vacinacao/);
  assert.equal(proposal.evidence.sourceUrl, `${base}/legislativo/tramit2026/pl7_26.pdf`);
  assert.equal(proposal.evidence.contentSha256, createHash('sha256').update(pdfWithText(documents.get(proposal.evidence.sourceUrl))).digest('hex'));
  assert.ok(proposal.evidence.rawContentBase64);

  const movements = result.events.filter(event => event.kind === 'movement' && event.subjectId === 'PL:7/2026');
  assert.equal(movements.length, 2);
  assert.notEqual(movements[0].sourceEventId, movements[1].sourceEventId);
  assert.ok(movements.every(event => /^movement:[a-f0-9]{64}$/.test(event.sourceEventId)));
  assert.ok(movements.every(event => event.occurredOn === '2026-11-25' && !event.occurredAt));
  assert.ok(movements.every(event => /Texto integral sete/.test(event.body)));
  assert.ok(result.events.some(event => event.subjectId === 'PL:8/2026' && event.kind === 'movement'));
});

test('CE retoma páginas e documento antigo que falhou mesmo fora da lista seguinte',async()=>{
 const old=record({number:'1',year:'26',entered:'01.11.26',summary:'Ementa antiga',url:'https://www2.al.ce.gov.br/legislativo/tramit2026/pl1_26.pdf',movements:[]});
 const newer=record({number:'2',year:'26',entered:'25.11.26',summary:'Ementa recente',url:'https://www2.al.ce.gov.br/legislativo/tramit2026/pl2_26.pdf',movements:[]});
 let failed=true;const pages=[];
 const f=async url=>{const u=new URL(url);if(u.pathname.endsWith('numero.php')){const p=Number(u.searchParams.get('absolutepage'));pages.push(p);return new Response(page(p,2,p===1?[failed?old:newer]:[newer]),{headers:{'content-type':'text/html'}});}
  if(failed)return new Response('',{status:503});return new Response(pdfWithText('Documento integral recuperado do SUS.'),{headers:{'content-type':'application/pdf'}});};
 const first=await collectCeSource({now:'2026-11-25T15:00:00Z',state:{baselineAt:'2026-11-23T12:00:00Z'}},f,{maxPages:1,maxDocuments:1});
 assert.equal(JSON.parse(first.sourceCheckpoint).page,2);assert.ok(JSON.parse(first.sourceCheckpoint).pending.length);
 failed=false;pages.length=0;const next=await collectCeSource({now:'2026-11-25T16:00:00Z',state:{sourceCheckpoint:first.sourceCheckpoint}},f,{maxPages:2,maxDocuments:3});
 assert.ok(pages.includes(2));assert.ok(next.events.some(e=>e.subjectId==='PL:1/2026'&&e.body.includes('Documento integral recuperado')));
});

test('CE lote de documentos é orçamento retomável e não recorte de 48 horas',async()=>{
 const records=Array.from({length:3},(_,n)=>record({number:String(n+1),year:'26',entered:'01.11.26',summary:'Ementa',url:`https://www2.al.ce.gov.br/legislativo/tramit2026/pl${n+1}_26.pdf`,movements:[]}));
 const fetched=[];const f=async url=>{const u=new URL(url);if(u.pathname.endsWith('numero.php'))return new Response(page(1,1,records,3),{headers:{'content-type':'text/html'}});fetched.push(u.pathname);return new Response(pdfWithText('Texto do SUS'),{headers:{'content-type':'application/pdf'}});};
 let state={baselineAt:'2026-11-23T12:00:00Z'};for(let n=0;n<3;n++){const r=await collectCeSource({now:'2026-11-25T15:00:00Z',state},f,{maxDocuments:1});state={...state,sourceCheckpoint:r.sourceCheckpoint};}
 assert.equal(new Set(fetched).size,3);
});

test('CE conserva o ano com quatro dígitos e não fabrica uma data civil inválida',async()=>{
 const html=page(1,1,[record({number:'3',year:'2026',entered:'25.11.2026',summary:'Ementa',url:'https://example.invalid/fora.pdf',movements:[{date:'26.11.2026',description:'Recebido'},{date:'31.02.2026',description:'Data inválida na fonte'}]})],1);
 const r=await collectCeSource({now:'2026-11-26T15:00:00Z'},async()=>new Response(html,{headers:{'content-type':'text/html'}}));
 assert.equal(r.events.find(e=>e.kind==='proposal').occurredOn,'2026-11-25');assert.ok(r.events.some(e=>e.kind==='movement'&&e.occurredOn==='2026-11-26'));
 assert.equal(r.events.find(e=>e.summary==='Data inválida na fonte').occurredOn,undefined);
});

test('CE conserva itens já lidos e retorna parcial se uma página falha', async () => {
  const url = 'https://www2.al.ce.gov.br/legislativo/proposicoes/numero.php';
  const firstPage = page(1, 2, [record({
    number: '7', year: '26', entered: '25.11.26', summary: 'Dispõe sobre vacinação.',
    url: 'https://www2.al.ce.gov.br/legislativo/tramit2026/pl7_26.pdf', movements: [],
  })]);
  const result = await collectCeSource({ now: '2026-11-25T15:00:00.000Z' }, async requestUrl => {
    const parsed = new URL(requestUrl);
    assert.equal(parsed.origin, new URL(url).origin);
    if (parsed.searchParams.get('absolutepage') === '1') {
      return new Response(firstPage, { headers: { 'content-type': 'text/html' } });
    }
    return new Response('indisponível', { status: 503 });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 1);
  assert.match(result.warning, /página 2/i);
  assert.equal(result.nextCursor, undefined);
});

test('CE não segue link de documento fora do domínio e sinaliza a evidência rejeitada', async () => {
  const externalUrl = 'https://example.invalid/legislativo/tramit2026/pl7_26.pdf';
  const html = page(1, 1, [record({
    number: '7', year: '26', entered: '25.11.26', summary: 'Dispõe sobre vacinação.',
    url: externalUrl, movements: [],
  })]);
  const requests = [];
  const result = await collectCeSource({
    now: '2026-11-25T15:00:00.000Z',
    state: { baselineAt: '2026-11-23T12:00:00.000Z', lastAttemptAt: '2026-11-24T12:00:00.000Z' },
  }, async (url, init) => {
    const parsed = new URL(url);
    requests.push(parsed.href);
    assert.equal(parsed.origin, 'https://www2.al.ce.gov.br');
    assert.equal(init.redirect, 'error');
    return new Response(html, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.events.length, 1);
  assert.ok(!requests.includes(externalUrl));
  assert.match(result.warning, /documento.*fora do domínio/i);
  assert.equal(result.events[0].rawPayload.rawDocumentHref, externalUrl);
});
