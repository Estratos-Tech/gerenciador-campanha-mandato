import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agendaDateAllowed} from '../lib/agenda-period.ts';
test('mandato permite agenda futura; campanha preserva corte em São Paulo',()=>{
  assert.equal(agendaDateAllowed(Date.parse('2027-01-15T09:00:00-03:00'),true),true);
  assert.equal(agendaDateAllowed(Date.parse('2026-10-05T23:59:59-03:00'),false),true);
  assert.equal(agendaDateAllowed(Date.parse('2026-10-06T00:00:00-03:00'),false),false);
  assert.equal(agendaDateAllowed(NaN,true),false);
});
