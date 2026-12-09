import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/stitch-c08-source.ts', import.meta.url), 'utf8');
const pure = source.replace(/^import .*;\n/gm, '').replace(
  'query: EventCommunicationQuery = queryEventCommunications',
  'query: EventCommunicationQuery',
);
const js = ts.transpileModule(pure, { compilerOptions: { target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ES2022 } }).outputText;
const { createStitchC08Source } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('fonte C08 preserva o DTO, limita serviços e revalida negação', async () => {
  const calls = [];
  let denied = 0;
  const source = createStitchC08Source(() => { denied++; }, async (service, input) => {
    calls.push([service, input]);
    if (input.action === 'listRegistrations') throw { code: 'functions/permission-denied' };
    return { version: 1, items: [], nextAfterId: null };
  });
  const request = { version: 1, action: 'listEvents', limit: 20 };
  assert.deepEqual(await source.request('events', request), { version: 1, items: [], nextAfterId: null });
  const publicRequest = { version: 1, action: 'getPublicForm', token: 'opaque' };
  await source.request('feedback', publicRequest);
  const surveyRequest = { version: 1, action: 'listSurveys', eventId: '10000000-0000-4000-8000-000000000001' };
  await source.request('surveys', surveyRequest);
  const mediaRequest = { version: 1, action: 'listPhotos', eventId: '10000000-0000-4000-8000-000000000001' };
  await source.request('media', mediaRequest);
  assert.deepEqual(calls, [['events', request], ['feedback', publicRequest], ['surveys', surveyRequest], ['media', mediaRequest]]);
  await assert.rejects(source.request('political', request), { code: 'functions/invalid-argument' });
  assert.equal(calls.length, 4);
  await assert.rejects(source.request('events', { version: 1, action: 'listRegistrations' }),
    { code: 'functions/permission-denied' });
  assert.equal(denied, 1);
});

test('fonte C08 propaga revogação recebida durante uma operação pendente', async () => {
  let denyOperation;
  let denied = 0;
  const source = createStitchC08Source(() => { denied++; }, (_service, _input) =>
    new Promise((_resolve, reject) => { denyOperation = reject; }));
  const request = { version: 1, action: 'createSurveyInvite',
    eventId: '10000000-0000-4000-8000-000000000001' };
  const pending = source.request('surveys', request);
  assert.equal(denied, 0);
  denyOperation({ code: 'functions/permission-denied' });
  await assert.rejects(pending, { code: 'functions/permission-denied' });
  assert.equal(denied, 1);
});
