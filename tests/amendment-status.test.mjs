import test from 'node:test';
import assert from 'node:assert/strict';
import { amendmentSourceStatus } from '../lib/amendment-status.ts';
test('preserves source text while distinguishing plan, payment order, document and type',()=>{
 for(const [source,id,status,label] of [
  ['transferegov','pa-1','PLANO APROVADO','Situação do plano de ação'],
  ['transferegov','ob-1','OB Emitida','Situação da ordem de pagamento'],
  ['transparencia','doc-1','Pagamento','Fase do documento'],
  ['transparencia','emenda-1','Individual','Tipo de emenda']
 ]) assert.deepEqual(amendmentSourceStatus({source,id,status}),{label,value:status});
});
test('does not present legacy calculated SIOP status as a source payment status',()=>{
 assert.match(amendmentSourceStatus({source:'siop',id:'1',status:'Com impedimento'}).value,/não fornece/);
 assert.equal(amendmentSourceStatus({source:'transferegov',id:'pa-1',status:'undefined'}).value,'Não informado pela fonte');
});
