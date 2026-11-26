import { readFile, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
const require = createRequire(new URL('../functions/package.json', import.meta.url));

/** Reads a local archive only; no authentication, network, database or notification. */
export async function auditDouArchiveFile({ file, date }) {
  if (typeof file !== 'string' || !file || /^[\\/]{2}|^[a-z][a-z0-9+.-]*:\/\//i.test(file)) throw new Error('Arquivo local obrigatório.');
  const info = await stat(file);
  if (!info.isFile() || info.size > 80_000_000) throw new Error('Arquivo fora dos limites da revisão.');
  const { auditDouXmlArchive } = require('../functions/lib/legislative-monitor-dou-archive');
  const audit = auditDouXmlArchive({ bytes: await readFile(file), date });
  const editions = new Map();
  for (const record of audit.records) {
    const key = `${record.section}:${record.edition}`;
    editions.set(key, (editions.get(key) || 0) + 1);
  }
  return {
    coverage: audit.coverage, date: audit.date, archiveSha256: audit.archiveSha256,
    xmlFiles: audit.xmlFiles, skippedOtherDates: audit.skippedOtherDates,
    documents: audit.records.length, documentsWithoutTitle: audit.records.filter(record => !record.title).length, rejectedFiles: audit.rejectedFiles,
    inScopeDocuments: audit.records.filter(record => record.scope).length,
    editions: [...editions].map(([edition, documents]) => ({ edition, documents })), warnings: audit.warnings,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values } = parseArgs({ options: { file: { type: 'string' }, date: { type: 'string' } }, strict: true });
    const result = await auditDouArchiveFile(values);
    console.log(JSON.stringify(result));
    if (result.rejectedFiles) process.exitCode = 2;
  } catch {
    console.error('Falha na revisão local. Compile as Functions e informe --file=arquivo.zip --date=AAAA-MM-DD; verifique formato e limites do ZIP.');
    process.exitCode = 1;
  }
}
