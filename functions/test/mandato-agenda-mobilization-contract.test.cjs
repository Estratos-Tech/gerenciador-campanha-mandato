const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { parseMobilizationRequest } = require('../lib/mandato-agenda-mobilization-contract');

const base = { version: 1, action: 'rosterPage', eventId: 'event_1' };
test('paginação e busca mantêm limites; envelope recusa autoridade e contatos enviados', () => {
  assert.deepEqual(parseMobilizationRequest(base), { ...base, query: '', limit: 25 });
  assert.throws(() => parseMobilizationRequest({ ...base, tenantId: 'other' }));
  assert.throws(() => parseMobilizationRequest({ ...base, limit: 51 }));
  assert.throws(() => parseMobilizationRequest({ ...base, query: 'x'.repeat(81) }));
  assert.throws(() => parseMobilizationRequest({ ...base, cursor: 'foreign' }));
});
test('escrita valida lista completa, função, duplicata e identidade do comando', () => {
  const assignment = { personType: 'supporter', personId: 'p1', function: 'general' };
  const save = { version: 1, action: 'saveAssignments', eventId: 'event_1',
    operationId: randomUUID(), expectedRevision: 'A'.repeat(43), assignments: [assignment] };
  assert.deepEqual(parseMobilizationRequest(save).assignments, [assignment]);
  assert.throws(() => parseMobilizationRequest({ ...save, assignments: [assignment, assignment] }));
  assert.throws(() => parseMobilizationRequest({ ...save, assignments: [{ ...assignment, phone: '550000000' }] }));
  assert.throws(() => parseMobilizationRequest({ ...save, assignments: Array(51).fill(assignment) }));
  assert.throws(() => parseMobilizationRequest({ ...save, operationId: 'retry' }));
});
