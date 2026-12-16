const {test}=require('node:test');
const assert=require('node:assert/strict');
const {endpointKeyFromUrl,sanitizeErrorMessage,cacheObservationFields,integrationFailureFields}=require('../lib/observability');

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

test('falha de integração mantém somente identificadores estruturados e seguros',()=>{
  const fields=integrationFailureFields({source:'investsus-fns',targetId:'202643600007',failureId:'a'.repeat(20),failureCode:'HTTP_429_RATE_LIMITED',reason:'unavailable',connectorRunId:'run-2026-investsus-fns',retryAfterAt:123456});
  assert.deepEqual(fields,{source:'investsus-fns',targetId:'202643600007',failureId:'a'.repeat(20),failureCode:'HTTP_429_RATE_LIMITED',reason:'unavailable',connectorRunId:'run-2026-investsus-fns',retryAfterAt:123456});
  const rejected=integrationFailureFields({source:'FNS com token=segredo',targetId:'123.456.789-01',failureId:'segredo',failureCode:'texto livre',reason:'unavailable',connectorRunId:'https://x?token=segredo'});
  assert.ok(Object.values(rejected).every(value=>!String(value).includes('segredo')));
  assert.equal(integrationFailureFields({source:'investsus-fns',targetId:'202643600008',failureId:'b'.repeat(20),failureCode:'COLLECTION_BUDGET_DEFERRED',reason:'deferred',connectorRunId:'run-2'}).reason,'deferred');
  const semantic=integrationFailureFields({source:'siop',targetId:'2026',failureId:'c'.repeat(64),failureCode:'SIOP_GRAPHQL_ERROR',reason:'contract',connectorRunId:'run-2026-siop',apiCallId:'123e4567-e89b-12d3-a456-426614174000',stage:'response-validation'});
  assert.equal(semantic.apiCallId,'123e4567-e89b-12d3-a456-426614174000');
  assert.equal(semantic.stage,'response-validation');
  assert.equal(integrationFailureFields({source:'siop',targetId:'2026',failureId:'c'.repeat(64),failureCode:'SIOP_GRAPHQL_ERROR',reason:'contract',connectorRunId:'run-2026-siop',apiCallId:'Bearer secret.token'}).apiCallId,'invalid');
  assert.equal(integrationFailureFields({source:'siop',targetId:'2026',failureId:'c'.repeat(64),failureCode:'SIOP_GRAPHQL_ERROR',reason:'contract',connectorRunId:'run-2026-siop',stage:'Bearer secret.token'}).stage,'invalid');
});

test('telemetria do cache rejeita chave e estado que não sejam públicos',()=>{
  const fields=cacheObservationFields({cacheHit:true,cacheAgeMs:100,staleServed:false,refreshReason:'Bearer segredo',refreshKey:'token-secret',sourceStatus:'token-secret',recordsRead:1,recordsWritten:0,durationMs:2});
  assert.equal(fields.refreshKey,'invalid');assert.equal(fields.refreshReason,'unknown');assert.equal(fields.sourceStatus,'unknown');
  assert.doesNotMatch(JSON.stringify(fields),/segredo|token-secret/);
});


test('endpoint não registra segmentos livres com nome ou token alfabético',()=>{
  const endpoint=endpointKeyFromUrl('https://consultafns.saude.gov.br/recursos/JoaoSilva/segredoAlfabetico?token=synthetic');
  assert.doesNotMatch(endpoint,/JoaoSilva|segredoAlfabetico|synthetic/);
});
