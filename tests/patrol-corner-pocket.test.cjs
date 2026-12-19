'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');

test('seed 3755559608 enemy 3-e6 in expanded corner pocket produces valid PATROL plans for room 6 and room 1', () => {
  const run = boot(3755559608);
  run("$('map-seed-input').value = '3755559608'; $('screen').dispatchClick('start');");
  const res = run(`(() => {
    const f = floorNow();
    const e = f.enemies.find(x => x.id === '3-e6');
    const plan6 = enemyPatrolPlan(f, e, 6);
    const plan1 = enemyPatrolPlan(f, e, 1);
    const navCenter = localEnemyNavigation(f, 6, e, { x: 450, y: 450 }).getResult();
    return {
      canStand: canStand(e, e.radius, blockers(f)),
      plan6Points: plan6 ? plan6.searchPoints.length : 0,
      plan1Points: plan1 ? plan1.searchPoints.length : 0,
      navCenterStatus: navCenter.status,
    };
  })()`);
  assert.equal(res.canStand, true);
  assert.ok(res.plan6Points >= 1, 'room 6 must have reachable patrol points for 3-e6');
  assert.ok(res.plan1Points >= 1, 'room 1 must have reachable patrol points for 3-e6');
  assert.notEqual(res.navCenterStatus, 'FAILED');
});
