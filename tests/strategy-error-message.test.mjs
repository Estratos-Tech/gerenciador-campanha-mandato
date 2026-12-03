import assert from 'node:assert/strict';
import test from 'node:test';
import { strategyErrorMessage } from '../lib/strategy-error-message.mjs';

test('troca erros internos genéricos pela orientação da operação', () => {
  const fallback = 'Não foi possível carregar as estratégias.';
  assert.equal(strategyErrorMessage(new Error('internal [0]'), fallback), fallback);
  assert.equal(strategyErrorMessage('FirebaseError: functions/internal', fallback), fallback);
  assert.equal(strategyErrorMessage(null, fallback), fallback);
});

test('mantém mensagens específicas devolvidas pela operação', () => {
  assert.equal(
    strategyErrorMessage(new Error('FirebaseError: A conta do Instagram precisa ser reconectada.'), 'Erro genérico.'),
    'A conta do Instagram precisa ser reconectada.',
  );
});
