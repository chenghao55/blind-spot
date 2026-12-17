'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createReportBus } = require('../commander/report-bus.js');
const scope = { sessionId: 's', floorEpoch: 'f', enemyIds: ['e'] };
const report = (payload, eventId = '1') => ({ eventId, sessionId: 's', floorEpoch: 'f', enemyId: 'e', timestamp: 10, payload });

test('report bus copies whitelisted typed data, dedupes and seals stale scopes', () => {
  let current = true;
  const bus = createReportBus(scope, () => current);
  const r = report({ type: 'PLAYER_SPOTTED', observation: {
    position: { roomId: '0', x: 10, y: 20, hidden: 99 }, observedAt: 5, inventory: 'private'
  }, source: 'private' });
  assert.equal(bus.publish(r), 'ACCEPTED');
  r.payload.observation.position.x = 100;
  assert.equal(bus.publish(r), 'DUPLICATE');
  assert.deepEqual(bus.takeReports()[0].payload, { type: 'PLAYER_SPOTTED', observation: {
    position: { roomId: '0', x: 10, y: 20 }, observedAt: 5
  } });
  assert.equal(bus.publish({ ...r, eventId: '2', floorEpoch: 'old' }), 'STALE_SCOPE');
  assert.equal(bus.publish({ ...r, eventId: '2', enemyId: 'other' }), 'UNKNOWN_ENEMY');
  current = false;
  assert.equal(bus.publish(report({ type: 'ENEMY_DIED' }, '2')), 'STALE_SCOPE');
  current = true;
  assert.equal(bus.publish(report({ type: 'ENEMY_DIED' }, '2')), 'ACCEPTED');
  bus.dispose();
  assert.equal(bus.takeReports().length, 1, 'terminal records survive disposal');
  assert.equal(bus.publish(report({ type: 'ENEMY_DIED' }, '3')), 'STALE_SCOPE');
});

test('report bus validates every event family and rejects malformed reports atomically', () => {
  const bus = createReportBus(scope);
  const obs = { position: { roomId: '0', x: 0, y: 0 }, observedAt: 9 };
  const valid = [
    { type: 'PLAYER_POSITION_UPDATED', observation: obs }, { type: 'PLAYER_LOST', lastKnown: obs },
    { type: 'SOUND_DETECTED', clue: { clueId: 'c', soundType: 'DASH', detectedAt: 8, estimatedPosition: obs.position } },
    { type: 'ENEMY_DAMAGED', previousHp: 50, currentHp: 0 }, { type: 'ENEMY_DIED' },
    { type: 'TASK_COMPLETED', taskId: 't', orderType: 'SEARCH', searchRecord: { enemyId: 'e', roomId: '0', searchedAt: 10, result: 'NOT_DETECTED' } },
    { type: 'TASK_FAILED', taskId: 't', reason: 'STUCK' },
    ...['COMPLETED', 'TIMED_OUT', 'UNREACHABLE', 'INTERRUPTED'].flatMap(result => [
      { type: 'LOCAL_SEARCH_COMPLETED', result }, { type: 'SOUND_INVESTIGATION_COMPLETED', clueId: 'c', result }
    ])
  ];
  valid.forEach((p, i) => assert.equal(bus.publish(report(p, String(i))), 'ACCEPTED'));
  const invalid = [
    { type: 'UNKNOWN' }, { type: 'ENEMY_DAMAGED', previousHp: 0, currentHp: 1 },
    { type: 'TASK_COMPLETED', taskId: 't', orderType: 'EXECUTE' },
    { type: 'TASK_FAILED', taskId: 't' }, { type: 'LOCAL_SEARCH_COMPLETED', result: 'forever' },
    { type: 'PLAYER_SPOTTED', observation: { ...obs, observedAt: 11 } }
  ];
  invalid.forEach(p => assert.equal(bus.publish(report(p, 'bad')), 'INVALID_REPORT'));
  assert.equal(bus.getStats().accepted, valid.length);
});

test('report bus bounds pending delivery with explicit drop accounting and retained dedupe', () => {
  const bus = createReportBus(scope);
  for (let i = 0; i < 5002; i++) assert.equal(bus.publish(report({ type: 'ENEMY_DIED' }, String(i))), 'ACCEPTED');
  assert.equal(bus.getStats().dropped, 2);
  assert.equal(bus.takeReports().length, 5000);
  assert.equal(bus.publish(report({ type: 'ENEMY_DIED' }, '0')), 'DUPLICATE');
});
