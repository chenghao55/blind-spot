'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planLocalPath, createLocalNavigation } = require('../commander/local-navigation.js');
const origin = { x: 0, y: 0 };
const p = (x, y) => ({ x, y });

test('bounded cardinal planner detours around a barrier with exact endpoint connectors', () => {
  const start = p(31, 151), target = p(269, 151);
  const legal = a => !(a.x >= 120 && a.x <= 180 && a.y < 240);
  const clear = (a, b) => {
    // Axis-aligned barrier, including its top/bottom boundaries.
    if (!legal(a) || !legal(b)) return false;
    if (Math.max(a.x, b.x) < 120 || Math.min(a.x, b.x) > 180 || Math.min(a.y, b.y) >= 240) return true;
    return false;
  };
  const path = planLocalPath(start, target, origin, legal, clear);
  assert.ok(path && path.length < 443);
  assert.deepEqual(path.at(-1), target);
  assert.ok(path.some(a => a.y >= 240));
  for (let i = 0; i < path.length; i++) assert.ok(clear(i ? path[i - 1] : start, path[i]));
  target.x = 0;
  assert.equal(path.at(-1).x, 269, 'returned target is a copy');
});

test('same point, direct path, blocked/invalid/outside endpoints and disconnected geometry', () => {
  assert.deepEqual(planLocalPath(p(30, 30), p(30, 30), origin, () => true, () => true), [p(30, 30)]);
  for (const target of [p(-1, 20), p(301, 20), p(NaN, 20), null]) {
    assert.equal(planLocalPath(p(30, 30), target, origin, () => true, () => true), null);
  }
  assert.equal(planLocalPath(p(30, 30), p(90, 90), origin, () => false, () => true), null);
  let legalCalls = 0;
  assert.equal(planLocalPath(p(30, 30), p(90, 90), origin, () => { legalCalls++; return true; }, () => false), null);
  assert.equal(legalCalls, 443, 'two endpoints plus bounded 441-node grid');
});

test('follower obeys speed, does not snap, and leaves a terminal arrival stable', () => {
  const actor = p(30, 30), target = p(100, 30);
  const nav = createLocalNavigation(actor, target, {
    plan: (a, b) => [{ ...b }], clear: () => true,
    move: (a, dx, dy) => { assert.ok(Math.hypot(dx, dy) <= 43 * .04 + 1e-9); a.x += dx; a.y += dy; }
  });
  target.x = 999;
  for (let i = 0; i < 100; i++) nav.tick(.04);
  assert.equal(nav.getResult().status, 'ARRIVED');
  assert.ok(actor.x >= 96 && actor.x <= 100);
  const x = actor.x; nav.tick(.04); assert.equal(actor.x, x);
  for (const dt of [-1, NaN, Infinity, .05]) assert.throws(() => nav.tick(dt), RangeError);
});

test('dynamic obstruction retries twice, then fails after six simulation seconds', () => {
  let plans = 0;
  const actor = p(30, 30), nav = createLocalNavigation(actor, p(100, 30), {
    plan: (a, b) => { plans++; return [{ ...b }]; }, clear: () => true, move() {}
  });
  nav.tick(0);
  for (let i = 0; i < 149; i++) nav.tick(.04);
  assert.equal(nav.getResult().status, 'MOVING');
  nav.tick(.04);
  assert.deepEqual(nav.getResult(), { status: 'FAILED', reason: 'STUCK', replans: 2 });
  assert.equal(plans, 3);
  assert.deepEqual(actor, p(30, 30));
});

test('replan can recover or fail unreachable without moving through changed geometry', () => {
  let blocked = true;
  const actor = p(30, 30), nav = createLocalNavigation(actor, p(50, 30), {
    plan: (a, b) => { blocked = false; return [{ ...b }]; },
    clear: () => !blocked, move: (a, dx, dy) => { a.x += dx; a.y += dy; }
  });
  blocked = true;
  for (let i = 0; i < 100; i++) nav.tick(.04);
  assert.equal(nav.getResult().status, 'ARRIVED');
  assert.equal(nav.getResult().replans, 1);
  let plans = 0;
  const fail = createLocalNavigation(p(30, 30), p(60, 30), {
    plan: (a, b) => ++plans === 1 ? [b] : null, clear: () => false, move() { assert.fail('blocked segment must not move'); }
  });
  for (let i = 0; i < 50; i++) fail.tick(.04);
  assert.equal(fail.getResult().reason, 'UNREACHABLE');
  for (const value of [0, -1, Infinity, NaN]) assert.throws(() => createLocalNavigation(actor, p(50, 30), { speed: value }), TypeError);
});
