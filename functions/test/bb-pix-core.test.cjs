const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BbSandboxClient, BbError, BB_TEST_API, BB_TEST_OAUTH, validatePayments, validateDate, buildPixPayload, parseBankJson, missingConfiguration, paymentOccurrences } = require('../lib/bb-pix-core.js');
const officialSchema = require('./fixtures/bb-pix-request-schema.json').schema;
const config = { clientId: 'test-client', clientSecret: 'secret-test-only', appKey: 'app-test-only', pfxBase64: Buffer.from('test-pfx').toString('base64'), passphrase: 'test-pass' };
const payments = [
  { keyType: 'phone', key: '11985732102', amountCents: 100 },
  { keyType: 'email', key: 'hmtestes2@bb.com.br', amountCents: 250 },
  { keyType: 'cpfCnpj', key: '92037500000116', amountCents: 300 },
  { keyType: 'cpfCnpj', key: '28779295827', amountCents: 400 },
  { keyType: 'random', key: '9e881f18-cc66-4fc7-8f2c-a795dbb2bfc1', amountCents: 500 },
];

function checkSchema(value, schema) {
  if (schema.type === 'object') {
    assert.equal(typeof value, 'object');
    for (const key of schema.required || []) assert.ok(key in value, `Campo obrigatório: ${key}`);
    for (const [key, field] of Object.entries(value)) { assert.ok(schema.properties[key], `Campo inesperado: ${key}`); checkSchema(field, schema.properties[key]); }
  } else if (schema.type === 'array') {
    assert.ok(Array.isArray(value));
    assert.ok(value.length <= schema.maxItems);
    for (const item of value) checkSchema(item, schema.items);
  } else if (schema.type === 'integer') {
    assert.ok(Number.isSafeInteger(value));
    if (schema.format === 'int32') assert.ok(value <= 2147483647);
  } else if (schema.type === 'number') {
    assert.ok(Number.isFinite(value));
  } else if (schema.type === 'string') {
    assert.equal(typeof value, 'string');
    if (schema.maxLength) assert.ok(value.length <= schema.maxLength);
  }
}

test('payload segue o esquema oficial 1.2.1 e cobre os quatro tipos de chave', () => {
  const payload = buildPixPayload(1234567, '2026-10-16', validatePayments(payments));
  checkSchema(payload, officialSchema);
  assert.equal(payload.listaTransferencias[0].data, 16102026);
  assert.equal(payload.listaTransferencias[1].valor, 2.5);
  assert.equal(payload.listaTransferencias[0].telefone, 985732102);
  assert.equal(payload.listaTransferencias[2].cnpj, '92037500000116');
  assert.equal(payload.listaTransferencias[3].cpf, 28779295827);
  assert.equal(payload.listaTransferencias[4].formaIdentificacao, 4);
  assert.equal(payload.contaCorrenteDebito, 99738672);
});

test('IDs bancários de 17 dígitos não são arredondados, inclusive nos arrays', () => {
  const parsed = parseBankJson('{"id":90001210123456001,"list":[99999999999999999,1.25],"message":"90001210123456001 \\"abc\\"","cpf":28779295827}');
  assert.equal(parsed.id, '90001210123456001');
  assert.equal(parsed.list[0], '99999999999999999');
  assert.equal(parsed.list[1], 1.25);
  assert.equal(parsed.cpf, 28779295827);
  assert.equal(parsed.message, '90001210123456001 "abc"');
});

test('sandbox recusa favorecidos reais, duplicatas e valores inválidos', () => {
  for (const amountCents of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) assert.throws(() => validatePayments([{ ...payments[0], amountCents }]), BbError);
  assert.throws(() => validatePayments([{ ...payments[0], key: '61999999999' }]), /fictícias/);
  assert.throws(() => validatePayments([payments[0], payments[0]]), /repetida/);
  assert.throws(() => validatePayments([]));
  assert.throws(() => validatePayments(Array(321).fill(payments[0])));
  assert.throws(() => validatePayments([{ ...payments[0], keyType: '__proto__' }]));
});

test('datas usam São Paulo, validam calendário e o limite de agendamento', () => {
  const now = new Date('2026-10-17T01:00:00Z'); // ainda 16/10 em Brasília
  assert.equal(validateDate('2026-10-16', now), '2026-10-16');
  assert.throws(() => validateDate('2026-10-15', now));
  assert.throws(() => validateDate('2026-02-30', now));
  assert.throws(() => validateDate('2027-10-16', now));
  assert.throws(() => buildPixPayload(10000000, '2026-10-16', payments));
});

