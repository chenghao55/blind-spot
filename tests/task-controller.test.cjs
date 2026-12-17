'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createTaskController } = require('../commander/task-controller.js');
const scope = { sessionId: 'game-1', floorEpoch: 'floor-1', enemyId: 'E1' };
const order = (type = 'SEARCH', target = { roomId: '0' }) => ({ enemyId: 'E1', type, target });

test('interrupted SEARCH retains three visits; identical active order is a no-op in every live status', () => {
  const c = createTaskController(scope);
  assert.equal(c.getEffectiveTask(), null);
  const input = order(), progress = { visitedPoints: [0, 1, 2], remaining: [3, 4] };
  const first = c.assign(input, 10, progress).task;
  for (const status of ['ASSIGNED', 'EXECUTING', 'INTERRUPTED']) {
    if (status === 'EXECUTING') c.start(first.taskId);
    if (status === 'INTERRUPTED') c.interrupt(first.taskId);
    const result = c.assign(order(), 20, { visitedPoints: [] });
    assert.equal(result.changed, false);
    assert.equal(result.cancelled, null);
    assert.equal(result.task.taskId, first.taskId);
    assert.equal(result.task.assignedAt, 10);
    assert.equal(result.task.status, status);
    assert.deepEqual(result.task.progress, progress);
  }
  assert.equal(c.setProgress(first.taskId, {}), false, 'interrupted execution cannot advance');
  assert.equal(c.finish(first.taskId, 'COMPLETED'), false);
  c.start(first.taskId);
  assert.deepEqual(c.getEffectiveTask().progress.remaining, [3, 4]);
  assert.equal(c.setProgress(first.taskId, { visitedPoints: [0, 1, 2, 3] }), true);
  input.target.roomId = '7'; progress.visitedPoints.length = 0;
  first.progress.remaining.length = 0;
  const snapshot = c.getTask(); snapshot.order.target.roomId = '9';
  assert.equal(c.getTask().order.target.roomId, '0');
  assert.deepEqual(c.getTask().progress.visitedPoints, [0, 1, 2, 3]);
});

test('replacement cancels old identity, clears progress and rejects every stale callback', () => {
  const c = createTaskController(scope);
  const old = c.assign(order(), 0, { visited: [1] }).task;
  c.start(old.taskId); c.interrupt(old.taskId);
  const replacement = c.assign(order('IDLE', null), 1);
  assert.equal(replacement.cancelled.status, 'CANCELLED');
  assert.equal(replacement.cancelled.taskId, old.taskId);
  assert.notEqual(replacement.task.taskId, old.taskId);
  assert.deepEqual(replacement.task.progress, {});
  for (const call of [() => c.start(old.taskId), () => c.interrupt(old.taskId),
    () => c.setProgress(old.taskId, { stale: true }), () => c.finish(old.taskId, 'FAILED'),
    () => c.cancel(old.taskId)]) assert.equal(call(), false);
  assert.equal(c.getEffectiveTask().taskId, replacement.task.taskId);
});

test('completed, failed and cancelled assignments can be reissued with fresh identity', () => {
  const c = createTaskController(scope);
  for (const status of ['COMPLETED', 'FAILED', 'CANCELLED']) {
    const first = c.assign(order(), 0).task;
    c.start(first.taskId);
    if (status === 'CANCELLED') c.cancel(first.taskId);
    else assert.equal(c.finish(first.taskId, status), true);
    assert.equal(c.getTask().status, status);
    assert.equal(c.getEffectiveTask(), null);
    assert.equal(c.start(first.taskId), false);
    const second = c.assign(order(), 1);
    assert.equal(second.changed, true);
    assert.equal(second.cancelled, null);
    assert.notEqual(second.task.taskId, first.taskId);
  }
});

test('canonical equality covers all commands independent of property insertion order', () => {
  for (const input of [order('MOVE', { roomId: '1' }),
    order('MOVE', { roomId: '1', position: { x: 20, y: 30 } }), order(),
    order('GUARD', { roomId: '1', x: 20, y: 30 }),
    order('PATROL', { roomId: '1', radius: 0 }),
    order('INVESTIGATE', { clueId: 'clue-1' }), order('IDLE', null)]) {
    const c = createTaskController(scope), first = c.assign(input, 0).task;
    const reversed = value => value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reversed(v)])) : value;
    assert.equal(c.assign(reversed(input), 1).changed, false);
    assert.equal(c.getTask().taskId, first.taskId);
  }
  const c = createTaskController(scope);
  c.assign(order('INVESTIGATE', { clueId: 'clue-1' }), 0);
  assert.equal(c.assign(order('INVESTIGATE', { clueId: 'clue-2' }), 0).changed, true);
  c.assign(order('MOVE', { roomId: '1' }), 0);
  assert.equal(c.assign(order('MOVE', { roomId: '1', position: { x: 150, y: 150 } }), 0).changed, true);
});

test('invalid assignment preparation preserves the current task atomically', () => {
  const c = createTaskController(scope), first = c.assign(order(), 0).task;
  for (const invalid of [null, order('UNKNOWN'), order('IDLE', {}),
    { ...order(), enemyId: 'E2' }, { ...order(), extra: true },
    order('SEARCH', { roomId: '01' }), order('SEARCH', { roomId: 1 }),
    order('PATROL', { roomId: '1', radius: -.5 }),
    order('MOVE', { roomId: '1', position: { x: NaN, y: 1 } }),
    order('INVESTIGATE', { clueId: '' })]) {
    assert.throws(() => c.assign(invalid, 1), TypeError);
    assert.deepEqual(c.getTask(), first);
  }
  assert.throws(() => c.assign(order('IDLE', null), Infinity), TypeError);
  assert.throws(() => c.assign(order('IDLE', null), 1, { bad() {} }));
  assert.deepEqual(c.getTask(), first);
});

test('disposal seals old floor/death controller; scopes and recreated controllers never reuse task IDs', () => {
  const ids = new Set();
  for (const s of [scope, scope, { ...scope, floorEpoch: 'floor-2' }, { ...scope, sessionId: 'game-2' }]) {
    const c = createTaskController(s), task = c.assign(order(), 0).task;
    assert.equal(ids.has(task.taskId), false); ids.add(task.taskId);
    c.start(task.taskId); c.dispose(); c.dispose();
    assert.equal(c.getTask().status, 'CANCELLED');
    assert.equal(c.getEffectiveTask(), null);
    assert.equal(c.start(task.taskId), false);
    assert.equal(c.setProgress(task.taskId, {}), false);
    assert.equal(c.finish(task.taskId, 'COMPLETED'), false);
    assert.throws(() => c.assign(order(), 1), /disposed/);
  }
  assert.throws(() => createTaskController({ ...scope, floorEpoch: '' }), TypeError);
});
