const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8180') throw Error('Somente emulador 127.0.0.1:8180.');
process.env.GCLOUD_PROJECT = 'demo-campanha-bb';
const sources = require('../lib/shorthand-sources');
const originalCollector = sources.collectShorthandDay;
let collect = async () => { throw Error('Coleta inesperada: fixtures devem usar cache.'); };
sources.collectShorthandDay = (...args) => collect(...args);
const { handleShorthandNotes: handle, pollShorthandNotes } = require('../lib/shorthand-notes');
const { baselineWindow } = require('../lib/shorthand-core');
const { getFirestore } = require('firebase-admin/firestore');
const db = getFirestore();
const prefix = `shorthand-${randomUUID()}`;
const tenantId = `${prefix}-a`, other = `${prefix}-b`, uid = `${prefix}-user`;
const parliamentarian = { source: 'camara', id: '123', name: `José ${prefix}` };
const tenant = { status: 'active', systemMode: 'mandate', parliamentarian };
const profile = { active: true, role: 'admin', tenantId };
const window = baselineWindow();
const dates = [...window.days].reverse();
const saved = new Map();
const ownedNotes = new Set();
const req = (notesAction, data = {}) => ({ auth: { uid, token: { email: 'shorthand@example.test' } }, data: { tenantId, notesAction, ...data } });
const call = (action, data) => handle(req(action, data));
const dayRef = (date, source) => db.collection('shorthandDays').doc(`${date}_${source}`);
const root = identity => db.collection('shorthandClients').doc(tenantId).collection('identities').doc(identity);
const cached = (date, source) => ({ date, source, status: 'ok', message: '', checkedAt: new Date().toISOString(), retryAt: Date.now() + 86400000 });
async function remember(ref) {
  if (!saved.has(ref.path)) saved.set(ref.path, (await ref.get()).data());
}
function note(date, source, label, text) {
  const id = createHash('sha256').update(`${prefix}:${label}`).digest('hex');
  const value = { id, date, source, title: `${prefix}-${label}`, url: 'https://escriba.camara.leg.br/', text };
  ownedNotes.add(`${date}_${source}_${id}`);
  return value;
}
async function seedNote(value) {
  await db.collection('shorthandNotes').doc(`${value.date}_${value.source}_${value.id}`).set(value);
}

