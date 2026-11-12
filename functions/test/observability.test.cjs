const {test}=require('node:test');
const assert=require('node:assert/strict');
const {endpointKeyFromUrl,sanitizeErrorMessage}=require('../lib/observability');

test('endpoint observável remove query e normaliza identificadores',()=>{
  const endpoint=endpointKeyFromUrl('https://api.portaldatransparencia.gov.br/api-de-dados/emendas/documentos/202612345678?chave=segredo&nome=Pessoa');
  assert.equal(endpoint,'api.portaldatransparencia.gov.br/api-de-dados/emendas/documentos/:id');
  assert.doesNotMatch(endpoint,/segredo|Pessoa|chave/);
});

test('mensagem observável remove query, autenticação e CPF',()=>{
  const message=sanitizeErrorMessage(new Error('Falha https://fonte.test/x?token=abc Bearer secret.token para 123.456.789-01'));
  assert.doesNotMatch(message,/abc|secret\.token|123\.456\.789-01/);
  assert.match(message,/\[REDACTED\]/);
});
