const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const UNCONFIRMED_ISSUER_WARNING = 'Órgão ainda não confirmado; este ato não comprova vínculo com o Executivo.';
const modulePath = process.env.MANDATO_EXEC_DF_TEST_MODULE || '../lib/legislative-monitor-executive-df';
const { collectExecutiveDfSource } = require(modulePath);

test('SINJ separa título datado do corpo concatenado na mesma linha e não herda órgão com preposição DA', async () => {
  const source = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026 O SECRETÁRIO resolve: programa de Saúde Mental.\nSECRETARIA DE ESTADO DA AGRICULTURA\nPORTARIA Nº 2, DE 24 DE NOVEMBRO DE 2026 A SECRETÁRIA resolve: orçamento agrícola.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init) => new URL(input).pathname.endsWith('.ashx') ? json(table([row()], 0, 1, new URLSearchParams(init.body).get('sEcho'))) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].title, 'PORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026');
  assert.match(result.events[0].body, /Saúde Mental/);
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DA AGRICULTURA');
});

test('SINJ emissor explícito na abertura do ato recupera identificação após cabeçalho desconhecido', async () => {
  const source = html('\fPÁGINA 43\nPODER EXECUTIVO\nCONSELHO NÃO CATALOGADO\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026 O SECRETÁRIO-EXECUTIVO, DA SECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA DO DISTRITO FEDERAL, no uso das atribuições, resolve: programa de Saúde Mental.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init) => new URL(input).pathname.endsWith('.ashx') ? json(table([row()], 0, 1, new URLSearchParams(init.body).get('sEcho'))) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].issuerConfirmation, undefined);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DE JUSTIÇA E CIDADANIA DO DISTRITO FEDERAL');
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length, 'o restante da edição continua parcial');
});

