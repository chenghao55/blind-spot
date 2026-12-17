'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCurrentState } = require('../commander/current-state.js');
const point = (x = 50) => ({ roomId: '0', x, y: 60 });
const enemy = enemyId => ({ enemyId, position: point(), hp: 50, alive: true, task: null, behavior: 'FALLBACK_PATROL' });
const initial = () => ({ sessionId: 's', floorEpoch: 'f', snapshotAt: 0,
  floorMap: { floorId: '1', rooms: [{ id: '0', neighbors: ['1'] }, { id: '1', neighbors: [] }],
    exits: [{ id: 'exit', type: 'EXIT', ...point() }] }, enemies: ['a', 'b'].map(enemy) });
let serial = 0;
const event = (enemyId, type, timestamp, observedAt = timestamp, x = 50) => ({
  sessionId: 's', floorEpoch: 'f', enemyId, eventId: String(++serial), timestamp,
  payload: { type, ...(['PLAYER_SPOTTED', 'PLAYER_POSITION_UPDATED', 'PLAYER_LOST'].includes(type)
    ? { [type === 'PLAYER_LOST' ? 'lastKnown' : 'observation']: { position: point(x), observedAt } } : {}) }
});

test('CurrentState aggregates independent live observers and newest legitimate observation', () => {
  const m = createCurrentState(initial());
  assert.equal(m.snapshot().player.status, 'UNKNOWN');
  for (const r of [event('a', 'PLAYER_SPOTTED', 10, 10, 80), event('b', 'PLAYER_SPOTTED', 12, 12, 90),
    event('a', 'PLAYER_LOST', 14, 10, 80)]) assert.equal(m.applyReport(r, 20), 'ACCEPTED');
  assert.deepEqual(m.snapshot().player, { status: 'VISIBLE', activeObservers: ['b'],
    lastKnown: { position: point(90), observedAt: 12 } });
  m.applyReport(event('a', 'PLAYER_POSITION_UPDATED', 11, 11, 85), 20);
  assert.deepEqual(m.snapshot().player.activeObservers, ['b'], 'delayed update cannot undo loss');
  m.applyReport(event('b', 'PLAYER_LOST', 16, 12, 90), 20);
  assert.equal(m.snapshot().player.status, 'LOST');
  m.applyReport(event('a', 'PLAYER_SPOTTED', 21, 21, 110), 21);
  assert.deepEqual(m.snapshot().player.activeObservers, ['a']);
  m.applyReport(event('a', 'ENEMY_DIED', 22), 22);
  m.applyReport(event('a', 'PLAYER_SPOTTED', 21.5, 21.5, 115), 22);
  assert.equal(m.snapshot().player.status, 'LOST', 'death permanently removes active observer');
  assert.equal(m.snapshot().enemies[0].alive, false);
});

test('CurrentState resolves out-of-order and same-timestamp reports deterministically', () => {
  const reports = [event('a', 'PLAYER_SPOTTED', 10, 10, 70), event('a', 'PLAYER_LOST', 10, 10, 70),
    event('b', 'PLAYER_SPOTTED', 9, 9, 40), event('b', 'PLAYER_POSITION_UPDATED', 11, 10, 90)];
  const permutations = [reports, [...reports].reverse(), [reports[2], reports[0], reports[3], reports[1]]];
  const results = permutations.map(rs => {
    const m = createCurrentState(initial()); rs.forEach(r => m.applyReport(r, 20)); return m.snapshot();
  });
  results.forEach(s => {
    assert.deepEqual(s.player, { status: 'VISIBLE', activeObservers: ['b'], lastKnown: { position: point(70), observedAt: 10 } });
    assert.deepEqual(s.observers, results[0].observers);
  });
  const m = createCurrentState(initial());
  const old = event('a', 'PLAYER_SPOTTED', 18, 2, 20), newer = event('b', 'PLAYER_SPOTTED', 15, 14, 100);
  m.applyReport(newer, 20); m.applyReport(old, 20);
  assert.equal(m.snapshot().player.lastKnown.observedAt, 14, 'observedAt takes precedence over delivery/report time');
});

