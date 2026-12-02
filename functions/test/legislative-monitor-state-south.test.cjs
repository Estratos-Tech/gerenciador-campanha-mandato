const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const monitorLib = process.env.LEGISLATIVE_MONITOR_BUILD_DIR || path.join(__dirname, '../lib');
const { collectSpSource, collectScSource } = require(path.join(monitorLib, 'legislative-monitor-state-south'));

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const page = (content, number, totalElements, size) => ({
  content,
  number,
  size,
  totalElements,
  totalPages: Math.ceil(totalElements / size),
});

test('ALESP usa o filtro oficial por data, pagina, preserva tramitações e limita a cobertura', async () => {
  const requests = [];
  const rows = [
    {
      idProcesso: 1100006174,
      tipoProcesso: 'Indicação',
      numeroTipo: 15959,
      anoTipo: 2026,
      descricao: 'Indicação 15.959/2026',
      resumo: 'Indica ao Sr. Governador a destinação de recursos para apoio a evento cultural.',
      dtPublicacao: '2026-11-25',
      urlProcesso: '/processo/1100006174',
      flPropositura: true,
    },
    {
      idProcesso: 1100006140,
      tipoProcesso: 'PL',
      numeroTipo: 940,
      anoTipo: 2026,
      descricao: 'Projeto de Lei 940/2026',
      resumo: 'Declara de utilidade pública o Clube da Família, com sede em Votorantim.',
      dtPublicacao: '2026-11-25',
      urlProcesso: '/processo/1100006140',
      flPropositura: true,
    },
  ];
  const details = {
    '1100006174': {
      idProcesso: 1100006174,
      flPropositura: true,
      descricao: 'Indicação 15.959/2026',
      resumo: rows[0].resumo,
      dtPublicacao: '2026-11-25',
      dtAutuacao: '2026-11-24',
      flPossuiTramitacao: true,
    },
    '1100006140': {
      idProcesso: 1100006140,
      flPropositura: true,
      descricao: 'Projeto de Lei 940/2026',
      resumo: rows[1].resumo,
      dtPublicacao: '2026-11-25',
      dtAutuacao: '2026-11-24',
      flPossuiTramitacao: true,
    },
  };
  const movements = {
    '1100006174': [
      { data: '2026-11-25', descricao: 'Publicado no Diário Oficial em 25/11/2026.' },
      { data: '2026-11-24', descricao: 'Início da tramitação eletrônica.' },
    ],
    '1100006140': [
      { data: '2026-11-25', descricao: 'Publicado no Diário Oficial em 25/11/2026.' },
      { data: '2026-11-24', descricao: 'Início da tramitação eletrônica.' },
    ],
  };
  const notifications = Object.entries(movements).flatMap(([id, items]) => items.map((event, index) => {
    const row = rows.find(item => String(item.idProcesso) === id);
    return {
      idProcesso: Number(id),
      conteudo: {
        nome: row.descricao, sigla: row.tipoProcesso, tipo: row.tipoProcesso,
        numero: row.numeroTipo, ano: row.anoTipo, ementa: row.resumo, flPropositura: true,
      },
      evento: { id: 1100011000 + Number(id.slice(-2)) * 10 + index, tipo: 'TRAMITACAO', data: event.data, descricao: event.descricao },
    };
  }));
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname.startsWith('/notificacao/tramitacoes/')) {
      const day = parsed.pathname.split('/').at(-1);
      return json(notifications.filter(item => item.evento.data === day));
    }
    if (parsed.pathname === '/processo') {
      const pageNumber = Number(parsed.searchParams.get('page'));
      const row = rows[pageNumber];
      return json(page([row], pageNumber, rows.length, 1));
    }
    const detail = parsed.pathname.match(/^\/processo\/detalhes\/principais\/(\d+)$/);
    if (detail) return json(details[detail[1]]);
    const tramitation = parsed.pathname.match(/^\/processo\/tramitacoes\/(\d+)$/);
    if (tramitation) return json(page(movements[tramitation[1]], 0, movements[tramitation[1]].length, 100));
    const documents = parsed.pathname.match(/^\/processo\/documentos\/(\d+)$/);
    if (documents) {
      const id = documents[1];
      const content = id === '1100006140' ? [{
        idDocumento: 310000025816,
        tipo: 'Documento inicial',
        descricao: 'Documento inicial nº 940/2026',
        resumo: rows[1].resumo,
        urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=312132',
      }] : [];
      return json(page(content, 0, content.length, 20));
    }
    if (parsed.origin === 'https://sempapel.al.sp.gov.br' && parsed.pathname === '/Sistema/Protocolo/Processo2/Digital.aspx') {
      return new Response('<!doctype html><html><body><h1>Projeto de Lei - 940/2026</h1><a href="/Sistema/Protocolo/Processo2/Digital.aspx?id=312132&amp;arquivo=Arquivo/Documents/PL/312132-20261124-texto.pdf">1.2 - Proposição Inicial</a></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    if (parsed.origin === 'https://sempapel.al.sp.gov.br' && parsed.pathname === '/Arquivo/Documents/PL/312132-20261124-texto.pdf') {
      return new Response(pdfWithText('Projeto de Lei 940/2026. Texto original da proposição.'), { headers: { 'content-type': 'application/pdf' } });
    }
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectSpSource({
    now: '2026-11-25T13:00:00.000Z',
    state: { sourceCheckpoint: '2026-11-24' },
  }, fetcher, { pageSize: 1 });

  assert.equal(result.status, 'partial');
  assert.match(result.warning, /feed diário oficial de tramitações/i);
  assert.match(result.warning, /inteiro teor/i);
  assert.equal(JSON.parse(result.sourceCheckpoint).listingComplete, true);
  const listRequests = requests.filter(url => url.pathname === '/processo');
  assert.deepEqual(listRequests.map(url => [
    url.searchParams.get('flPropositura'),
    url.searchParams.get('dtInicio'),
    url.searchParams.get('dtFim'),
    url.searchParams.get('page'),
    url.searchParams.get('size'),
  ]), [
    ['true', '2026-11-24', '2026-11-25', '0', '1'],
    ['true', '2026-11-24', '2026-11-25', '1', '1'],
  ]);

  const proposal = result.events.find(event => event.sourceEventId === 'proposal:1100006174');
  assert.ok(proposal);
  assert.equal(proposal.subjectId, '1100006174');
  assert.equal(proposal.title, 'Indicação 15.959/2026');
  assert.match(proposal.summary, /apoio a evento cultural/);
  assert.equal(proposal.occurredOn, '2026-11-25');
  assert.equal(proposal.url, 'https://www.al.sp.gov.br/processo/1100006174');
  assert.ok(proposal.evidence.sourceUrl.startsWith('https://legis-api-portal-prd.al.sp.gov.br/processo?'));

  const publication = result.events.find(event => event.subjectId === '1100006174' && event.content === movements['1100006174'][0].descricao);
  assert.ok(publication);
  assert.match(publication.sourceEventId, /^movement:1100006174:/);
  assert.equal(publication.occurredOn, '2026-11-25');
  assert.equal(publication.occurredAt, undefined);
  assert.equal(publication.rawPayload.notification.evento.data, '2026-11-25');
  assert.ok(publication.evidence.contentSha256);
  assert.ok(requests.some(url => url.pathname === '/processo/documentos/1100006140' && url.searchParams.get('incluirCorpo') === 'true'));
});

