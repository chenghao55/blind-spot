'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSessionLog } = require('../commander/session-log.js');
const { createReportBus } = require('../commander/report-bus.js');
const floor = (floorEpoch = 'f', startedAt = 0) => ({ floorEpoch, floorId: '1', enemyIds: ['e'], startedAt });
const report = (eventId = '1', floorEpoch = 'f') => ({ sessionId: 's', floorEpoch, enemyId: 'e', eventId,
  timestamp: 10, payload: { type: 'SOUND_DETECTED', clue: { clueId: 'c', soundType: 'DASH', detectedAt: 9,
    estimatedPosition: { roomId: '0', x: 20, y: 30 } } } });

test('session diagnostics retain copied authorized events across floors, reject stale data and seal', () => {
  const log = createSessionLog({ sessionId: 's' });
  assert.equal(log.beginFloor(floor()), 'ACCEPTED');
  const r = report(); r.secret = 'private'; r.payload.clue.trueSource = { x: 1, y: 2 };
  assert.equal(log.appendReport(r), 'ACCEPTED');
  r.payload.clue.estimatedPosition.x = 99;
  assert.equal(log.appendReport(r), 'DUPLICATE');
  assert.equal(log.appendReport({ ...report('2'), enemyId: 'unknown' }), 'UNKNOWN_ENEMY');
  assert.equal(log.appendReport({ ...report('2'), timestamp: 1 }), 'INVALID_REPORT');
  assert.equal(log.beginFloor(floor('next', 10)), 'ACCEPTED');
  assert.equal(log.appendReport(report('late')), 'STALE_SCOPE');
  assert.equal(log.appendReport(report('1', 'next')), 'ACCEPTED');
  assert.equal(log.beginFloor(floor()), 'STALE_SCOPE');
  const snapshot = log.snapshot();
  assert.equal(snapshot.schemaVersion, 1); assert.equal(snapshot.floors.length, 2);
  assert.equal(snapshot.records[0].payload.clue.estimatedPosition.x, 20);
  assert.equal(JSON.stringify(snapshot).includes('private'), false);
  assert.equal(JSON.stringify(snapshot).includes('trueSource'), false);
  snapshot.records[0].payload.clue.estimatedPosition.x = 200;
  snapshot.floors[0].floorId = 'changed';
  assert.equal(log.snapshot().floors[0].floorId, '1');
  assert.equal(log.snapshot().records[0].payload.clue.estimatedPosition.x, 20);
  log.close();
  assert.equal(log.appendReport(report('3', 'next')), 'STALE_SCOPE');
  assert.equal(log.beginFloor(floor('third')), 'STALE_SCOPE');
  const fresh = createSessionLog({ sessionId: 'new' }); fresh.beginFloor(floor());
  assert.equal(fresh.appendReport(report()), 'STALE_SCOPE');
  assert.equal(fresh.snapshot().records.length, 0);
});

test('diagnostics bound record count, UTF-8 bytes and metadata with explicit drop accounting', () => {
  const log = createSessionLog({ sessionId: 's', maxRecords: 2, maxBytes: 2048 });
  log.beginFloor(floor());
  for (let i = 0; i < 5; i++) assert.equal(log.appendReport(report(String(i))), 'ACCEPTED');
  assert.deepEqual(log.snapshot().records.map(r => r.eventId), ['3', '4']);
  assert.equal(log.snapshot().dropped, 3);
  assert.equal(log.appendReport(report('4')), 'DUPLICATE');
  // Dedupe covers the bounded retained window, without unbounded ID storage.
  assert.equal(log.appendReport(report('0')), 'ACCEPTED');
  const huge = report('huge'); huge.payload.clue.clueId = '漢😀'.repeat(500);
  const before = log.snapshot();
  assert.equal(log.appendReport(huge), 'CAPACITY');
  assert.deepEqual(log.snapshot().records, before.records);
  assert.equal(log.snapshot().dropped, before.dropped + 1);
  const byteLog = createSessionLog({ sessionId: 's', maxBytes: 1024 });
  byteLog.beginFloor(floor());
  for (let i = 0; i < 50; i++) {
    const r = report(String(i)); r.payload.clue.clueId = '漢😀'.repeat(20);
    assert.equal(byteLog.appendReport(r), 'ACCEPTED');
    assert.ok(Buffer.byteLength(JSON.stringify(byteLog.snapshot()), 'utf8') <= 1024);
  }
  assert.ok(byteLog.snapshot().dropped > 0);
  let capacity;
  for (let i = 0; i < 100; i++) {
    capacity = byteLog.beginFloor(floor(`floor-${i}`, 10));
    if (capacity === 'CAPACITY') break;
  }
  assert.equal(capacity, 'CAPACITY');
  assert.ok(Buffer.byteLength(JSON.stringify(byteLog.snapshot()), 'utf8') <= 1024);
  assert.ok(byteLog.snapshot().floors.some(f => f.floorEpoch === 'f'));
  for (const config of [{ maxRecords: 0 }, { maxRecords: 5001 }, { maxBytes: 1023 }, { maxBytes: 8388609 }])
    assert.throws(() => createSessionLog({ sessionId: 's', ...config }), TypeError);
});

test('report transport and diagnostic sink independently consume every typed report family', () => {
  const log = createSessionLog({ sessionId: 's' }); log.beginFloor(floor());
  const bus = createReportBus({ sessionId: 's', floorEpoch: 'f', enemyIds: ['e'] });
  const observation = { position: { roomId: '0', x: 1, y: 2 }, observedAt: 9 };
  const payloads = [
    ...['PLAYER_SPOTTED', 'PLAYER_POSITION_UPDATED'].map(type => ({ type, observation })),
    { type: 'PLAYER_LOST', lastKnown: observation }, report().payload,
    { type: 'ENEMY_DAMAGED', previousHp: 20, currentHp: 0 }, { type: 'ENEMY_DIED' },
    { type: 'TASK_COMPLETED', taskId: 't', orderType: 'MOVE' },
    { type: 'TASK_FAILED', taskId: 't', reason: 'STUCK' },
    { type: 'LOCAL_SEARCH_COMPLETED', result: 'TIMED_OUT' },
    { type: 'SOUND_INVESTIGATION_COMPLETED', result: 'COMPLETED', clueId: 'c' }
  ];
  payloads.forEach((payload, i) => assert.equal(bus.publish({ ...report(String(i)), payload }), 'ACCEPTED'));
  for (const r of bus.takeReports()) assert.equal(log.appendReport(r), 'ACCEPTED');
  assert.equal(log.snapshot().records.length, payloads.length);
  assert.equal(bus.takeReports().length, 0);
});