test('OAuth e HTTPS usam apenas hosts sandbox e preservam retorno BB', async () => {
  const calls = [];
  const client = new BbSandboxClient(config, async (url, options) => {
    calls.push({ url, ...options });
    if (url.href === BB_TEST_OAUTH) return { status: 200, text: '{"access_token":"test-token"}' };
    return { status: 200, text: '{"numeroRequisicao":1234567,"listaTransferencias":[{"identificadorPagamento":90001210123456001}]}' };
  });
  const result = await client.call('/lotes-transferencias-pix', 'POST', buildPixPayload(1234567, '2026-10-16', payments));
  assert.equal(result.listaTransferencias[0].identificadorPagamento, '90001210123456001');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers.Authorization, `Basic ${Buffer.from('test-client:secret-test-only').toString('base64')}`);
  assert.ok(calls[0].body.includes('grant_type=client_credentials'));
  assert.equal(calls[1].url.origin, new URL(BB_TEST_API).origin);
  assert.equal(calls[1].url.searchParams.get('gw-dev-app-key'), config.appKey);
  assert.equal(calls[0].pfx, undefined);
  assert.equal(calls[1].pfx.toString(), 'test-pfx');
  assert.equal(calls[1].passphrase, 'test-pass');
  assert.equal(calls[1].key, undefined);
  assert.equal(calls[1].headers.Authorization, 'Bearer test-token');
  await assert.rejects(client.call('https://api.bb.com.br/anything'), /não permitida/);
});

test('resposta de erro não expõe segredos nem faz retry de POST', async () => {
  let count = 0;
  const client = new BbSandboxClient(config, async (url) => {
    count++;
    if (url.href === BB_TEST_OAUTH) return { status: 200, text: '{"access_token":"token-test"}' };
    return { status: 500, text: JSON.stringify({ errors: [{ codigo: '42', mensagem: config.clientSecret, url: `?gw-dev-app-key=${config.appKey}` }] }) };
  });
  await assert.rejects(client.call('/lotes-transferencias-pix', 'POST', {}), (error) => {
    assert.equal(error.httpStatus, 500);
    assert.ok(!error.message.includes(config.clientSecret));
    assert.ok(!error.message.includes(config.appKey));
    return true;
  });
  assert.equal(count, 2);
});

test('sandbox exige configuração A1 e trata credenciais inválidas', async () => {
  const client = new BbSandboxClient(config, async (url) => url.href === BB_TEST_OAUTH ? { status: 200, text: '{"access_token":"test"}' } : { status: 200, text: '{}' });
  await client.call('/proximos-numeros-requisicao');
  assert.deepEqual(missingConfiguration(config), []);
  assert.deepEqual(missingConfiguration({}), ['clientId', 'clientSecret', 'appKey', 'pfxBase64', 'passphrase']);
  assert.equal(new URL(BB_TEST_API).hostname, 'pagamentos-lote.mtls.api.hm.bb.com.br');
  assert.equal(new URL(BB_TEST_OAUTH).hostname, 'oauth.hm.bb.com.br');
  const invalid = new BbSandboxClient(config, async () => ({ status: 401, text: '{"error":"invalid_client","client_secret":"never-echo"}' }));
  await assert.rejects(invalid.authenticate(), (error) => !error.message.includes('never-echo') && error.httpStatus === 401);
});

test('consulta inclui a conta fictícia e não aceita IDs arredondados', async () => {
  let query;
  const client = new BbSandboxClient(config, async (url) => {
    if (url.href === BB_TEST_OAUTH) return { status: 200, text: '{"access_token":"test"}' };
    query = url.searchParams;
    return { status: 200, text: '{}' };
  });
  await client.call('/lotes-transferencias-pix/1234567/solicitacao');
  assert.equal(query.get('agencia'), '1607');
  assert.equal(query.get('contaCorrente'), '99738672');
  await assert.rejects(client.call('/pix/NaN/comprovante'));
});

test('reutiliza token entre clientes concorrentes e renova depois da expiração', async () => {
  let authentications = 0;
  const sharedTransport = async (url) => {
    if (url.href === BB_TEST_OAUTH) { authentications++; await new Promise(resolve => setTimeout(resolve, 10)); return {status:200,text:'{"access_token":"shared-test","expires_in":600}'}; }
    return {status:200,text:'{}'};
  };
  await Promise.all([new BbSandboxClient(config, sharedTransport).call('/proximos-numeros-requisicao'), new BbSandboxClient(config, sharedTransport).call('/proximos-numeros-requisicao')]);
  assert.equal(authentications, 1);
  let expiredRequests = 0;
  const expiredTransport = async () => { expiredRequests++; return {status:200,text:'{"access_token":"expired-test","expires_in":0}'}; };
  const expired = new BbSandboxClient(config, expiredTransport);
  await expired.authenticate(); await expired.authenticate();
  assert.equal(expiredRequests, 2);
});

