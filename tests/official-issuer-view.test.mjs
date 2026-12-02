import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

test('a tela separa órgão incerto e não lhe atribui a identificação de Executivo confirmado', () => {
  const bundled = buildSync({ stdin: { contents: "export {OfficialPublicationGroups} from './app/official-source-results';", resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic' });
  const module = { exports: {} };
  runInNewContext(bundled.outputFiles[0].text, { module, exports: module.exports, require: createRequire(import.meta.url) });
  const row = { id: 'one', sourceId: 'executivo-sp', kind: 'publication', title: 'Ato sintético confirmado', date: '2026-11-25', url: 'https://www.doe.sp.gov.br/publicacao/synthetic', text: 'Conteúdo sintético SUS', matchedTerms: ['SUS'], contentSha256: 'a'.repeat(64), coverageWarnings: [] };
  const html = renderToStaticMarkup(createElement(module.exports.OfficialPublicationGroups, { rows: [row, { ...row, id: 'two', issuerConfirmation: 'unconfirmed', title: 'Ato sintético de órgão incerto' }], label: () => 'Executivo — SP' }));
  assert.match(html, /Publicações das fontes selecionadas/); assert.match(html, /Órgão ainda não confirmado/);
  const uncertain = html.slice(html.indexOf('<section aria-label="Órgão ainda não confirmado"'));
  assert.match(uncertain, /Diário oficial — SP/); assert.doesNotMatch(uncertain, /Executivo — SP/);
  assert.match(uncertain, /href="https:\/\/www.doe.sp.gov.br\/publicacao\/synthetic"/);
  assert.match(uncertain, /não estão confirmados/);
});

test('trecho documental fica separado dos atos e identifica data de publicação, páginas e incerteza', () => {
  const bundled = buildSync({ stdin: { contents: "export {OfficialPublicationGroups} from './app/official-source-results';", resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic' });
  const module = { exports: {} };
  runInNewContext(bundled.outputFiles[0].text, { module, exports: module.exports, require: createRequire(import.meta.url) });
  const row = { id: 'excerpt', sourceId: 'executivo-df', kind: 'document-excerpt', issuerConfirmation: 'unconfirmed', title: 'Trecho oficial sintético', date: '2026-11-25', pages: [20, 21], pageKind: 'physical', capturedAt: '2026-12-01T16:00:00Z', url: 'https://www.sinj.df.gov.br/sinj/TextoArquivoDiario.aspx?id_file=synthetic', text: '<script>sintético</script> SUS', matchedTerms: ['SUS'], contentSha256: 'b'.repeat(64), coverageWarnings: [] };
  const html = renderToStaticMarkup(createElement(module.exports.OfficialPublicationGroups, { rows: [row], label: () => 'Executivo — DF' }));
  assert.match(html, /Trechos de documentos oficiais/); assert.match(html, /Trecho de documento oficial/);
  assert.match(html, /Data da publicação: 2026-11-25/); assert.match(html, /Páginas físicas do PDF: 20, 21/);
  assert.match(html, /não são atos individuais validados/); assert.match(html, /Órgão ainda não confirmado/);
  assert.match(html, /Diário oficial — DF/); assert.doesNotMatch(html, /Executivo — DF|Publicações das fontes selecionadas/);
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>/);
});
