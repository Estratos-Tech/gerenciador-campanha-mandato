import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShorthandSearchSession, contextKey, isInvalidSearchCursor } from '../lib/shorthand-search-session.ts';

const context = { tenantId: 'tenant-a', identity: 'person-a', window: { from: '2026-10-01', to: '2026-10-30' } };
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function ready() {
  const session = new ShorthandSearchSession();
  session.activate();
  const ticket = session.beginState();
  assert.deepEqual(session.acceptState(ticket, context), { changed: true });
  session.finishState(ticket);
  return session;
}
// Mirrors the UI's common state publication and async search gates, using the
// production guard rather than an independent generation model.
async function publish(session, ticket, promise, received) {
  let finished;
  try {
    const next = await promise;
    const accepted = session.acceptState(ticket, next);
    if (accepted) received.push({ next, ...accepted });
  } finally {
    finished = session.finishState(ticket);
  }
  return finished;
}
async function search(session, ticket, promise, events) {
  try {
    const response = await promise;
    if (!session.currentSearch(ticket)) return;
    if (!session.matches(ticket, response.context)) {
      session.requireRefresh();
      events.push('refresh');
      return;
    }
    events.push('success');
  } catch (error) {
    if (!session.currentSearch(ticket)) return;
    if (isInvalidSearchCursor(error)) {
      session.requireRefresh();
      events.push('refresh');
    } else events.push('error');
  } finally {
    if (session.finishSearch(ticket)) events.push('finally');
  }
}

test('initial authoritative-state guard and synchronous search/pagination lock', async () => {
  const session = new ShorthandSearchSession();
  assert.equal(session.beginSearch(), null);
  session.activate();
  assert.equal(session.beginSearch(), null);
  const state = deferred();
  const received = [];
  const pending = publish(session, session.beginState(), state.promise, received);
  assert.equal(session.beginSearch(), null);
  state.resolve(context);
  await pending;
  const first = session.beginSearch();
  assert.ok(first);
  assert.equal(session.beginSearch(), null);
  const page = deferred();
  const events = [];
  const work = search(session, first, page.promise, events);
  assert.equal(session.beginSearch(), null);
  page.resolve({ context });
  await work;
  assert.deepEqual(events, ['success', 'finally']);
  const pagination = session.beginSearch();
  assert.ok(pagination);
  assert.equal(session.beginSearch(), null);
});

for (const path of ['refresh', 'sync', 'post-read']) {
  for (const [field, changed] of [
    ['identity', { ...context, identity: 'person-b' }],
    ['tenant', { ...context, tenantId: 'tenant-b' }],
    ['window start', { ...context, window: { ...context.window, from: '2026-10-02' } }],
    ['window end', { ...context, window: { ...context.window, to: '2026-10-31' } }],
  ]) {
    test(`${path}: ${field} publication invalidates outstanding search`, async () => {
      const session = ready();
      const response = deferred();
      const events = [];
      const old = session.beginSearch();
      const work = search(session, old, response.promise, events);
      const state = deferred();
      const received = [];
      const publishing = publish(session, session.beginState(), state.promise, received);
      state.resolve(changed);
      await publishing;
      assert.equal(received[0].changed, true);
      const newer = session.beginSearch();
      response.resolve({ context });
      await work;
      assert.deepEqual(events, []);
      assert.equal(session.currentSearch(newer), true);
    });
  }
  test(`${path}: same-key read/progress update preserves search`, async () => {
    const session = ready();
    const ticket = session.beginSearch();
    const state = deferred();
    const received = [];
    const publishing = publish(session, session.beginState(), state.promise, received);
    state.resolve({ ...context, unread: 0, progress: { completed: 42, total: 60 } });
    await publishing;
    assert.equal(received[0].changed, false);
    assert.equal(session.currentSearch(ticket), true);
    assert.equal(session.matches(ticket, context), true);
  });
}

for (const path of ['refresh', 'sync', 'post-read']) {
  test(`mismatch during locked ${path} queues recovery and rejects old publication`, async () => {
    const session = ready();
    const oldState = deferred();
    const received = [];
    const stateTicket = session.beginState();
    const publishing = publish(session, stateTicket, oldState.promise, received);
    const response = deferred();
    const events = [];
    const work = search(session, session.beginSearch(), response.promise, events);
    response.resolve({ context: { ...context, identity: 'server-new' } });
    await work;
    assert.deepEqual(events, ['refresh']);
    assert.equal(session.canSearch(), false);
    assert.equal(session.beginSearch(), null);
    assert.equal(session.beginState(), null); // refresh cannot acquire the old lock
    assert.equal(session.currentState(stateTicket), false); // sync must stop looping
    oldState.resolve(context);
    assert.deepEqual(await publishing, { refresh: true });
    assert.deepEqual(received, []);
    const retry = session.beginState();
    // A failed reload leaves searching blocked, even after releasing its lock.
    session.finishState(retry);
    assert.equal(session.beginSearch(), null);
    const recovery = session.beginState();
    assert.deepEqual(session.acceptState(recovery, context), { changed: false });
    session.finishState(recovery);
    assert.ok(session.beginSearch());
  });
}

