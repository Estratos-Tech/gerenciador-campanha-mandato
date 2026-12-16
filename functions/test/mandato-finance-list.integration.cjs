const { test, after } = require('node:test');
const assert = require('node:assert/strict');
if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('Somente emulador.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const { initializeApp } = require('firebase-admin/app');
initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const { getFirestore } = require('firebase-admin/firestore');
const { randomUUID } = require('node:crypto');
const { parseMandatoFinanceRequest } = require('../lib/mandato-finance-contract');
const { scanFinanceExpenses } = require('../lib/mandato-finance-list');
const { handleMandatoFinanceExpenseList } = require('../lib/mandato-finance-list');
const { handleMandatoFinanceExpenseWrite } = require('../lib/mandato-finance-write');
const { handleMandatoFinanceSettingsRead } = require('../lib/mandato-finance-settings');
const { setupV2 } = require('./helpers/mandato-v2-fixture.cjs');
const db = getFirestore();
after(() => db.terminate());

test('consulta Firestore aplica tenant, cursor e revisão sem expor outro gabinete', async () => {
  const tenantId = `finance-${randomUUID()}`;
  const other = `other-${randomUUID()}`;
  const key = Buffer.from('finance-emulator-test-key');
  const auth = { tenantId, scope: ['1', '1', 'legacy', 'orcamento.financeiro.read'] };
  const rows = [
    { id: 'a', tenantId, description: 'Primeira' },
    { id: 'b', tenantId: other, description: 'Privada' },
    { id: 'c', tenantId, description: 'Segunda' },
  ];
  await Promise.all(rows.map(row => db.collection('campaignExpenses').doc(`${tenantId}-${row.id}`).set({
    tenantId: row.tenantId, description: row.description, category: 'Serviços', status: 'committed',
    phase1Value: 10, phase2Value: 0, totalValue: 10,
  })));
  const request = cursor => parseMandatoFinanceRequest({ version: 1, tenantId, action: 'list', resource: 'expenses',
    pageSize: 1, ...(cursor ? { cursor } : {}) });
  const first = await scanFinanceExpenses(db, 'uid-a', auth, request(), key);
  const second = await scanFinanceExpenses(db, 'uid-a', auth, request(first.nextCursor), key);
  assert.deepEqual([...first.items, ...second.items].map(item => item.values.description), ['Primeira', 'Segunda']);
  assert.equal(second.nextCursor, null);
  assert.ok(first.items[0].revision);
});

test('handler financeiro nega membro C02 sem grant, outro gabinete e conta revogada antes da query', async () => {
  const cabinet = await setupV2(db);
  const other = await setupV2(db);
  const uid = await cabinet.user([]);
  const key = Buffer.from('finance-emulator-test-key');
  const row = db.collection('campaignExpenses').doc(randomUUID());
  await row.set({ tenantId: cabinet.tenant, description: 'Reservada', category: 'Serviços',
    status: 'committed', phase1Value: 10, phase2Value: 0, totalValue: 10 });
  const call = tenantId => handleMandatoFinanceExpenseList(db, uid,
    { version: 1, tenantId, action: 'list', resource: 'expenses' }, key, true);
  await assert.rejects(call(cabinet.tenant), { code: 'permission-denied' });
  await assert.rejects(call(other.tenant), { code: 'permission-denied' });
  await db.doc(`users/${uid}`).update({ active: false, revision: 2 });
  await assert.rejects(call(cabinet.tenant), { code: 'permission-denied' });
});

test('comando de despesa fechado não persiste lançamento, recibo ou auditoria', async () => {
  const cabinet = await setupV2(db);
  const uid = await cabinet.user([]);
  const operationId = randomUUID();
  const input = { version: 1, tenantId: cabinet.tenant, action: 'saveExpense', id: null,
    expectedRevision: null, operationId,
    values: { description: 'Material de teste', category: 'Outros', partyType: 'PJ',
      supplier: 'Fornecedor de teste', cpfCnpj: '', pixKeyType: '', pixKey: '', quantity: 2,
      unitValue: 25, vehicleRentalValue: 0, phase1Value: 25, phase2Value: 25,
      contractedPeopleCount: 0, status: 'committed', forecastFunding: 'campaign',
      phase1Paid: false, phase2Paid: false, dueDate: '2026-12-10', paymentDate: '',
      paymentMethod: '', invoiceNumber: '', receiptUrl: '', notes: '' } };
  const call = (value, enabled = true) => handleMandatoFinanceExpenseWrite(db, uid, value, enabled);
  await assert.rejects(call(input, false), { code: 'failed-precondition' });
  await assert.rejects(call(input), { code: 'permission-denied' });
  await assert.rejects(call({ version: 1, tenantId: cabinet.tenant,
    action: 'inspectOperation', operationId }), { code: 'permission-denied' });
  assert.equal((await db.doc(`mandatoFinance/${cabinet.tenant}/operators/${uid}/operations/${operationId}`).get()).exists, false);
  assert.equal((await db.doc(`mandatoFinance/${cabinet.tenant}/audit/${operationId}`).get()).exists, false);
  assert.equal((await db.collection('campaignExpenses').where('tenantId', '==', cabinet.tenant).get()).size, 0);
});

const expenseValues = () => ({ description: 'Material de teste', category: 'Outros', partyType: 'PJ',
  supplier: 'Fornecedor de teste', cpfCnpj: '', pixKeyType: '', pixKey: '', quantity: 2,
  unitValue: 25, vehicleRentalValue: 0, phase1Value: 25, phase2Value: 25,
  contractedPeopleCount: 0, status: 'committed', forecastFunding: 'campaign',
  phase1Paid: false, phase2Paid: false, dueDate: '2026-12-10', paymentDate: '',
  paymentMethod: '', invoiceNumber: '', receiptUrl: '', notes: '' });

async function financeActor() {
  const cabinet = await setupV2(db);
  const profile = await cabinet.custom(`finance-${randomUUID()}`,
    ['orcamento.financeiro.read', 'orcamento.financeiro.write']);
  const uid = await cabinet.user([profile]);
  return { cabinet, uid, profile, call: value => handleMandatoFinanceExpenseWrite(db, uid, value, true),
    input: (operationId = randomUUID(), changes = {}) => ({ version: 1, tenantId: cabinet.tenant,
      action: 'saveExpense', id: null, expectedRevision: null, operationId,
      values: { ...expenseValues(), ...changes } }) };
}

test('FI02 confirma uma vez, recupera recibo próprio e recusa UUID reutilizado com outro conteúdo', async () => {
  const f = await financeActor();
  const request = f.input();
  const [a, b] = await Promise.all([f.call(request), f.call(request)]);
  assert.deepEqual(a, b);
  assert.equal(a.revision, null);
  assert.deepEqual(await f.call({ version: 1, tenantId: f.cabinet.tenant,
    action: 'inspectOperation', operationId: request.operationId }), a);
  await assert.rejects(f.call({ ...request, values: { ...request.values, notes: 'Outro conteúdo' } }),
    { code: 'already-exists' });
  assert.equal((await db.collection('campaignExpenses').where('tenantId', '==', f.cabinet.tenant).get()).size, 1);
  assert.equal((await db.collection(`mandatoFinance/${f.cabinet.tenant}/audit`).get()).size, 1);
  assert.equal((await db.collection(`mandatoFinance/${f.cabinet.tenant}/operators/${f.uid}/operations`).get()).size, 1);
});

test('FI02 edição concorrente usa versão real e preserva proveniência após conflito', async () => {
  const f = await financeActor();
  const created = await f.call(f.input());
  const ref = db.doc(`campaignExpenses/${created.id}`);
  const initial = await ref.get();
  const { financeRevision } = require('../lib/mandato-finance-read');
  const revision = financeRevision(f.cabinet.tenant, 'campaignExpenses', created.id, initial.updateTime);
  const first = { ...f.input(randomUUID(), { notes: 'Primeira edição' }), id: created.id, expectedRevision: revision };
  const second = { ...f.input(randomUUID(), { notes: 'Segunda edição' }), id: created.id, expectedRevision: revision };
  const outcomes = await Promise.allSettled([f.call(first), f.call(second)]);
  assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(item => item.status === 'rejected' && item.reason.code === 'aborted').length, 1);
  const saved = await ref.get();
  assert.equal(saved.get('source'), 'manual');
  assert.equal(saved.get('tenantId'), f.cabinet.tenant);
  assert.ok(['Primeira edição', 'Segunda edição'].includes(saved.get('notes')));
  assert.equal((await db.collection(`mandatoFinance/${f.cabinet.tenant}/audit`).get()).size, 2);
  assert.equal((await db.collection(`mandatoFinance/${f.cabinet.tenant}/operators/${f.uid}/operations`).get()).size, 2);
});

