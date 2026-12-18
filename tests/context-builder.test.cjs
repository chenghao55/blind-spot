'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCurrentState } = require('../commander/current-state.js');
const { buildCommanderContext: build } = require('../commander/context-builder.js');
const point = { roomId: '0', x: 50, y: 60 };
function memory() {
  return createCurrentState({ sessionId: 's', floorEpoch: 'f', snapshotAt: 0,
    floorMap: { floorId: '1', rooms: [{ id: '0', neighbors: [] }], exits: [] },
    enemies: ['a', 'b'].map(enemyId => ({ enemyId, position: point, hp: 50, alive: true,
      task: null, behavior: 'FALLBACK_PATROL' })) });
}
const event = (eventId, type, timestamp, extra = {}, enemyId = 'a') => ({
  eventId, sessionId: 's', floorEpoch: 'f', enemyId, timestamp, payload: { type, ...extra } });
function populate(m) {
  m.applyReport(event('seen', 'PLAYER_SPOTTED', 10, { observation: { position: point, observedAt: 9 } }), 10);
  m.applyReport(event('sound', 'SOUND_DETECTED', 20, { clue: { clueId: 'heard', soundType: 'DASH',
    detectedAt: 19, estimatedPosition: point } }), 20);
  m.applyReport(event('search', 'TASK_COMPLETED', 30, { taskId: 't', orderType: 'SEARCH',
    searchRecord: { roomId: '0', enemyId: 'a', searchedAt: 29, result: 'NOT_DETECTED' } }), 30);
}

test('context copies and freezes only authorized snapshot and selected fields', () => {
  const m = memory(); populate(m); m.advance(16000);
  const snapshot = m.snapshot(), selection = m.selectRelevant();
  snapshot.secret = 'FORBIDDEN'; snapshot.player = { hp: 'FORBIDDEN', position: 'FORBIDDEN' };
  snapshot.floorMap.debug = 'FORBIDDEN'; snapshot.enemies[0].inventory = 'FORBIDDEN';
  snapshot.enemies[0].task = { taskId: 't', status: 'EXECUTING', progress: 'FORBIDDEN',
    order: { enemyId: 'a', type: 'IDLE', target: null } };
  snapshot.observers[0].lastObservation.weapon = 'FORBIDDEN';
  selection.clues[0].trueSource = 'FORBIDDEN'; selection.clues[0].uncertaintyRadius = 'FORBIDDEN';
  selection.searchRecords[0].hiddenPlayer = 'FORBIDDEN';
  selection.recentEvents[0].payload.secret = 'FORBIDDEN';
  const feedback = [{ enemyId: 'a', code: 'INVALID_TARGET', message: 'FORBIDDEN', raw: 'FORBIDDEN' }];
  const result = build({ snapshot: () => snapshot, selectRelevant: () => selection,
    getHistory() { throw Error('must never read full history'); },
    getSessionLog() { throw Error('must never read session log'); } },
  { validationFeedback: feedback, previousTacticalIntent: 'x'.repeat(600), triggerReasons: ['INITIAL_FLOOR'] });
  assert.equal(result.ok, true); const c = result.context;
  assert.equal(JSON.stringify(c).includes('FORBIDDEN'), false);
  assert.equal(c.player.status, 'VISIBLE'); assert.equal(c.player.lastKnown.ageMs, 15991);
  assert.equal(c.clues[0].expired, true); assert.equal(c.clues[0].ageMs, 15981);
  assert.equal(c.searchRecords[0].result, 'NOT_DETECTED'); assert.equal(c.searchRecords[0].ageMs, 15971);
  assert.equal(c.previousTacticalIntent.length, 500);
  assert.equal(result.byteLength, Buffer.byteLength(JSON.stringify(c)));
  snapshot.enemies[0].hp = 1; selection.clues[0].estimatedPosition.x = 2; feedback[0].code = 'OTHER';
  m.advance(17000);
  assert.equal(c.enemies[0].hp, 50); assert.equal(c.clues[0].estimatedPosition.x, 50);
  assert.throws(() => { c.player.lastKnown.position.x = 1; }, TypeError);
  assert.throws(() => c.recentEvents.push({}), TypeError);
});

test('context reconstructs multiple-observer status and preserves dead historical sight', () => {
  const m = memory(); populate(m);
  m.applyReport(event('b-seen', 'PLAYER_SPOTTED', 40, { observation: { position: point, observedAt: 40 } }, 'b'), 40);
  m.applyReport(event('a-lost', 'PLAYER_LOST', 50, { lastKnown: { position: point, observedAt: 9 } }), 50);
  assert.deepEqual(build(m).context.player.activeObservers, ['b']);
  m.applyReport(event('b-dead', 'ENEMY_DIED', 60, {}, 'b'), 60);
  const c = build(m).context;
  assert.equal(c.player.status, 'LOST'); assert.equal(c.player.lastKnown.observedAt, 40);
  assert.equal(c.player.lastKnown.ageMs, 20); assert.deepEqual(c.player.activeObservers, []);
  assert.equal(build(memory()).context.player.status, 'UNKNOWN');
  const fresh = memory(); assert.deepEqual(build(fresh).context.recentEvents, []);
  assert.equal(build(fresh).context.previousTacticalIntent, null);
});

