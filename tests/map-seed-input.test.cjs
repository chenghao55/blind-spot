'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');

test('blank or whitespace seed input generates random valid seeds on start and restart', () => {
  const run = boot(101);
  assert.match(run("$('panel').innerHTML"), /id="map-seed-input"/);
  assert.match(run("$('panel').innerHTML"), /僅重建初始地圖/);
  run("$('map-seed-input').value = ''; $('screen').dispatchClick('start');");
  const first = run('game.mapSeed');
  assert.equal(run('game.mode'), 'PLAYING');
  assert.ok(Number.isInteger(first) && first >= 0 && first <= 4294967295);

  // Restart with blank seed generates a new random seed
  run("pause(); $('screen').dispatchClick('restart-confirm');");
  assert.match(run("$('panel').innerHTML"), /重新隨機生成/);
  run("$('screen').dispatchClick('start');");
  const second = run('game.mapSeed');
  assert.equal(run('game.mode'), 'PLAYING');
  assert.ok(Number.isInteger(second) && second >= 0 && second <= 4294967295);
  assert.notEqual(second, first);

  // Whitespace-only treated as blank
  run("menu(); $('map-seed-input').value = '   '; $('screen').dispatchClick('start');");
  assert.equal(run('game.mode'), 'PLAYING');
  assert.ok(Number.isInteger(run('game.mapSeed')));
});

test('fixed seed reproduces identical initial building and persists across restart', () => {
  const runA = boot(1);
  runA("$('map-seed-input').value = '20261219'; $('screen').dispatchClick('start');");
  assert.equal(runA('game.mode'), 'PLAYING');
  assert.equal(runA('game.mapSeed'), 20261219);
  const snapA = runA('JSON.stringify({ spawn: game.floors[CONFIG.floors - 1].stairs, rooms: game.floors.map(f => f.rooms.map(r => r.links)), furniture: game.floors.map(f => f.furniture.map(o => ({ type: o.type, bounds: o.bounds }))), enemies: game.floors.map(f => f.enemies.map(e => ({ x: e.x, y: e.y, roomId: e.roomId }))), exit: game.floors[0].exit })');

  // Restart from pause reuses 20261219 and reproduces identical initial building
  runA("pause(); $('screen').dispatchClick('restart-confirm');");
  assert.match(runA("$('panel').innerHTML"), /20261219/);
  runA("$('screen').dispatchClick('start');");
  assert.equal(runA('game.mapSeed'), 20261219);
  const snapRestart = runA('JSON.stringify({ spawn: game.floors[CONFIG.floors - 1].stairs, rooms: game.floors.map(f => f.rooms.map(r => r.links)), furniture: game.floors.map(f => f.furniture.map(o => ({ type: o.type, bounds: o.bounds }))), enemies: game.floors.map(f => f.enemies.map(e => ({ x: e.x, y: e.y, roomId: e.roomId }))), exit: game.floors[0].exit })');
  assert.equal(snapRestart, snapA);

  // Separate boot with different ambient RNG seed still produces identical initial building
  const runB = boot(99999);
  runB("$('map-seed-input').value = '20261219'; $('screen').dispatchClick('start');");
  const snapB = runB('JSON.stringify({ spawn: game.floors[CONFIG.floors - 1].stairs, rooms: game.floors.map(f => f.rooms.map(r => r.links)), furniture: game.floors.map(f => f.furniture.map(o => ({ type: o.type, bounds: o.bounds }))), enemies: game.floors.map(f => f.enemies.map(e => ({ x: e.x, y: e.y, roomId: e.roomId }))), exit: game.floors[0].exit })');
  assert.equal(snapB, snapA);
});

test('seed 0 and max uint32 4294967295 are valid, pause shows actual seed, and JSON export records it', () => {
  const run = boot(55);
  run("$('map-seed-input').value = '0'; $('screen').dispatchClick('start');");
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.mapSeed'), 0);

  // Pause displays actual seed 0 and graceful copy fallback when clipboard is absent
  run('pause();');
  assert.match(run("$('panel').innerHTML"), /id="pause-map-seed">0</);
  run("$('screen').dispatchClick('copy-seed');");
  assert.match(run("$('pause-seed-status').textContent"), /0/);

  // JSON export metadata includes exact seed 0
  const exportZero = JSON.parse(run('JSON.stringify(commanderSession.log.snapshot())'));
  assert.equal(exportZero.metadata.mapSeed, 0);
  assert.equal(exportZero.metadata.replay, false);

  // Boundary max 4294967295
  run("menu(); $('map-seed-input').value = '4294967295'; $('screen').dispatchClick('start');");
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.mapSeed'), 4294967295);
  const exportMax = JSON.parse(run('JSON.stringify(commanderSession.log.snapshot())'));
  assert.equal(exportMax.metadata.mapSeed, 4294967295);

  // Commander context must not include mapSeed
  const ctx = run('commanderFloor.inspect()');
  assert.equal(Object.hasOwn(ctx, 'mapSeed'), false);
});

test('invalid seed inputs show clear error message and do not start the game', () => {
  const invalids = ['4294967296', '-1', '1.5', '1e5', '0x10', 'abc', '12 34'];
  for (const bad of invalids) {
    const run = boot(77);
    run(`$('map-seed-input').value = ${JSON.stringify(bad)}; $('screen').dispatchClick('start');`);
    assert.equal(run('game.mode'), 'MENU', `expected ${bad} to keep MENU`);
    assert.equal(run('game.mapSeed'), undefined, `expected ${bad} not to assign mapSeed`);
    assert.equal(run("$('map-seed-error').classList.contains('hidden')"), false, `expected error shown for ${bad}`);
    assert.match(run("$('map-seed-error').textContent"), /0～4294967295/);
  }
});