test('FI02 revogação do perfil e teto do plano impedem gravação e leitura do recibo', async () => {
  const f = await financeActor();
  const confirmed = await f.call(f.input());
  const pending = f.input();
  const profileRef = f.cabinet.root.collection('profiles').doc(f.profile);
  await profileRef.update({ permissionIds: ['orcamento.financeiro.read'], revision: 2 });
  await assert.rejects(f.call(pending), { code: 'permission-denied' });
  await assert.rejects(f.call({ version: 1, tenantId: f.cabinet.tenant,
    action: 'inspectOperation', operationId: confirmed.operationId }), { code: 'permission-denied' });
  await profileRef.update({ permissionIds: ['orcamento.financeiro.read', 'orcamento.financeiro.write'], revision: 3 });
  await db.doc(`tenants/${f.cabinet.tenant}`).update({ platformBillingVersion: 1 });
  await db.doc(`mandatoBillingAgreements/${f.cabinet.tenant}`).set({ terms: [{
    effectiveCompetence: '2020-01', permissionIds: ['orcamento.emendas.read'] }] });
  await assert.rejects(f.call(pending), { code: 'permission-denied' });
  await assert.rejects(f.call({ version: 1, tenantId: f.cabinet.tenant,
    action: 'inspectOperation', operationId: confirmed.operationId }), { code: 'permission-denied' });
  assert.equal((await db.doc(`mandatoFinance/${f.cabinet.tenant}/operators/${f.uid}/operations/${pending.operationId}`).get()).exists, false);
  assert.equal((await db.doc(`mandatoFinance/${f.cabinet.tenant}/audit/${pending.operationId}`).get()).exists, false);
  assert.equal((await db.collection('campaignExpenses').where('tenantId', '==', f.cabinet.tenant).get()).size, 1);
});

