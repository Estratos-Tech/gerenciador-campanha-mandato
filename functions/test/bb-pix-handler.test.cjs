// Executar SOMENTE com o Firestore Emulator em 127.0.0.1:8180:
// FIRESTORE_EMULATOR_HOST=127.0.0.1:8180 node --test functions/test/bb-pix-handler.test.cjs
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw new Error('Este teste exige o emulador local em 127.0.0.1:8180.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
process.env.BB_BANK_CONFIG_KEY = require('node:crypto').randomBytes(32).toString('base64');
const prefix = `bbtest-${Date.now()}`;
const tenantA = `${prefix}-a`;
const tenantB = `${prefix}-b`;
const dummy = { clientId: 'test', clientSecret: 'test', appKey: 'test', pfxBase64: 'test-pfx', passphrase: 'test-pass' };
process.env.BB_PIX_SANDBOX_CONFIG = JSON.stringify({ tenants: { [tenantA]: dummy } });
const core = require('../lib/bb-pix-core.js');
const { manageBbPixSandbox } = require('../lib/bb-pix.js');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore();
const uid = `${prefix}-admin`;
const auth = { uid, token: { email: 'finance-test@example.test' } };
const call = (action, data = {}, customAuth = auth) => manageBbPixSandbox.run({ auth: customAuth, data: { tenantId: tenantA, action, ...data } });
const savedBankBatches = new Map();
let submitCount = 0;
let releaseCount = 0;
let failSubmission = false;
let wrongResponse = false;
let invalidPayment = false;
let receiptNotFound = false;
let receiptCode = '21001';
let individualState = 'PAGO';
let batchPaymentState = '';
let wrongPaymentId = false;
let emptyReceipt = false;
let partialAcceptance = false;
const originalCall = core.BbSandboxClient.prototype.call;
core.BbSandboxClient.prototype.call = async function(path, method, body) {
  if (path === '/lotes-transferencias-pix' && method === 'POST') {
    submitCount++;
    const response = { numeroRequisicao: body.numeroRequisicao, estadoRequisicao: 1, listaTransferencias: body.listaTransferencias.map((payment, index) => ({ ...payment, identificadorPagamento: `9000000000000${String(index + 1).padStart(4, '0')}`, indicadorMovimentoAceito: 'S', erros: [] })) };
    if(partialAcceptance){response.estadoRequisicao=2;response.listaTransferencias[1].indicadorMovimentoAceito='N';response.listaTransferencias[1].erros=[335];}
    savedBankBatches.set(body.numeroRequisicao, response);
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (failSubmission) throw new core.BbError('unavailable', 'Timeout simulado após acolhimento.');
    return response;
  }
  if (path === '/liberar-pagamentos') { releaseCount++; return { mensagemRetorno: 'Liberação efetuada com sucesso.' }; }
  if (/\/solicitacao$/.test(path)) {
    const number = Number(path.split('/')[2]);
    const response = structuredClone(savedBankBatches.get(number));
    if (wrongResponse) response.numeroRequisicao++;
    if (invalidPayment) response.listaTransferencias[0].indicadorMovimentoAceito = 'N';
    return response;
  }
  if (/\/comprovante$/.test(path) && receiptNotFound) throw new core.BbError('failed-precondition', 'BB 21001', 400, receiptCode);
  if (/\/comprovante$/.test(path) && emptyReceipt) return {};
  if (/\/comprovante$/.test(path)) return { 'Lista Linhas Comprovante': ['TESTE SEM VALIDADE FINANCEIRA'] };
  if (/^\/requisicoes\//.test(path)) return { pagamentos: batchPaymentState ? [{identificadorPagamento:wrongPaymentId ? '90000000000000009' : '90000000000000001', estadoPagamento:batchPaymentState, erros:[]}] : [] };
  if (/^\/pix\//.test(path)) return { id: path.split('/')[2], estadoPagamento: individualState, ...(individualState === 'REJEITADO' ? { listaDevolucao: [{ codigoMotivo: 335 }] } : {}) };
  return {};
};
async function prepare(amountCents = 100) {
  const batchId = randomUUID();
  const data = { batchId, date: core.brazilDate(), payments: [{ keyType: 'email', key: 'hmtestes2@bb.com.br', amountCents }] };
  const result = await call('prepare', data);
  return { batchId, data, batch: result.batch };
}
before(async () => {
  await db.collection('tenants').doc(tenantA).set({ status: 'active' });
  await db.collection('tenants').doc(tenantB).set({ status: 'active' });
  await db.collection('users').doc(uid).set({ active: true, role: 'admin', tenantId: tenantA });
  await db.collection('campaignExpenses').doc(prefix).set({ tenantId: tenantA, status: 'committed', totalValue: 100 });
});
after(async () => { core.BbSandboxClient.prototype.call = originalCall; await db.terminate(); });

test('bloqueia visitantes, usuários inativos, líderes e acesso a outra campanha', async () => {
  await assert.rejects(call('status', {}, null), (error) => error.code === 'unauthenticated');
  await assert.rejects(call('status', { tenantId: tenantB }), (error) => error.code === 'permission-denied');
  for (const patch of [{ active: false, role: 'admin' }, { active: true, role: 'leader' }, { active: true, role: 'admin', accessScope: 'territory_agenda' }]) {
    await db.collection('users').doc(uid).set({ ...patch, tenantId: tenantA });
    await assert.rejects(call('status'), (error) => error.code === 'permission-denied');
  }
  await db.collection('users').doc(uid).set({ active: true, role: 'admin', tenantId: tenantA });
});

test('configuração pertence à campanha e nunca retorna credenciais', async () => {
  const result = await call('status');
  assert.equal(result.configured, true);
  assert.ok(!JSON.stringify(result).includes('clientSecret'));
  await db.collection('users').doc(uid).update({ platformRole: 'platform_admin' });
  const missing = await call('status', { tenantId: tenantB });
  assert.equal(missing.configured, false);
  await db.collection('users').doc(uid).set({ active: true, role: 'admin', tenantId: tenantA });
});

test('preparação repetida é idempotente, valores alterados com mesmo ID são rejeitados', async () => {
  const { batch, data } = await prepare();
  const repeated = await call('prepare', data);
  assert.equal(repeated.batch.requestNumber, batch.requestNumber);
  await assert.rejects(call('prepare', { ...data, payments: [{ ...data.payments[0], amountCents: 200 }] }), (error) => error.code === 'already-exists');
});

test('duas chamadas concorrentes enviam exatamente um POST ao banco', async () => {
  const { batchId } = await prepare(200);
  const start = submitCount;
  await Promise.all([call('send', { batchId, confirmation: 'ENVIAR TESTE' }), call('send', { batchId, confirmation: 'ENVIAR TESTE' })]);
  assert.equal(submitCount - start, 1);
  const result = await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  assert.equal(result.alreadySubmitted, true);
  assert.equal(submitCount - start, 1);
});

test('timeout após aceite não reenvia; consulta recupera a resposta original', async () => {
  const { batchId } = await prepare(300);
  failSubmission = true;
  await assert.rejects(call('send', { batchId, confirmation: 'ENVIAR TESTE' }), (error) => error.code === 'unavailable');
  failSubmission = false;
  const start = submitCount;
  const repeated = await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  assert.equal(repeated.batch.status, 'submission_unknown');
  assert.equal(submitCount, start);
  const recovered = await call('refresh', { batchId });
  assert.equal(recovered.batch.status, 'submitted');
  assert.equal(recovered.batch.bankResponse.listaTransferencias[0].identificadorPagamento, '90000000000000001');
});

test('resposta de lote diferente e lançamentos inconsistentes impedem liberação', async () => {
  const { batchId } = await prepare(400);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  wrongResponse = true;
  await assert.rejects(call('refresh', { batchId }), (error) => error.code === 'data-loss');
  await assert.rejects(call('release', { batchId, confirmation: 'LIBERAR TESTE' }));
  wrongResponse = false;
  invalidPayment = true;
  await assert.rejects(call('release', { batchId, confirmation: 'LIBERAR TESTE' }));
  invalidPayment = false;
});

test('liberação separada exige confirmação e bloqueia repetição', async () => {
  const { batchId } = await prepare(500);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  await assert.rejects(call('release', { batchId }));
  const start = releaseCount;
  const released = await call('release', { batchId, confirmation: 'LIBERAR TESTE' });
  assert.equal(released.batch.status, 'released');
  await assert.rejects(call('release', { batchId, confirmation: 'LIBERAR TESTE' }));
  assert.equal(releaseCount - start, 1);
});

test('consulta e comprovante só aceitam IDs que pertencem ao lote', async () => {
  const { batchId } = await prepare(600);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  await assert.rejects(call('receipt', { batchId, paymentId: '99999999999999999' }), (error) => error.code === 'permission-denied');
  const payment = await call('payment', { batchId, paymentId: '90000000000000001' });
  assert.equal(payment.response.estadoPagamento, 'PAGO');
  const receipt = await call('receipt', { batchId, paymentId: '90000000000000001' });
  assert.ok(receipt.response['Lista Linhas Comprovante']);
  const expense = await db.collection('campaignExpenses').doc(prefix).get();
  assert.equal(expense.data().status, 'committed');
});

test('histórico é restrito à campanha e campanhas pausadas são bloqueadas', async () => {
  const history = await call('list');
  assert.ok(history.batches.length > 0);
  assert.ok(history.batches.every((batch) => batch.tenantId === tenantA));
  await db.collection('tenants').doc(tenantA).update({ status: 'paused' });
  await assert.rejects(call('list'), (error) => error.code === 'failed-precondition');
  await db.collection('tenants').doc(tenantA).update({ status: 'active' });
});

async function expenseFixture(suffix, overrides = {}) {
  const id = `${prefix}-${suffix}`;
  await db.collection('campaignExpenses').doc(id).set({tenantId: tenantA, description: suffix, category: 'Cabos eleitorais', supplier: 'Pessoa teste', status: 'committed', totalValue: 100, phase1Value: 40, phase2Value: 60, ...overrides});
  return id;
}
async function expenseBatch(ids, date = core.brazilDate()) {
  const batchId = randomUUID();
  const result = await call('prepare', {batchId, expenseIds: ids, date});
  return {batchId, batch: result.batch};
}

test('fila exclui pagos, cancelados, previsões e envelopes; calcula apenas saldo das fases', async () => {
  const paid = await expenseFixture('paid', {status:'paid'});
  const canceled = await expenseFixture('canceled', {status:'canceled'});
  const planned = await expenseFixture('planned', {status:'planned'});
  const envelope = await expenseFixture('envelope', {isBudgetEnvelope:true});
  const settled = await expenseFixture('settled', {phase1Paid:true,phase2Paid:true});
  const partial = await expenseFixture('partial', {phase1Paid:true});
  const other = await expenseFixture('other-tenant', {tenantId:tenantB});
  const rows = (await call('payables')).expenses;
  for (const id of [paid,canceled,planned,envelope,settled,other]) assert.ok(!rows.some(row=>row.id===id));
  assert.equal(rows.find(row=>row.id===partial).amountCents,6000);
  await assert.rejects(expenseBatch([paid]));
  await assert.rejects(expenseBatch([other]));
  await assert.rejects(expenseBatch([partial,partial]));
  const draft = await expenseBatch([partial]);
  assert.equal(draft.batch.payments[0].amountCents,6000);
  assert.equal(draft.batch.expenseSources[0].category,'Cabos eleitorais');
});

test('despesa paga manualmente depois da revisão impede envio ao banco', async () => {
  const id = await expenseFixture('paid-after-review');
  const batch = await expenseBatch([id]);
  await db.collection('campaignExpenses').doc(id).update({status:'paid'});
  const before = submitCount;
  await assert.rejects(call('send',{batchId:batch.batchId,confirmation:'ENVIAR TESTE'}),error=>error.code==='failed-precondition');
  assert.equal(submitCount,before);
});

test('mesma despesa em dois lotes/dias concorrentes permite um único envio', async () => {
  const id = await expenseFixture('two-days');
  const tomorrow = new Date(`${core.brazilDate()}T12:00:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const a = await expenseBatch([id]);
  const b = await expenseBatch([id],tomorrow.toISOString().slice(0,10));
  const before = submitCount;
  const results = await Promise.allSettled([a,b].map(batch=>call('send',{batchId:batch.batchId,confirmation:'ENVIAR TESTE'})));
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1);
  assert.equal(submitCount,before+1);
  assert.ok(!(await call('payables')).expenses.some(row=>row.id===id));
  // Trocar categoria não contorna a reserva persistida da despesa.
  await db.collection('campaignExpenses').doc(id).update({category:'Outra categoria'});
  assert.ok(!(await call('payables')).expenses.some(row=>row.id===id));
  assert.equal((await db.collection('campaignExpenses').doc(id).get()).data().status,'committed');
});

test('aceite parcial mantém aceitos fora da fila e recusados reservados para revisão', async () => {
 const ids=await Promise.all(['partial-accepted','partial-rejected'].map(id=>expenseFixture(id)));
 const a=await expenseBatch(ids);partialAcceptance=true;
 try {
  const result=await call('send',{batchId:a.batchId,confirmation:'ENVIAR TESTE'});
  assert.equal(result.batch.bankResponse.listaTransferencias[0].indicadorMovimentoAceito,'S');
  assert.equal(result.batch.bankResponse.listaTransferencias[1].indicadorMovimentoAceito,'N');
 } finally {partialAcceptance=false;}
 const queue=(await call('payables')).expenses;
 assert.ok(ids.every(id=>!queue.some(e=>e.id===id)));
 const other=await expenseBatch(ids);const count=submitCount;
 await assert.rejects(call('send',{batchId:other.batchId,confirmation:'ENVIAR TESTE'}),e=>e.code==='already-exists');
 assert.equal(submitCount,count);
});

test('timeout mantém despesa fora da fila e bloqueia novo lote', async () => {
  const id = await expenseFixture('timeout-claim');
  const a = await expenseBatch([id]);
  failSubmission=true;
  try { await assert.rejects(call('send',{batchId:a.batchId,confirmation:'ENVIAR TESTE'})); }
  finally { failSubmission=false; }
  assert.ok(!(await call('payables')).expenses.some(row=>row.id===id));
  const b=await expenseBatch([id]);
  const before=submitCount;
  await assert.rejects(call('send',{batchId:b.batchId,confirmation:'ENVIAR TESTE'}),error=>error.code==='already-exists');
  assert.equal(submitCount,before);
});

test('regras permitem ler reservas da própria campanha e impedem apagar ou criar travas pelo navegador', async () => {
  const {initializeApp,deleteApp}=require('../../node_modules/firebase/app');
  const {getFirestore:clientDb,connectFirestoreEmulator,doc:getDocRef,getDoc,setDoc,deleteDoc}=require('../../node_modules/firebase/firestore');
  const app=initializeApp({projectId:'demo-campanha-bb'},`rules-${prefix}`);
  const client=clientDb(app);
  connectFirestoreEmulator(client,'127.0.0.1',8180,{mockUserToken:{sub:uid,user_id:uid,email:auth.token.email}});
  const claimId=`${tenantA}--${prefix}-two-days`;
  try {
    assert.equal((await getDoc(getDocRef(client,'bbPixSandboxExpenseClaims',claimId))).exists(),true);
    await assert.rejects(deleteDoc(getDocRef(client,'bbPixSandboxExpenseClaims',claimId)));
    await assert.rejects(setDoc(getDocRef(client,'bbPixSandboxExpenseClaims','forged'),{tenantId:tenantA}));
    await db.collection('bbPixSandboxExpenseClaims').doc('other-campaign').set({tenantId:tenantB});
    await assert.rejects(getDoc(getDocRef(client,'bbPixSandboxExpenseClaims','other-campaign')));
    await setDoc(getDocRef(client,'financeSettings',`${tenantA}--current`),{tenantId:tenantA,categories:['Cabos eleitorais','Transporte']});
    assert.deepEqual((await getDoc(getDocRef(client,'financeSettings',`${tenantA}--current`))).data().categories,['Cabos eleitorais','Transporte']);
  } finally {await deleteApp(app);}
});

 test('comprovante ausente preserva liberação, informa situação e não inventa recibo', async () => {
  const { batchId } = await prepare(701);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  await call('release', { batchId, confirmation: 'LIBERAR TESTE' });
  receiptNotFound = true;
  try {
    const r = await call('receipt', { batchId, paymentId: '90000000000000001' });
    assert.equal(r.receiptAvailable, false);
    assert.equal(r.response, undefined);
    assert.match(r.message, /21001/);
    assert.equal(r.payment.estadoPagamento, 'PAGO');
    const snap = await db.collection('bbPixSandboxBatches').doc(`${tenantA}--${batchId}`).get();
    assert.equal(snap.data().status, 'released');
    assert.equal(snap.data().paymentStatuses['90000000000000001'], 'PAGO');
  } finally { receiptNotFound = false; }
  const r = await call('receipt', { batchId, paymentId: '90000000000000001' });
  assert.equal(r.receiptAvailable, true);
  const check = await db.collection('bbPixSandboxBatches').doc(`${tenantA}--${batchId}`).collection('paymentChecks').doc('90000000000000001').get();
  assert.equal(check.data().receiptAvailable, true);
  assert.equal(check.data().receiptErrorCode, undefined);
  receiptNotFound = true;
  try {
    const saved = await call('receipt', { batchId, paymentId: '90000000000000001' });
    assert.equal(saved.receiptAvailable, true);
    assert.deepEqual(saved.response, r.response);
  } finally { receiptNotFound = false; }
});

test('resposta vazia não é apresentada como comprovante válido', async () => {
  const { batchId } = await prepare(702);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  emptyReceipt = true;
  try { await assert.rejects(call('receipt', { batchId, paymentId: '90000000000000001' }), e => e.code === 'data-loss'); }
  finally { emptyReceipt = false; }
});

test('pagamento rejeitado retorna motivo 22001 sem disponibilizar comprovante', async () => {
  const { batchId } = await prepare(703);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  receiptNotFound = true; receiptCode = '22001'; individualState = 'REJEITADO';
  try {
    const r = await call('receipt', { batchId, paymentId: '90000000000000001' });
    assert.equal(r.receiptAvailable, false); assert.match(r.message, /22001: pagamento não efetuado/); assert.match(r.message, /REJEITADO/); assert.match(r.message, /335 — Pix não efetivado/); assert.equal(r.response, undefined);
  } finally { receiptNotFound = false; receiptCode = '21001'; individualState = 'PAGO'; }
});

test('libera remessa em preparação estado 8 apenas com todos os lançamentos aceitos', async () => {
  const { batchId, batch } = await prepare(704);
  await call('send', { batchId, confirmation: 'ENVIAR TESTE' });
  savedBankBatches.get(batch.requestNumber).estadoRequisicao = 8;
  invalidPayment = true;
  try { await assert.rejects(call('release', { batchId, confirmation: 'LIBERAR TESTE' }), e => e.code === 'failed-precondition'); }
  finally { invalidPayment = false; }
  const start = releaseCount;
  const r = await call('release', { batchId, confirmation: 'LIBERAR TESTE' });
  assert.equal(r.batch.status, 'released'); assert.equal(releaseCount, start + 1);
});


test('mostra divergência entre consultas bancárias e ignora lançamento de outro ID', async () => {
  const { batchId } = await prepare(705);
  await call('send', { batchId, confirmation:'ENVIAR TESTE' });
  individualState = 'CONSISTENTE'; batchPaymentState = 'PAGO';
  try {
    const r = await call('payment', {batchId,paymentId:'90000000000000001'});
    assert.equal(r.response.estadoPagamento, 'CONSISTENTE');
    assert.equal(r.response.estadoPagamentoNoLote, 'PAGO');
    wrongPaymentId = true;
    const unrelated = await call('payment', {batchId,paymentId:'90000000000000001'});
    assert.equal(unrelated.response.estadoPagamentoNoLote, undefined);
  } finally { individualState = 'PAGO'; batchPaymentState = ''; wrongPaymentId = false; }
});

test('configurações: segredos ocultos, ambientes e campanhas isolados, certificado inválido rejeitado', async () => {
  process.env.BB_BANK_CONFIG_KEY = require('node:crypto').randomBytes(32).toString('base64');
  const settings = await call('settingsGet', { environment: 'sandbox' });
  assert.equal(settings.stored.clientSecret, true);
  assert.ok(!JSON.stringify(settings).includes('test-pass'));
  const prod = await call('settingsGet', { environment: 'production' });
  assert.equal(prod.stored.clientSecret, false);
  await assert.rejects(call('settingsGet', { environment: 'sandbox', tenantId: tenantB }), e => e.code === 'permission-denied');
  await assert.rejects(call('settingsSave', { environment: 'sandbox', version: 'legacy', values: {} }), e => e.code === 'invalid-argument');
  await assert.rejects(call('settingsGet', { environment: '../sandbox' }), e => e.code === 'invalid-argument');
});

test('configurações: criptografia autenticada e vínculo imutável dos lotes após troca de conta', async () => {
  const { seal, unseal, bankConfig } = require('../lib/bb-bank-settings.js');
  const master = process.env.BB_BANK_CONFIG_KEY;
  const version = randomUUID();
  const root = db.collection('bbBankConfigurations').doc(`${tenantA}--sandbox`);
  const aad = `${root.id}/${version}`;
  const newConfig = { ...dummy, clientId: 'another-account-secret' };
  const encrypted = seal(newConfig, master, aad);
  assert.ok(!JSON.stringify(encrypted).includes(newConfig.clientId));
  assert.deepEqual(unseal(encrypted, master, aad), newConfig);
  assert.throws(() => unseal(encrypted, master, `${tenantB}--sandbox/${version}`));
  assert.throws(() => unseal({ ...encrypted, tag: Buffer.alloc(16).toString('base64') }, master, aad));
  const old = await prepare(115);
  await root.collection('versions').doc(version).set(encrypted);
  await root.set({ tenantId: tenantA, environment: 'sandbox', version });
  const current = await prepare(116);
  assert.equal(current.batch.configVersion, version);
  assert.equal(old.batch.configVersion, 'legacy');
  assert.equal((await bankConfig(tenantA, 'sandbox', master, dummy, current.batch.configVersion)).config.clientId, newConfig.clientId);
  assert.equal((await bankConfig(tenantA, 'sandbox', master, dummy, old.batch.configVersion)).config.clientId, 'test');
  assert.equal((await bankConfig(tenantA, 'production', master, dummy)).config.clientId, undefined);
});

test('configurações: salva certificado válido, mantém campos em branco e rejeita atualização concorrente', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-settings-test-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`, '-days', '1', '-subj', '/CN=local-test'], { stdio: 'ignore' });
    execFileSync('openssl', ['pkcs12', '-export', '-inkey', `${dir}/key.pem`, '-in', `${dir}/cert.pem`, '-out', `${dir}/test.pfx`, '-passout', 'pass:local-test', '-keypbe', 'AES-256-CBC', '-certpbe', 'AES-256-CBC'], { stdio: 'ignore' });
    const values = { ...dummy, pfxBase64: fs.readFileSync(`${dir}/test.pfx`).toString('base64'), passphrase: 'local-test' };
    const saved = await call('settingsSave', { environment: 'production', version: 'legacy', values, account: { agency: '1234' } });
    assert.equal(saved.paymentsEnabled, false);
    assert.equal(saved.stored.pfxBase64, true);
    assert.ok(!JSON.stringify(saved).includes(values.pfxBase64));
    const again = await call('settingsSave', { environment: 'production', version: saved.version, values: { clientSecret: '' }, account: { agency: '5678' } });
    assert.equal(again.stored.clientSecret, true);
    assert.equal(again.account.agency, '5678');
    await assert.rejects(call('settingsSave', { environment: 'production', version: saved.version, values: {} }), e => e.code === 'aborted');
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test('historico resumido omite pagamentos e detalhes sao carregados sem enviar ao banco', async () => {
  const {batchId,batch}=await prepare();
  const beforeSubmit=submitCount, beforeRelease=releaseCount;
  const history=await call('list',{summariesOnly:true});
  const summary=history.batches.find(b=>b.id===batch.id);
  assert.ok(summary);
  assert.equal(summary.paymentCount,1);
  assert.equal(summary.summaryOnly,true);
  assert.deepEqual(summary.payments,[]);
  assert.equal(summary.bankResponse,undefined);
  assert.equal(summary.expenseSources,undefined);
  const full=await call('batchGet',{batchId});
  assert.equal(full.batch.payments.length,1);
  assert.equal(submitCount,beforeSubmit);
  assert.equal(releaseCount,beforeRelease);
  await assert.rejects(call('batchGet',{batchId,tenantId:tenantB}),e=>e.code==='permission-denied');
});
