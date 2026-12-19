'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');
const IntroFx = require('../assets/js/intro-cutscene.js');

test('createTimeline produces two-blink eyelid curve, focus sharpening, continuous camera, and black fade out', () => {
  const tl = IntroFx.createTimeline();
  assert.equal(tl.duration, 6.8);
  const s0 = tl.sample(0), s1 = tl.sample(0.95), sShut = tl.sample(1.52), s2 = tl.sample(3.5), sEnd = tl.sample(tl.duration);
  assert.equal(s0.eyeOpen, 0, 'starts with eyes shut');
  assert.ok(s1.eyeOpen > 0.35 && s1.eyeOpen < 0.6, 'first blink half-opens');
  assert.equal(sShut.eyeOpen, 0, 'closes again between blinks');
  assert.ok(s2.eyeOpen > 0.95, 'second open reaches full width');
  assert.ok(s2.blur < s1.blur, 'focus sharpens on second open');
  assert.equal(sEnd.fadeOut, 1, 'ends faded to black');

  let prev = s0;
  for (let i = 1; i <= 100; i++) {
    const s = tl.sample((tl.duration * i) / 100);
    const jump = Math.hypot(s.pos[0] - prev.pos[0], s.pos[1] - prev.pos[1], s.pos[2] - prev.pos[2]);
    assert.ok(jump < 0.1, `discontinuity at step ${i}: ${jump}`);
    prev = s;
  }
});

test('startGame and startTutorial both trigger 5.0s intro cutscene, pause simulation, and fade into gameplay', () => {
  const run = boot(20261219);
  run("$('screen').dispatchClick('tutorial');");
  assert.ok(run('game.cutscene !== null'), 'tutorial must trigger intro cutscene');
  assert.equal(run('game.cutscene.type'), 'intro');
  assert.equal(run('game.cutscene.duration'), 6.8);
  const rtBefore = run('game.runTime');
  run('game.cutscene.t = 0.8; render();');
  run('game.cutscene.t = 2.8; render();');
  run('game.cutscene.t = 4.6; render();');
  assert.equal(run('game.runTime'), rtBefore, 'intro cutscene must pause simulation');
  run('update(3.0);');
  assert.equal(run('game.cutscene'), null, 'intro cutscene clears on complete');
  assert.equal(run('game.arrivalFade'), 0.7, 'gameplay fades in from black after intro');

  run("$('screen').dispatchClick('start');");
  assert.ok(run('game.cutscene !== null'), 'normal game start must trigger intro cutscene');
  assert.equal(run('game.cutscene.type'), 'intro');
  run('finishCutscene();');
  assert.equal(run('game.cutscene'), null);
  assert.equal(run('game.mode'), 'PLAYING');
});
