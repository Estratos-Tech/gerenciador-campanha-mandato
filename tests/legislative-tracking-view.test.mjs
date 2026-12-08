import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
function components() {
  const built = buildSync({ stdin: { contents: "export {LegislativeTrackingPanel,LegislativePropositionList} from './app/legislative-tracking-panels'; export {OfficialPublicationGroups,OfficialReadProgress} from './app/official-source-results';", resolveDir: process.cwd(), loader: 'tsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic' });
  const module = { exports: {} }; runInNewContext(built.outputFiles[0].text, { module, exports: module.exports, require: createRequire(import.meta.url), URL }); return module.exports;
}
const proposition = { id: '123', house: 'camara', title: 'PL 12/2026', summary: 'Ementa sintética <script>exemplo</script>', url: 'https://www.camara.leg.br/propostas-legislativas/123', sourceUrl: 'https://dadosabertos.camara.leg.br/api/v2/proposicoes/123', authors: [], capturedAt: '2026-12-08T16:00:00Z', contentSha256: 'a'.repeat(64) };

test('progresso distingue espera, pendências e falhas sem prometer completude', () => {
  const { OfficialReadProgress } = components();
  const report = { readProgress: { enumerated: 51, pending: 2, unavailable: 1 }, retryAfterMs: 1500 };
  const html = renderToStaticMarkup(createElement(OfficialReadProgress, { report, busy: true }));
  assert.match(html, /51 proposições enumeradas/); assert.match(html, /2 tarefas pendentes/);
  assert.match(html, /1 registro.*não recuperado/); assert.match(html, /Aguardando.*2 segundos/);
  const done = renderToStaticMarkup(createElement(OfficialReadProgress, { report, busy: false }));
  assert.doesNotMatch(done, /Aguardando/); assert.doesNotMatch(done, /100%|cobertura integral/);
});

test('cartão expõe tema, leitura, situação e órgão; prioridade ausente não vira urgência', () => {
  const { OfficialPublicationGroups } = components();
  const row = { id: 'm', sourceId: 'camara', kind: 'movement', title: 'Movimento sintético', date: '2026-11-23', url: proposition.url, text: '', matchedTerms: ['SUS'], observedAt: proposition.capturedAt, officialStatus: 'Aguardando parecer', officialOrgan: 'CCJ', contentSha256: 'a'.repeat(64), coverageWarnings: [] };
  const html = renderToStaticMarkup(createElement(OfficialPublicationGroups, { rows: [row], label: () => 'Câmara', onInspect() {} }));
  assert.match(html, /Temas encontrados/); assert.match(html, /Consultado em/); assert.match(html, /Aguardando parecer/); assert.match(html, /CCJ/);
  assert.match(html, /Prioridade oficial/); assert.match(html, /Não informada/); assert.doesNotMatch(html, /Alta prioridade|Urgente|Novidade desde/);
});

test('painel separa última etapa publicada, cobertura e instante da consulta', () => {
  const { LegislativeTrackingPanel } = components();
  const html = renderToStaticMarkup(createElement(LegislativeTrackingPanel, { busy: false, result: { proposition: { ...proposition, lastMovement: 'Distribuição às comissões' }, checkedAt: proposition.capturedAt, status: 'partial', warnings: [], evidence: [], movements: [] } }));
  assert.match(html, /Última etapa publicada/); assert.match(html, /Distribuição às comissões/); assert.match(html, /Consultado em/);
  assert.match(html, /sem atualização automática/); assert.match(html, /Cobertura parcial/);
});
test('histórico mostra proveniência, cobertura parcial e lacuna de data sem criar etapa interna', () => {
  const { LegislativeTrackingPanel } = components();
  const result = { proposition, status: 'partial', checkedAt: proposition.capturedAt, warnings: ['Data ausente na fonte'], evidence: [{ sourceUrl: proposition.sourceUrl, capturedAt: proposition.capturedAt, contentSha256: proposition.contentSha256 }], movements: [{ id: 'm1', officialId: '1', kind: 'legislative', description: 'Movimento de teste', sourceUrl: proposition.sourceUrl }] };
  const html = renderToStaticMarkup(createElement(LegislativeTrackingPanel, { result, busy: false }));
  assert.match(html, /Histórico de etapas/); assert.match(html, /Cobertura parcial/); assert.match(html, /Data não informada/);
  assert.match(html, /Autoria não informada/); assert.match(html, /Situação não informada/);
  assert.match(html, /&lt;script&gt;/); assert.doesNotMatch(html, /<script>|Etapa interna|Rascunho|WhatsApp/);
  assert.match(html, /Hash/); assert.match(html, /href="https:\/\/dadosabertos.camara/);
});
test('histórico vazio ou aguardando seleção não afirma ausência de tramitação completa', () => {
  const { LegislativeTrackingPanel } = components();
  const empty = renderToStaticMarkup(createElement(LegislativeTrackingPanel, { result: null, busy: false }));
  assert.match(empty, /Selecione uma proposição/); assert.doesNotMatch(empty, /0 proposições|100%/);
  const loaded = renderToStaticMarkup(createElement(LegislativeTrackingPanel, { result: { proposition, status: 'partial', warnings: ['Fonte indisponível'], movements: [], evidence: [] }, busy: false }));
  assert.match(loaded, /não comprova ausência/);
});
test('lista usa somente dados recebidos e seleção temporária sem contadores fixos do protótipo', () => {
  const { LegislativePropositionList } = components();
  const html = renderToStaticMarkup(createElement(LegislativePropositionList, { rows: [proposition], selected: { house: 'camara', id: '123' }, onSelect() {}, busy: false }));
  assert.match(html, /PL 12\/2026/); assert.match(html, /aria-pressed="true"/); assert.doesNotMatch(html, /Proposições próprias \(14\)|INT-2026/);
});
test('resultado temático só oferece tramitação para link verificável de proposição federal', () => {
  const { OfficialPublicationGroups } = components();
  const row = { id: 'result', sourceId: 'camara', kind: 'proposal', title: 'PL sintético', date: '2026-11-23', url: proposition.url, text: '', matchedTerms: ['SUS'], contentSha256: 'a'.repeat(64), coverageWarnings: [] };
  const html = renderToStaticMarkup(createElement(OfficialPublicationGroups, { rows: [row, { ...row, id: 'other', sourceId: 'executivo-sp', kind: 'publication' }], label: value => value, onInspect() {} }));
  assert.equal((html.match(/Ver tramitação/g) || []).length, 1);
});
