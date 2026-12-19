'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');
const StairsFx = require('../assets/js/stairs-cutscene.js');

test('every stair descent and ascent plays the stairs cutscene, pauses simulation, and skips cleanly', () => {
  const run = boot(20261219);
  run("$('screen').dispatchClick('tutorial');");
  assert.equal(run('game.currentFloor'), 3);

  // Descent 3F -> 2F starts stairsDown cutscene and pauses runTime
  const rtBefore = run('game.runTime');
  run('Object.assign(game.player, { x: 1350, y: 150 }); interact();');
  assert.ok(run('game.cutscene !== null'), 'descent must trigger cutscene');
  assert.equal(run('game.cutscene.type'), 'stairsDown');
  assert.equal(run('game.cutscene.fromFloor'), 3);
  assert.equal(run('game.cutscene.toFloor'), 2);
  const downDur = run('game.cutscene.duration');
  assert.ok(downDur > 0, 'cutscene duration must be positive');
  assert.equal(run('game.currentFloor'), 3, 'floor switches only after cutscene finishes');

  // Render across start, mid, and late phases (2D fallback in headless harness)
  run(`game.cutscene.t = ${downDur * 0.2}; render();`);
  run(`game.cutscene.t = ${downDur * 0.5}; render();`);
  run(`game.cutscene.t = ${downDur * 0.85}; render();`);
  assert.equal(run('game.runTime'), rtBefore, 'cutscene must pause simulation runTime');

  // Completing cutscene transitions to 2F
  run(`update(${downDur});`);
  assert.equal(run('game.cutscene'), null, 'cutscene must clear on finish');
  assert.equal(run('game.currentFloor'), 2);

  // Ascending back to 3F plays stairsUp cutscene
  run('Object.assign(game.player, { x: 75, y: 150 }); interact();');
  assert.ok(run('game.cutscene !== null'), 'ascent must trigger cutscene');
  assert.equal(run('game.cutscene.type'), 'stairsUp');
  assert.equal(run('game.cutscene.fromFloor'), 2);
  assert.equal(run('game.cutscene.toFloor'), 3);
  const upDur = run('game.cutscene.duration');
  assert.ok(upDur > 0);
  run(`game.cutscene.t = ${upDur * 0.5}; render();`);
  run('finishCutscene();');
  assert.equal(run('game.cutscene'), null);
  assert.equal(run('game.currentFloor'), 3);

  // Descending the same staircase again ALSO plays cutscene
  run('Object.assign(game.player, { x: 1350, y: 150 }); interact();');
  assert.ok(run('game.cutscene !== null'), 'repeat descent must also trigger cutscene');
  assert.equal(run('game.cutscene.type'), 'stairsDown');
  run('finishCutscene();');
  assert.equal(run('game.currentFloor'), 2);
});

test('createTimeline produces continuous paths, correct endpoints, fades, and figure rules for both directions', () => {
  for (const [direction, fromFloor, toFloor, startY, endY, forceFig] of [
    ['down', 3, 2, 0, -StairsFx.GEOMETRY.H, true],
    ['down', 3, 2, 0, -StairsFx.GEOMETRY.H, false],
    ['up', 2, 3, -StairsFx.GEOMETRY.H, 0, true]
  ]) {
    const tl = StairsFx.createTimeline({ direction, fromFloor, toFloor, seed: 42, figure: forceFig });
    assert.ok(tl.duration > 0);
    const s0 = tl.sample(0), sEnd = tl.sample(tl.duration);
    assert.equal(s0.groundY, startY, `${direction} start groundY`);
    assert.equal(sEnd.groundY, endY, `${direction} end groundY`);
    assert.equal(s0.fade, 1, `${direction} start fade`);
    assert.equal(sEnd.fade, 1, `${direction} end fade`);

    let prev = s0, sawFigure = false;
    const steps = 200;
    for (let i = 1; i <= steps; i++) {
      const s = tl.sample((tl.duration * i) / steps);
      const jump = Math.hypot(s.pos[0] - prev.pos[0], s.pos[1] - prev.pos[1], s.pos[2] - prev.pos[2]);
      assert.ok(jump < 0.35, `${direction} discontinuity at step ${i}: ${jump}`);
      if (s.figure > 0) sawFigure = true;
      prev = s;
    }
    if (direction === 'up') assert.equal(sawFigure, false, 'figure must never appear on ascent');
    else assert.equal(sawFigure, forceFig, 'figure must match forced flag on descent');
  }
});
