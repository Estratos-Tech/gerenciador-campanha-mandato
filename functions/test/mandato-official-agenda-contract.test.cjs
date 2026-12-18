const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseOfficialAgendaRequest: parse,
  OfficialAgendaContractError,
} = require('../lib/mandato-official-agenda-contract');

const operationId = '00000000-0000-4000-8000-000000000001';
const values = {
  title: 'Reunião do gabinete', startsAt: '2026-12-08T14:00:00.000Z', endsAt: null,
  allDay: false, address: 'Gabinete', calendarType: 'ulissis', status: 'scheduled',
  churchCommunityId: null, churchType: null, churchName: null, churchAddress: null,
  churchRegion: null, notes: null, needsFilmmaker: false, needsCoverageTeam: false,
};
const save = (extra = {}) => ({ version: 1, action: 'saveCommitment', operationId,
  expectedRevision: null, fields: values, ...extra });
const bad = (value) => assert.throws(() => parse(value), OfficialAgendaContractError);

test('agenda requests cannot supply tenant, identity, grants or unknown actions', () => {
  for (const injected of [{ tenantId: 'other' }, { uid: 'other' }, { grant: 'politica.agenda.write' },
    { role: 'admin' }, { source: 'camara' }, { action: '__proto__' }, { version: 2 }]) {
    bad({ version: 1, action: 'getCommitment', id: 'event1', ...injected });
  }
  bad(Object.assign(Object.create({ tenantId: 'other' }), { version: 1, action: 'getCommitment', id: 'event1' }));
});

test('commitment windows and cursors are bounded without silently changing coverage', () => {
  const request = { version: 1, action: 'listCommitments', start: '2026-12-01', end: '2026-12-31' };
  assert.equal(parse(request).limit, 50);
  for (const range of [
    { start: '2026-12-31', end: '2026-12-01' },
    { start: '2026-12-01', end: '2027-01-01' },
    { start: '2026-02-30', end: '2026-03-01' },
  ]) bad({ ...request, ...range });
  for (const limit of [0, 101, -1, 1.5, '50', NaN]) bad({ ...request, limit });
  bad({ ...request, cursor: 'forged' });
});

test('source lookup accepts only the named public sources and valid civil dates', () => {
  assert.equal(parse({ version: 1, action: 'publicAgenda', source: 'stf', date: '2024-02-29', days: 7 }).source, 'stf');
  for (const extra of [{ source: 'politico' }, { date: '2026-02-30' }, { days: 30 },
    { tenantId: 'other' }]) bad({ version: 1, action: 'publicAgenda', source: 'camara', date: '2026-12-08', days: 1, ...extra });
});

test('writes require a real revision for an existing record and refuse private or server fields', () => {
  assert.equal(parse(save()).id, null);
  assert.equal(parse(save({ id: 'event1', expectedRevision: 'abcdefghijklmnop' })).id, 'event1');
  for (const extra of [{ id: 'event1' }, { expectedRevision: 'abcdefghijklmnop' },
    { id: 'a/b', expectedRevision: 'abcdefghijklmnop' }, { operationId: 'bad' }]) bad(save(extra));
  for (const injected of [{ tenantId: 'other' }, { createdAt: 'server' },
    { mobilizationAssignments: [] }, { latitude: 1 }, { createdByPhone: 'secret' }]) {
    bad(save({ fields: { ...values, ...injected } }));
  }
  bad(save({ fields: { ...values, startsAt: '2026-12-08T14:00:00+00:00' } }));
  bad(save({ fields: { ...values, endsAt: '2026-12-08T13:00:00.000Z' } }));
  bad(save({ fields: { ...values, notes: undefined } }));
  assert.equal(parse({ version: 1, action: 'inspectOperation', operationId }).operationId, operationId);
});
