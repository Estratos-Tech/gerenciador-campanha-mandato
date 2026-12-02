const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zipSync, strToU8 } = require('fflate');
const { auditDouXmlArchive, parseInlabsIndex } = require('../lib/legislative-monitor-dou-archive');

// Synthetic contract fixture derived from the INLABS fields used by the MGI loader.
const xml = ({ id = '900000001', pubName = 'DO1', edition = '222', date = '25/11/2026', body = 'O SUS aplica critérios de saúde mental.', extra = '' } = {}) => `<?xml version="1.0" encoding="UTF-8"?><xml><article id="${id}" name="norma-ficticia" pubName="${pubName}" pubDate="${date}" editionNumber="${edition}" numberPage="1" artType="Portaria" artCategory="Ministério da Saúde/Gabinete" pdfPage="https://pesquisa.in.gov.br/imprensa/jsp/visualiza/index.jsp?data=25/11/2026&amp;jornal=515&amp;pagina=1" ${extra}><body><Identifica>PORTARIA FICTÍCIA</Identifica><Ementa>Estabelece critérios do SUS.</Ementa><Texto><![CDATA[<p>${body}</p>]]></Texto><Data>25/11/2026</Data></body></article></xml>`;
const zip = entries => Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, strToU8(value)]))));
const input = bytes => ({ bytes, date: '2026-11-25' });

