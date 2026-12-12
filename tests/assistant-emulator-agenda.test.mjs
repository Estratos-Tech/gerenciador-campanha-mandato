import {test} from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {createAssistantAgendaFixtures} from '../scripts/local-preview/assistant-emulator-runtime.mjs';
const require=createRequire(new URL('../functions/package.json',import.meta.url));const {filterConsultation}=require('./lib/whatsapp-query');
test('agenda fictícia calcula hoje/amanhã em São Paulo e o leitor separa os dias',()=>{
 const rows=createAssistantAgendaFixtures({prefix:'synthetic',cabinet:'alfa',tenantId:'synthetic-alfa',now:new Date('2026-12-13T01:30:00Z')}).map(([,row])=>row);
 assert.equal(rows.length,2);assert.deepEqual(rows.map(r=>r.date),['2026-12-12','2026-12-13']);
 const tomorrow=filterConsultation({records:rows},{module:'agenda',date:'2026-12-13'});assert.equal(tomorrow.records.length,1);assert.match(tomorrow.records[0].title,/AMANHÃ ALFA/);assert.match(tomorrow.records[0].startsAt,/2026-12-13T09:00:00-03:00/);
 assert.equal(filterConsultation({records:rows},{module:'agenda',date:'2026-12-12'}).records.length,1);assert.equal(filterConsultation({records:rows},{module:'agenda',date:'2026-12-14'}).records.length,0);
});
test('agenda fictícia atravessa a meia-noite de São Paulo, ano e ano bissexto',()=>{
 for(const [instant,days] of [['2026-12-13T03:30:00Z',['2026-12-13','2026-12-14']],['2026-12-31T18:00:00Z',['2026-12-31','2027-01-01']],['2028-02-28T18:00:00Z',['2028-02-28','2028-02-29']]]){
  const rows=createAssistantAgendaFixtures({prefix:'synthetic',cabinet:'beta',tenantId:'synthetic-beta',now:new Date(instant)}).map(([,row])=>row);assert.deepEqual(rows.map(r=>r.date),days);assert.match(rows[1].title,/AMANHÃ BETA/);assert.match(rows[1].startsAt,/T14:00:00-03:00/);
 }
});
