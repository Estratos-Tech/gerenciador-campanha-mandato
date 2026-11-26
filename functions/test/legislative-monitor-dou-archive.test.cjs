const { test } = require('node:test');
const assert = require('node:assert/strict');
const { zipSync, strToU8 } = require('fflate');
const { auditDouXmlArchive } = require('../lib/legislative-monitor-dou-archive');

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