test('FI02 revogação concorrente ao commit serializa e bloqueia novo comando', async () => {
  const f = await financeActor();
  const request = f.input();
  const profileRef = f.cabinet.root.collection('profiles').doc(f.profile);
  const run = db.runTransaction;
  let revocation;
  db.runTransaction = function (work, options) {
    return run.call(db, async tx => {
      const result = await work(tx);
      if (!revocation)
        revocation = profileRef.update({ permissionIds: ['orcamento.financeiro.read'], revision: 2 });
      return result;
    }, options);
  };
  let confirmed;
  try {
    confirmed = await f.call(request);
  } finally {
    db.runTransaction = run;
  }
  assert.ok(revocation);
  await revocation;
  assert.equal(confirmed.status, 'confirmed');
  await assert.rejects(f.call(f.input()), { code: 'permission-denied' });
  await assert.rejects(f.call({ version: 1, tenantId: f.cabinet.tenant,
    action: 'inspectOperation', operationId: request.operationId }), { code: 'permission-denied' });
  assert.equal((await db.doc(`mandatoFinance/${f.cabinet.tenant}/operators/${f.uid}/operations/${request.operationId}`).get()).exists, true);
  assert.equal((await db.doc(`mandatoFinance/${f.cabinet.tenant}/audit/${request.operationId}`).get()).exists, true);
  assert.equal((await db.collection('campaignExpenses').where('tenantId', '==', f.cabinet.tenant).get()).size, 1);
});

test('FI06 e FI07 criam uma vez, preservam campos do servidor e recuperam recibos próprios', async () => {
  const f = await financeActor();
  const base = { version: 1, tenantId: f.cabinet.tenant, expectedRevision: null };
  const cases = [
    { action: 'createFuel', collection: 'fuelEntries', resource: 'fuel', values: {
      date: '2026-12-10', vehiclePlate: 'abc1234', vehicleLink: 'Cedido', contractLinked: '',
      driver: '', stationName: 'Posto de teste', stationCnpj: '', invoiceNumber: 'NF-1',
      liters: 10, valuePerLiter: 5, totalValue: 50, paymentMethod: 'PIX', phase: '1',
      receiptUrl: '', notes: '' } },
    { action: 'createVehicle', collection: 'campaignVehicles', resource: 'vehicles', values: {
      plate: 'def5678', model: 'Modelo de teste', owner: 'Pessoa de teste', link: 'Locado',
      contractNumber: '', startDate: '2026-12-01', endDate: '2027-01-01', driver: '',
      rentalValue: 100, notes: '' } },
  ];
  for (const item of cases) {
    const request = { ...base, action: item.action, operationId: randomUUID(), values: item.values };
    const first = await f.call(request);
    assert.equal(first.resource, item.resource);
    assert.deepEqual(await f.call(request), first);
    assert.deepEqual(await f.call({ version: 1, tenantId: f.cabinet.tenant,
      action: 'inspectOperation', operationId: request.operationId }), first);
    await assert.rejects(f.call({ ...request, values: { ...request.values, notes: 'alterado' } }),
      { code: 'already-exists' });
    const stored = await db.doc(`${item.collection}/${first.id}`).get();
    assert.equal(stored.get('tenantId'), f.cabinet.tenant);
    assert.equal(stored.get('createdBy'), f.uid);
    assert.equal(stored.get('active'), item.action === 'createVehicle' ? true : undefined);
    assert.equal(stored.get(item.action === 'createVehicle' ? 'plate' : 'vehiclePlate'),
      item.action === 'createVehicle' ? 'DEF5678' : 'ABC1234');
    assert.equal((await db.doc(`mandatoFinance/${f.cabinet.tenant}/audit/${request.operationId}`).get()).exists, true);
  }
  assert.equal((await db.collection('fuelEntries').where('tenantId', '==', f.cabinet.tenant).get()).size, 1);
  assert.equal((await db.collection('campaignVehicles').where('tenantId', '==', f.cabinet.tenant).get()).size, 1);
});

