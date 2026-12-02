const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const original = globalThis.fetch;
const calls = [];
globalThis.fetch = async (input, init = {}) => { calls.push(init.signal); return new Response('synthetic'); };
const { withOfficialSourceRead } = require('../lib/official-source-read-context');
after(() => { globalThis.fetch = original; });

test('cancelar uma consulta aborta seu transporte sem alterar requisições externas ao escopo', async () => {
  const controller = new AbortController();
  await withOfficialSourceRead(controller.signal, () => fetch('https://www.sinj.df.gov.br/synthetic'));
  const signal = calls.at(-1); controller.abort(); assert.equal(signal.aborted, true);
  await fetch('https://www.sinj.df.gov.br/outside'); assert.equal(calls.at(-1), undefined);
});

test('uma consulta não cancela outra nem a autenticação técnica compartilhada do INLABS', async () => {
  const first = new AbortController(), second = new AbortController();
  await withOfficialSourceRead(first.signal, () => fetch('https://inlabs.in.gov.br/index.php?p=2026-11-25'));
  const firstSignal = calls.at(-1);
  await withOfficialSourceRead(second.signal, () => fetch('https://inlabs.in.gov.br/index.php?p=2026-11-26'));
  const secondSignal = calls.at(-1);
  await withOfficialSourceRead(first.signal, () => fetch('https://inlabs.in.gov.br/logar.php', { method: 'POST' }));
  const loginSignal = calls.at(-1);
  first.abort(); assert.equal(firstSignal.aborted, true); assert.equal(secondSignal.aborted, false); assert.equal(loginSignal, undefined);
});