const now = '2026-11-26T16:00:00-03:00';
const FILE_A = 'a4969467-f6a0-3198-a01e-d0ee71c3b023';
const FILE_B = 'b4969467-f6a0-3198-a01e-d0ee71c3b024';
const html = (body) => `<html><body><div id="div_texto">${body}</div></body></html>`;
const row = (file = FILE_A, id = 40962, date = '26/11/2026', edition = 'Normal', number = 217) => ({
  _source: {
    ch_diario: `diario-${number}`,
    nm_tipo_fonte: 'DODF',
    nm_tipo_edicao: edition,
    nr_diario: number,
    secao_diario: '1, 2 e 3',
    dt_assinatura: date,
    arquivos: [{ arquivo_diario: { id_file: file, filename: `DODF ${number} ${date} INTEGRA.pdf` }, ds_arquivo: '' }],
    _metadata: { id_doc: id },
  },
});
const json = (value) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json; charset=utf-8' } });
const table = (rows, offset = 0, total = rows.length, echo = 1) => ({
  aaData: rows,
  sEcho: echo,
  offset,
  iTotalRecords: total,
  iTotalDisplayRecords: total,
  aggregations: {},
});
const issueText = () => html([
  '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\nA SECRETÁRIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL resolve: Institui diretrizes de Saúde Mental.\nPORTARIA Nº 1.120, DE 23 DE NOVEMBRO DE 2026\nInstitui diretrizes complementares de Saúde Mental.\n',
  '\fPÁGINA 44\nPODER LEGISLATIVO\nCÂMARA LEGISLATIVA DO DISTRITO FEDERAL\nDECRETO LEGISLATIVO Nº 1, DE 2026\nSaúde Mental no Legislativo.\n',
].join(''));
const pdf = lines => {
  const stream = lines.map(([y, value]) => `BT /F1 12 Tf 72 ${y} Td (${value.replace(/[\\()]/g, '\\$&')}) Tj ET\n`).join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let text = '%PDF-1.4\n'; const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(text)); text += `${index + 1} 0 obj ${object} endobj\n`; }
  const at = Buffer.byteLength(text);
  text += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  return Buffer.from(text);
};
const pdfPages = pages => {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const firstPageObject = 3;
  const fontObject = firstPageObject + pages.length * 2;
  objects.push(`<< /Type /Pages /Kids [${pages.map((_, index) => `${firstPageObject + index * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  for (const [index, lines] of pages.entries()) {
    const pageObject = firstPageObject + index * 2;
    const contentObject = pageObject + 1;
    const stream = lines.map(([y, value]) => `BT /F1 12 Tf 72 ${y} Td (${value.replace(/[\\()]/g, '\\$&')}) Tj ET\n`).join('');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${contentObject} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let text = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(text)); text += `${index + 1} 0 obj ${object} endobj\n`; }
  const at = Buffer.byteLength(text);
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  return Buffer.from(text);
};
const pdfTextLines = (value, charsPerLine = 50, startY = 650, lineHeight = 6) => Array.from({ length: Math.ceil(value.length / charsPerLine) }, (_, index) => [startY - index * lineHeight, value.slice(index * charsPerLine, (index + 1) * charsPerLine)]);
const positionedPdf = items => {
  const stream = items.map(([x, y, value]) => `BT /F1 8 Tf ${x} ${y} Td (${value.replace(/[\\()]/g, '\\$&')}) Tj ET\n`).join('');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
  ];
  let text = '%PDF-1.4\n'; const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(text)); text += `${index + 1} 0 obj ${object} endobj\n`; }
  const at = Buffer.byteLength(text);
  text += `xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map(value => `${String(value).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`;
  return Buffer.from(text);
};
const baseState = () => ({ baselineAt: '2026-11-26T00:00:00-03:00' });

test('preâmbulo não conserva órgão anterior e publica com emissor não confirmado', async () => {
  const body = html(['PODER EXECUTIVO', 'SECRETARIA DE ESTADO DE ECONOMIA', 'SECRETARIA EXECUTIVA NÃO CATALOGADA', '\fPÁGINA 43', 'PORTARIA Nº 99, DE 26 DE NOVEMBRO DE 2026', 'Conteúdo sem emissor verificável.'].join('\n'));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, undefined);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length);
});

test('referência mista a Portaria no corpo não interrompe ato nem troca de poder por menção institucional', async () => {
  const body = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nInstitui programa.\nPortaria anterior será considerada no programa de saúde mental.\nMinistério Público do Distrito Federal e Territórios será comunicado.\nPrevê orçamento para execução.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].body, /saúde mental/);
  assert.match(result.events[0].body, /orçamento/);
});

test('título numerado e datado em caixa mista é separável, sem usar referências do corpo como títulos', async () => {
  const body = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPortaria nº 1, de 26 de novembro de 2026\nInstitui programa de saúde mental.\nPortaria anterior será considerada.\nPortaria nº 2, de 26 de novembro de 2026\nDispõe sobre orçamento.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 2);
  assert.match(result.events[0].body, /Portaria anterior/);
  assert.doesNotMatch(result.events[0].body, /orçamento/);
});

test('preâmbulo fornece somente contexto institucional, sem inventar página ou emitir atos anteriores ao marcador', async () => {
  const body = html('PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 9, DE 26 DE NOVEMBRO DE 2026\nTexto sem página.\n\fPÁGINA 2\nPORTARIA Nº 10, DE 26 DE NOVEMBRO DE 2026\nInstitui programa de saúde mental.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 1);
  assert.match(result.events[0].title, /10,/);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 2);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length, 'preâmbulo sem página impede completude');
});

test('cabeçalhos formais comprovados de FHB e UnDF não herdam emissor anterior nem admitem fundação desconhecida', async () => {
  const body = html('\fPÁGINA 2\nPODER EXECUTIVO\nFUNDAÇÃO HEMOCENTRO DE BRASÍLIA\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nDispõe sobre SUS.\nUNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nDispõe sobre orçamento.\nFUNDAÇÃO NÃO CATALOGADA\nPORTARIA Nº 3, DE 26 DE NOVEMBRO DE 2026\nTrecho sem emissor confirmado.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (url) => new URL(url).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(body, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 3);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'FUNDAÇÃO HEMOCENTRO DE BRASÍLIA');
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, 'UNIVERSIDADE DO DISTRITO FEDERAL PROFESSOR JORGE AMAURY MAIA NUNES');
  assert.equal(result.events[2].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[2].rawPayload.derivedIdentity.organ, undefined);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length);
});

test('consulta oficial sem palavra-chave, usa paginação DataTables e emite apenas ato executivo segmentado', async () => {
  const requests = [];
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input, init = {}) => {
    const url = new URL(input);
    requests.push({ url, init });
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      assert.equal(url.origin, 'https://www.sinj.df.gov.br');
      assert.equal(url.search, '', 'filtros oficiais seguem no POST, conforme a interface');
      assert.equal(form.get('ch_tipo_fonte'), '1');
      assert.equal(form.get('tipo_pesquisa'), 'diario');
      assert.equal(form.get('nm_tipo_fonte'), 'DODF');
      assert.equal(form.get('op_dt_assinatura'), 'igual');
      assert.equal(form.get('dt_assinatura'), '26/11/2026');
      assert.equal(form.get('bbusca'), 'sinj_diario');
      assert.equal(form.get('iDisplayStart'), '0');
      assert.equal(form.get('iDisplayLength'), '100');
      assert.equal(form.has('filetext'), false, 'o catálogo não pode excluir atos sem termo');
      assert.match(init.headers['Content-Type'], /application\/x-www-form-urlencoded/i);
      return json(table([row()]));
    }
    assert.equal(url.pathname, '/sinj/TextoArquivoDiario.aspx');
    assert.equal(url.searchParams.get('id_file'), FILE_A);
    return new Response(issueText(), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }, { maxListPages: 2, maxItems: 10 });

  assert.equal(result.status, 'partial', result.error || result.warning || 'o parse textual da edição não prova cobertura total de todos os atos');
  assert.equal(result.events.length, 2, 'a edição inteira e a seção legislativa não são atos executivos');
  const event = result.events[0];
  assert.equal(event.kind, 'publication');
  assert.equal(event.occurredOn, '2026-11-26');
  assert.equal(event.occurredAt, undefined, 'data de assinatura não fornece hora de publicação');
  assert.match(event.title, /PORTARIA Nº 1\.119/);
  assert.match(event.body, /Saúde Mental/);
  assert.doesNotMatch(event.body, /DECRETO LEGISLATIVO/);
  assert.equal(event.rawPayload.official.editionDocumentId, '40962');
  assert.equal(event.rawPayload.official.fileId, FILE_A);
  assert.equal(event.rawPayload.derivedIdentity.method, 'edition-page-anchor-ordinal-sha256');
  assert.equal(event.rawPayload.derivedIdentity.page, 43);
  assert.equal(event.rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL');
  assert.equal(event.rawPayload.derivedIdentity.ordinal, 1);
  assert.match(event.rawPayload.derivedIdentity.hash, /^[a-f0-9]{64}$/);
  assert.match(event.sourceEventId, /^derived:df:/);
  assert.equal(event.subjectId, event.sourceEventId);
  assert.match(event.evidence.sourceUrl, /TextoArquivoDiario\.aspx\?id_file=/);
  assert.match(event.evidence.contentSha256, /^[a-f0-9]{64}$/);
  assert.equal(event.evidence.contentType, 'text/html; charset=utf-8');
  assert.ok(Buffer.from(event.evidence.rawContentBase64, 'base64').toString('utf8').includes('PORTARIA Nº 1.119'), 'original issue HTML is stored once on the first act');
  assert.equal(result.events[1].evidence.contentType, 'text/plain; charset=utf-8', 'subsequent acts retain only their exact segment');
  assert.equal(result.events[1].rawPayload.issueSource.htmlSha256, event.rawPayload.issueSource.htmlSha256);
  assert.equal(requests.length, 2);
});

test('retoma offset do catálogo e mantém cada edição pendente com limite de lote', async () => {
  let state = baseState();
  const startOffsets = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await collectExecutiveDfSource({ state, now }, async (input, init = {}) => {
      const url = new URL(input);
      if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
        const form = new URLSearchParams(init.body);
        const offset = Number(form.get('iDisplayStart'));
        startOffsets.push(offset);
        return json(table(offset === 0 ? [row(FILE_A, 40962, '26/11/2026', 'Normal', 217)] : [row(FILE_B, 40968, '26/11/2026', 'Extra', 131)], offset, 2, 1));
      }
      const file = new URL(input).searchParams.get('id_file');
      return new Response(file === FILE_A ? issueText() : issueText(131), { headers: { 'content-type': 'text/html' } });
    }, { pageSize: 1, maxListPages: 1, maxItems: 1 });
    state = { ...state, sourceCheckpoint: result.sourceCheckpoint };
  }
  assert.deepEqual(startOffsets, [0, 1]);
  const checkpoint = JSON.parse(state.sourceCheckpoint);
  assert.equal(checkpoint.source, 'executivo-df');
  assert.equal(checkpoint.scanDay, '2026-11-27');
  assert.ok(checkpoint.pending.some(task => task.id === FILE_B));
});

test('consulta com janela fixa preserva o catálogo drenado ao retomar edições pendentes', async () => {
  let state = baseState();
  const rows = {
    '23/11/2026': row(FILE_A, 40962, '23/11/2026', 'Normal', 216),
    '24/11/2026': row(FILE_B, 40968, '24/11/2026', 'Normal', 217),
  };
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      const date = form.get('dt_assinatura');
      const found = rows[date];
      return json(table(found ? [found] : [], Number(form.get('iDisplayStart')), found ? 1 : 0, Number(form.get('sEcho'))));
    }
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'));
    throw new Error('PDF não disponível no caso sintético.');
  };
  const input = { state, now, queryFromDay: '2026-11-23', queryThroughDay: '2026-11-26' };

  const first = await collectExecutiveDfSource(input, fetcher, { maxListPages: 20, maxItems: 1 });
  state = { ...state, sourceCheckpoint: first.sourceCheckpoint };
  const firstCheckpoint = JSON.parse(state.sourceCheckpoint);
  assert.equal(firstCheckpoint.listingComplete, true);
  assert.equal(firstCheckpoint.seen.length, 2);
  assert.equal(firstCheckpoint.pending.length, 2);

  const second = await collectExecutiveDfSource({ ...input, state }, fetcher, { maxListPages: 20, maxItems: 1 });
  assert.ok(second.sourceCheckpoint, second.error || second.warning || 'a retomada não devolveu checkpoint');
  const secondCheckpoint = JSON.parse(second.sourceCheckpoint);
  assert.equal(secondCheckpoint.from, '2026-11-23');
  assert.equal(secondCheckpoint.through, '2026-11-26');
  assert.equal(secondCheckpoint.listingComplete, true);
  assert.equal(secondCheckpoint.seen.length, 2, 'retomar documentos não pode reiniciar a janela já enumerada');
  assert.equal(secondCheckpoint.pending.length, 2, 'as duas edições continuam retidas para retomada');
});

test('publica trecho sem Poder confirmado no grupo incerto e encerra a fila quando só falta classificar órgão', async () => {
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html('\fPÁGINA 1\nATO Nº 3, DE 26 DE NOVEMBRO DE 2026\nTexto sem poder ou emissor identificável.\n'), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
  assert.ok(result.events[0].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  assert.match(result.warning, /Órgão ainda não confirmado/);
  assert.equal(result.sourceCheckpoint, '', 'catálogo concluído sem trabalho de conteúdo pendente não deve repetir a edição incerta');
});

test('SINJ encerra a edição sem retry quando todo o conteúdo identificado pertence explicitamente a outro Poder', async () => {
  const source = html('\fPÁGINA 1\nPODER JUDICIÁRIO\nTRIBUNAL DE JUSTIÇA DO DISTRITO FEDERAL\nDECISÃO Nº 1, DE 26 DE NOVEMBRO DE 2026\nTexto judicial fora do recorte executivo.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts?.length || 0, 0, 'seção exclusivamente externa ao recorte não é reenviada como trecho executivo');
  assert.match(result.warning || '', /excluídos_outro_poder=1/);
  assert.equal(result.sourceCheckpoint, '', 'exclusão explícita fora do recorte não é trabalho de coleta pendente');
});

test('SINJ mostra como trecho o conteúdo executivo sem data apesar de excluir ato de outro Poder', async () => {
  const source = html('\fPÁGINA 1\nPODER JUDICIÁRIO\nTRIBUNAL DE JUSTIÇA DO DISTRITO FEDERAL\nDECISÃO Nº 1, DE 26 DE NOVEMBRO DE 2026\nTexto judicial fora do recorte executivo.\nPODER EXECUTIVO\nPORTARIA Nº 2 SEM DATA OFICIAL\nTexto executivo sem fronteira comprovada.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts?.length || 0, 1, result.warning || result.error);
  assert.ok(result.documentExcerpts[0].warnings.some(warning => /data do ato não confirmada/i.test(warning)));
  assert.equal(result.sourceCheckpoint, '', 'o conteúdo executivo está representado sem ser promovido a ato');
});

test('HTML sem marcador de página válido não cria identidade presumida e segue pendente', async () => {
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html('PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 2026\nTexto.\n'), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.status, 'partial');
  assert.equal(result.events.length, 0);
  assert.match(result.warning, /página|segmentação/i);
  assert.match(result.sourceCheckpoint, new RegExp(FILE_A));
});

test('SINJ recupera o marcador impresso no rodapé do PDF oficial e preserva esse arquivo como evidência', async () => {
  const issue = row(FILE_B, 40968, '24/11/2026', 'Extra', 131)._source;
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-24', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending: [{ id: FILE_B, seed: { docId: '40968', fileId: FILE_B, issueNumber: '131', issueDate: '2026-11-24', edition: 'Extra', row: issue }, progress: {} }],
    scanDay: '2026-11-26', dayIds: [], dayHashes: [], daily: { day: '2026-11-26', page: 0, total: 0, firstPageIds: [], ids: [], hashes: [], complete: true },
  });
  const binary = pdf([
    [720, 'PODER EXECUTIVO'],
    [700, 'DECRETO 1, DE 24 DE NOVEMBRO DE 2026'],
    [680, 'A GOVERNADORA DO DISTRITO FEDERAL, no uso das atribuicoes legais, decreta:'],
    [660, 'Artigo 1. Programa SUS.'],
    [20, 'PAGINA 23'],
  ]);
  const requests = [];
  const result = await collectExecutiveDfSource({ state: { ...baseState(), sourceCheckpoint }, now }, async (input, init = {}) => {
    const url = new URL(input); requests.push(url);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      return json(table([], Number(form.get('iDisplayStart')), 0, Number(form.get('sEcho'))));
    }
    if (url.pathname === '/sinj/TextoArquivoDiario.aspx') return new Response(html('PODER EXECUTIVO\nPORTARIA 1, DE 24 DE NOVEMBRO DE 2026\nTexto sem marcador no HTML.'), { headers: { 'content-type': 'text/html' } });
    assert.equal(url.pathname, '/sinj/BaixarArquivoDiario.aspx');
    assert.equal(url.searchParams.get('id_file'), FILE_B);
    return new Response(binary, { headers: { 'content-type': 'application/pdf' } });
  }, { maxItems: 1, maxListPages: 1 });

  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 23, 'usa o marcador impresso, não o índice físico 1');
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'GOVERNADORA DO DISTRITO FEDERAL');
  assert.match(result.events[0].body, /SUS/);
  assert.equal(result.events[0].evidence.contentType, 'application/pdf');
  assert.equal(Buffer.from(result.events[0].evidence.rawContentBase64, 'base64').equals(binary), true);
  assert.equal(result.events[0].rawPayload.issueSource.pdfSource.contentSha256, createHash('sha256').update(binary).digest('hex'));
  assert.equal(result.sourceCheckpoint, '', 'a edição foi resolvida e o catálogo do recorte ficou completo');
  assert.ok(requests.some(url => url.pathname === '/sinj/BaixarArquivoDiario.aspx'));
});

test('edição com mais de um arquivo fica explicitamente pendente em vez de desaparecer do total', async () => {
  const ambiguous = row();
  ambiguous._source.arquivos.push({ arquivo_diario: { id_file: FILE_B, filename: 'arquivo alternativo.pdf' }, ds_arquivo: '' });
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([ambiguous]));
    throw new Error('identidade de arquivo ambígua não pode ser baixada');
  });
  assert.equal(result.status, 'partial');
  assert.match(result.warning, /arquivo ou identidade ambígua/i);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === 'pending:40962'));
});

test('edição Extra no dia da linha de base permanece pendente mesmo depois da mudança do dia', async () => {
  const state = baseState();
  let issueTextReads = 0;
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      const rows = form.get('dt_assinatura') === '26/11/2026' ? [row(FILE_B, 40968, '26/11/2026', 'Extra', 131)] : [];
      return json(table(rows, 0, rows.length, Number(form.get('sEcho'))));
    }
    issueTextReads++;
    throw new Error('edição Extra do dia da linha de base não deve ser lida sem horário oficial');
  };
  const first = await collectExecutiveDfSource({ state, now }, fetcher);
  assert.equal(first.events.length, 0);
  assert.match(first.warning, /Extra.*retida|sem hora oficial/i);
  assert.ok(JSON.parse(first.sourceCheckpoint).pending.some(task => task.id === FILE_B));

  const nextDay = await collectExecutiveDfSource({
    state: { ...state, sourceCheckpoint: first.sourceCheckpoint },
    now: '2026-11-27T12:00:00-03:00',
  }, fetcher);
  assert.equal(issueTextReads, 0);
  assert.equal(nextDay.events.length, 0);
  assert.ok(JSON.parse(nextDay.sourceCheckpoint).pending.some(task => task.id === FILE_B));
});

test('SINJ lê edição Extra de hoje quando sua data é posterior à linha de base, sem inventar hora', async () => {
  const state = { baselineAt: '2026-11-25T00:00:00-03:00' };
  const text = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nA SECRETÁRIA resolve: Programa SUS para Saúde Mental.\n');
  let issueTextReads = 0;
  const result = await collectExecutiveDfSource({ state, now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row(FILE_B, 40968, '26/11/2026', 'Extra', 131)]));
    issueTextReads++;
    return new Response(text, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(issueTextReads, 1);
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].occurredOn, '2026-11-26');
  assert.equal(result.events[0].occurredAt, undefined);
});

test('correção no conteúdo preserva identidade derivada e não cria publicação duplicada', async () => {
  const collect = body => collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html(`\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\n${body}\n`), { headers: { 'content-type': 'text/html' } });
  });
  const first = await collect('Texto inicial Saúde Mental.');
  const corrected = await collect('Texto corrigido Saúde Mental.');
  assert.equal(first.events[0].sourceEventId, corrected.events[0].sourceEventId);
  assert.notEqual(first.events[0].rawPayload.derivedIdentity.textSha256, corrected.events[0].rawPayload.derivedIdentity.textSha256);
  assert.equal(corrected.events[0].evidence.contentType, 'text/html; charset=utf-8');
});

test('órgão desconhecido e poderes externos não herdam a secretaria anterior', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1.119, DE 23 DE NOVEMBRO DE 2026\nAto comprovado.\n',
    'INSTITUTO DE PESQUISA EXEMPLO DO DISTRITO FEDERAL\nPORTARIA Nº 7, DE 23 DE NOVEMBRO DE 2026\nAto de órgão não catalogado.\n',
    'DEFENSORIA PÚBLICA DO DISTRITO FEDERAL\nPORTARIA Nº 8, DE 23 DE NOVEMBRO DE 2026\nAto de outro poder.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(result.events.length, 2);
  assert.match(result.events[0].title, /1\.119/);
  assert.equal(result.events[1].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, undefined);
  assert.doesNotMatch(result.events[1].body, /Ato de outro poder/);
  assert.match(result.warning, /órgão não catalogado|órgão anterior/i);
  assert.ok(result.events[1].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A), 'a edição com atos não classificados permanece na retomada');
});

test('SINJ usa órgão nomeado na cláusula inicial de autoria e rejeita cargo sem emissor institucional', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nINSTITUIÇÃO NÃO CATALOGADA\nDECRETO Nº 1, DE 26 DE NOVEMBRO DE 2026\nO PRESIDENTE DO INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL, no uso das atribuições legais, resolve medida pública.\n',
    'INSTITUIÇÃO NÃO CATALOGADA\nDECRETO Nº 2, DE 26 DE NOVEMBRO DE 2026\nO PRESIDENTE, no uso das atribuições legais, resolve medida sem órgão declarado.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(sample, { headers: { 'content-type': 'text/html' } });
    throw new Error('PDF sintético indisponível.');
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2);
  assert.ok(result.events.every(event => event.issuerConfirmation === 'unconfirmed'));
  assert.ok(result.events.every(event => event.rawPayload.derivedIdentity.organ === undefined));
  assert.ok(result.events.every(event => event.coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING)));
  assert.match(result.warning, /Órgão ainda não confirmado/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ conserva emissor em página contígua e marca sem confirmação o ato após salto impresso', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nAto inicial.\n',
    '\fPÁGINA 44\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nContinuação estrutural da seção.\n',
    '\fPÁGINA 46\nPORTARIA Nº 3, DE 26 DE NOVEMBRO DE 2026\nPágina seguinte após lacuna.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 3);
  assert.deepEqual(result.events.map(event => event.rawPayload.derivedIdentity.page), [43, 44, 46]);
  assert.ok(result.events.slice(0, 2).every(event => event.rawPayload.derivedIdentity.organ === 'SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL'));
  assert.equal(result.events[2].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[2].rawPayload.derivedIdentity.organ, undefined);
  assert.match(result.warning, /Órgão ainda não confirmado/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ preserva Poder pela continuidade física, mas não herda órgão pela página sem marcador', async () => {
  const sourcePdf = pdfPages([
    [[720, 'PAGINA 43'], [690, 'PODER EXECUTIVO'], [660, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
      [630, 'DECRETO Nº 1, DE 26 DE NOVEMBRO DE 2026'], [600, 'Ato inicial.']],
    [[720, 'DECRETO Nº 2, DE 26 DE NOVEMBRO DE 2026'], [690, 'O PRESIDENTE DO INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL, no uso das atribuições legais, resolve medida pública.']],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 43);
  assert.equal(result.events[1].rawPayload.derivedIdentity.page, undefined);
  assert.equal(result.events[1].rawPayload.derivedIdentity.physicalPage, 2);
  assert.equal(result.events[1].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, undefined);
  assert.match(result.warning, /marcador impresso ausente/);
  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, '', 'localizador físico e texto segmentado bastam; órgão incerto permanece como classificação separada');
});

test('SINJ invalida emissor quando a publicação inicia outra seção', async () => {
  const sample = html([
    '\fPÁGINA 43\nSEÇÃO I\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nAto da primeira seção.\n',
    '\fPÁGINA 44\nSEÇÃO II\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nAto sem cabeçalho repetido na nova seção.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 43);
  assert.equal(result.events[1].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, undefined);
  assert.ok(result.events[1].coverageWarnings.includes(UNCONFIRMED_ISSUER_WARNING));
  assert.match(result.warning, /Órgão ainda não confirmado/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ recupera Poder após lacuna somente com cabeçalho oficial executivo explícito', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nAto inicial.\n',
    '\fPÁGINA 45\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nAto com raiz institucional explícita após a lacuna.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2);
  assert.deepEqual(result.events.map(event => event.rawPayload.derivedIdentity.page), [43, 45]);
  assert.equal(result.events[1].rawPayload.derivedIdentity.organ, 'SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL');
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ não recupera Poder após lacuna por citação ou cargo genérico', async () => {
  const sample = html([
    '\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nAto inicial.\n',
    '\fPÁGINA 45\nA SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL foi mencionada no texto.\nPORTARIA Nº 2, DE 26 DE NOVEMBRO DE 2026\nO PRESIDENTE, no uso das atribuições, resolve ato sem instituição identificada.\n',
    '\fPÁGINA 46\nINSTITUTO DE PESQUISA NÃO CATALOGADO DO DISTRITO FEDERAL\nPORTARIA Nº 3, DE 26 DE NOVEMBRO DE 2026\nAto sob raiz desconhecida após a lacuna.\n',
  ].join(''));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(sample, { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 3);
  assert.ok(result.events.slice(1).every(event => event.issuerConfirmation === 'unconfirmed'));
  assert.ok(result.events.slice(1).every(event => event.rawPayload.derivedIdentity.organ === undefined));
  assert.match(result.warning, /Órgão ainda não confirmado/);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ mantém ID derivado ao confirmar posteriormente o órgão da mesma âncora oficial', async () => {
  const collect = async content => collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html(content), { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });
  const title = 'PORTARIA Nº 12, DE 26 DE NOVEMBRO DE 2026';
  const uncertain = await collect(`\fPÁGINA 43\nPODER EXECUTIVO\nINSTITUTO NÃO CATALOGADO\n${title}\nAto público sobre orçamento.\n`);
  const confirmed = await collect(`\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\n${title}\nAto público sobre orçamento.\n`);

  assert.equal(uncertain.events.length, 1);
  assert.equal(uncertain.events[0].issuerConfirmation, 'unconfirmed');
  assert.equal(confirmed.events.length, 1);
  assert.equal(confirmed.events[0].issuerConfirmation, undefined);
  assert.equal(uncertain.events[0].sourceEventId, confirmed.events[0].sourceEventId);
});

test('SINJ consulta e enfileira o dia corrente enquanto a enumeração histórica ainda está atrasada', async () => {
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-22', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending: [], scanDay: '2026-11-25', dayIds: [], dayHashes: [],
  });
  const queried = [];
  const result = await collectExecutiveDfSource({ state: { baselineAt: '2026-11-22T00:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      const day = form.get('dt_assinatura');
      queried.push(day);
      return json(day === '27/11/2026'
        ? table([row(FILE_A, 9001, day, 'Normal', 218)], 0, 1, Number(form.get('sEcho')))
        : table([], 0, 0, Number(form.get('sEcho'))));
    }
    return new Response(html('\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DA SAÚDE\nPORTARIA Nº 1, DE 27 DE NOVEMBRO DE 2026 A SECRETÁRIA resolve: Saúde Mental.\n'), { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(queried.includes('27/11/2026'));
  assert.ok(result.events.some(event => event.occurredOn === '2026-11-27'));
  assert.equal(result.status, 'partial');
});

test('SINJ não duplica a consulta do dia quando o cursor histórico já alcançou hoje', async () => {
  let listings = 0;
  await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    if (new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      listings++;
      return json(table([row()]));
    }
    return new Response(issueText(), { headers: { 'content-type': 'text/html' } });
  });
  assert.equal(listings, 1);
});

test('SINJ processa uma edição de hoje antes da fila de edições históricas', async () => {
  const oldRow = row(FILE_B, 40968, '26/11/2026', 'Normal', 131);
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-26', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending: [{ id: FILE_B, seed: { docId: '40968', fileId: FILE_B, issueNumber: '131', issueDate: '2026-11-26', edition: 'Normal', row: oldRow._source }, progress: {} }],
    scanDay: '2026-11-26', dayIds: [], dayHashes: [],
  });
  const result = await collectExecutiveDfSource({ state: { baselineAt: '2026-11-26T00:00:00-03:00', sourceCheckpoint }, now: '2026-11-27T12:00:00-03:00' }, async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const day = new URLSearchParams(init.body).get('dt_assinatura');
      return json(day === '27/11/2026' ? table([row(FILE_A, 9001, day, 'Normal', 218)]) : table([]));
    }
    return new Response(issueText(), { headers: { 'content-type': 'text/html' } });
  }, { maxListPages: 1, maxItems: 1 });
  assert.ok(result.events.some(event => event.rawPayload.official.fileId === FILE_A));
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_B));
});

test('SINJ aplica cooldown e rotação às edições parciais sem repetir a primeira leva nem deixar a sexta sem leitura', async () => {
  const files = Array.from({ length: 6 }, (_, index) => `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
  const pending = files.map((file, index) => {
    const issue = row(file, 50000 + index, '26/11/2026', 'Normal', 300 + index)._source;
    return { id: file, seed: { docId: String(50000 + index), fileId: file, issueNumber: String(300 + index), issueDate: '2026-11-26', edition: 'Normal', row: issue }, progress: {} };
  });
  const sourceCheckpoint = JSON.stringify({
    version: 1, source: 'executivo-df', from: '2026-11-26', through: '2026-11-26', page: 0,
    seen: [], listingComplete: false, pending, scanDay: '2026-11-26', dayIds: [], dayHashes: [],
    daily: { day: '2026-11-26', page: 0, total: 0, firstPageIds: [], ids: [], hashes: [], complete: true },
  });
  const fetched = [];
  const fetcher = async (input, init = {}) => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) {
      const form = new URLSearchParams(init.body);
      return json(table([], Number(form.get('iDisplayStart')), 0, Number(form.get('sEcho'))));
    }
    const file = url.searchParams.get('id_file');
    fetched.push(file);
    return new Response(html(`PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\n\fPÁGINA 1\nPORTARIA Nº 1, DE 26 DE NOVEMBRO DE 2026\nAto com saúde mental.\n`), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  let state = { ...baseState(), sourceCheckpoint };
  const first = await collectExecutiveDfSource({ state, now }, fetcher, { maxItems: 5, maxListPages: 1 });
  state = { ...state, sourceCheckpoint: first.sourceCheckpoint };
  assert.deepEqual(fetched, files.slice(0, 5));
  assert.equal(JSON.parse(first.sourceCheckpoint).pending.length, 6, 'as cinco edições parciais continuam preservadas junto da sexta');

  const second = await collectExecutiveDfSource({ state, now }, fetcher, { maxItems: 5, maxListPages: 1 });
  state = { ...state, sourceCheckpoint: second.sourceCheckpoint };
  assert.deepEqual(fetched, files, 'na mesma hora, somente a sexta edição ainda sem tentativa deve ser lida');
  assert.equal(JSON.parse(second.sourceCheckpoint).pending.length, 6);

  await collectExecutiveDfSource({ state, now }, fetcher, { maxItems: 5, maxListPages: 1 });
  assert.equal(fetched.length, 6, 'falhas parciais aguardam o próximo ciclo horário');

  await collectExecutiveDfSource({ state, now: '2026-11-26T17:00:00-03:00' }, fetcher, { maxItems: 5, maxListPages: 1 });
  assert.deepEqual(fetched.slice(6), files.slice(0, 5), 'a primeira leva fica elegível novamente após o cooldown');
});

