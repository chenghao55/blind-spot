'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDecisionRequests } = require('../commander/decision-requests.js');

function fixture(overrides = {}) {
  const state = { wall: 0, playing: true, current: true, decisions: [] };
  const gate = createDecisionRequests({ sessionId: 's', floorEpoch: 'f',
    wallNow: () => state.wall, isPlaying: () => state.playing, isCurrent: () => state.current,
    dispatch: decision => { state.decisions.push(decision); return { ok: true }; }, ...overrides });
  const begin = () => gate.begin({ requestedAt: 100, snapshotVersion: 1 });
  const response = token => ({ requestId: token.requestId, decision: { tacticalIntent: 'hold', orders: [] } });
  return { state, gate, begin, response };
}

test('request tokens are immutable, client-owned, single-use and single in-flight', () => {
  const { gate, state, begin, response } = fixture();
  const { token } = begin();
  assert.equal(Object.isFrozen(token), true);
  assert.equal(token.snapshotVersion, 1);
  assert.equal(token.requestedAt, 100);
  assert.equal(token.sessionId, 's');
  assert.equal(begin().code, 'IN_FLIGHT');
  assert.equal(gate.receive({ ...token }, response(token)).code, 'STALE_REQUEST');
  assert.equal(gate.receive(token, response(token)).ok, true);
  assert.equal(gate.receive(token, response(token)).code, 'STALE_REQUEST');
  assert.equal(state.decisions.length, 1);
  const next = begin().token;
  assert.notEqual(next.requestId, token.requestId);
  assert.equal(gate.cancel(token).code, 'STALE_REQUEST');
  assert.equal(gate.check(next).ok, true);
  assert.equal(gate.cancel(next).ok, true);
  assert.equal(gate.receive(next, response(next)).code, 'STALE_REQUEST');
});

test('wall timeout includes pause, while timely paused responses can be retried on resume', () => {
  const { gate, state, begin, response } = fixture();
  const a = begin().token;
  state.playing = false; state.wall = 9999;
  assert.equal(begin().code, 'PAUSED');
  assert.equal(gate.receive(a, response(a)).code, 'PAUSED');
  state.playing = true;
  assert.equal(gate.receive(a, response(a)).ok, true);
  const b = begin().token;
  state.playing = false; state.wall += 10000;
  assert.equal(gate.receive(b, response(b)).code, 'TIMEOUT');
  state.playing = true;
  const c = begin().token;
  assert.equal(gate.receive(b, response(b)).code, 'STALE_REQUEST');
  assert.equal(gate.check(c).ok, true);
  state.wall += 10000;
  const d = begin().token; // Supersede only an expired logical request.
  assert.equal(gate.cancel(c).code, 'STALE_REQUEST');
  assert.equal(gate.receive(c, response(c)).code, 'STALE_REQUEST');
  assert.equal(gate.receive(d, response(d)).ok, true);
  assert.equal(state.decisions.length, 2);
});

test('wrong echoes and malformed output cannot dispatch or be replayed', () => {
  const { gate, state, begin, response } = fixture();
  for (const bad of [null, [], {}, { requestId: 'invented', decision: {} }]) {
    const token = begin().token;
    assert.equal(gate.receive(token, bad).code, 'INVALID_RESPONSE');
    assert.equal(gate.receive(token, response(token)).code, 'STALE_REQUEST');
  }
  assert.equal(state.decisions.length, 0);
});

test('delayed mock promises cannot mutate after timeout, scope change, cancellation or disposal', async () => {
  for (const reason of ['timeout', 'scope', 'cancel', 'dispose']) {
    const { gate, state, begin, response } = fixture();
    const token = begin().token;
    let resolve;
    const pending = new Promise(done => { resolve = done; }).then(value => gate.receive(token, value));
    if (reason === 'timeout') state.wall = 10000;
    if (reason === 'scope') state.current = false;
    if (reason === 'cancel') gate.cancel(token);
    if (reason === 'dispose') gate.dispose();
    resolve(response(token));
    assert.equal((await pending).ok, false, reason);
    assert.equal(state.decisions.length, 0, reason);
    if (reason === 'scope') { state.current = true; assert.equal(gate.check(token).code, 'STALE_REQUEST'); }
  }
});

test('invalid configuration and metadata fail atomically', () => {
  for (const timeoutMs of [0, -1, Infinity, NaN]) assert.throws(() => fixture({ timeoutMs }), TypeError);
  const { gate, begin, state } = fixture();
  assert.throws(() => gate.begin({ requestedAt: -1, snapshotVersion: 0 }), TypeError);
  const token = begin().token;
  assert.equal(gate.check(token).ok, true);
  state.wall = -1;
  assert.throws(() => gate.check(token), TypeError);
});
