'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');

test('grenade defaults to 0, loot config matches requested odds, and empty G cannot equip', () => {
  const run = boot(101);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  assert.equal(run('game.player.grenades'), 0);
  assert.equal(run('CONFIG.ammoChance'), 0.35);
  assert.equal(run('CONFIG.medChance'), 0.20);
  assert.equal(run('CONFIG.pistolChance'), 0.10);
  assert.equal(run('CONFIG.grenadeChance'), 0.10);
  assert.equal(run('CONFIG.emptyChance'), 0.25);

  run("switchWeapon('grenade');");
  assert.equal(run('game.player.weapon'), 'knife');
  assert.match(run('game.toast?.text'), /沒有手雷/);

  // Force loot roll into grenade band (0.35 + 0.20 + 0.10 = 0.65 .. 0.75)
  run("const oldR = Math.random; Math.random = () => 0.70; loot({ searched: false }); Math.random = oldR;");
  assert.equal(run('game.player.grenades'), 1);
  assert.match(run('game.toast?.text'), /手雷/);
});

test('G equips/toggles grenade, cancels reload, throws, and auto-returns to previous weapon when empty', () => {
  const run = boot(202);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  run("Object.assign(game.player, { hasPistol: true, mag: 0, reserveAmmo: 6, weapon: 'pistol', grenades: 1 });");
  run("beginAction('reload');");
  assert.ok(run('game.player.action !== null'));
  run("window.dispatch('keydown', { code: 'KeyG', repeat: false, preventDefault() {} });");
  assert.equal(run('game.player.weapon'), 'grenade');
  assert.equal(run('game.player.action'), null);

  // Toggle back to pistol
  run("window.dispatch('keydown', { code: 'KeyG', repeat: false, preventDefault() {} });");
  assert.equal(run('game.player.weapon'), 'pistol');

  // Equip again and throw
  run("switchWeapon('grenade'); attack(); render();");
  assert.equal(run('game.player.grenades'), 0);
  assert.equal(run('game.grenades.length'), 1);
  assert.equal(run('game.player.weapon'), 'pistol');
});

test('grenade bounces off solid walls without tunneling and clears on menu/start/floor transitions', () => {
  const run = boot(303);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  run(`
    const f = floorNow();
    const g = { x: 100, y: 100, vx: -200, vy: 0, fuse: 1.6, maxFuse: 1.6, radius: CONFIG.grenadeRadius };
    const box = { x: 60, y: 60, w: 30, h: 80 };
    game.grenades = [g];
    updateGrenades(0.05, f, [box]);
  `);
  assert.ok(run('game.grenades[0].vx > 0'), 'expected velocity X to invert on bounce');
  assert.ok(run('game.grenades[0].x >= 90 + CONFIG.grenadeRadius - 0.01'), 'expected grenade not to enter wall');

  run('menu();');
  assert.equal(run('game.grenades.length'), 0);
});

test('detonation damages nearby enemies and player (self-damage), blocked by furniture/walls, and emits floor-wide gunfire sound', () => {
  const run = boot(404);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  run(`
    const f = floorNow();
    const p = game.player;
    const eOpen = { id: 'e-open', roomId: 0, x: p.x + 115, y: p.y, radius: CONFIG.enemyRadius, hp: 50, angle: 0, state: 'patrol', aim: 0, cooldown: 0, target: null, lastSeen: null, lostSight: 0, hitAlert: false, flash: 0, stepDistance: 0 };
    const eBlocked = { id: 'e-blocked', roomId: 0, x: p.x + 170, y: p.y, radius: CONFIG.enemyRadius, hp: 50, angle: 0, state: 'patrol', aim: 0, cooldown: 0, target: null, lastSeen: null, lostSight: 0, hitAlert: false, flash: 0, stepDistance: 0 };
    const furniture = { x: p.x + 135, y: p.y - 20, w: 16, h: 40 };
    f.enemies.push(eOpen, eBlocked);
    let heardCount = 0;
    for (const e of f.enemies) {
      e.hearingSensor = { hear(type) { if (type === 'GUNFIRE') heardCount++; return true; }, takeReports() { return []; }, dispose() {} };
    }
    const g = { x: p.x + 90, y: p.y, vx: 0, vy: 0, fuse: 0.01, maxFuse: 2.2, radius: CONFIG.grenadeRadius };
    game.grenades = [g];
    updateGrenades(0.05, f, [furniture]);
    render();
    globalThis._res = { openHp: eOpen.hp, blockedHp: eBlocked.hp, playerHp: p.hp, heardCount, hasBlast: game.effects.some(e => e.type === 'blast') };
  `);
  const res = run('globalThis._res');
  assert.equal(res.openHp, 0, 'unblocked enemy near center should die');
  assert.equal(res.blockedHp, 50, 'furniture must shield enemy behind it');
  assert.ok(res.playerHp < 100, 'player must take self-damage');
  assert.ok(res.heardCount >= 1, 'explosion must emit GUNFIRE hearing event');
  assert.equal(res.hasBlast, true, 'explosion must emit blast visual effect');
});