test('CurrentState whitelists and copies all boundaries, keeps own snapshots atomic and removes dead sight', () => {
  const input = initial();
  input.floorMap.player = { hp: 1 }; input.enemies[0].lastSeen = { x: 999 };
  input.enemies[0].task = { taskId: 't', status: 'EXECUTING', progress: { secret: 123 },
    order: { enemyId: 'a', type: 'MOVE', target: { roomId: '1' } } };
  const m = createCurrentState(input);
  input.floorMap.rooms[0].neighbors.length = 0;
  input.enemies[0].position.x = 999;
  const r = event('a', 'PLAYER_SPOTTED', 10);
  r.payload.observation.inventory = 'hidden'; r.payload.observation.position.source = 'hidden';
  assert.equal(m.applyReport(r, 10), 'ACCEPTED'); r.payload.observation.position.x = 999;
  let s = m.snapshot();
  assert.equal(JSON.stringify(s).includes('hidden'), false);
  assert.equal(JSON.stringify(s).includes('lastSeen'), false);
  assert.equal(JSON.stringify(s).includes('secret'), false);
  assert.deepEqual(s.floorMap.rooms[0].neighbors, ['1']);
  s.player.lastKnown.position.x = 200; s.enemies[0].task.order.target.roomId = '0';
  assert.equal(m.snapshot().player.lastKnown.position.x, 50);
  assert.equal(m.snapshot().enemies[0].task.order.target.roomId, '1');
  const before = m.snapshot();
  assert.throws(() => m.syncAgents([{ ...enemy('a'), hp: -1 }, enemy('b')], 11));
  assert.deepEqual(m.snapshot(), before);
  m.syncAgents([{ ...enemy('a'), hp: 0, alive: false }, enemy('b')], 11);
  assert.equal(m.snapshot().player.status, 'LOST');
  assert.throws(() => m.syncAgents(['a', 'b'].map(enemy), 12), /resurrection/);
  const damage = event('b', 'ENEMY_DAMAGED', 9); damage.payload = { type: 'ENEMY_DAMAGED', previousHp: 50, currentHp: 20 };
  m.applyReport(damage, 11);
  assert.equal(m.snapshot().enemies[1].hp, 50, 'older report cannot roll back current own state');
});

test('CurrentState rejects stale, duplicate, future and unmapped data and seals lifetimes', () => {
  let current = true;
  const m = createCurrentState(initial(), () => current), r = event('a', 'PLAYER_SPOTTED', 10);
  assert.equal(m.applyReport({ ...r, floorEpoch: 'old' }, 10), 'STALE_SCOPE');
  assert.equal(m.applyReport({ ...r, enemyId: 'other' }, 10), 'UNKNOWN_ENEMY');
  assert.equal(m.applyReport(r, 9), 'INVALID_REPORT');
  const bad = structuredClone(r); bad.payload.observation.position.roomId = '99';
  assert.equal(m.applyReport(bad, 10), 'INVALID_REPORT');
  assert.equal(m.applyReport(r, 10), 'ACCEPTED');
  assert.equal(m.applyReport(r, 10), 'DUPLICATE');
  assert.throws(() => m.syncAgents([enemy('a')], 10), /roster/);
  assert.throws(() => m.syncAgents(['a', 'b'].map(enemy), 9), /time/);
  current = false;
  assert.equal(m.applyReport(event('b', 'ENEMY_DIED', 11), 11), 'STALE_SCOPE');
  current = true; m.dispose();
  assert.equal(m.syncAgents(['a', 'b'].map(enemy), 11), 'STALE_SCOPE');
  const fresh = createCurrentState({ ...initial(), floorEpoch: 'next' });
  assert.equal(fresh.snapshot().player.status, 'UNKNOWN');
  assert.equal(fresh.applyReport(r, 10), 'STALE_SCOPE');
  assert.throws(() => createCurrentState({ ...initial(), floorMap: { ...initial().floorMap,
    rooms: [{ id: '0', neighbors: ['99'] }] } }), /neighbors/);
});

test('CurrentState sound/search reports cannot imply sight or absence; same-tick damage cannot restore HP', () => {
  const m = createCurrentState(initial());
  const sound = event('a', 'SOUND_DETECTED', 10);
  sound.payload.clue = { clueId: 'heard', soundType: 'DASH', detectedAt: 10, estimatedPosition: point(90) };
  assert.equal(m.applyReport(sound, 10), 'ACCEPTED');
  assert.equal(m.snapshot().player.status, 'UNKNOWN');
  m.applyReport(event('a', 'PLAYER_SPOTTED', 11), 11);
  const search = event('b', 'TASK_COMPLETED', 12);
  search.payload = { type: 'TASK_COMPLETED', taskId: 't', orderType: 'SEARCH', searchRecord: {
    roomId: '0', enemyId: 'b', searchedAt: 12, result: 'NOT_DETECTED' } };
  assert.equal(m.applyReport(search, 12), 'ACCEPTED');
  assert.equal(m.snapshot().player.status, 'VISIBLE');
  for (const hp of [20, 40]) {
    const r = event('b', 'ENEMY_DAMAGED', 12);
    r.payload = { type: 'ENEMY_DAMAGED', previousHp: 50, currentHp: hp };
    assert.equal(m.applyReport(r, 12), 'ACCEPTED');
  }
  assert.equal(m.snapshot().enemies[1].hp, 20);
  const lethal = event('b', 'ENEMY_DAMAGED', 13);
  lethal.payload = { type: 'ENEMY_DAMAGED', previousHp: 20, currentHp: 0 };
  m.applyReport(lethal, 13);
  assert.equal(m.snapshot().enemies[1].alive, false);
  assert.deepEqual(m.snapshot().player.activeObservers, ['a']);
});