test('shorthand handler: integração sequencial com Firestore', { concurrency: false }, async t => {
  try {
    await db.collection('users').doc(uid).set(profile);
    await db.collection('tenants').doc(tenantId).set(tenant);
    await db.collection('tenants').doc(other).set(tenant);
    for (const date of window.days) for (const source of ['camara', 'senado']) {
      const ref = dayRef(date, source);
      await remember(ref);
      await ref.set(cached(date, source));
    }

    await t.test('autorização: autenticação, tenant, papel, atividade, território, campanha e TSE', async () => {
      await assert.rejects(handle({ data: req('state').data }), { code: 'unauthenticated' });
      await assert.rejects(call('state', { tenantId: other }), { code: 'permission-denied' });
      await assert.rejects(call('state', { tenantId: '../invalid' }), { code: 'invalid-argument' });
      for (const change of [{ role: 'viewer' }, { active: false }, { accessScope: 'territory_agenda' }]) {
        await db.collection('users').doc(uid).set({ ...profile, ...change });
        await assert.rejects(call('state'), { code: 'permission-denied' });
      }
      await db.collection('users').doc(uid).set(profile);
      for (const change of [{ status: 'inactive' }, { systemMode: 'campaign' }, { parliamentarian: { ...parliamentarian, source: 'tse' } }, { parliamentarian: null }]) {
        await db.collection('tenants').doc(tenantId).set({ ...tenant, ...change });
        await assert.rejects(call('state'), { code: 'failed-precondition' });
      }
      await db.collection('tenants').doc(tenantId).set(tenant);
      await assert.rejects(call('invalid'), { code: 'invalid-argument' });
    });

    let identity;
    const first = note(dates[0], 'camara', 'mentions', `${parliamentarian.name} defende educação e saúde. ${parliamentarian.name}.`);
    await seedNote(first);
    const firstId = `${first.date}_${first.source}_${first.id}`;
    await t.test('baseline 60, cache sem HTTP e ordem dos pendentes mais recentes Câmara/Senado', async () => {
      const initial = await call('state');
      identity = initial.identity;
      assert.match(identity, /^[a-f0-9]{64}$/);
      assert.deepEqual(initial.progress, { completed: 0, total: 60 });
      const order = [];
      for (let i = 0; i < 60; i++) {
        const state = await call('sync');
        assert.equal(state.progress.completed, i + 1);
        const keys = state.days.map(day => `${day.date}_${day.source}`);
        const added = keys.filter(key => !order.includes(key));
        assert.equal(added.length, 1);
        order.push(added[0]);
      }
      assert.deepEqual(order, dates.flatMap(date => [`${date}_camara`, `${date}_senado`]));
      const state = await call('state');
      const alert = state.alerts.find(row => row.id === firstId);
      assert.equal(alert.count, 2);
      assert.equal(alert.read, false);
      assert.equal(state.unread, state.alerts.filter(row => !row.read).length);
      assert.equal(alert.text, undefined);
    });

    async function revisit() {
      await root(identity).collection('days').doc(`${first.date}_camara`).delete();
      return call('sync');
    }
    await t.test('deduplicação, leitura preservada e aumento de count volta a unread', async () => {
      await call('read', { id: firstId });
      let state = await revisit();
      assert.equal(state.alerts.filter(row => row.id === firstId).length, 1);
      assert.equal(state.alerts.find(row => row.id === firstId).read, true);
      await seedNote({ ...first, text: `${first.text} ${parliamentarian.name}.` });
      state = await revisit();
      assert.equal(state.alerts.find(row => row.id === firstId).count, 3);
      assert.equal(state.alerts.find(row => row.id === firstId).read, false);
      await assert.rejects(call('read', { id: 'invalid' }), { code: 'invalid-argument' });
    });

    await t.test('retry vencido não fica preso atrás de um sucesso antigo ainda em cache', async () => {
      const healthy = { ...cached(dates[2], 'camara'), checkedAt: '2001-01-01T00:00:00.000Z' };
      const failed = { ...cached(dates[2], 'senado'), status: 'error', retryAt: 0, checkedAt: '2002-01-01T00:00:00.000Z' };
      for (const value of [healthy, failed]) {
        await dayRef(value.date, value.source).set(value);
        await root(identity).collection('days').doc(`${value.date}_${value.source}`).set(value);
      }
      const calls = [];
      collect = async (source, date) => { calls.push([source, date]); return { status: 'ok', message: 'Recuperado', notes: [], events: [] }; };
      const state = await call('sync');
      assert.deepEqual(calls, [['senado', dates[2]]]);
      assert.equal(state.days.find(day => day.date === dates[2] && day.source === 'senado').status, 'ok');
      assert.equal(state.progress.completed, 60);
      collect = async () => { throw Error('Coleta inesperada'); };
    });

    await t.test('falha reportada pelo coletor marca error sem apagar notas ou leitura', async () => {
      await call('read', { id: firstId });
      await dayRef(first.date, first.source).update({ retryAt: 0 });
      const calls = [];
      collect = async (source, date) => { calls.push([source, date]); return { status: 'error', message: 'Fonte indisponível', notes: [], events: [] }; };
      const state = await revisit();
      assert.deepEqual(calls, [['camara', first.date]]);
      assert.equal(state.days.find(day => day.date === first.date && day.source === 'camara').status, 'error');
      assert.equal((await db.collection('shorthandNotes').doc(firstId).get()).exists, true);
      assert.equal(state.alerts.find(row => row.id === firstId).read, true);
      collect = async () => { throw Error('Coleta inesperada'); };
    });

    await t.test('parser real: esquema Senado inválido preserva notas/alertas/leitura; vazio completo reconcilia', async () => {
      const date = dates[1];
      const previous = note(date, 'senado', 'schema-previous', `${parliamentarian.name} preservado.`);
      const previousId = `${date}_senado_${previous.id}`;
      await seedNote(previous);
      await root(identity).collection('days').doc(`${date}_senado`).delete();
      await call('sync'); // Generate and mark the previous alert before exercising the real importer.
      await call('read', { id: previousId });
      const originalFetch = global.fetch;
      const plenary = { Data: date, CodigoSessao: '987654', Realizada: { Status: 'Sim' } };
      const committee = { dataInicio: date, codigo: '987655', realizada: true };
      const good = { sessao: { Sessao: [plenary] }, reuniao: { reuniao: [committee] } };
      const generated = sources.splitShorthandNote({ source: 'senado', date, title: '', url: '', text: 'x' }, 'sessao-987654')
        .concat(sources.splitShorthandNote({ source: 'senado', date, title: '', url: '', text: 'x' }, 'reuniao-987655'));
      for (const value of generated) ownedNotes.add(`${date}_senado_${value.id}`);
      try {
        collect = (...args) => originalCollector(...args);
        const scenarios = [
          { broken: ['sessao'], nonempty: true, status: 'partial', count: 1 },
          { broken: ['reuniao'], nonempty: true, status: 'partial', count: 1 },
          { broken: ['sessao'], nonempty: false, status: 'partial', count: 0 },
          { broken: ['sessao', 'reuniao'], nonempty: false, status: 'error', count: 0 },
        ];
        for (const scenario of scenarios) {
          let transcriptCalls = 0;
          global.fetch = async input => {
            const url = new URL(input);
            assert.equal(url.hostname, 'legis.senado.leg.br');
            let payload;
            if (url.pathname.includes('/agenda/')) {
              const kind = url.pathname.includes('/plenario/') ? 'sessao' : 'reuniao';
              const container = scenario.broken.includes(kind) ? { renamed: [] }
                : scenario.nonempty ? good[kind] : { [kind === 'sessao' ? 'Sessao' : 'reuniao']: [] };
              payload = { [kind === 'sessao' ? 'AgendaPlenario' : 'AgendaReuniao']: {
                [kind === 'sessao' ? 'Sessoes' : 'reunioes']: container,
              } };
            } else {
              assert.match(url.pathname, /\/taquigrafia\/notas\/(sessao\/987654|reuniao\/987655)$/);
              transcriptCalls++;
              payload = { notasTaquigraficas: { data: date, quartos: [{ sequencia: 1, etapa: '3', texto: `${parliamentarian.name} novo.` }] } };
            }
            return new Response(JSON.stringify(payload));
          };
          await dayRef(date, 'senado').update({ retryAt: 0 });
          await root(identity).collection('days').doc(`${date}_senado`).delete();
          const state = await call('sync');
          assert.equal(transcriptCalls, scenario.count);
          assert.equal(state.days.find(day => day.date === date && day.source === 'senado').status, scenario.status);
          assert.equal((await dayRef(date, 'senado').get()).data().status, scenario.status);
          assert.deepEqual((await db.collection('shorthandNotes').doc(previousId).get()).data(), previous);
          assert.equal(state.alerts.find(row => row.id === previousId).read, true);
          assert.equal(state.alerts.find(row => row.id === previousId).count, 1);
          assert.equal((await call('search', { query: 'preservado', source: 'senado' })).partial, true);
          if (scenario.nonempty) {
            const kind = scenario.broken[0] === 'sessao' ? 'reuniao' : 'sessao';
            const id = generated[kind === 'sessao' ? 0 : 1].id;
            assert.equal((await db.collection('shorthandNotes').doc(`${date}_senado_${id}`).get()).exists, true);
            assert.ok(state.alerts.some(row => row.id === `${date}_senado_${id}`));
          }
        }
        for (const plenaryEmpty of [
          { Metadados: { VersaoServico: '2', Versao: 'fixture', DescricaoDataSet: 'fixture' } },
          { Sessoes: '' },
          { Sessoes: { Sessao: [] } },
        ]) {
          await seedNote(previous);
          // Recreate the obsolete alert so every supported empty form tests deletion.
          await root(identity).collection('alerts').doc(previousId).set({ ...previous, noteId: previousId, count: 1, read: true });
          global.fetch = async input => {
            const url = new URL(input);
            assert.equal(url.hostname, 'legis.senado.leg.br');
            assert.match(url.pathname, /\/agenda\//);
            return new Response(JSON.stringify(url.pathname.includes('/plenario/')
              ? { AgendaPlenario: plenaryEmpty } : { AgendaReuniao: { reunioes: { reuniao: [] } } }));
          };
          await dayRef(date, 'senado').update({ retryAt: 0 });
          await root(identity).collection('days').doc(`${date}_senado`).delete();
          const state = await call('sync');
          assert.equal(state.days.find(day => day.date === date && day.source === 'senado').status, 'ok');
          for (const id of [previousId, ...generated.map(value => `${date}_senado_${value.id}`)]) {
            assert.equal((await db.collection('shorthandNotes').doc(id).get()).exists, false);
            assert.equal((await root(identity).collection('alerts').doc(id).get()).exists, false);
          }
        }
      } finally {
        global.fetch = originalFetch;
        collect = async () => { throw Error('Coleta inesperada'); };
      }
    });

    await t.test('eventos completos substituem partes no dia parcial; incompletos preservam snapshot', async () => {
      const date = dates[3], eventId = 'sessao-876541', failedId = 'reuniao-876541';
      const url = 'https://legis.senado.leg.br/dadosabertos/taquigrafia/notas/sessao/876541?v=1';
      const marker = `tail${prefix.replaceAll('-', '')}`;
      const split = text => sources.splitShorthandNote({ source: 'senado', date, title: 'Sessão', url, text }, eventId);
      const old = split(`${parliamentarian.name} ${'x'.repeat(150000)} ${marker} ${parliamentarian.name}`);
      assert.equal(old.length, 2);
      const failed = sources.splitShorthandNote({ source: 'senado', date, title: 'B', url: url.replace('/sessao/', '/reuniao/'), text: `${parliamentarian.name} B preservado` }, failedId)[0];
      const legacy = note(date, 'senado', 'known-legacy', parliamentarian.name);
      legacy.url = url;
      const unknown = [
        `${url}#fragment`, `${url}&extra=1`, url.replace('https:', 'http:'),
        url.replace('https://', 'https://user@'), url.replace('.br/', '.br:443/'),
        url.replace('/sessao/', '/reuniao/'),
      ].map((link, i) => ({ ...note(date, 'senado', `unknown-${i}`, parliamentarian.name), url: link }));
      const invalidMeta = { ...note(date, 'senado', 'invalid-event-id', parliamentarian.name), url, eventId: '876541' };
      const otherDate = { ...old[1], date: dates[4] };
      const otherSource = { ...old[1], source: 'camara' };
      const initial = [...old, failed, legacy, ...unknown, invalidMeta, otherDate, otherSource];
      const key = value => `${value.date}_${value.source}_${value.id}`;
      for (const value of initial) { ownedNotes.add(key(value)); await seedNote(value); }
      const refresh = async () => {
        await dayRef(date, 'senado').update({ retryAt: 0 });
        await root(identity).collection('days').doc(`${date}_senado`).delete();
        return call('sync');
      };
      await root(identity).collection('days').doc(`${date}_senado`).delete();
      await call('sync');
      await call('read', { id: key(failed) });
      const failedAlert = (await root(identity).collection('alerts').doc(key(failed)).get()).data();
      const originalFetch = global.fetch;
      let text = 'Transcrição revisada sem a menção anterior.', etapa = '3', chained = false, realized = true;
      try {
        collect = (...args) => originalCollector(...args);
        global.fetch = async input => {
          const u = new URL(input);
          assert.equal(u.hostname, 'legis.senado.leg.br');
          if (u.pathname.includes('/agenda/')) return new Response(JSON.stringify(u.pathname.includes('/plenario/')
            ? { AgendaPlenario: { Sessoes: { Sessao: [{ Data: date, CodigoSessao: '876541', Realizada: { Status: realized ? 'Sim' : 'Não' } }] } } }
            : { AgendaReuniao: { reunioes: { reuniao: [{ dataInicio: date, codigo: '876541', realizada: true }] } } }));
          if (u.pathname.endsWith('/reuniao/876541')) return new Response('', { status: 503 });
          assert.match(u.pathname, /\/notas\/sessao\/876541$/);
          return new Response(JSON.stringify({ notasTaquigraficas: { data: date,
            ...(chained ? { dadosSessao: { codigoEncontroContinuacao: '876542' } } : {}),
            quartos: [{ sequencia: 1, etapa, texto: text }] } }));
        };
        let state = await refresh();
        assert.equal(state.days.find(day => day.date === date && day.source === 'senado').status, 'partial');
        for (const value of [old[1], legacy]) {
          assert.equal((await db.collection('shorthandNotes').doc(key(value)).get()).exists, false);
          assert.equal((await root(identity).collection('alerts').doc(key(value)).get()).exists, false);
        }
        assert.deepEqual((await db.collection('shorthandNotes').doc(key(old[0])).get()).data(), split(text)[0]);
        assert.equal((await root(identity).collection('alerts').doc(key(old[0])).get()).exists, false);
        const tailSearch = await call('search', { query: marker, source: 'senado' });
        assert.ok(!tailSearch.rows.some(row => row.id === key(old[1])));
        assert.ok(tailSearch.rows.some(row => row.id === key(otherDate)));
        for (const value of [failed, ...unknown, invalidMeta, otherDate, otherSource]) {
          assert.deepEqual((await db.collection('shorthandNotes').doc(key(value)).get()).data(), value);
        }
        assert.equal(state.alerts.find(row => row.id === key(failed)).read, true);
        assert.equal(state.alerts.find(row => row.id === key(failed)).count, failedAlert.count);
        // Grow, then change boundaries while shrinking: no surplus part may survive.
        text = `${'y '.repeat(155000)}${marker} ${parliamentarian.name}`;
        const expanded = split(text);
        assert.equal(expanded.length, 3);
        for (const value of expanded) ownedNotes.add(key(value));
        await refresh();
        text = `${'redividido '.repeat(16000)}${parliamentarian.name}`;
        const replacement = split(text);
        assert.equal(replacement.length, 2);
        for (const value of replacement) ownedNotes.add(key(value));
        await refresh();
        for (const value of replacement) assert.deepEqual((await db.collection('shorthandNotes').doc(key(value)).get()).data(), value);
        assert.equal((await db.collection('shorthandNotes').doc(key(expanded[2])).get()).exists, false);
        assert.equal((await root(identity).collection('alerts').doc(key(expanded[2])).get()).exists, false);
        assert.ok(!(await call('search', { query: marker, source: 'senado' })).rows.some(row => row.date === date));
        await call('read', { id: key(replacement[1]) });
        const snapshot = await Promise.all(replacement.map(async value => (await db.collection('shorthandNotes').doc(key(value)).get()).data()));
        for (const mode of ['draft', 'chain', 'unconfirmed']) {
          etapa = mode === 'draft' ? '1' : '3'; chained = mode === 'chain'; realized = mode !== 'unconfirmed';
          text = `${parliamentarian.name} ${'z'.repeat(310000)}`;
          const unpublished = split(text);
          for (const value of unpublished) ownedNotes.add(key(value));
          await refresh();
          for (let i = 0; i < replacement.length; i++) assert.deepEqual((await db.collection('shorthandNotes').doc(key(replacement[i])).get()).data(), snapshot[i]);
          for (const value of unpublished.slice(replacement.length)) assert.equal((await db.collection('shorthandNotes').doc(key(value)).get()).exists, false);
          assert.equal((await root(identity).collection('alerts').doc(key(replacement[1])).get()).data().read, true);
          assert.equal((await root(identity).collection('alerts').doc(key(failed)).get()).data().read, true);
        }
      } finally {
        global.fetch = originalFetch;
        collect = async () => { throw Error('Coleta inesperada'); };
      }
    });

    await t.test('Câmara: revisão de legado reconcilia evento completo quando a próxima página falha', async () => {
      const date = dates[5], id = '876551', failedId = '876552';
      const url = `https://escriba.camara.leg.br/escriba-servicosweb/html/${id}`;
      const marker = `camara${prefix.replaceAll('-', '')}`;
      const old = sources.splitShorthandNote({ source: 'camara', date, title: 'Legado', url,
        text: `${'x'.repeat(150001)} ${marker} ${parliamentarian.name}` }, id).map(value => {
        const { eventId: _event, part: _part, ...legacy } = value;
        return legacy;
      });
      assert.equal(old.length, 2);
      const failed = sources.splitShorthandNote({ source: 'camara', date, title: 'Não descoberto',
        url: url.replace(id, failedId), text: `${parliamentarian.name} preservado` }, failedId)[0];
      const unknown = { ...note(date, 'camara', 'legacy-camara-unknown', parliamentarian.name), url: `${url}/` };
      const key = value => `${value.date}_${value.source}_${value.id}`;
      for (const value of [...old, failed, unknown]) { ownedNotes.add(key(value)); await seedNote(value); }
      await root(identity).collection('days').doc(`${date}_camara`).delete();
      await call('sync');
      await call('read', { id: key(failed) });
      const originalFetch = global.fetch;
      try {
        collect = (...args) => originalCollector(...args);
        global.fetch = async input => {
          const u = new URL(input);
          if (u.hostname === 'dadosabertos.camara.leg.br') {
            if (u.searchParams.get('pagina') === '2') return new Response('', { status: 503 });
            assert.equal(u.searchParams.get('pagina'), '1');
            const next = new URL(u); next.searchParams.set('pagina', '2');
            return new Response(JSON.stringify({ dados: [{ id, dataHoraInicio: `${date}T10:00:00`,
              situacao: 'Convocada', descricao: 'Câmara local' }], links: [{ rel: 'next', href: next.href }] }));
          }
          assert.equal(u.href, url);
          return new Response('<table><tr><td class="justificado">Texto revisado sem a menção antiga.</td></tr></table>');
        };
        await dayRef(date, 'camara').update({ retryAt: 0 });
        await root(identity).collection('days').doc(`${date}_camara`).delete();
        const state = await call('sync');
        assert.equal(state.days.find(day => day.date === date && day.source === 'camara').status, 'partial');
        assert.equal((await db.collection('shorthandNotes').doc(key(old[0])).get()).data().eventId, id);
        assert.equal((await db.collection('shorthandNotes').doc(key(old[1])).get()).exists, false);
        assert.equal((await root(identity).collection('alerts').doc(key(old[1])).get()).exists, false);
        assert.deepEqual((await db.collection('shorthandNotes').doc(key(failed)).get()).data(), failed);
        assert.deepEqual((await db.collection('shorthandNotes').doc(key(unknown)).get()).data(), unknown);
        assert.equal(state.alerts.find(row => row.id === key(failed)).read, true);
        assert.deepEqual((await call('search', { query: marker, source: 'camara' })).rows, []);
      } finally {
        global.fetch = originalFetch;
        collect = async () => { throw Error('Coleta inesperada'); };
      }
    });

    await t.test('troca de parlamentar isola identidade, leitura e cursor', async () => {
      await db.collection('tenants').doc(tenantId).update({ parliamentarian: { ...parliamentarian, name: `Maria ${prefix}` } });
      const state = await call('state');
      assert.notEqual(state.identity, identity);
      assert.deepEqual(state.alerts, []);
      assert.equal(state.progress.completed, 0);
      await assert.rejects(call('read', { id: firstId }), { code: 'not-found' });
      await db.collection('tenants').doc(tenantId).set(tenant);
      assert.equal((await call('state')).identity, identity);
    });

    await t.test('busca AND sem acento, filtro de fonte, páginas vazias e cursor vinculado', async () => {
      const term = prefix.replaceAll('-', '');
      const matching = note(dates[0], 'senado', 'search-match', `${term} Educação saúde`);
      await seedNote(matching);
      await seedNote(note(dates[0], 'senado', 'search-no-and', `${term} Educação`));
      const expectedContext = { tenantId, identity, window: { from: window.from, to: window.to } };
      const found = await call('search', { query: `${term} educacao saude`, source: 'senado',
        context: { tenantId: other, identity: 'client-supplied', window: { from: '1900-01-01', to: '1900-01-30' } } });
      assert.deepEqual(found.context, expectedContext);
      assert.equal(found.rows.length, 1);
      assert.equal(found.rows[0].id, `${matching.date}_senado_${matching.id}`);
      assert.equal(found.rows[0].text, undefined);
      assert.equal((await call('search', { query: `${term} educacao saude`, source: 'camara' })).rows.length, 0);
      const batch = db.batch();
      for (let i = 0; i < 301; i++) {
        const value = note(window.from, 'camara', `page-${i}`, 'Sem termos procurados.');
        batch.set(db.collection('shorthandNotes').doc(`${value.date}_camara_${value.id}`), value);
      }
      await batch.commit();
      const query = `${term} inexistente`;
      const page = await call('search', { query });
      assert.deepEqual(page.context, expectedContext);
      const cursorError = { code: 'invalid-argument', details: { reason: 'shorthand-search-cursor-invalid' } };
      assert.deepEqual(page.rows, []);
      assert.equal(page.scanned, 300);
      assert.ok(page.nextCursor);
      let cursor = page.nextCursor, iterations = 0;
      do {
        const next = await call('search', { query, cursor });
        assert.deepEqual(next.context, expectedContext);
        assert.deepEqual(next.rows, []);
        assert.notEqual(next.nextCursor, cursor);
        cursor = next.nextCursor;
        assert.ok(++iterations < 100, 'paginação deve terminar');
      } while (cursor);
      for (const data of [{ query: `${query} diferente` }, { query, source: 'senado' }]) {
        await assert.rejects(call('search', { ...data, cursor: page.nextCursor }), cursorError);
      }
      const parsed = JSON.parse(Buffer.from(page.nextCursor, 'base64url').toString());
      const previousWindow = baselineWindow(new Date(`${window.to}T12:00:00Z`));
      const oldFingerprint = createHash('sha256').update(JSON.stringify([
        identity, previousWindow.from, previousWindow.to, query.split(/\s+/), 'all',
      ])).digest('hex');
      for (const invalid of [{ ...parsed, fingerprint: oldFingerprint }, { ...parsed, after: `1900-01-01_camara_${'a'.repeat(64)}` }]) {
        await assert.rejects(call('search', { query, cursor: Buffer.from(JSON.stringify(invalid)).toString('base64url') }), cursorError);
      }
      await db.collection('tenants').doc(tenantId).update({ parliamentarian: { ...parliamentarian, id: '456' } });
      await assert.rejects(call('search', { query, cursor: page.nextCursor }), cursorError);
      const changedState = await call('state');
      const changedSearch = await call('search', { query });
      assert.notEqual(changedSearch.context.identity, identity);
      assert.deepEqual(changedSearch.context, { tenantId, identity: changedState.identity, window: changedState.window });
      await db.collection('tenants').doc(tenantId).set(tenant);
      for (const data of [{ query: 'x' }, { query, source: 'tse' }, { query, cursor: 'invalid' }]) {
        await assert.rejects(call('search', data), { code: 'invalid-argument' });
      }
    });

    await t.test('scheduler gera alertas sem chamada de sync pela UI', async st => {
      const active = await db.collection('tenants').where('status', '==', 'active').get();
      if (active.docs.some(doc => ![tenantId, other].includes(doc.id))) {
        st.skip('Scheduler percorre tenants globais: não modificar fixtures de outros testes.');
        return;
      }
      const worker = db.collection('shorthandWorkers').doc('baseline');
      await remember(worker);
      if (((await worker.get()).data()?.lockUntil || 0) > Date.now()) { st.skip('Worker compartilhado em uso.'); return; }
      for (const date of window.days) for (const source of ['camara', 'senado']) await dayRef(date, source).set(cached(date, source));
      await db.recursiveDelete(root(identity));
      const value = note(dates[0], 'senado', 'scheduled', parliamentarian.name);
      await seedNote(value);
      await pollShorthandNotes();
      const state = await call('state');
      assert.equal(state.progress.completed, 1);
      assert.equal(state.alerts.find(row => row.id === `${value.date}_senado_${value.id}`).count, 1);
    });
  } finally {
    sources.collectShorthandDay = originalCollector;
    for (const id of ownedNotes) await db.collection('shorthandNotes').doc(id).delete();
    for (const [path, value] of saved) {
      if (value === undefined) await db.doc(path).delete();
      else await db.doc(path).set(value);
    }
    for (const id of [tenantId, other]) {
      await db.recursiveDelete(db.collection('shorthandClients').doc(id));
      await db.collection('tenants').doc(id).delete();
    }
    await db.collection('users').doc(uid).delete();
    await db.terminate();
  }
});