test('401 invalida o token sem repetir automaticamente o pagamento', async () => {
  let authentications = 0; let submissions = 0;
  const transport = async (url) => {
    if (url.href === BB_TEST_OAUTH) { authentications++; return {status:200,text:'{"access_token":"test","expires_in":600}'}; }
    submissions++; return {status:401,text:'{"errors":[{"codigo":"401"}]}'};
  };
  const client = new BbSandboxClient(config, transport);
  await assert.rejects(client.call('/lotes-transferencias-pix','POST',{}));
  assert.equal(submissions,1);
  await client.authenticate();
  assert.equal(authentications,2);
});

test('recusa de autorização do certificado informa a pendência sem expor material privado', async () => {
  const client = new BbSandboxClient(config, async (url) => url.href === BB_TEST_OAUTH
    ? { status: 200, text: '{"access_token":"test"}' }
    : { status: 403, text: '{"message":"Certificate is not allowed to call this resource method","private":"never-echo"}' });
  await assert.rejects(client.call('/proximos-numeros-requisicao'), (error) => {
    assert.equal(error.httpStatus, 403);
    assert.match(error.message, /cadeia pública/);
    assert.ok(!error.message.includes('never-echo'));
    assert.ok(!error.message.includes(config.passphrase));
    return true;
  });
});

test('erros do BB em português preservam o código sem expor conteúdo bruto', async () => {
  const client = new BbSandboxClient(config, async (url) => url.href === BB_TEST_OAUTH
    ? { status: 200, text: '{"access_token":"test-token"}' }
    : { status: 400, text: JSON.stringify({ erros: [{ codigo: '21001', mensagem: 'SECRET-NOT-FOR-CLIENT', ocorrencia: 'PRIVATE' }] }) });
  await assert.rejects(client.call('/pix/90000000000000001/comprovante'), e => {
    assert.equal(e.bankCode, '21001'); assert.match(e.message, /21001/); assert.ok(!e.message.includes('SECRET')); return true;
  });
});


test('consulta Pix pede motivos adicionais e preserva rejeições sem inventar descrição', async () => {
  const calls = [];
  const client = new BbSandboxClient(config, async (url) => {
    if (url.href === BB_TEST_OAUTH) return { status: 200, text: '{"access_token":"test"}' };
    calls.push(url);
    return { status: 200, text: '{"estadoPagamento":"REJEITADO","listaDevolucao":[{"codigoMotivo":335}]}' };
  });
  const response = await client.call('/pix/90025555731030001');
  assert.equal(calls[0].searchParams.get('camposExtras'), 'listaDevolucao');
  assert.equal(paymentOccurrences(response), 'Código BB 335 — Pix não efetivado');
  await client.call('/pix/90025555731030001/comprovante');
  assert.equal(calls[1].searchParams.has('camposExtras'), false);
  assert.equal(paymentOccurrences({listaDevolucao:[{codigoMotivo:335},{codigoMotivo:335},{codigoMotivo:999},{codigoMotivo:'secret'}]}), 'Código BB 335 — Pix não efetivado; Código BB 999 — Consultar o Banco para detalhar o erro');
});


test('Pix por dados bancários limita destino à conta fictícia e simula despesas separadas', () => {
  const { expenseTestPayments } = require('../lib/payment-expenses.js');
  const rows = expenseTestPayments([{ amountCents: 100 }, { amountCents: 250 }]);
  assert.throws(() => validatePayments(rows), /repetida/);
  const payload = buildPixPayload(123, '2026-10-16', validatePayments(rows, true));
  checkSchema(payload, officialSchema);
  assert.deepEqual(payload.listaTransferencias.map(x => x.valor), [1, 2.5]);
  for (const row of payload.listaTransferencias) {
    assert.equal(row.formaIdentificacao, 5); assert.equal(row.agencia, 4267);
    assert.equal(row.conta, 1704959); assert.equal(row.cpf, 28779295827);
  }
  assert.equal(payload.listaTransferencias.length, 2);
  assert.equal(payload.listaTransferencias[0].documentoCredito, undefined);
  assert.equal(payload.listaTransferencias[0].descricaoPagamentoInstantaneo, undefined);
  assert.throws(() => validatePayments([{keyType:'account',key:'conta-real',amountCents:100}], true));
});


test('envio padrão por conta reproduz o payload mínimo que concluiu no BB', () => {
  const payload = buildPixPayload(25557, '2026-10-16', [{keyType:'account',key:'bb-4267-1704959-8',amountCents:100}]);
  assert.deepEqual(payload.listaTransferencias[0], {data:16102026,valor:1,descricaoPagamento:'TESTE SANDBOX',formaIdentificacao:5,numeroCOMPE:'1',tipoConta:1,agencia:4267,conta:1704959,digitoVerificadorConta:'8',cpf:28779295827});
  const email = buildPixPayload(25557, '2026-10-16', [{keyType:'email',key:'testqrcode01@bb.com.br',amountCents:100}]);
  assert.equal(email.listaTransferencias[0].cpf, undefined);
  assert.equal(email.listaTransferencias[0].cnpj, undefined);
});
