import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getInterestsRequest, saveInterestsRequest } from '../../lib/mandate-bulletin-contract.js';

test('o painel usa a callable canônica e envia a configuração completa do monitor', () => {
  assert.deepEqual(getInterestsRequest(), { action: 'getInterests' });
  const request = saveInterestsRequest({ expressions: ['Educação', 'Saúde mental'], stateUfs: ['AC', 'DF'] });
  assert.deepEqual(request, {
    action: 'saveInterests', enabled: true,
    expressions: ['Educação', 'Saúde mental'], stateUfs: ['AC', 'DF'],
  });
  assert.equal('tenantId' in request, false);
  assert.deepEqual(saveInterestsRequest({ expressions: [], stateUfs: ['SP'] }), {
    action: 'saveInterests', enabled: false, expressions: [], stateUfs: ['SP'],
  });
});

test('o contrato aceita um termo isolado e o recorte configurável das 27 UFs', () => {
  const ufs = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
  const single = saveInterestsRequest({ expressions: ['saúde mental'], stateUfs: ['SP'] });
  assert.equal(single.enabled, true);
  assert.deepEqual(single.expressions, ['saúde mental']);
  assert.deepEqual(single.stateUfs, ['SP']);
  const all = saveInterestsRequest({ expressions: ['saúde mental', 'ORCAMENTO'], stateUfs: ufs });
  assert.equal(all.expressions.length, 2);
  assert.equal(all.stateUfs.length, 27);
  assert.deepEqual(all.stateUfs, ufs);
});

test('conciliação usa a callable do gabinete e envia somente identidade da entrega e comprovante', async () => {
  const { listBulletinIssuesRequest, reconcileBulletinRequest } = await import('../../lib/mandate-bulletin-contract.js');
  assert.deepEqual(listBulletinIssuesRequest(), { action: 'listBulletinDeliveryIssues' });
  assert.deepEqual(listBulletinIssuesRequest('cursor'), { action: 'listBulletinDeliveryIssues', cursor: 'cursor' });
  assert.deepEqual(reconcileBulletinRequest({
    deliveryId: 'delivery', decision: 'sent', evidence: 'Registro da conferência', providerMessageId: 'gmail-id', tenantId: 'outro',
  }), { action: 'reconcileBulletinDelivery', deliveryId: 'delivery', decision: 'sent', evidence: 'Registro da conferência', providerMessageId: 'gmail-id' });
});