function pdfWithText(value) {
  if (value.length > 2000) return multiPagePdfWithText(value);
  const literal = value.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
  const stream = Buffer.from(`BT /F1 12 Tf 72 720 Td (${literal}) Tj ET\n`, 'latin1');
  const parts = [Buffer.from('%PDF-1.4\n', 'latin1')];
  const offsets = [0];
  let offset = parts[0].length;
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
  ];
  for (const object of objects) {
    offsets.push(offset);
    const bytes = Buffer.from(object, 'latin1');
    parts.push(bytes);
    offset += bytes.length;
  }
  offsets.push(offset);
  const streamStart = Buffer.from(`5 0 obj << /Length ${stream.length} >> stream\n`, 'latin1');
  const streamEnd = Buffer.from('\nendstream endobj\n', 'latin1');
  parts.push(streamStart, stream, streamEnd);
  offset += streamStart.length + stream.length + streamEnd.length;
  const xrefOffset = offset;
  const xref = `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(position => `${String(position).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(parts);
}

function multiPagePdfWithText(value) {
  const lines = []; let line = '';
  for (const word of value.split(/\s+/)) {
    if ((line + ' ' + word).length > 70) { lines.push(line); line = word; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  const count = Math.ceil(lines.length / 45);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${Array.from({ length: count }, (_, n) => `${4 + n * 2} 0 R`).join(' ')}] /Count ${count} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  for (let n = 0; n < count; n++) {
    const contentId = 5 + n * 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
    const stream = 'BT /F1 10 Tf 14 TL 50 790 Td\n' + lines.slice(n * 45, (n + 1) * 45).map(text => `(${text.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')}) Tj T*`).join('\n') + '\nET\n';
    objects.push(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >> stream\n${stream}endstream`);
  }
  const parts = [Buffer.from('%PDF-1.4\n', 'latin1')], offsets = [0]; let length = parts[0].length;
  for (let n = 0; n < objects.length; n++) {
    offsets.push(length);
    const bytes = Buffer.from(`${n + 1} 0 obj ${objects[n]} endobj\n`, 'latin1'); parts.push(bytes); length += bytes.length;
  }
  parts.push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`, 'latin1'));
  return Buffer.concat(parts);
}

test('ALESC filtra por intervalo, extrai o PDF original e preserva movimentos com evidência oficial', async () => {
  const requests = [];
  const listing = `
    <div class="card card-alesc"><div class="card-body">
      <h4 class="card-title"><a href="/proposicoes/57rJm">PL./0738/2026</a></h4>
      <p class="mb-1 fst-italic">Declara de utilidade pública estadual o Instituto Proteção Animal Brasil.</p>
      <div class="row"><div>Entrada</div><div>24/11/2026</div></div>
    </div></div><div>Exibindo 1 - 1 de 1</div>`;
  const movement = (title, from, to) => `<li class="timeline-item"><div class="card-body"><p class="mb-1 fw-bold">${title}</p></div><p class="mb-1 text-muted"><small>24/11/2026</small></p><p class="mb-1 bg-light"><small>${from}</small><span>→</span><small>${to}</small></p></li>`;
  const movements = `<!doctype html><html><head><meta name="title" content="Tramitações / PL./0738/2026 / Proposições / e-Legis / ALESC"></head><body><ul>${movement('Encaminhado para leitura no Expediente', 'Gabinete Deputado Marcius Machado', 'Diretoria Legislativa')}${movement('Aguardando assinatura de setor designado', 'Diretoria Legislativa', 'Primeira Secretaria')}${movement('Aguardando leitura no Expediente', 'Primeira Secretaria', 'Diretoria Legislativa')}${movement('Lido no Expediente', 'Diretoria Legislativa', 'Coordenadoria de Expediente')}</ul></body></html>`;
  const documents = `<!doctype html><html><head><meta name="title" content="Documentos / PL./0738/2026 / Proposições / e-Legis / ALESC"></head><body><li class="timeline-item-paperclip"><p class="mb-1 fw-bold">Declara de utilidade pública o Instituto Proteção Animal Brasil.</p><span class="badge">Projeto Original</span><p class="mb-0 text-muted"><small>18/11/2026</small></p><a href="/documentos/DyQZk" title="Projeto Original">Ver</a></li></body></html>`;
  const pdf = pdfWithText('Projeto original sobre protecao animal e atendimento especializado.');
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response(listing, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') return new Response(movements, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/documentos') return new Response(documents, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/documentos/DyQZk/download') return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectScSource({ now: '2026-11-25T13:00:00.000Z', state: { sourceCheckpoint: '2026-11-24' } }, fetcher);

  assert.equal(result.status, 'partial');
  assert.equal(JSON.parse(result.sourceCheckpoint).through, '2026-11-25');
  assert.match(result.warning, /movimenta.{0,40}antigas/i);
  const listRequest = requests.find(url => url.pathname === '/proposicoes/processo-legislativo');
  assert.ok(listRequest);
  assert.equal(listRequest.searchParams.get('inicio'), '2026-11-24');
  assert.equal(listRequest.searchParams.get('fim'), '2026-11-25');
  assert.equal(listRequest.searchParams.get('page'), '1');
  assert.ok(requests.some(url => url.pathname === '/documentos/DyQZk/download'));

  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.ok(proposal);
  assert.equal(proposal.subjectId, '57rJm');
  assert.equal(proposal.title, 'PL./0738/2026');
  assert.match(proposal.summary, /Instituto Proteção Animal Brasil/);
  assert.match(proposal.body, /atendimento especializado/i);
  assert.equal(proposal.occurredOn, '2026-11-24');
  assert.equal(proposal.evidence.contentType, 'application/pdf');
  assert.ok(proposal.evidence.contentSha256);
  assert.match(proposal.evidence.sourceUrl, /\/documentos\/DyQZk\/download$/);

  const movementEvents = result.events.filter(event => event.kind === 'movement');
  assert.equal(movementEvents.length, 4);
  assert.equal(movementEvents[3].content, 'Lido no Expediente — Diretoria Legislativa → Coordenadoria de Expediente');
  assert.equal(movementEvents[3].occurredOn, '2026-11-24');
  assert.match(movementEvents[3].sourceEventId, /^movement:57rJm:/);
  assert.match(movementEvents[3].coverageWarnings.join(' '), /identificador oficial/i);
});

test('ALESC revê proposições antigas em lote rotativo e emite apenas tramitação não observada no baseline', async () => {
  const movement = (id, title) => `<li class="timeline-item" data-movement-id="${id}"><div class="card-body"><p class="mb-1 fw-bold">${title}</p></div><p class="mb-1 text-muted"><small>25/11/2026</small></p><p class="mb-1 bg-light"><small>Diretoria Legislativa</small><span>→</span><small>Comissão</small></p></li>`;
  const listing = `<div class="card card-alesc"><div class="card-body"><h4 class="card-title"><a href="/proposicoes/57rJm">PL./0738/2026</a></h4><p class="mb-1 fst-italic">Ementa antiga.</p><div class="row"><div>Entrada</div><div>24/11/2026</div></div></div></div><div>Exibindo 1 - 1 de 1</div>`;
  const page = (items) => `<!doctype html><html><head><meta name="title" content="Tramitações / PL./0738/2026 / Proposições / e-Legis / ALESC"></head><body><ul>${items.join('')}</ul></body></html>`;
  const firstFetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response(listing, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') return new Response(page([movement('m1', 'Movimento de baseline')]), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/documentos') return new Response('<html><head><meta name="title" content="Documentos / PL./0738/2026 / Proposições / e-Legis / ALESC"></head></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const first = await collectScSource({ now: '2026-11-25T13:00:00.000Z', state: { sourceCheckpoint: '2026-11-24' } }, firstFetcher);
  assert.ok(first.sourceCheckpoint);

  const unavailableFetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response('<div>Exibindo 0 - 0 de 0</div>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') throw new Error('Fonte temporariamente indisponível');
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const unavailable = await collectScSource({ now: '2026-11-26T13:00:00.000Z', state: { sourceCheckpoint: first.sourceCheckpoint } }, unavailableFetcher);
  assert.match(unavailable.warning, /revisão rotativa ALESC falhou/i);

  const requests = [];
  const secondFetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed.pathname);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response('<div>Exibindo 0 - 0 de 0</div>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') return new Response(page([
      movement('m1', 'Movimento de baseline'),
      movement('m2', 'Movimento novo em proposição antiga'),
    ]), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const second = await collectScSource({ now: '2026-11-27T13:00:00.000Z', state: { sourceCheckpoint: unavailable.sourceCheckpoint } }, secondFetcher);
  assert.ok(requests.includes('/proposicoes/57rJm/tramitacoes'));
  assert.deepEqual(second.events.map(event => event.sourceEventId), ['movement:m2']);
  assert.match(second.warning, /rotação.*cobertura permanece parcial/i);

  const quiet = await collectScSource({ now: '2026-11-28T13:00:00.000Z', state: { sourceCheckpoint: second.sourceCheckpoint } }, secondFetcher);
  assert.equal(quiet.status, 'partial');
  assert.deepEqual(quiet.events, []);
});

test('ALESC preserva movimentos de duas proposições mesmo quando o ID local se repete', async () => {
  const { openSourceRecovery } = require(path.join(monitorLib, 'legislative-monitor-recovery'));
  const now = '2026-11-26T13:00:00Z';
  const checkpoint = openSourceRecovery('sc', { now });
  checkpoint.listingComplete = true;
  checkpoint.movementWatch = [{ id: '57rJm', title: 'PL./0738/2026', movementIds: [] }, { id: '57rJn', title: 'PL./0739/2026', movementIds: [] }];
  const result = await collectScSource({ now, state: { sourceCheckpoint: JSON.stringify(checkpoint) } }, async input => {
    const url = new URL(input);
    if (url.pathname === '/proposicoes/processo-legislativo') return new Response('<div>Exibindo 0 - 0 de 0</div>', { headers: { 'content-type': 'text/html' } });
    const title = url.pathname.includes('57rJm') ? 'PL./0738/2026' : 'PL./0739/2026';
    return new Response(`<html><head><meta name="title" content="Tramitações / ${title}"></head><body><li class="timeline-item" data-movement-id="m2"><p class="mb-1 fw-bold">Movimento confirmado</p><p class="text-muted"><small>26/11/2026</small></p></li></body></html>`, { headers: { 'content-type': 'text/html' } });
  });
  assert.deepEqual(result.events.map(event => event.subjectId).sort(), ['57rJm', '57rJn']);
});

test('ALESC diferencia intervalo válido sem proposições de falha de consulta', async () => {
  const fetcher = async url => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/proposicoes/processo-legislativo');
    return new Response('<div>Exibindo 1 - 0 de 0</div>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  const result = await collectScSource({ now: '2026-11-25T13:00:00.000Z' }, fetcher);
  assert.equal(result.status, 'partial');
  assert.deepEqual(result.events, []);
  assert.equal(result.sourceCheckpoint, '2026-11-25');
  assert.equal(result.error, undefined);
});
test('ALESP mantém somente a linha da lista quando o detalhe identifica outro processo', async () => {
  const calls = [];
  const fetcher = async url => {
    const { pathname } = new URL(url);
    calls.push(pathname);
    if (pathname === '/processo') {
      return json(page([{ idProcesso: 1100006140, flPropositura: true, descricao: 'PL 940/2026', dtPublicacao: '2026-11-25' }], 0, 1, 100));
    }
    if (pathname === '/processo/detalhes/principais/1100006140') {
      return json({ idProcesso: 1100006141, flPropositura: true, resumo: 'Ementa de outra matéria', flPossuiTramitacao: true });
    }
    return json(page([], 0, 0, 100));
  };
  const result = await collectSpSource({ now: '2026-11-25T13:00:00.000Z' }, fetcher);

  assert.equal(result.status, 'partial');
  assert.deepEqual(calls, ['/notificacao/tramitacoes/2026-11-25', '/notificacao/tramitacoes/2026-11-24', '/processo', '/processo/detalhes/principais/1100006140']);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].subjectId, '1100006140');
  assert.equal(result.events[0].summary, undefined);
  assert.equal(result.events[0].rawPayload.detail, undefined);
  assert.match(result.warning, /divergente/i);
});

test('ALESP extrai o texto da Proposição Inicial em PDF público do Sem Papel', async () => {
  const requests = [];
  const row = {
    idProcesso: 1100006140,
    tipoProcesso: 'PL',
    numeroTipo: 940,
    anoTipo: 2026,
    descricao: 'Projeto de Lei 940/2026',
    resumo: 'Institui regra de atendimento em saúde no município.',
    dtPublicacao: '2026-11-25',
    flPropositura: true,
  };
  const document = {
    idDocumento: 310000025816,
    tipo: 'Documento inicial',
    descricao: 'Documento inicial nº 940/2026',
    processos: null,
    urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=312132',
  };
  const pdf = pdfWithText('Projeto de Lei 940/2026. ' + 'Texto administrativo. '.repeat(4500) + 'Atendimento ambulatorial e saude mental no final.');
  const digitalPage = `<!doctype html><html><body><h1>Projeto de Lei - 940/2026</h1><a href="/Sistema/Protocolo/Processo2/Digital.aspx?id=312132&amp;arquivo=Arquivo/Documents/PL/312132-20261124-texto.pdf&amp;identificador=330031&amp;tipoId=P312132">1.2 - Proposição Inicial 24/11/2026</a></body></html>`;
  const fetcher = async (url, options = {}) => {
    const parsed = new URL(url);
    requests.push({ parsed, options });
    if (parsed.origin === 'https://legis-api-portal-prd.al.sp.gov.br' && parsed.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (parsed.pathname === '/processo/detalhes/principais/1100006140') return json({ ...row, flPossuiTramitacao: false });
    if (parsed.pathname === '/processo/documentos/1100006140') return json(page([document], 0, 1, 20));
    if (parsed.origin === 'https://sempapel.al.sp.gov.br' && parsed.pathname === '/Sistema/Protocolo/Processo2/Digital.aspx') return new Response(digitalPage, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.origin === 'https://sempapel.al.sp.gov.br' && parsed.pathname === '/Arquivo/Documents/PL/312132-20261124-texto.pdf') return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };

  const result = await collectSpSource({ now: '2026-11-25T16:00:00-03:00' }, fetcher);
  const proposal = result.events.find(event => event.kind === 'proposal');
  assert.ok(proposal);
  assert.match(proposal.body, /atendimento ambulatorial/i);
  assert.match(proposal.body, /saude mental no final/i);
  assert.equal(proposal.evidence.sourceUrl, 'https://sempapel.al.sp.gov.br/Arquivo/Documents/PL/312132-20261124-texto.pdf');
  assert.equal(proposal.evidence.contentType, 'application/pdf');
  assert.equal(proposal.evidence.contentSha256, require('node:crypto').createHash('sha256').update(pdf).digest('hex'));
  assert.equal(Buffer.from(proposal.evidence.rawContentBase64, 'base64').compare(pdf), 0);
  assert.match(proposal.rawPayload.documents[0].urlDocumento, /Digital\.aspx\?id=312132/);
  assert.ok(requests.filter(({ parsed }) => parsed.hostname === 'sempapel.al.sp.gov.br').every(({ parsed, options }) => options.redirect === (parsed.pathname.includes('Digital.aspx') ? 'manual' : 'error') && options.signal));
  assert.doesNotMatch(result.warning, /inteiro teor não foi extraído por GET público/i);
});

test('ALESP rejeita URL de documento inicial fora do host oficial Sem Papel', async () => {
  const requests = [];
  const row = { idProcesso: 1100006140, numeroTipo: 940, anoTipo: 2026, descricao: 'Projeto de Lei 940/2026', dtPublicacao: '2026-11-25', flPropositura: true };
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (parsed.pathname === '/processo/detalhes/principais/1100006140') return json({ ...row, flPossuiTramitacao: false });
    if (parsed.pathname === '/processo/documentos/1100006140') return json(page([{
      idDocumento: 310000025816,
      tipo: 'Documento inicial',
      descricao: 'Documento inicial nº 940/2026',
      urlDocumento: 'https://files.example.invalid/Sistema/Protocolo/Processo2/Digital.aspx?id=312132',
    }], 0, 1, 20));
    throw new Error(`Origem inesperada ${parsed.href}`);
  };
  const result = await collectSpSource({ now: '2026-11-25T16:00:00-03:00' }, fetcher);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].body, undefined);
  assert.match(result.events[0].coverageWarnings.join(' '), /host oficial Sem Papel/i);
  assert.ok(requests.every(url => url.hostname !== 'files.example.invalid'));
});