test('SINJ reconhece somente cabeçalhos executivos confirmados, normaliza aliases e não herda órgão após cabeçalho desconhecido ou outro Poder', async () => {
  const confirmed = [
    ['AGÊNCIA REGULADORA DE ÁGUAS, ENERGIA E SANEAMENTO BÁSICO', 'AGÊNCIA REGULADORA DE ÁGUAS, ENERGIA E SANEAMENTO BÁSICO DO DISTRITO FEDERAL'],
    ['CONSELHO DOS DIREITOS DA CRIANÇA E DO ADOLESCENTE', 'CONSELHO DOS DIREITOS DA CRIANÇA E DO ADOLESCENTE DO DISTRITO FEDERAL'],
    ['CONSELHO DO MEIO AMBIENTE DO DISTRITO FEDERAL', 'CONSELHO DO MEIO AMBIENTE DO DISTRITO FEDERAL'],
    ['INSTITUTO DE PREVIDÊNCIA DOS SERVIDORES', 'INSTITUTO DE PREVIDÊNCIA DOS SERVIDORES DO DISTRITO FEDERAL'],
    ['SECRETARIA EXTRAORDINÁRIA DE PROTEÇÃO ANIMAL', 'SECRETARIA EXTRAORDINÁRIA DE PROTEÇÃO ANIMAL DO DISTRITO FEDERAL'],
    ['DEPARTAMENTO DE LOGÍSTICA E FINANÇAS', 'POLÍCIA MILITAR DO DISTRITO FEDERAL / DEPARTAMENTO DE LOGÍSTICA E FINANÇAS', 'POLÍCIA MILITAR DO DISTRITO FEDERAL'],
    ['SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA', 'SECRETARIA DE ESTADO DE ECONOMIA DO DISTRITO FEDERAL / SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA', 'SECRETARIA DE ESTADO DE ECONOMIA'],
    ['SECRETARIA EXECUTIVA DAS CIDADES', 'SECRETARIA DE ESTADO DE GOVERNO DO DISTRITO FEDERAL / SECRETARIA EXECUTIVA DAS CIDADES', 'SECRETARIA DE ESTADO DE GOVERNO'],
  ];
  const lines = ['\fPÁGINA 43', 'PODER EXECUTIVO'];
  for (const [index, [heading, , parent]] of confirmed.entries()) {
    if (parent) lines.push(parent);
    lines.push(heading, `PORTARIA Nº ${index + 1}, DE 23 DE NOVEMBRO DE 2026`, 'Ato institucional com limites explícitos.');
  }
  lines.push(
    'PODER EXECUTIVO', 'SECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL',
    'SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA', 'PORTARIA Nº 88, DE 23 DE NOVEMBRO DE 2026', 'Unidade sob superior distinto.',
    'PODER EXECUTIVO', 'SECRETARIA EXECUTIVA DE ADMINISTRAÇÃO E LOGÍSTICA',
    'PORTARIA Nº 89, DE 23 DE NOVEMBRO DE 2026', 'Unidade sem superior explícito.',
    'PODER EXECUTIVO', 'SECRETARIA DE ESTADO DE GOVERNO DO DISTRITO FEDERAL',
    'DEPARTAMENTO DE LOGÍSTICA E FINANÇAS', 'PORTARIA Nº 90, DE 23 DE NOVEMBRO DE 2026', 'Unidade sob superior distinto.',
    'PODER EXECUTIVO', 'DEPARTAMENTO DE TRÂNSITO', 'PORTARIA Nº 91, DE 23 DE NOVEMBRO DE 2026', 'Alias sem contexto superior.',
    'PODER JUDICIÁRIO', 'SECRETARIA EXECUTIVA DAS CIDADES',
    'PORTARIA Nº 92, DE 23 DE NOVEMBRO DE 2026', 'Ato publicado sob outro Poder.',
    'PODER EXECUTIVO', 'SECRETARIA EXECUTIVA DAS CIDADES', 'COMPANHIA NÃO CATALOGADA',
    'PORTARIA Nº 93, DE 23 DE NOVEMBRO DE 2026', 'Ato sem órgão confirmado.',
  );
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    if (new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    return new Response(html(lines.join('\n')), { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, confirmed.length + 5, result.warning);
  assert.deepEqual(result.events.slice(0, confirmed.length).map(event => event.rawPayload.derivedIdentity.organ), confirmed.map(([, canonical]) => canonical));
  assert.ok(result.events.slice(confirmed.length).every(event => event.issuerConfirmation === 'unconfirmed' && event.rawPayload.derivedIdentity.organ === undefined));
  assert.ok(result.events.every(event => !/Nº 92\b/.test(event.title)), 'ato explicitamente sob outro Poder continua excluído');
});

test('SINJ lê PDF oficial acima de 15 MB dentro do limite de 64 MB em RAM sem perder evidência nem página impressa', async () => {
  const largePdf = Buffer.concat([
    pdf([[720, 'PAGINA 43'], [690, 'PODER EXECUTIVO'], [660, 'DECRETO DE 23 DE NOVEMBRO DE 2026'], [630, 'A GOVERNADORA DO DISTRITO FEDERAL, no uso das atribuições, decreta.'], [600, 'Dispõe sobre orçamento público.']]),
    Buffer.alloc(16_500_000, 0x20),
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Texto sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(largePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 43);
  assert.equal(result.events[0].evidence.contentType, 'application/pdf');
  assert.equal(Buffer.from(result.events[0].evidence.rawContentBase64, 'base64').length, largePdf.length);
  assert.equal(result.sourceCheckpoint, '', 'a leitura desta edição não deve inventar uma pendência depois de concluir a listagem');
});

test('SINJ confirma no PDF o limite entre edital longo e ato seguinte antes de emitir o texto acima de 500 mil caracteres', async () => {
  const longBody = 'texto de edital '.repeat(33_125);
  const pageBodySize = 5_300;
  const bodyPages = Array.from({ length: 100 }, (_, index) => longBody.slice(index * pageBodySize, (index + 1) * pageBodySize));
  const sourcePages = bodyPages.map((body, index) => [
    `\fPÁGINA ${20 + index}\n`,
    ...(index === 0 ? ['PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nEDITAL Nº 1, DE 23 DE NOVEMBRO DE 2026\n'] : []),
    body,
  ].join(''));
  sourcePages.push('\fPÁGINA 120\nPORTARIA Nº 2, DE 23 DE NOVEMBRO DE 2026\nAto distinto sobre orçamento.\n');
  const source = html(sourcePages.join(''));
  const pdfSourcePages = bodyPages.map((body, index) => [
    [720, `PAGINA ${20 + index}`],
    ...(index === 0 ? [[710, 'PODER EXECUTIVO'], [700, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'], [690, 'EDITAL Nº 1, DE 23 DE NOVEMBRO DE 2026']] : []),
    ...pdfTextLines(body),
  ]);
  const sourcePdf = pdfPages(pdfSourcePages);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2, result.warning || result.error);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 20);
  assert.equal(result.events[0].rawPayload.derivedIdentity.pageEnd, 119);
  assert.ok(result.events[0].body.length > 500_000);
  assert.doesNotMatch(result.events[0].body, /PORTARIA Nº 2/);
  assert.equal(result.events[0].evidence.contentType, 'application/pdf');
  assert.equal(result.events[1].rawPayload.derivedIdentity.page, 120);
  assert.equal(result.events[1].rawPayload.derivedIdentity.pageEnd, 120);
  assert.match(result.events[1].title, /PORTARIA Nº 2/);
});

test('SINJ mantém pendente PDF acima do teto de bytes sem tentar parsear ou emitir conteúdo', async () => {
  let chunksProduced = 0;
  let cancelled = false;
  const chunk = new Uint8Array(1_000_000);
  const tooLargePdf = new ReadableStream({
    pull(controller) {
      chunksProduced++;
      controller.enqueue(chunk);
      if (chunksProduced >= 66) controller.close();
    },
    cancel() { cancelled = true; },
  });
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(tooLargePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 0);
  assert.match(result.warning || result.error, /limite|retid/i);
  assert.equal(JSON.parse(result.sourceCheckpoint).pending.length, 1);
  assert.ok(chunksProduced > 64, `a fonte deve transmitir até cruzar o teto de 64 MB; transmitidos ${chunksProduced} MB`);
  assert.equal(cancelled, true, 'a resposta precisa ser cancelada ao exceder o teto de streaming');
});

test('SINJ não promove um edital longo que o PDF mistura com outro Poder', async () => {
  const body = 'texto de edital '.repeat(33_125);
  const pageSize = 5_300;
  const chunks = Array.from({ length: 100 }, (_, index) => body.slice(index * pageSize, (index + 1) * pageSize));
  const source = html([
    ...chunks.map((chunk, index) => `\fPÁGINA ${20 + index}\n${index === 0 ? 'PODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nEDITAL Nº 1, DE 23 DE NOVEMBRO DE 2026\n' : ''}${chunk}`),
    '\fPÁGINA 120\nPORTARIA Nº 2, DE 23 DE NOVEMBRO DE 2026\nAto distinto sobre orçamento.\n',
  ].join(''));
  const sourcePdf = pdfPages(chunks.map((chunk, index) => [
    [720, `PAGINA ${20 + index}`],
    ...(index === 0 ? [[710, 'PODER EXECUTIVO'], [700, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'], [690, 'EDITAL Nº 1, DE 23 DE NOVEMBRO DE 2026']] : []),
    ...(index === 30 ? [[710, 'PODER JUDICIARIO'], [700, 'DECRETO LEGISLATIVO Nº 10, DE 23 DE NOVEMBRO DE 2026']] : []),
    ...pdfTextLines(chunk),
  ]));
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.equal(result.documentExcerpts?.length || 0, 0, 'fronteira que atravessa conteúdo explicitamente de outro Poder não vira trecho misturado');
  assert.match(result.events[0].title, /PORTARIA Nº 2/);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 120);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length, 'a mistura institucional do PDF mantém a edição parcial');
});

test('SINJ reordena colunas do PDF oficial antes de separar Executivo e outros Poderes', async () => {
  const sourcePdf = positionedPdf([
    [72, 760, 'PAGINA 43'],
    [72, 720, 'PODER EXECUTIVO'],
    [330, 720, 'PODER LEGISLATIVO'],
    [72, 690, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL'],
    [330, 690, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL'],
    [72, 660, 'DECRETO DE 26 DE NOVEMBRO DE 2026'],
    [330, 660, 'DECRETO LEGISLATIVO Nº 2, DE 26 DE NOVEMBRO DE 2026'],
    [72, 630, 'A GOVERNADORA DO DISTRITO FEDERAL decreta saude mental.'],
    [330, 630, 'Texto sobre orcamento.'],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.match(result.events[0].title, /DECRETO/);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 43);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL');
  assert.doesNotMatch(result.events[0].body, /DECRETO LEGISLATIVO|Texto sobre/);
});

test('SINJ não promove unidade visualmente isolada no PDF sem órgão superior explícito', async () => {
  const sourcePdf = positionedPdf([
    [72, 760, 'PAGINA 43'],
    [72, 720, 'PODER EXECUTIVO'],
    [72, 690, 'SECRETARIA EXECUTIVA NAO CATALOGADA'],
    [72, 660, 'DECRETO DE 26 DE NOVEMBRO DE 2026'],
    [72, 630, 'Texto sem superior organizacional demonstrado.'],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].issuerConfirmation, 'unconfirmed');
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, undefined);
  assert.equal(result.sourceCheckpoint, '', 'a apresentação separada resolve a classificação pendente sem promover a unidade a órgão confirmado');
});

test('SINJ ignora página física realmente vazia sem marcador quando as páginas impressas seguintes são verificáveis', async () => {
  const sourcePdf = pdfPages([
    [],
    [[720, 'PAGINA 43'], [690, 'PODER EXECUTIVO'], [660, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
      [630, 'DECRETO DE 26 DE NOVEMBRO DE 2026'], [600, 'A GOVERNADORA DO DISTRITO FEDERAL decreta medida de saude mental.']],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.equal(result.events[0].rawPayload.derivedIdentity.page, 43);
  assert.equal(result.sourceCheckpoint, '');
});

test('SINJ representa como trecho o texto verificável em página física sem marcador impresso', async () => {
  const sourcePdf = pdfPages([
    [[720, 'Texto oficial sem pagina impressa.']],
    [[720, 'PAGINA 43'], [690, 'PODER EXECUTIVO'], [660, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
      [630, 'DECRETO DE 26 DE NOVEMBRO DE 2026'], [600, 'A GOVERNADORA DO DISTRITO FEDERAL decreta medida de saude mental.']],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 1);
  assert.ok(result.documentExcerpts.some(excerpt => excerpt.pages.includes(1) && excerpt.pageKind === 'physical'));
  assert.match(result.warning || result.error, /página física.*marcador/i);
  assert.equal(result.sourceCheckpoint, '', 'o trecho físico verificado está exibido sem inventar numeração impressa');
});

test('SINJ identifica ato em página física sem número impresso sem inventar página oficial', async () => {
  const sourcePdf = pdfPages([
    [[720, 'PODER EXECUTIVO'], [690, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
      [660, 'DECRETO DE 26 DE NOVEMBRO DE 2026'], [630, 'A GOVERNADORA DO DISTRITO FEDERAL decreta medida de saude mental.']],
    [[720, 'PAGINA 44'], [690, 'PODER EXECUTIVO'], [660, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
      [630, 'DECRETO DE 26 DE NOVEMBRO DE 2026'], [600, 'A GOVERNADORA DO DISTRITO FEDERAL decreta medida de saude mental.']],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(html('Sem marcador impresso.'), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2, result.warning || result.error);
  const physicalOnly = result.events.find(event => event.title.includes('DECRETO DE'));
  assert.equal(physicalOnly.rawPayload.derivedIdentity.page, undefined);
  assert.equal(physicalOnly.rawPayload.derivedIdentity.physicalPage, 1);
  assert.match(result.warning || '', /página física 1.*marcador impresso ausente/i);
  assert.equal(result.status, 'partial', 'o número impresso ausente continua visível como limitação de metadado');
  assert.equal(result.sourceCheckpoint, '', 'página física identificada não mantém retry só por falta do número impresso');
});

test('SINJ reconcilia cabeçalho institucional do PDF com página HTML sem órgão catalogado', async () => {
  const sourceHtml = html('\fPÁGINA 43\nPODER EXECUTIVO\nINSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL\nDECRETO DE 26 DE NOVEMBRO DE 2026\nTexto sobre saúde mental.\n');
  const sourcePdf = positionedPdf([
    [72, 760, 'PAGINA 43'], [72, 720, 'PODER EXECUTIVO'],
    [72, 690, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL'],
    [72, 660, 'DECRETO DE 26 DE NOVEMBRO DE 2026'],
    [72, 630, 'A GOVERNADORA DO DISTRITO FEDERAL decreta saude mental.'],
  ]);
  let pdfRequested = false;
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(sourceHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) { pdfRequested = true; return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } }); }
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(pdfRequested, true);
  assert.equal(result.events.length, 1, result.warning || result.error);
  assert.equal(result.events[0].rawPayload.derivedIdentity.organ, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL');
  assert.equal(result.events[0].evidence.contentType, 'application/pdf');
});

test('SINJ reconcilia o mesmo título e página entre HTML e PDF sem emitir duplicata', async () => {
  const sourceHtml = html('\fPÁGINA 43\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nDECRETO DE 26 DE NOVEMBRO DE 2026\nDecreto emitido pela Governadora, com diretriz de saúde mental.\nINSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL\nPORTARIA Nº 8, DE 26 DE NOVEMBRO DE 2026\nTexto de orçamento institucional.\n');
  const sourcePdf = positionedPdf([
    [72, 760, 'PAGINA 43'], [72, 720, 'PODER EXECUTIVO'],
    [72, 690, 'SECRETARIA DE ESTADO DE SAUDE DO DISTRITO FEDERAL'],
    [72, 660, 'DECRETO DE 26 DE NOVEMBRO DE 2026'],
    [72, 630, 'Decreto emitido pela Governadora, com diretriz de saude mental.'],
    [72, 600, 'INSTITUTO DE PESQUISA APLICADA DO DISTRITO FEDERAL'],
    [72, 570, 'PORTARIA N° 8, DE 26 DE NOVEMBRO DE 2026'],
    [72, 540, 'Texto de orcamento institucional.'],
  ]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(sourceHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada no teste: ${url.pathname}`);
  }, { maxListPages: 1, maxItems: 1 });

  assert.equal(result.events.length, 2, result.warning || result.error);
  assert.equal(new Set(result.events.map(event => event.rawPayload.derivedIdentity.page + '|' + event.title)).size, 2);
});

test('SINJ devolve trecho oficial sem data de ato como documento, nunca como evento', async () => {
  const source = html('\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nPORTARIA Nº 88\nConteúdo oficial sobre saúde mental.\n');
  const fetcher = async input => new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')
    ? json(table([row()]))
    : new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  const result = await collectExecutiveDfSource({ state: baseState(), now }, fetcher);

  assert.equal(result.events.length, 0, 'sem data do ato não se cria MonitorEvent');
  assert.equal(result.documents, undefined, 'o contrato legado de evidências permanece separado');
  assert.equal(result.documentExcerpts.length, 1);
  const excerpt = result.documentExcerpts[0];
  assert.equal(excerpt.publishedOn, '2026-11-26');
  assert.equal(excerpt.url, `https://www.sinj.df.gov.br/sinj/TextoArquivoDiario.aspx?id_file=${FILE_A}`);
  assert.equal(excerpt.pages[0], 1);
  assert.equal(excerpt.pageKind, 'printed');
  assert.equal(excerpt.capturedAt, new Date(now).toISOString());
  assert.equal(excerpt.text.includes('Conteúdo oficial sobre saúde mental.'), true);
  assert.equal(excerpt.contentSha256, createHash('sha256').update(Buffer.from(source, 'utf8')).digest('hex'));
  assert.match(excerpt.sourceDocumentId, /^derived:df-document:/);
  assert.ok(excerpt.warnings.some(warning => /data do ato/i.test(warning)));
  assert.equal(result.status, 'partial');
  assert.equal(result.sourceCheckpoint, '', 'texto, publicação e página comprovados dispensam retry por metadado conceitual');
});

test('SINJ representa segmento longo com fronteira incerta como trecho oficial sem promovê-lo a ato', async () => {
  const longText = `\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nEDITAL Nº 1\n${'Conteúdo oficial. '.repeat(31_000)}`;
  const source = html(longText);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')
    ? json(table([row()]))
    : new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } }));

  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts.length, 1);
  assert.equal(result.documentExcerpts[0].pages[0], 1);
  assert.equal(result.documentExcerpts[0].pageKind, 'printed');
  assert.ok(result.documentExcerpts[0].text.length > 500_000);
  assert.ok(result.documentExcerpts[0].warnings.some(warning => /fronteira/i.test(warning)));
  assert.equal(result.sourceCheckpoint, '', 'o segmento inteiro está representado como trecho, sem validá-lo como ato');
});

test('SINJ mantém pendente quando falta página verificável e não emite documento sem localizador', async () => {
  const source = html('PODER EXECUTIVO\nPORTARIA Nº 88\nTexto oficial sem marcador de página.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')
    ? json(table([row()]))
    : new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } }));

  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts?.length || 0, 0);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.some(task => task.id === FILE_A));
});

test('SINJ não emite trecho sem data oficial de publicação da edição', async () => {
  const invalidPublication = row();
  invalidPublication._source.dt_assinatura = 'data indisponível';
  let textRequested = false;
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([invalidPublication]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) { textRequested = true; return new Response(html('\fPÁGINA 1\nTexto.'), { headers: { 'content-type': 'text/html; charset=utf-8' } }); }
    throw new Error(`Rota inesperada: ${url.pathname}`);
  });

  assert.equal(textRequested, false);
  assert.equal(result.documentExcerpts?.length || 0, 0);
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length);
});

test('SINJ deduplica trecho HTML/PDF pela âncora oficial e mantém ID estável entre consultas', async () => {
  const sourceHtml = html('\fPÁGINA 43\nPODER EXECUTIVO\nCONSELHO NÃO CATALOGADO\nPORTARIA Nº 88\nTexto oficial sobre SUS.\n');
  const sourcePdf = positionedPdf([
    [72, 760, 'PAGINA 43'], [72, 720, 'PODER EXECUTIVO'], [72, 690, 'CONSELHO NAO CATALOGADO'],
    [72, 660, 'PORTARIA Nº 88'], [72, 630, 'Texto oficial sobre SUS.'],
  ]);
  const fetcher = async input => {
    const url = new URL(input);
    if (url.pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')) return json(table([row()]));
    if (url.pathname.endsWith('TextoArquivoDiario.aspx')) return new Response(sourceHtml, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (url.pathname.endsWith('BaixarArquivoDiario.aspx')) return new Response(sourcePdf, { headers: { 'content-type': 'application/pdf' } });
    throw new Error(`Rota inesperada: ${url.pathname}`);
  };
  const first = await collectExecutiveDfSource({ state: baseState(), now }, fetcher);
  const second = await collectExecutiveDfSource({ state: baseState(), now }, fetcher);

  assert.equal(first.events.length, 0);
  assert.equal(first.documentExcerpts.length, 1, JSON.stringify(first.documentExcerpts.map(({ sourceDocumentId, pages, pageKind, text }) => ({ sourceDocumentId, pages, pageKind, normalized: text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() }))));
  assert.equal(first.documentExcerpts[0].sourceDocumentId, second.documentExcerpts[0].sourceDocumentId);
  assert.equal(first.documentExcerpts[0].issuerConfirmation, 'unconfirmed');
  assert.ok(first.documentExcerpts[0].warnings.some(warning => /fronteira|órgão/i.test(warning)));
});

test('SINJ não mescla títulos e textos homônimos distintos na mesma página e fonte', async () => {
  const source = html('\fPÁGINA 1\nPODER EXECUTIVO\nSECRETARIA DE ESTADO DE SAÚDE DO DISTRITO FEDERAL\nEDITAL ANUAL\nTexto repetido.\nEDITAL ANUAL\nTexto repetido.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('ResultadoDePesquisaDiarioDatatable.ashx')
    ? json(table([row()]))
    : new Response(source, { headers: { 'content-type': 'text/html; charset=utf-8' } }));

  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts.length, 2);
  assert.notEqual(result.documentExcerpts[0].sourceDocumentId, result.documentExcerpts[1].sourceDocumentId);
});

test('SINJ encerra leitura representada por trecho físico mesmo com marcadores impressos ambíguos', async () => {
  const pdf = positionedPdf([[72, 760, 'PAGINA 1'], [72, 745, 'PAGINA 9'], [72, 720, 'PODER EXECUTIVO'], [72, 690, 'CONSELHO NAO CATALOGADO'], [72, 660, 'PORTARIA N 88'], [72, 630, 'Texto oficial SUS.']]);
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const path = new URL(input).pathname;
    if (path.endsWith('.ashx')) return json(table([row()]));
    if (path.endsWith('BaixarArquivoDiario.aspx')) return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
    return new Response(html('Sem delimitador impresso no HTML.'), { headers: { 'content-type': 'text/html' } });
  });
  assert.ok(result.documentExcerpts.length > 0);
  assert.equal(result.documentExcerpts[0].pageKind, 'physical');
  assert.equal(result.sourceCheckpoint, '', 'incerteza de numeração não exige releitura do conteúdo físico já representado');
  assert.equal(result.status, 'partial'); assert.match(result.warning, /ambíguos/);
});

test('SINJ não encerra edição quando uma página física desenhada permanece sem texto extraído', async () => {
  const { nativeTextAndBlankPagePdf } = require('./official-pdf-fixtures.cjs');
  const pdf = nativeTextAndBlankPagePdf('Texto oficial SUS.', 'q 0 0 0 rg 40 40 120 120 re f Q\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => {
    const path = new URL(input).pathname;
    if (path.endsWith('.ashx')) return json(table([row()]));
    if (path.endsWith('BaixarArquivoDiario.aspx')) return new Response(pdf, { headers: { 'content-type': 'application/pdf' } });
    return new Response(html('Sem delimitador impresso.'), { headers: { 'content-type': 'text/html' } });
  });
  assert.ok(JSON.parse(result.sourceCheckpoint).pending.length > 0, 'página sem texto não pode ser resolvida apenas por representar outra página');
});

test('SINJ conserva título incompleto e seu texto como trecho, sem descartar a linha de abertura', async () => {
  const source = html('\fPÁGINA 1\nPODER EXECUTIVO\nDECRETO\nTexto oficial sobre SUS.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 0);
  assert.match(result.documentExcerpts.map(x => x.text).join('\n'), /DECRETO/);
  assert.equal(result.sourceCheckpoint, '');
});

test('SINJ não confunde a última página do trecho com mistura de outro Poder que começa depois dele', async () => {
  const source = html('\fPÁGINA 1\nPODER EXECUTIVO\nEXTRATO SEM DATA\nTexto oficial sobre SUS.\n\fPÁGINA 2\nContinuação do extrato executivo.\nPODER JUDICIÁRIO\nPORTARIA Nº 10, DE 26 DE NOVEMBRO DE 2026\nConteúdo judicial distinto.\n');
  const result = await collectExecutiveDfSource({ state: baseState(), now }, async input => new URL(input).pathname.endsWith('.ashx') ? json(table([row()])) : new Response(source, { headers: { 'content-type': 'text/html' } }));
  assert.equal(result.events.length, 0);
  assert.equal(result.documentExcerpts.length, 1);
  assert.deepEqual(result.documentExcerpts[0].pages, [1, 2]);
  assert.match(result.documentExcerpts[0].text, /Continuação do extrato executivo/);
  assert.doesNotMatch(result.documentExcerpts[0].text, /judicial distinto|PORTARIA Nº 10|PODER JUDICIÁRIO/);
  assert.equal(result.sourceCheckpoint, '');
});