test('context caps selections and UTF-8 bytes, dropping oldest low priority before sight', () => {
  const m = memory(); populate(m);
  for (let n = 31; n < 100; n++) m.applyReport(event(`move-${n}`, 'PLAYER_POSITION_UPDATED', n,
    { observation: { position: point, observedAt: n } }), n);
  const full = build(m, { previousTacticalIntent: '界'.repeat(500),
    validationFeedback: Array.from({ length: 20 }, () => ({ code: 'INVALID_TARGET' })),
    triggerReasons: Array.from({ length: 20 }, (_, i) => `TRIGGER_${i}`) });
  assert.equal(full.context.recentEvents.length, 40); assert.equal(full.context.validationFeedback.length, 10);
  assert.equal(full.context.triggerReasons.length, 10);
  const bounded = build(m, { maxBytes: build(m).byteLength - 300 });
  assert.equal(bounded.ok, true); assert.ok(bounded.byteLength <= build(m).byteLength - 300);
  assert.ok(bounded.context.omitted.recentEvents > 0);
  assert.ok(bounded.context.recentEvents.some(r => r.eventId === 'seen'));
  assert.equal(bounded.context.recentEvents.some(r => r.eventId === 'move-63'), false);
  assert.equal(build(m, { maxBytes: 1 }).code, 'CONTEXT_TOO_LARGE');
  const huge = m.snapshot(); huge.floorMap.floorId = '界'.repeat(24000);
  assert.equal(build({ snapshot: () => huge, selectRelevant: () => m.selectRelevant() }).code, 'CONTEXT_TOO_LARGE');
  assert.deepEqual(m.snapshot().recentEvents, m.selectRelevant().recentEvents);
});

test('default 64KiB cap trims a multibyte flood while preserving core and floor history', () => {
  const m = memory();
  for (let at = 1; at <= 60; at++) m.applyReport(event(`${at}-${'界'.repeat(1000)}`,
    'PLAYER_POSITION_UPDATED', at, { observation: { position: point, observedAt: at } }), at);
  const result = build(m);
  assert.equal(result.ok, true);
  assert.ok(result.byteLength <= 65536);
  assert.ok(result.context.omitted.recentEvents > 0);
  assert.equal(result.context.omitted.recentEvents + result.context.recentEvents.length, 40);
  assert.deepEqual(result.context.map, m.snapshot().floorMap);
  assert.deepEqual(result.context.enemies, m.snapshot().enemies);
  assert.equal(m.getHistory().length, 60);
  assert.equal(result.context.player.lastKnown.observedAt, 60);
});

test('context fails closed on invalid selection scopes, rooms, timestamps and feedback', () => {
  const m = memory(); populate(m);
  const variants = [
    (s, v) => { v.recentEvents[0].floorEpoch = 'previous'; },
    (s, v) => { v.clues[0].reporterId = 'unknown'; },
    (s, v) => { v.clues[0].estimatedPosition.roomId = '99'; },
    (s, v) => { v.searchRecords[0].searchedAt = 1000; },
    (s, v) => { v.recentEvents = Array(41).fill(v.recentEvents[0]); },
    s => { s.observers[0].lastObservation.observedAt = 1000; },
    s => { s.observers[1].enemyId = 'a'; },
    s => { s.revision = -1; }
  ];
  for (const mutate of variants) {
    const s = m.snapshot(), v = m.selectRelevant(); mutate(s, v);
    assert.equal(build({ snapshot: () => s, selectRelevant: () => v }).code, 'INVALID_CONTEXT');
  }
  assert.equal(build(m, { validationFeedback: [{ code: 'raw rejected text' }] }).code, 'INVALID_CONTEXT');
  assert.equal(build(m, { triggerReasons: ['arbitrary message'] }).code, 'INVALID_CONTEXT');
  for (const maxBytes of [Infinity, 65537, -1, 0, 1.5]) assert.throws(() => build(m, { maxBytes }), TypeError);
});

test('classic browser module builds the same offline context without Node globals', () => {
  const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
  const realm = vm.createContext({ structuredClone, TextEncoder });
  for (const name of ['task-controller', 'report-bus', 'current-state', 'context-builder']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, `../commander/${name}.js`), 'utf8'), realm);
  }
  realm.initial = memory().snapshot();
  const json = vm.runInContext(`JSON.stringify(BlindSpotContextBuilder.buildCommanderContext(
    BlindSpotCurrentState.createCurrentState(initial)))`, realm);
  assert.deepEqual(JSON.parse(json), build(memory()));
});