for (const metadata of [undefined, null, {}, { ...context, tenantId: 'other' }, { ...context, window: { from: '', to: '' } }]) {
  test(`server metadata is mandatory and must match: ${JSON.stringify(metadata)}`, async () => {
    const session = ready();
    const events = [];
    await search(session, session.beginSearch(), Promise.resolve({ context: metadata }), events);
    assert.deepEqual(events, ['refresh']);
    assert.equal(session.canSearch(), false);
    const recovery = session.beginState();
    session.acceptState(recovery, context);
    session.finishState(recovery);
    assert.equal(session.canSearch(), true);
  });
}

for (const outcome of ['resolve', 'reject']) {
  test(`stale ${outcome} and finally cannot touch a newer search after input invalidation`, async () => {
    const session = ready();
    const response = deferred();
    const events = [];
    const work = search(session, session.beginSearch(), response.promise, events);
    session.invalidateSearch(); // query/source change uses this exact production method
    const newer = session.beginSearch();
    response[outcome](outcome === 'resolve' ? { context } : new Error('offline'));
    await work;
    assert.deepEqual(events, []);
    assert.equal(session.currentSearch(newer), true);
  });
}

test('cursor reason triggers recovery; ordinary failures retain context', async () => {
  const session = ready();
  let events = [];
  await search(session, session.beginSearch(), Promise.reject(new Error('offline')), events);
  assert.deepEqual(events, ['error', 'finally']);
  assert.equal(session.canSearch(), true);
  events = [];
  const error = { code: 'functions/invalid-argument', message: 'cursor', details: { reason: 'shorthand-search-cursor-invalid' } };
  assert.equal(isInvalidSearchCursor(error), true);
  assert.equal(isInvalidSearchCursor({ code: error.code }), false);
  await search(session, session.beginSearch(), Promise.reject(error), events);
  assert.deepEqual(events, ['refresh']);
  assert.equal(session.canSearch(), false);
});

for (const outcome of ['resolve', 'reject']) {
  test(`disposal/reactivation isolates old ${outcome}, state publication and finalizers`, async () => {
    const session = ready();
    const response = deferred();
    const oldState = deferred();
    const received = [];
    const events = [];
    const work = search(session, session.beginSearch(), response.promise, events);
    const publishing = publish(session, session.beginState(), oldState.promise, received);
    session.dispose();
    assert.equal(session.canSearch(), false);
    session.activate(); // React StrictMode setup after cleanup, same helper instance
    const freshState = session.beginState();
    session.acceptState(freshState, context);
    session.finishState(freshState);
    const newer = session.beginSearch();
    response[outcome](outcome === 'resolve' ? { context } : new Error('old lifetime'));
    oldState.resolve({ ...context, identity: 'obsolete' });
    await work;
    assert.equal(await publishing, null);
    assert.deepEqual(received, []);
    assert.deepEqual(events, []);
    assert.equal(session.currentSearch(newer), true);
  });
}

test('failed initial state keeps search blocked until an authoritative retry succeeds', async () => {
  const session = new ShorthandSearchSession();
  session.activate();
  const received = [];
  await assert.rejects(publish(session, session.beginState(), Promise.reject(new Error('offline')), received), { message: 'offline' });
  assert.deepEqual(received, []);
  assert.equal(session.canSearch(), false);
  assert.equal(session.beginSearch(), null);
  await publish(session, session.beginState(), Promise.resolve(context), received);
  assert.equal(received.length, 1);
  assert.ok(session.beginSearch());
});

test('Brasilia midnight window transition discards the preceding window response', async () => {
  // Server windows immediately before/after 2026-11-16T03:00:00Z (midnight in Sao Paulo).
  const before = { ...context, window: { from: '2026-10-16', to: '2026-11-14' } };
  const after = { ...context, window: { from: '2026-10-17', to: '2026-11-15' } };
  const session = ready();
  const received = [];
  await publish(session, session.beginState(), Promise.resolve(before), received);
  const response = deferred();
  const events = [];
  const work = search(session, session.beginSearch(), response.promise, events);
  await publish(session, session.beginState(), Promise.resolve(after), received);
  const current = session.beginSearch();
  response.resolve({ context: before });
  await work;
  assert.deepEqual(events, []);
  assert.equal(session.matches(current, after), true);
});

test('context keys are tuple encoded without separator collisions', () => {
  assert.notEqual(contextKey({ ...context, tenantId: 'a|b', identity: 'c' }),
    contextKey({ ...context, tenantId: 'a', identity: 'b|c' }));
});
