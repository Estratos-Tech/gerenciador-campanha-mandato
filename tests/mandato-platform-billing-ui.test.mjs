import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../lib/mandato-platform-billing-design.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { platformAreaForPath, billingError, brl, newOperationId } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);

test('Administração da plataforma resolve as três rotas e mantém rotas desconhecidas fechadas', () => {
  assert.equal(platformAreaForPath('/administracao-plataforma'), 'Gabinetes');
  assert.equal(platformAreaForPath('/administracao-plataforma/planos?tab=ativos'), 'Planos');
  assert.equal(platformAreaForPath('/administracao-plataforma/faturamento/#competencias'), 'Faturamento');
  assert.equal(platformAreaForPath('/administracao-plataforma/gabinetes/'), 'Gabinetes');
  assert.equal(platformAreaForPath('/administracao-plataforma-externa'), null);
  assert.equal(platformAreaForPath('/administracao-plataforma/desconhecida'), null);
});

test('mensagens de operação preservam limites de autorização e estado financeiro', () => {
  assert.match(billingError({ details: { reason: 'PAYMENT_EXCEEDS_BALANCE' } }), /ultrapassa o saldo/);
  assert.match(billingError({ details: { reason: 'OFFICIAL_IDENTITY_ALREADY_BOUND' } }), /já está vinculada/);
  assert.match(billingError({ details: { reason: 'ACTION_FORBIDDEN' } }), /não pode executar/);
  assert.equal(brl(12345), 'R$ 123,45');
});

test('cada operação mutável recebe uma referência UUID para consulta idempotente', () => {
  assert.match(newOperationId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