test('ALESP reconhece número com separador de milhar no documento inicial e na página Sem Papel', async () => {
  const row = { idProcesso: 42, flPropositura: true, descricao: 'Indicação 15.930/2026', numeroTipo: 15930, anoTipo: 2026, dtPublicacao: '2026-11-25', flPossuiTramitacao: false };
  const pdf = pdfWithText('Saude mental no inteiro teor oficial de teste.');
  const result = await collectSpSource({ now: '2026-11-26T15:00:00Z' }, async input => {
    const url = new URL(input);
    if (url.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (url.pathname.includes('/detalhes/')) return json(row);
    if (url.pathname.includes('/documentos/')) return json(page([{ idDocumento: 99, descricao: 'Documento inicial nº 15.930/2026', urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=42' }], 0, 1, 20));
    if (url.pathname === '/Sistema/Protocolo/Processo2/Digital.aspx') return new Response('<html><body><h1>Indicação 15.930/2026</h1><a href="/Sistema/Protocolo/Processo2/Digital.aspx?id=42&amp;arquivo=Arquivo/Documents/IND/42.pdf">Documento Inicial</a></body></html>', { headers: { 'content-type': 'text/html' } });
    return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
  });
  assert.match(result.events[0].body, /saude mental/i);
  assert.equal(result.events[0].evidence.sourceUrl, 'https://sempapel.al.sp.gov.br/Arquivo/Documents/IND/42.pdf');
});

test('ALESP segue redirecionamento oficial do visualizador e confirma a identidade no PDF', async () => {
  const row = { idProcesso: 42, flPropositura: true, descricao: 'Indicação 15.930/2026', numeroTipo: 15930, anoTipo: 2026, dtPublicacao: '2026-11-25', flPossuiTramitacao: false };
  const pdf = pdfWithText('Indicacao 15930/2026. Saude mental no inteiro teor.');
  const calls = [];
  const result = await collectSpSource({ now: '2026-11-26T15:00:00Z' }, async (input, options = {}) => {
    const url = new URL(input); calls.push(url);
    if (url.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (url.pathname.includes('/detalhes/')) return json(row);
    if (url.pathname.includes('/documentos/')) return json(page([{ idDocumento: 99, descricao: 'Documento inicial nº 15.930/2026', urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=42' }], 0, 1, 20));
    if (url.pathname === '/Sistema/Protocolo/Processo2/Digital.aspx' && !url.searchParams.has('arquivo')) {
      assert.equal(options.redirect, 'manual');
      return new Response('', { status: 302, headers: { location: '/Sistema/Protocolo/Processo2/Digital.aspx?id=42&arquivo=Arquivo/Documents/IND/42.pdf&identificador=99&tipoId=P42' } });
    }
    if (url.pathname === '/Sistema/Protocolo/Processo2/Digital.aspx') return new Response('<html><body>Visualizador público oficial</body></html>', { headers: { 'content-type': 'text/html' } });
    return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
  });
  assert.match(result.events[0].body, /saude mental/i);
  assert.ok(calls.every(url => ['legis-api-portal-prd.al.sp.gov.br', 'sempapel.al.sp.gov.br'].includes(url.hostname)));
});

test('ALESP aceita vínculo oficial por processo quando PDF anterior ao protocolo não imprime o número', async () => {
  const row = { idProcesso: 42, flPropositura: true, descricao: 'Indicação 15.930/2026', numeroTipo: 15930, anoTipo: 2026, dtPublicacao: '2026-11-25', flPossuiTramitacao: false };
  const pdf = pdfWithText('Saude mental no documento original anterior ao protocolo.');
  const result = await collectSpSource({ now: '2026-11-26T15:00:00Z' }, async input => {
    const url = new URL(input);
    if (url.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (url.pathname.includes('/detalhes/')) return json(row);
    if (url.pathname.includes('/documentos/')) return json(page([{ idDocumento: 99, idDocumentoSpl: null, descricao: 'Documento inicial nº 15.930/2026', urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=42' }], 0, 1, 20));
    if (url.pathname.includes('Digital.aspx') && !url.searchParams.has('arquivo')) return new Response('', { status: 302, headers: { location: '/Sistema/Protocolo/Processo2/Digital.aspx?id=42&arquivo=Arquivo/Documents/IND/42.pdf&identificador=' + '33003100'.repeat(6) + '&tipoId=P42' } });
    if (url.pathname.includes('Digital.aspx')) return new Response('<html><body>Visualizador oficial</body></html>', { headers: { 'content-type': 'text/html' } });
    return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
  });
  assert.match(result.events[0].body, /saude mental/i);
  assert.equal(result.events[0].rawPayload.initialDocument.linkedByOfficialRedirect, true);
});

test('ALESP recusa redirecionamento para outro host, processo ou caminho de arquivo', async () => {
  for (const location of ['https://externo.example.invalid/arquivo.pdf', '/Sistema/Protocolo/Processo2/Digital.aspx?id=43&arquivo=Arquivo/Documents/IND/42.pdf&identificador=99&tipoId=P43', '/Sistema/Protocolo/Processo2/Digital.aspx?id=42&arquivo=Arquivo/Documents/IND/42.pdf&identificador=99&tipoId=P43', '/Sistema/Protocolo/Processo2/Digital.aspx?id=42&arquivo=../arquivo.pdf&identificador=99&tipoId=P42']) {
    const calls = [];
    const row = { idProcesso: 42, flPropositura: true, numeroTipo: 15930, anoTipo: 2026, dtPublicacao: '2026-11-25', flPossuiTramitacao: false };
    const result = await collectSpSource({ now: '2026-11-26T15:00:00Z' }, async input => {
      const url = new URL(input); calls.push(url);
      if (url.pathname === '/processo') return json(page([row], 0, 1, 100));
      if (url.pathname.includes('/detalhes/')) return json(row);
      if (url.pathname.includes('/documentos/')) return json(page([{ idDocumento: 99, descricao: 'Documento inicial nº 15.930/2026', urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=42' }], 0, 1, 20));
      return new Response('', { status: 302, headers: { location } });
    });
    assert.equal(result.events[0].body, undefined);
    assert.equal(calls.filter(url => url.hostname === 'sempapel.al.sp.gov.br').length, 1);
    assert.ok(calls.every(url => !url.hostname.includes('example.invalid')));
  }
});

test('ALESP não deixa vínculo de redirecionamento encobrir título explícito de outra proposição', async () => {
  const row = { idProcesso: 42, flPropositura: true, numeroTipo: 940, anoTipo: 2026, dtPublicacao: '2026-11-25', flPossuiTramitacao: false };
  let pdfCalls = 0;
  const result = await collectSpSource({ now: '2026-11-26T15:00:00Z' }, async input => {
    const url = new URL(input);
    if (url.pathname.startsWith('/notificacao/tramitacoes/')) return json([]);
    if (url.pathname === '/processo') return json(page([row], 0, 1, 100));
    if (url.pathname.includes('/detalhes/')) return json(row);
    if (url.pathname.includes('/documentos/')) return json(page([{ idDocumento: 99, descricao: 'Documento inicial nº 940/2026', urlDocumento: 'https://sempapel.al.sp.gov.br/Sistema/Protocolo/Processo2/Digital.aspx?id=42' }], 0, 1, 20));
    if (url.pathname.includes('Digital.aspx') && !url.searchParams.has('arquivo')) return new Response('', { status: 302, headers: { location: '/Sistema/Protocolo/Processo2/Digital.aspx?id=42&arquivo=Arquivo/Documents/PL/42.pdf&identificador=99&tipoId=P42' } });
    if (url.pathname.includes('Digital.aspx')) return new Response('<html><body><h1>PL 999/2026</h1></body></html>', { headers: { 'content-type': 'text/html' } });
    pdfCalls++;
    return new Response(pdfWithText('Saude mental de outra proposicao.'), { headers: { 'content-type': 'application/pdf' } });
  });
  assert.equal(pdfCalls, 0);
  assert.equal(result.events[0].body, undefined);
});

test('ALESC descarta detalhe e PDF cujo título oficial identifica outra proposição', async () => {
  const requests = [];
  const listing = `<div class="card card-alesc"><div class="card-body"><h4 class="card-title"><a href="/proposicoes/57rJm">PL./0738/2026</a></h4><p>Ementa da matéria.</p><div class="row"><div>Entrada</div><div>24/11/2026</div></div></div></div><div>Exibindo 1 - 1 de 1</div>`;
  const wrongHistory = '<!doctype html><html><head><meta name="title" content="Tramitações / PL./0999/2026"></head><body><li class="timeline-item"><p class="mb-1 fw-bold">Movimento de outra proposição</p><p class="text-muted"><small>24/11/2026</small></p></li></body></html>';
  const wrongDocuments = '<!doctype html><html><head><meta name="title" content="Documentos / PL./0999/2026"></head><body><li><span class="badge">Projeto Original</span><a href="/documentos/DyQZk">Ver</a></li></body></html>';
  const fetcher = async url => {
    const parsed = new URL(url);
    requests.push(parsed);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response(listing, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') return new Response(wrongHistory, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/documentos') return new Response(wrongDocuments, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectScSource({ now: '2026-11-25T16:00:00-03:00' }, fetcher);
  assert.deepEqual(result.events.map(event => event.kind), ['proposal']);
  assert.match(result.events[0].coverageWarnings.join(' '), /diverge da proposição/i);
  assert.deepEqual(JSON.parse(result.sourceCheckpoint).pending.map(task => task.id), ['57rJm']);
  assert.ok(requests.every(url => !/\/documentos\/DyQZk\/download$/.test(url.pathname)));
});

test('ALESC rejeita resposta desviada para host que não é o portal oficial', async () => {
  const listing = `<div class="card card-alesc"><div class="card-body"><h4 class="card-title"><a href="/proposicoes/57rJm">PL./0738/2026</a></h4><p>Ementa da matéria.</p><div class="row"><div>Entrada</div><div>24/11/2026</div></div></div></div><div>Exibindo 1 - 1 de 1</div>`;
  const history = new Response('<html><head><meta name="title" content="Tramitações / PL./0738/2026"></head><body><li class="timeline-item"><p class="mb-1 fw-bold">Movimento</p><p class="text-muted"><small>24/11/2026</small></p></li></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
  Object.defineProperty(history, 'url', { value: 'https://external.example/proposicoes/57rJm/tramitacoes' });
  const fetcher = async url => {
    const parsed = new URL(url);
    if (parsed.pathname === '/proposicoes/processo-legislativo') return new Response(listing, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (parsed.pathname === '/proposicoes/57rJm/tramitacoes') return history;
    if (parsed.pathname === '/proposicoes/57rJm/documentos') return new Response('<html><head><meta name="title" content="Documentos / PL./0738/2026"></head><body></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    throw new Error(`Rota inesperada ${parsed.href}`);
  };
  const result = await collectScSource({ now: '2026-11-25T16:00:00-03:00' }, fetcher);
  assert.deepEqual(result.events.map(event => event.kind), ['proposal']);
  assert.match(result.events[0].coverageWarnings.join(' '), /host oficial/i);
});
