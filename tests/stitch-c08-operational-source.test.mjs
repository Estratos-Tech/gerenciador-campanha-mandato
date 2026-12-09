import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../firebase-app/stitch-political/operational-survey-source.ts', import.meta.url), 'utf8');
const pure = source.replace(/^import .*;\n/gm, '');
const js = ts.transpileModule(pure, { compilerOptions: { target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ES2022 } }).outputText;
const runtime = 'const object = value => !!value && typeof value === "object" && !Array.isArray(value);' +
  'const uuid = value => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27,}$/.test(value);';
const { withOperationalSurveyFixture } = await import(`data:text/javascript;base64,${Buffer.from(runtime + js).toString('base64')}`);

test('fixture C08 recusa convite se o grant for revogado durante a leitura da inscrição', async () => {
  const eventId = '10000000-0000-4000-8000-000000000001';
  const surveyId = '10000000-0000-4000-8000-000000000002';
  const registrationId = '10000000-0000-4000-8000-000000000003';
  const scope = { uid: 'operator', tenantId: 'office',
    permissions: ['politica.segmentos.read', 'politica.comunicacao.send'] };
  let registrations = 0;
  const delegate = { async request(service, input) {
    assert.equal(service, 'events');
    if (input.action === 'getEvent') return { id: eventId, revision: 1, active: true, title: 'Evento' };
    assert.equal(input.action, 'listRegistrations');
    registrations++;
    scope.permissions = ['politica.segmentos.read'];
    return { items: [{ id: registrationId, state: 'registered' }], nextAfterId: null };
  } };
  const fixture = withOperationalSurveyFixture(delegate, scope);
  await fixture.request('surveys', { version: 1, action: 'saveSurvey', eventId, surveyId,
    operationId: '10000000-0000-4000-8000-000000000004', expectedRevision: 0,
    state: 'open', templateVersion: 'event_feedback_v1' });
  await assert.rejects(fixture.request('surveys', { version: 1, action: 'createSurveyInvite',
    eventId, surveyId, registrationId, operationId: '10000000-0000-4000-8000-000000000005',
    expiresAt: new Date(Date.now() + 3600000).toISOString() }), { code: 'functions/permission-denied' });
  assert.equal(registrations, 1);
  await assert.rejects(fixture.request('surveys', { version: 1, action: 'inspectOperation', eventId,
    operationId: '10000000-0000-4000-8000-000000000005' }), { code: 'functions/permission-denied' });
});

test('fixture C08 não entrega a lista após revogação durante a leitura do evento', async () => {
  const eventId = '10000000-0000-4000-8000-000000000001';
  const scope = { uid: 'operator', tenantId: 'office', permissions: ['politica.segmentos.read'] };
  const fixture = withOperationalSurveyFixture({ async request(service, input) {
    assert.equal(service, 'events');
    assert.equal(input.action, 'getEvent');
    scope.permissions = [];
    return { id: eventId, revision: 1, active: true, title: 'Evento' };
  } }, scope);
  await assert.rejects(fixture.request('surveys', { version: 1, action: 'listSurveys', eventId }),
    { code: 'functions/permission-denied' });
});
