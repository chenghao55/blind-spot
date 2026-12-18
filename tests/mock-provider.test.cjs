'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createMockProvider } = require('../commander/mock-provider.js');
const { validateDecision } = require('../commander/order-validator.js');
const { createDecisionRequests } = require('../commander/decision-requests.js');
const { createCurrentState } = require('../commander/current-state.js');
const { buildCommanderContext } = require('../commander/context-builder.js');
const empty = () => ({ tacticalIntent: '', orders: [] });
const order = (type, target, enemyId = type) => ({ enemyId, type, target });
const six = () => ({ tacticalIntent: 'Scripted fixture.', orders: [
  order('MOVE', { roomId: '0', position: { x: 50, y: 60 } }),
  order('SEARCH', { roomId: '0' }), order('GUARD', { roomId: '0', x: 80, y: 90 }),
  order('PATROL', { roomId: '0', radius: 0 }), order('INVESTIGATE', { clueId: 'heard' }),
  order('IDLE', null)] });
const rejected = kind => error => error.name === 'CommanderProviderError' && error.kind === kind && error.message === kind;
const barrier = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject }; };

test('mock returns copied scripted promises, all six shapes, partial updates and neutral exhaustion', async () => {
  const original = six(), expected = structuredClone(original);
  const partial = { tacticalIntent: 'Partial fixture.', orders: [order('IDLE', null)] };
  const provider = createMockProvider({ decisions: [empty(), original, partial] });
  original.orders[0].target.position.x = 299;
  assert.equal(Object.isFrozen(provider), true);
  const pending = provider.decide({}); assert.equal(pending instanceof Promise, true);
  assert.deepEqual(await pending, empty());
  const result = await provider.decide({}); assert.deepEqual(result, expected);
  result.orders[0].target.position.x = 1;
  assert.deepEqual(await provider.decide({}), partial);
  for (let i = 0; i < 3; i++) assert.deepEqual(await provider.decide({}), empty());
  assert.deepEqual(await createMockProvider().decide({}), empty());
});

test('scripted mixed orders preserve per-order invalidity for the live validator', async () => {
  const decision = six(); decision.orders.push(order('FLY', null, 'bad'));
  const result = await createMockProvider({ decisions: [decision] }).decide({});
  const validated = validateDecision(result, { isCurrent: () => true, now: () => 100,
    getEnemy: () => ({ currentFloor: true, alive: true }), hasRoom: id => id === '0',
    getClue: () => ({ clueId: 'heard', detectedAt: 0, estimatedPosition: { roomId: '0', x: 50, y: 60 } }),
    checkTarget: () => null });
  assert.equal(validated.accepted.length, 6);
  assert.deepEqual(validated.rejected, [{ index: 6, enemyId: 'bad', code: 'INVALID_TYPE' }]);
});

test('abort rejects promptly, consumes only started steps, removes listeners and ignores late completion', async () => {
  const delayed = barrier(), controller = new AbortController();
  let listeners = 0, calls = 0;
  const signal = { get aborted() { return controller.signal.aborted; },
    addEventListener(...args) { listeners++; controller.signal.addEventListener(...args); },
    removeEventListener(...args) { listeners--; controller.signal.removeEventListener(...args); } };
  const provider = createMockProvider({ decisions: [six(), empty()], wait: index => { calls++; return index === 0 ? delayed.promise : undefined; } });
  const pending = provider.decide({}, signal);
  await Promise.resolve(); assert.equal(calls, 1); assert.equal(listeners, 1);
  const checked = assert.rejects(pending, rejected('CANCELLED'));
  controller.abort('must never be exposed'); await checked;
  assert.equal(listeners, 0);
  await assert.rejects(provider.decide({}, signal), rejected('CANCELLED'));
  delayed.reject(new Error('private barrier detail'));
  assert.deepEqual(await provider.decide({}), empty());
  assert.equal(calls, 2);
  const already = new AbortController(); already.abort();
  const fresh = createMockProvider({ decisions: [six()] });
  await assert.rejects(fresh.decide({}, already.signal), rejected('CANCELLED'));
  assert.deepEqual(await fresh.decide({}), six());
});

test('barriers preserve invocation order, sanitize errors and clean successful signal listeners', async () => {
  const delays = [barrier(), barrier()];
  const provider = createMockProvider({ decisions: [six(), empty()], wait: index => delays[index].promise });
  const a = provider.decide({}), b = provider.decide({});
  delays[1].resolve(); assert.deepEqual(await b, empty());
  delays[0].resolve(); assert.deepEqual(await a, six());
  for (const wait of [() => { throw Error('private'); }, () => Promise.reject(Error('private'))]) {
    await assert.rejects(createMockProvider({ wait }).decide({}), rejected('SERVER_ERROR'));
  }
  let listeners = 0;
  const signal = { aborted: false, addEventListener() { listeners++; }, removeEventListener() { listeners--; } };
  await createMockProvider().decide({}, signal); assert.equal(listeners, 0);
  for (const config of [{ decisions: [null] }, { decisions: [{}] }, { decisions: Array(129).fill(empty()) },
    { wait: 1 }, { decisions: [{ tacticalIntent: 'x'.repeat(501), orders: [] }] }]) {
    assert.throws(() => createMockProvider(config), rejected('CONFIG'));
  }
  await assert.rejects(createMockProvider().decide({}, {}), rejected('CONFIG'));
});

test('authorized immutable context passes through provider and client correlation without world reads', async () => {
  const memory = createCurrentState({ sessionId: 's', floorEpoch: 'f', snapshotAt: 0,
    floorMap: { floorId: '1', rooms: [{ id: '0', neighbors: [] }], exits: [] }, enemies: [] });
  const context = buildCommanderContext(memory).context;
  const before = JSON.stringify(context), received = [];
  const gate = createDecisionRequests({ sessionId: 's', floorEpoch: 'f', isCurrent: () => true,
    isPlaying: () => true, wallNow: () => 0, dispatch: value => { received.push(value); return { ok: true }; } });
  const token = gate.begin({ requestedAt: context.snapshotAt, snapshotVersion: context.snapshotVersion }).token;
  const decision = await createMockProvider({ decisions: [six()] }).decide(context);
  assert.equal(gate.receive(token, { requestId: token.requestId, decision }).ok, true);
  assert.deepEqual(received, [six()]); assert.equal(JSON.stringify(context), before);
  const unreadable = new Proxy({}, { get() { throw Error('world access'); } });
  assert.deepEqual(await createMockProvider().decide(unreadable), empty());
});

test('classic browser provider loads and decides without Node, network or timers', async () => {
  const sandbox = vm.createContext({ structuredClone });
  for (const file of ['task-controller', 'order-validator', 'mock-provider']) {
    vm.runInContext(fs.readFileSync(`${__dirname}/../commander/${file}.js`, 'utf8'), sandbox);
  }
  const result = await vm.runInContext('BlindSpotMockProvider.createMockProvider().decide({})', sandbox);
  assert.equal(JSON.stringify(result), JSON.stringify(empty()));
});
