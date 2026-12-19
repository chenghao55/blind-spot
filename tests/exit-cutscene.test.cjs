'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');
const ExitFx = require('../assets/js/exit-cutscene.js');

test('createTimeline produces continuous exit walk, door swing 0->open, fadeIn 1->0, and daylight whiteout 0->1', () => {
  const tl = ExitFx.createTimeline();
  assert.ok(tl.duration > 0);
  const s0 = tl.sample(0), sEnd = tl.sample(tl.duration);
  assert.equal(s0.doorAngle, 0, 'doors must start closed');
  assert.ok(sEnd.doorAngle > 1.0, 'doors must swing open');
  assert.equal(s0.fadeIn, 1, 'starts faded from black');
  assert.equal(sEnd.fadeIn, 0);
  assert.equal(s0.whiteout, 0);
  assert.equal(sEnd.whiteout, 1, 'ends in full morning daylight whiteout');
  assert.ok(sEnd.pos[2] > 2.6, 'camera crosses threshold past doors');

  let prev = s0;
  for (let i = 1; i <= 120; i++) {
    const s = tl.sample((tl.duration * i) / 120);
    const jump = Math.hypot(s.pos[0] - prev.pos[0], s.pos[1] - prev.pos[1], s.pos[2] - prev.pos[2]);
    assert.ok(jump < 0.25, `discontinuity at step ${i}: ${jump}`);
    prev = s;
  }
});

test('tutorial exit triggers exit cutscene, pauses simulation, renders 2D fallback, and finishes on complete/skip', () => {
  const run = boot(20261219);
  run("$('screen').dispatchClick('tutorial'); finishCutscene();");
  run('Object.assign(game.player, { x: 1350, y: 150 }); interact(); finishCutscene();');
  run('Object.assign(game.player, { x: 1350, y: 150 }); interact(); finishCutscene();');
  assert.equal(run('game.currentFloor'), 1);

  const rtBefore = run('game.runTime');
  run('Object.assign(game.player, { x: 750, y: 150 }); interact();');
  assert.ok(run('game.cutscene !== null'), 'exit must trigger cutscene');
  assert.equal(run('game.cutscene.type'), 'exit');
  const dur = run('game.cutscene.duration');
  assert.ok(dur > 0);
  run(`game.cutscene.t = ${dur * 0.25}; render();`);
  run(`game.cutscene.t = ${dur * 0.65}; render();`);
  run(`game.cutscene.t = ${dur * 0.92}; render();`);
  assert.equal(run('game.runTime'), rtBefore, 'exit cutscene must pause runTime');

  run(`update(${dur});`);
  assert.equal(run('game.cutscene'), null);
  assert.equal(run('game.mode'), 'VICTORY');
  assert.equal(run('game.tutorial'), false);
  assert.match(run("$('panel').innerHTML"), /TUTORIAL COMPLETE/);
});

test('normal game exit triggers exit cutscene and skips cleanly to ESCAPED screen', () => {
  const run = boot(20261219);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  run('game.currentFloor = 1; const ex = floorNow().exit; Object.assign(game.player, { x: ex.x, y: ex.y }); interact();');
  assert.ok(run('game.cutscene !== null'));
  assert.equal(run('game.cutscene.type'), 'exit');
  assert.equal(run('game.mode'), 'PLAYING', 'mode switches to VICTORY only after cutscene');
  run('finishCutscene();');
  assert.equal(run('game.cutscene'), null);
  assert.equal(run('game.mode'), 'VICTORY');
  assert.match(run("$('panel').innerHTML"), /ESCAPED/);
});