test('player spatial audio attenuates grenade and gunshot volume and low-pass cutoff by distance and obstacles', () => {
  const run = boot(505);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  const out = run(`
    const p = game.player;
    const clearFloor = { walls: [], doors: [] };
    const furn = { x: p.x + 120, y: p.y - 20, w: 20, h: 40 };
    const walledFloor = { walls: [{ x: p.x + 120, y: p.y - 40, w: 12, h: 80 }], doors: [] };
    const twoWallFloor = { walls: [{ x: p.x + 80, y: p.y - 40, w: 12, h: 80 }, { x: p.x + 160, y: p.y - 40, w: 12, h: 80 }], doors: [] };
    ({
      near: sound.spatial(1, { x: p.x + 20, y: p.y }, clearFloor, []),
      far: sound.spatial(1, { x: p.x + 900, y: p.y }, clearFloor, []),
      furn: sound.spatial(1, { x: p.x + 260, y: p.y }, clearFloor, [furn]),
      open: sound.spatial(1, { x: p.x + 260, y: p.y }, clearFloor, []),
      oneWall: sound.spatial(1, { x: p.x + 260, y: p.y }, walledFloor, []),
      twoWalls: sound.spatial(1, { x: p.x + 260, y: p.y }, twoWallFloor, []),
    })
  `);
  assert.ok(out.near.volume > out.far.volume, 'far sound must be quieter than near sound');
  assert.ok(out.open.volume > out.furn.volume, 'furniture must dampen volume');
  assert.ok(out.furn.cutoff < out.open.cutoff, 'furniture must muffle cutoff frequency');
  assert.ok(out.furn.volume > out.oneWall.volume, 'wall must dampen more than furniture');
  assert.ok(out.oneWall.volume > out.twoWalls.volume, 'two walls must dampen more than one wall');
  assert.ok(out.twoWalls.cutoff < out.oneWall.cutoff && out.oneWall.cutoff < 3000, 'walls must low-pass muffle audio');
});

test('enemy dives away from visible grenade and does not cheat-react through walls', () => {
  const run = boot(606);
  run("$('screen').dispatchClick('start'); finishCutscene();");
  const res = run(`
    const f = floorNow();
    const p = game.player;
    f.enemies = [];
    const eVisible = { id: 'e-vis', roomId: 0, x: p.x + 200, y: p.y, radius: CONFIG.enemyRadius, hp: 50, angle: 0, state: 'patrol', aim: 0, cooldown: 0, target: null, lastSeen: null, lostSight: 0, hitAlert: false, flash: 0, stepDistance: 0 };
    const eHidden = { id: 'e-hid', roomId: 0, x: p.x + 200, y: p.y + 120, radius: CONFIG.enemyRadius, hp: 50, angle: 0, state: 'patrol', aim: 0, cooldown: 0, target: null, lastSeen: null, lostSight: 0, hitAlert: false, flash: 0, stepDistance: 0 };
    f.enemies.push(eVisible, eHidden);
    const wall = { x: p.x + 230, y: p.y + 20, w: 12, h: 140 };
    const g = { x: p.x + 270, y: p.y, vx: 0, vy: 0, fuse: 1.0, maxFuse: 2.2, radius: CONFIG.grenadeRadius };
    game.grenades = [g];
    const beforeVis = { x: eVisible.x, y: eVisible.y };
    const beforeHid = { x: eHidden.x, y: eHidden.y };
    updateEnemies(0.04, [wall]);
    const instantDash = !!eVisible.dash;
    for (let i = 0; i < 26; i++) updateEnemies(0.04, [wall]);
    const startedDash = !!eVisible.dash;
    updateEnemies(0.04, [wall]);
    ({
      instantDash,
      startedDash,
      visMoved: Math.hypot(eVisible.x - beforeVis.x, eVisible.y - beforeVis.y),
      visDistAfter: distance(eVisible, g),
      visDistBefore: distance(beforeVis, g),
      hidDash: !!eHidden.dash,
      hidMoved: Math.hypot(eHidden.x - beforeHid.x, eHidden.y - beforeHid.y),
    })
  `);
  assert.equal(res.instantDash, false, 'enemy must have reaction delay before diving');
  assert.equal(res.startedDash, true, 'enemy seeing nearby grenade should dive/dash after delay');
  assert.ok(res.visMoved > 10, 'diving enemy should move quickly');
  assert.ok(res.visDistAfter > res.visDistBefore, 'enemy should dive away from the grenade');
  assert.equal(res.hidDash, false, 'enemy behind wall must not cheat-react');
  assert.equal(res.hidMoved, 0, 'hidden enemy should not move from blocked grenade');
});
