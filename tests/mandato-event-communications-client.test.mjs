import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/mandato-event-communications-client.ts', import.meta.url), 'utf8');
const pure = source.replace(/^import .*from 'firebase\/functions';\nimport .*from '\.\/firebase';\n/m, '')
  .replace(/export const queryEventCommunications:[\s\S]*?\.data;\n/, '');
const js = ts.transpileModule(pure, { compilerOptions: { target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ES2022 } }).outputText;
const { parseEventPage, parseRegistrationPage, parseSurveyPage, parseFormPage, parseNotice } =
  await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
const uuid = '12345678-1234-4234-8234-123456789abc';
const envelope = items => ({ version: 1, items, nextAfterId: null });

test('projeções C08 aceitam apenas páginas e recibo previstos', () => {
  assert.equal(parseEventPage(envelope([{ id: uuid, title: 'Evento', active: true,
    startsAt: '2026-12-09T12:00:00.000Z', location: 'Brasília' }])).items.length, 1);
  assert.equal(parseRegistrationPage(envelope([{ id: uuid, name: 'Pessoa', state: 'registered' }])).items.length, 1);
  assert.equal('phone' in parseRegistrationPage(envelope([{ id: uuid, name: 'Pessoa', state: 'registered', phone: '9999' }])).items[0], false);
  assert.equal(parseSurveyPage(envelope([{ surveyId: uuid, state: 'open', activeResponses: 0,
    statisticsState: 'insufficient_responses' }])).items.length, 1);
  assert.equal(parseFormPage(envelope([{ formId: uuid, title: 'Avaliação', kind: 'feedback',
    state: 'open', activeResponses: 0 }])).items.length, 1);
  assert.equal(parseNotice({ version: 1, noticeId: 'a'.repeat(64), state: 'prepared', channel: 'email',
    transport: 'not_configured', counts: { eligible: 0, consent_unavailable: 1,
      contact_unavailable: 0, ownership_unverified: 0 } }).counts.consent_unavailable, 1);
  assert.throws(() => parseEventPage(envelope([{ id: uuid, title: 'Evento', active: true,
    startsAt: 'inválido', location: 'Brasília' }])), /incompatível/);
  assert.throws(() => parseNotice({ version: 1, noticeId: 'a'.repeat(64), state: 'prepared',
    channel: 'email', transport: 'sent', counts: {} }), /incompatível/);
});