test('audita todos os XMLs do ZIP e preserva identidade, corpo, proveniência e data sem inventar hora', () => {
  const bytes = zip({ 'a.xml': xml({ extra: 'createdAt="2026-11-25T09:00:00"' }), 'extra/b.xml': xml({ id: '900000002', pubName: 'DO1E', edition: '222-B' }) });
  const result = auditDouXmlArchive(input(bytes));
  assert.equal(result.records.length, 2);
  assert.equal(result.coverage, 'unverified');
  assert.equal(result.rejectedFiles, 0);
  assert.match(result.archiveSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(result.records.map(row => row.id), ['900000001', '900000002']);
  for (const row of result.records) {
    assert.equal(row.occurredOn, '2026-11-25');
    assert.equal(row.occurredAt, undefined);
    assert.equal(row.scope, 'sus-ordinance');
    assert.match(row.body, /saúde mental/);
    assert.match(row.xmlSha256, /^[a-f0-9]{64}$/);
  }
});

test('XML malformado, DTD e data divergente ficam rejeitados sem perder o documento válido', () => {
  const result = auditDouXmlArchive(input(zip({
    'valid.xml': xml(), 'broken.xml': '<xml><article>',
    'dtd.xml': '<!DOCTYPE xml [<!ENTITY leak SYSTEM "file:///private">]>' + xml(),
    'other-day.xml': xml({ date: '24/11/2026' }),
  })));
  assert.equal(result.records.length, 1);
  assert.equal(result.rejectedFiles, 3);
  assert.equal(result.coverage, 'unverified');
});

test('arquivo vazio, caminho inseguro e limite de expansão do ZIP falham de forma explícita', () => {
  assert.throws(() => auditDouXmlArchive(input(Buffer.from('login em vez de ZIP'))), /ZIP/);
  assert.throws(() => auditDouXmlArchive(input(zip({ '../escape.xml': xml() }))), /caminho/i);
  const expanded = zip({ 'large.xml': 'x'.repeat(4_000_001) });
  assert.throws(() => auditDouXmlArchive(input(expanded)), /limite/i);
  assert.throws(() => auditDouXmlArchive(input(zip({ 'readme.txt': 'sem XML' }))), /XML/);
});

test('conflito entre IDs e links externos não produz duplicação silenciosa nem URL não oficial', () => {
  const result = auditDouXmlArchive(input(zip({
    'a.xml': xml(), 'b.xml': xml({ body: 'Texto divergente do mesmo ID.' }),
    'c.xml': xml({ id: '900000003' }).replace('https://pesquisa.in.gov.br/', 'https://example.invalid/'),
  })));
  assert.equal(result.records.length, 1);
  assert.equal(result.rejectedFiles, 2);
  assert.ok(result.warnings.includes('conflicting-official-id'));
});

test('preserva os dois IDs do XML real e normaliza somente o link PDF legado da Imprensa Nacional', () => {
  const legacy = xml({ extra: 'idMateria="24433614"' }).replace('https://pesquisa.in.gov.br/', 'http://pesquisa.in.gov.br/');
  const result = auditDouXmlArchive(input(zip({ 'legacy.xml': legacy })));
  assert.equal(result.rejectedFiles, 0);
  assert.equal(result.records[0].idMateria, '24433614');
  assert.match(result.records[0].officialUrl, /^https:\/\/pesquisa\.in\.gov\.br\//);
  assert.match(result.records[0].originalOfficialUrl, /^http:\/\/pesquisa\.in\.gov\.br\//);
});

test('preserva a hierarquia emissora oficial do XML para identidade derivada compatível com HTML e PDF', () => {
  const document = xml().replace('artCategory="Ministério da Saúde/Gabinete"', 'artCategory="Ministério da Saúde/Gabinete do Ministro/Coordenação-Geral"');
  const result = auditDouXmlArchive(input(zip({ 'issuer.xml': document })));
  assert.deepEqual(result.records[0].hierarchy, ['Ministério da Saúde', 'Gabinete do Ministro', 'Coordenação-Geral']);
});

test('XML sem Identifica preserva texto e idMateria, sem inventar título ou classificação do ato principal', () => {
  const document = xml({ extra: 'idMateria="24434216"' }).replace('PORTARIA FICTÍCIA</Identifica>', '</Identifica>');
  const result = auditDouXmlArchive(input(zip({ 'attachment.xml': document })));
  assert.equal(result.rejectedFiles, 0);
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].title, '');
  assert.equal(result.records[0].scope, undefined);
  assert.match(result.records[0].body, /saúde mental/);
  assert.ok(result.warnings.includes('document-needs-parent-context'));
});

test('vincula fragmento sem Identifica somente ao pai único por idMateria e contexto editorial coincidente', () => {
  const matterId = '24434216';
  const parentXml = xml({ id: '900000021', extra: `idMateria="${matterId}"` });
  const childXml = xml({ id: '900000022', extra: `idMateria="${matterId}"`, body: 'ANEXO: o SUS aplica critérios de saúde mental.' })
    .replace('PORTARIA FICTÍCIA</Identifica>', '</Identifica>');
  const result = auditDouXmlArchive(input(zip({ 'parent.xml': parentXml, 'child.xml': childXml })));
  const parent = result.records.find(record => record.id === '900000021');
  const child = result.records.find(record => record.id === '900000022');
  assert.equal(child.title, '');
  assert.equal(child.parentContext.id, parent.id);
  assert.equal(child.parentContext.xmlSha256, parent.xmlSha256);
  assert.equal(child.parentContext.title, parent.title);
  assert.deepEqual(child.parentContext.hierarchy, parent.hierarchy);
  assert.equal(child.scope, parent.scope);
  assert.equal(result.warnings.includes('document-needs-parent-context'), false);
});

test('idMateria ambíguo ou com contexto editorial divergente não cria parentagem', () => {
  const matterId = '24434217';
  const child = xml({ id: '900000032', extra: `idMateria="${matterId}"` }).replace('PORTARIA FICTÍCIA</Identifica>', '</Identifica>');
  const parentA = xml({ id: '900000031', extra: `idMateria="${matterId}"` });
  const parentB = xml({ id: '900000033', extra: `idMateria="${matterId}"` }).replace('PORTARIA FICTÍCIA', 'PORTARIA FICTÍCIA Nº 2');
  const ambiguous = auditDouXmlArchive(input(zip({ 'child.xml': child, 'parent-a.xml': parentA, 'parent-b.xml': parentB })));
  assert.equal(ambiguous.records.find(record => record.id === '900000032').parentContext, undefined);
  assert.ok(ambiguous.warnings.includes('document-needs-parent-context'));

  const wrongEditionChild = xml({ id: '900000042', extra: `idMateria="${matterId}"`, pubName: 'DO1E', edition: '222-A' }).replace('PORTARIA FICTÍCIA</Identifica>', '</Identifica>');
  const wrongEdition = auditDouXmlArchive(input(zip({ 'parent.xml': parentA, 'child.xml': wrongEditionChild })));
  assert.equal(wrongEdition.records.find(record => record.id === '900000042').parentContext, undefined);
  assert.ok(wrongEdition.warnings.includes('document-needs-parent-context'));
});

test('índice INLABS completo enumera ZIPs e PDFs e confirma DO1E ausente sem tentar baixar seção inexistente', () => {
  const html = `<!doctype html><table id="main-table" class="table table-bordered table-hover table-sm bg-white">
    <thead><tr><th>Nome</th><th>Tamanho</th><th>Modificado</th></tr></thead><tbody>
      <tr><td><a href="/?p=2026-11-25&amp;dl=2026_11_25_ASSINADO_do1.pdf">PDF DO1</a></td><td>1</td><td>data</td></tr>
      <tr><td><a href="/?p=2026-11-25&amp;dl=2026-11-25-DO1.zip">ZIP DO1</a></td><td>1</td><td>data</td></tr>
      <tr class="info"><td class="border-0"><a href="/?p=">..</a></td><td class="border-0"></td><td class="border-0"></td><td class="border-0"></td></tr>
    </tbody></table>`;
  const result = parseInlabsIndex(Buffer.from(html), '2026-11-25');
  assert.equal(result.complete, true);
  assert.deepEqual(result.sections.DO1, { zip: true, pdf: true });
  assert.deepEqual(result.sections.DO1E, { zip: false, pdf: false });
  assert.equal(result.fileCount, 2);
});

test('índice desconhecido ou paginado não confirma ausência de seção', () => {
  const base = `<!doctype html><table id="main-table" class="table table-bordered table-hover table-sm bg-white">
    <thead><tr><th>Nome</th><th>Tamanho</th><th>Modificado</th></tr></thead><tbody>
      <tr><td><a href="/?p=2026-11-25&amp;dl=2026-11-25-DO1.zip">ZIP</a></td><td>1</td><td>data</td></tr>
      <tr class="info"><td class="border-0"><a href="/?p=">..</a></td><td class="border-0"></td><td class="border-0"></td><td class="border-0"></td></tr>
    </tbody></table>`;
  const paginated = parseInlabsIndex(Buffer.from(base.replace('</table>', '<a rel="next" href="/?p=2026-11-24">Próxima</a></table>')), '2026-11-25');
  assert.equal(paginated.complete, false);
  const unknown = parseInlabsIndex(Buffer.from(base.replace('2026-11-25-DO1.zip', 'arquivo-inesperado.zip')), '2026-11-25');
  assert.equal(unknown.complete, false);
});

test('índice aceita PDFs suplementares A/B/C distintos e rejeita somente nome repetido', () => {
  const files = [
    '2026_11_23_ASSINADO_do1.pdf',
    '2026_11_23_ASSINADO_do1_extra_A.pdf',
    '2026_11_23_ASSINADO_do1_extra_B.pdf',
    '2026_11_23_ASSINADO_do1_extra_C.pdf',
    '2026-11-23-DO1.zip',
    '2026-11-23-DO1E.zip',
  ];
  const html = names => `<!doctype html><table id="main-table" class="table table-bordered table-hover table-sm bg-white"><thead><tr><th>Nome</th><th>Tamanho</th><th>Modificado</th></tr></thead><tbody>${names.map(name => `<tr><td><a href="/?p=2026-11-23&amp;dl=${name}">arquivo</a></td><td>1</td><td>data</td></tr>`).join('')}<tr><td class="border-0"><a href="/?p=">..</a></td><td class="border-0"></td><td class="border-0"></td><td class="border-0"></td></tr></tbody></table>`;
  const valid = parseInlabsIndex(Buffer.from(html(files)), '2026-11-23');
  assert.equal(valid.complete, true);
  assert.deepEqual(valid.sections.DO1E, { zip: true, pdf: true });
  const duplicate = parseInlabsIndex(Buffer.from(html([...files, files[1]])), '2026-11-23');
  assert.equal(duplicate.complete, false);
  assert.ok(duplicate.issues.includes('index-duplicate-file'));
});

test('arquivo mensal seleciona a data pelo nome oficial e ainda valida a data interna de cada XML', () => {
  const bytes = zip({
    '515_20261125_1.xml': xml(),
    '515_20261124_2.xml': xml({ id: '900000002', date: '24/11/2026' }),
    '515_20261125_3.xml': xml({ id: '900000003', date: '24/11/2026' }),
  });
  const result = auditDouXmlArchive(input(bytes));
  assert.equal(result.records.length, 1);
  assert.equal(result.skippedOtherDates, 1);
  assert.equal(result.rejectedFiles, 1);
  assert.equal(result.xmlFiles, 2);
});
