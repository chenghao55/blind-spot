'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseDecision, validateDecision } = require('../commander/order-validator.js');
const order = (type = 'IDLE', target = null, enemyId = 'a') => ({ enemyId, type, target });
const decision = orders => ({ tacticalIntent: 'A brief game objective.', orders });
const live = () => ({ isCurrent: () => true, now: () => 15000,
  getEnemy: enemyId => enemyId === 'missing' ? null : { enemyId, alive: enemyId !== 'dead', currentFloor: enemyId !== 'other' },
  hasRoom: id => ['0', '1'].includes(id),
  getClue: clueId => clueId === 'missing' ? null : ({ clueId, detectedAt: clueId === 'expired' ? 0 : 1,
    estimatedPosition: { roomId: '1', x: 50, y: 60 } }),
  checkTarget: () => null });

test('decision parser separates whole-envelope failures from invalid entries and enforces bounds', () => {
  for (const raw of ['{', '```json\n{}\n```', 'null', '[]', '{}',
    { orders: [] }, { tacticalIntent: null, orders: [] }, { tacticalIntent: '', orders: {} },
    { ...decision([]), unknown: true }, decision(Array(129).fill(null)),
    { tacticalIntent: 'a'.repeat(501), orders: [] }, ' '.repeat(131073),
    decision([{ junk: '漢'.repeat(44000) }])]) assert.deepEqual(parseDecision(raw), { ok: false, code: 'INVALID_ENVELOPE' });
  const cycle = {}; cycle.self = cycle;
  assert.equal(parseDecision(cycle).ok, false);
  assert.equal(parseDecision(undefined).ok, false);
  assert.equal(parseDecision(JSON.stringify(decision([]))).ok, true);
  const raw = decision([null, 2, [], order('MOVE', { roomId: '0', position: { x: 50, y: 60 } })]);
  const parsed = parseDecision(raw);
  assert.equal(parsed.ok, true); raw.orders[3].target.position.x = 99;
  assert.equal(parsed.decision.orders[3].target.position.x, 50);
});

test('all six normalized command shapes accept independently; results are copied and empty updates are valid', () => {
  const orders = [order('MOVE', { roomId: '0', position: { x: -0, y: 60 } }),
    order('SEARCH', { roomId: '1' }, 'b'), order('GUARD', { roomId: '1', x: 50, y: 60 }, 'c'),
    order('INVESTIGATE', { clueId: 'heard' }, 'd'), order('PATROL', { roomId: '1', radius: 0 }, 'e'), order('IDLE', null, 'f')];
  const before = structuredClone(orders), result = validateDecision(decision(orders), live());
  assert.equal(result.ok, true); assert.equal(result.accepted.length, 6); assert.deepEqual(result.rejected, []);
  assert.equal(Object.is(result.accepted[0].order.target.position.x, -0), false);
  result.accepted[1].order.target.roomId = '0'; assert.deepEqual(orders, before);
  assert.deepEqual(validateDecision(decision([]), live()), { ok: true, tacticalIntent: decision([]).tacticalIntent, accepted: [], rejected: [] });
  assert.equal(validateDecision(decision([order('MOVE', { roomId: '0' })]), live()).accepted.length, 1);
});

test('mixed bad orders reject individually with fixed diagnostics and live identity checks', () => {
  const orders = [null, order('HACK'), order('SEARCH', { roomId: '01' }, 'b'),
    order('PATROL', { roomId: '0', radius: -1 }, 'c'), order('PATROL', { roomId: '0', radius: .1 }, 'd'),
    order('GUARD', { roomId: '0', x: 300, y: 20 }, 'e'), order('MOVE', { roomId: '8' }, 'f'),
    order('IDLE', null, 'missing'), order('IDLE', null, 'dead'), order('IDLE', null, 'other'),
    order('MOVE', { roomId: '0', position: { x: 20, y: 20, secret: 4 } }, 'g'),
    order('MOVE', { roomId: '0', position: { x: Infinity, y: 20 } }, 'h'), order('IDLE', null, 'valid')];
  const result = validateDecision(decision(orders), live());
  assert.deepEqual(result.rejected.map(r => r.code), ['INVALID_ORDER', 'INVALID_TYPE', 'INVALID_TARGET', 'INVALID_TARGET',
    'INVALID_TARGET', 'INVALID_TARGET', 'INVALID_TARGET', 'UNKNOWN_ENEMY', 'DEAD_ENEMY', 'WRONG_FLOOR', 'INVALID_TARGET', 'INVALID_TARGET']);
  assert.equal(result.accepted[0].order.enemyId, 'valid');
  assert.equal(JSON.stringify(result).includes('secret'), false);
  const adapter = live(); adapter.checkTarget = () => 'UNREACHABLE_TARGET';
  assert.equal(validateDecision(decision([order()]), adapter).rejected[0].code, 'UNREACHABLE_TARGET');
});

test('all duplicate-enemy entries reject even when malformed, without suppressing independent orders', () => {
  const result = validateDecision(decision([order(), order('MOVE', { roomId: '0' }),
    { enemyId: 'b', type: 'BOGUS' }, order('IDLE', null, 'b'), order('IDLE', null, 'c')]), live());
  assert.deepEqual(result.rejected.map(r => [r.index, r.code]), [0, 1, 2, 3].map(i => [i, 'DUPLICATE_ENEMY']));
  assert.equal(result.accepted[0].index, 4);
});

test('clue validation uses authorized estimate, age boundary and live scope; geometry sees copied fields only', () => {
  const adapter = live();
  assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: 'missing' })]), adapter).rejected[0].code, 'UNKNOWN_CLUE');
  assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: 'expired' })]), adapter).rejected[0].code, 'EXPIRED_CLUE');
  const clue = { clueId: 'heard', detectedAt: 1, estimatedPosition: { roomId: '1', x: 50, y: 60 }, trueSource: 'private' };
  adapter.getClue = () => clue;
  adapter.checkTarget = (normalized, enemy, p) => {
    assert.deepEqual(p, { roomId: '1', x: 50, y: 60 }); p.x = 5; return null;
  };
  assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: 'heard' })]), adapter).accepted.length, 1);
  assert.equal(clue.estimatedPosition.x, 50);
  const scopedId = 's'.repeat(128) + ':epoch:enemy:hearing:1:1';
  adapter.getClue = () => ({ ...clue, clueId: scopedId });
  assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: scopedId })]), adapter).accepted.length, 1);
  for (const change of [{ detectedAt: 15001 }, { detectedAt: -1 }, { estimatedPosition: { roomId: '01', x: 1, y: 1 } }]) {
    adapter.getClue = () => ({ ...clue, ...change });
    assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: 'heard' })]), adapter).rejected[0].code, 'UNKNOWN_CLUE');
  }
  adapter.getClue = () => ({ ...clue, expired: true });
  assert.equal(validateDecision(decision([order('INVESTIGATE', { clueId: 'heard' })]), adapter).rejected[0].code, 'EXPIRED_CLUE');
  adapter.isCurrent = () => false; adapter.getEnemy = () => { throw Error('stale validation must not inspect enemies'); };
  assert.deepEqual(validateDecision(decision([order()]), adapter), { ok: false, code: 'STALE_SCOPE' });
});