test('FI06 e FI07 negam escrita e inspeção após revogação', async () => {
  const f = await financeActor();
  const other = await setupV2(db);
  const requests = [
    { version: 1, tenantId: f.cabinet.tenant, action: 'createFuel', operationId: randomUUID(), expectedRevision: null,
      values: { date: '2026-12-10', vehiclePlate: 'ABC1234', vehicleLink: 'Cedido', contractLinked: '',
        driver: '', stationName: '', stationCnpj: '', invoiceNumber: 'NF-2', liters: 0,
        valuePerLiter: 0, totalValue: 20, paymentMethod: '', phase: '1', receiptUrl: '', notes: '' } },
    { version: 1, tenantId: f.cabinet.tenant, action: 'createVehicle', operationId: randomUUID(), expectedRevision: null,
      values: { plate: 'DEF5678', model: 'Modelo', owner: 'Pessoa', link: 'Cedido',
        contractNumber: '', startDate: '', endDate: '', driver: '', rentalValue: 0, notes: '' } },
  ];
  for (const request of requests)
    await assert.rejects(f.call({ ...request, tenantId: other.tenant }), { code: 'permission-denied' });
  const confirmed = await f.call(requests[0]);
  await f.cabinet.root.collection('profiles').doc(f.profile).update({ permissionIds: ['orcamento.financeiro.read'], revision: 2 });
  await assert.rejects(f.call(requests[1]), { code: 'permission-denied' });
  await assert.rejects(f.call({ version: 1, tenantId: f.cabinet.tenant,
    action: 'inspectOperation', operationId: confirmed.operationId }), { code: 'permission-denied' });
  assert.equal((await db.collection('campaignVehicles').where('tenantId', '==', f.cabinet.tenant).get()).size, 0);
});

