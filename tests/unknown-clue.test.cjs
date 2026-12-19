'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');
const flush = () => new Promise(resolve => setImmediate(resolve));

test('clue that expires during inference is rejected as EXPIRED_CLUE while truly missing clue stays UNKNOWN_CLUE', async () => {
  const calls = [];
  const run = boot(20261219, {
    origin: 'http://127.0.0.1:8787',
    fetchImpl: (_url, init) => new Promise(resolve => calls.push({ init, resolve }))
  });
  run(`
    startGame();
    closeCommanderFloor();
    let wall = 1000;
    performance.now = () => wall;
    const api = window.BlindSpotCommander;
    api.configure({ mode: 'mock', transport: 'http', automatic: false });
  `);

  const setup = run(`
    const f = floorNow();
    const enemies = f.enemies.filter(e => e.hp > 0);
    const e1 = enemies[0], e2 = enemies[1] || enemies[0];
    const scope = { sessionId: commanderSession.sessionId, floorEpoch: commanderFloor.inspect().floorEpoch };
    const clueId = scope.sessionId + ':' + scope.floorEpoch + ':' + e1.id + ':hearing:999:1';
    const roomId = String(roomAt(e1.x, e1.y));
    f.reportBus.publish({
      eventId: clueId,
      sessionId: scope.sessionId,
      floorEpoch: scope.floorEpoch,
      enemyId: e1.id,
      timestamp: game.runTime * 1000,
      payload: {
        type: 'SOUND_DETECTED',
        clue: { clueId, soundType: 'GUNFIRE', detectedAt: game.runTime * 1000, estimatedPosition: { roomId, x: 150, y: 150 } }
      }
    });
    commanderFloor.pump();
    const before = commanderFloor.inspect().memory.clues.find(c => c.clueId === clueId);
    ({ clueId, e1Id: e1.id, e2Id: e2.id, expiredBefore: before?.expired });
  `);
  assert.equal(setup.expiredBefore, false, 'clue must be active when decision starts');

  const promise = run('window.BlindSpotCommander.decide()');
  await flush();
  assert.equal(calls.length, 1);
  const requestBody = JSON.parse(calls[0].init.body);

  // Advance simulation past the 15s clue TTL while request is in flight
  run('game.runTime += 15.5; wall += 15500; commanderFloor.pump();');
  const expiredAfter = run(`commanderFloor.inspect().memory.clues.find(c => c.clueId === ${JSON.stringify(setup.clueId)})?.expired`);
  assert.equal(expiredAfter, true, 'clue must be marked expired before response arrives');

  const orders = [
    { enemyId: setup.e1Id, type: 'INVESTIGATE', target: { clueId: setup.clueId } }
  ];
  if (setup.e1Id !== setup.e2Id) {
    orders.push({ enemyId: setup.e2Id, type: 'INVESTIGATE', target: { clueId: 'missing-clue-id' } });
  }
  calls[0].resolve(new Response(JSON.stringify({
    requestId: requestBody.requestId,
    decision: { tacticalIntent: 'Check expired vs unknown clue', orders }
  }), { headers: { 'content-type': 'application/json' } }));

  const res = await promise;
  assert.equal(res.ok, true);
  const outcomes = res.outcomes || [];
  const e1Outcome = outcomes.find(o => o.enemyId === setup.e1Id);
  assert.equal(e1Outcome?.status, 'REJECTED');
  assert.equal(e1Outcome?.code, 'EXPIRED_CLUE', 'expired-during-inference clue must be EXPIRED_CLUE, not UNKNOWN_CLUE');

  if (setup.e1Id !== setup.e2Id) {
    const e2Outcome = outcomes.find(o => o.enemyId === setup.e2Id);
    assert.equal(e2Outcome?.status, 'REJECTED');
    assert.equal(e2Outcome?.code, 'UNKNOWN_CLUE', 'truly missing clue must remain UNKNOWN_CLUE');
  }
  assert.equal(run(`floorNow().enemies.find(e => e.id === ${JSON.stringify(setup.e1Id)}).taskExecution.getTask()`), null);
});
