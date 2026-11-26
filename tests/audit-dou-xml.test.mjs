import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditDouArchiveFile } from '../scripts/audit-dou-xml.mjs';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { zipSync, strToU8 } = require('fflate');

test('revisão local do ZIP produz contagens e hashes sem publicar ou expor o texto dos atos', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mandato-dou-archive-'));
  try {
    const file = path.join(root, 'sample.zip');
    const xml = '<xml><article id="90001" pubName="DO1" pubDate="25/11/2026" editionNumber="222" numberPage="1" artType="Medida Provisória" artCategory="Atos do Poder Executivo" pdfPage="https://pesquisa.in.gov.br/imprensa/jsp/visualiza/index.jsp?data=25/11/2026"><body><Identifica>Ato fictício</Identifica><Texto><![CDATA[<p>CONTEUDO_FICTICIO_NAO_EXIBIR</p>]]></Texto></body></article></xml>';
    await writeFile(file, zipSync({ 'one.xml': strToU8(xml) }));
    const result = await auditDouArchiveFile({ file, date: '2026-11-25' });
    assert.equal(result.documents, 1);
    assert.equal(result.inScopeDocuments, 1);
    assert.equal(result.coverage, 'unverified');
    assert.match(result.archiveSha256, /^[a-f0-9]{64}$/);
    assert.doesNotMatch(JSON.stringify(result), /CONTEUDO_FICTICIO_NAO_EXIBIR|Ato fictício/);
    const output = execFileSync(process.execPath, ['--require', './tests/fixtures/no-external-fetch.cjs', 'scripts/audit-dou-xml.mjs', `--file=${file}`, '--date=2026-11-25'], { encoding: 'utf8' });
    assert.deepEqual(JSON.parse(output), result);
  } finally { await rm(root, { recursive: true }); }
});