test('FI04 salva limites e categorias com revisão real, preservação e recibo próprio', async () => {
  const cabinet = await setupV2(db);
  const profile = await cabinet.custom(`settings-${randomUUID()}`,
    ['orcamento.financeiro.read', 'orcamento.financeiro.settings.manage']);
  const uid = await cabinet.user([profile]);
  const call = value => handleMandatoFinanceExpenseWrite(db, uid, value, true);
  const settingsRef = db.doc(`financeSettings/${cabinet.tenant}--current`);
  const base = { version: 1, tenantId: cabinet.tenant };
  const values = { phase1Budget: 1000, phase2Budget: 2000, personnelLimit: 10,
    vehicleRentalPercentLimit: 20, fuelLimit: 300 };
  const save = { ...base, action: 'saveSettings', operationId: randomUUID(), expectedRevision: null, values };
  await assert.rejects(call({ ...base, action: 'saveExpense', operationId: randomUUID(),
    id: null, expectedRevision: null, values: expenseValues() }), { code: 'permission-denied' });
  const first = await call(save);
  assert.equal(first.resource, 'settings');
  assert.equal(first.id, `${cabinet.tenant}--current`);
  assert.deepEqual(await call(save), first);
  await assert.rejects(call({ ...save, values: { ...values, fuelLimit: 400 } }), { code: 'already-exists' });
  assert.equal((await settingsRef.get()).get('fuelLimit'), 300);

  const { financeRevision } = require('../lib/mandato-finance-read');
  const revision = snapshot => financeRevision(cabinet.tenant, 'financeSettings', settingsRef.id, snapshot.updateTime);
  const initial = await settingsRef.get();
  await db.collection('campaignExpenses').doc(randomUUID()).set({ tenantId: cabinet.tenant, category: 'Categoria usada' });
  const duplicate = name => ({ ...base, action: 'addCategory', operationId: randomUUID(),
    expectedRevision: revision(initial), name });
  await assert.rejects(call(duplicate('  CATEGORIA USADA  ')), { code: 'already-exists' });
  await assert.rejects(call(duplicate(' combustivel ')), { code: 'already-exists' });
  const add = duplicate('Nova Categoria');
  const added = await call(add);
  assert.deepEqual(await call(add), added);
  const withCategory = await settingsRef.get();
  assert.deepEqual(withCategory.get('categories'), ['Nova Categoria']);
  assert.equal(withCategory.get('fuelLimit'), 300);
  await assert.rejects(call({ ...base, action: 'saveSettings', operationId: randomUUID(),
    expectedRevision: revision(initial), values }), { code: 'aborted' });
  const changed = await call({ ...base, action: 'saveSettings', operationId: randomUUID(),
    expectedRevision: revision(withCategory), values: { ...values, fuelLimit: 400 } });
  assert.equal((await settingsRef.get()).get('fuelLimit'), 400);
  assert.deepEqual((await settingsRef.get()).get('categories'), ['Nova Categoria']);
  assert.deepEqual(await call({ ...base, action: 'inspectOperation', operationId: changed.operationId }), changed);
  assert.equal((await db.collection(`mandatoFinance/${cabinet.tenant}/audit`).get()).size, 3);
  assert.equal((await db.collection(`mandatoFinance/${cabinet.tenant}/operators/${uid}/operations`).get()).size, 3);

  await cabinet.root.collection('profiles').doc(profile).update({ permissionIds: ['orcamento.financeiro.read'], revision: 2 });
  await assert.rejects(call({ ...base, action: 'inspectOperation', operationId: add.operationId }), { code: 'permission-denied' });
  await assert.rejects(call({ ...base, action: 'addCategory', operationId: randomUUID(),
    expectedRevision: revision(await settingsRef.get()), name: 'Outra' }), { code: 'permission-denied' });
  await cabinet.root.collection('profiles').doc(profile).update({
    permissionIds: ['orcamento.financeiro.read', 'orcamento.financeiro.settings.manage'], revision: 3 });
  await db.doc(`tenants/${cabinet.tenant}`).update({ platformBillingVersion: 1 });
  await db.doc(`mandatoBillingAgreements/${cabinet.tenant}`).set({ terms: [{
    effectiveCompetence: '2020-01', permissionIds: ['orcamento.financeiro.read'] }] });
  await assert.rejects(call({ ...base, action: 'inspectOperation', operationId: add.operationId }), { code: 'permission-denied' });
  await assert.rejects(call({ ...base, action: 'saveSettings', operationId: randomUUID(),
    expectedRevision: revision(await settingsRef.get()), values }), { code: 'permission-denied' });
});

test('FI04 consulta configuração ausente e documento legado parcial sob grant de leitura', async () => {
  const cabinet = await setupV2(db);
  const other = await setupV2(db);
  const profile = await cabinet.custom(`settings-read-${randomUUID()}`, ['orcamento.financeiro.read']);
  const uid = await cabinet.user([profile]);
  const request = { version: 1, tenantId: cabinet.tenant, action: 'getSettings' };
  const call = value => handleMandatoFinanceSettingsRead(db, uid, value, true);
  await assert.rejects(handleMandatoFinanceSettingsRead(db, uid, request), { code: 'failed-precondition' });
  await assert.rejects(call({ ...request, tenantId: other.tenant }), { code: 'permission-denied' });
  const absent = await call(request);
  assert.equal(absent.stored, false);
  assert.equal(absent.revision, null);
  assert.equal(absent.values.phase1Budget, 0);
  assert.ok(absent.categories.includes('Combustível'));
  const ref = db.doc(`financeSettings/${cabinet.tenant}--current`);
  await ref.set({ tenantId: cabinet.tenant, categories: ['Categoria legada'], provenance: 'preserved' });
  const partial = await call(request);
  assert.equal(partial.stored, true);
  assert.ok(partial.revision);
  assert.equal(partial.values.fuelLimit, 0);
  assert.ok(partial.categories.includes('Categoria legada'));
  await ref.update({ phase1Budget: 125 });
  const changed = await call(request);
  assert.notEqual(changed.revision, partial.revision);
  assert.equal(changed.values.phase1Budget, 125);
  await ref.update({ fuelLimit: 'inválido' });
  await assert.rejects(call(request), { code: 'failed-precondition' });
  await cabinet.root.collection('profiles').doc(profile).update({ permissionIds: [], revision: 2 });
  await assert.rejects(call(request), { code: 'permission-denied' });
});
