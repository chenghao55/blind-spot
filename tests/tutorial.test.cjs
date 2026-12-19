'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');

test('3-floor 13-room tutorial covers 20 HP bandage gate, sprint/sound, dash/footstep cues, 2-hit knife, stealth reset, reload gate, 6-target shooting gate, safe 10-grenade room, dodging enemy, and completion card', () => {
  const run = boot(20261219);
  assert.match(run("$('panel').innerHTML"), /data-do="tutorial"/);

  run("$('screen').dispatchClick('tutorial'); finishCutscene();");
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.tutorial'), true);
  assert.equal(run('game.floors.length'), 3);
  assert.equal(run('game.currentFloor'), 3);
  assert.equal(run('game.player.hp'), 20, 'tutorial must start at 20 HP');
  assert.equal(run('commanderFloor'), null, 'tutorial must not start AI Commander');

  // Tip reflects custom keybind
  run("keybinds.interact = 'KeyQ'; updateHUD();");
  assert.match(run("$('tutorial-tip').innerHTML"), /<b>Q<\/b>/);
  run("keybinds.interact = 'KeyE'; updateHUD();");

  // 3F Room 1: 10 bandages, gated until HP === 100
  run(`
    const ward = floorNow().furniture.find(o => o.tutorialLoot === 'medkit10');
    loot(ward);
  `);
  assert.equal(run('game.player.medkits'), 10);
  run("Object.assign(game.player, { x: 580, y: 150 }); interact();");
  assert.equal(run("floorNow().doors.find(d => d.tutorialGate === 'fullHp').open"), false, 'door must stay locked below 100 HP');
  run("game.player.hp = 100; interact();");
  assert.equal(run("floorNow().doors.find(d => d.tutorialGate === 'fullHp').open"), true, 'door must open at 100 HP');

  // 3F Room 2: sprint & sound tip
  run("Object.assign(game.player, { x: 750, y: 150 }); updateHUD();");
  assert.match(run("$('tutorial-tip').innerHTML"), /衝刺/);

  // 3F Room 3: footstep cue guard behind solid wall cannot spot player, emits occluded footstep cue
  run(`
    Object.assign(game.player, { x: 1050, y: 180 });
    updateHUD();
  `);
  assert.match(run("$('tutorial-tip').innerHTML"), /腳步聲弧線/);
  run(`
    const fg = floorNow().enemies.find(e => e.tutorialFootstep);
    const cue = footstepCue(fg, blockers(floorNow()));
    globalThis.__tutCue = cue;
    globalThis.__tutSees = inEnemyVision(fg, game.player, blockers(floorNow()));
  `);
  assert.equal(run('globalThis.__tutSees'), false, 'solid wall must block guard vision');
  assert.ok(run('globalThis.__tutCue !== null && globalThis.__tutCue.strength > 0'), 'occluded guard must produce footstep cue');

  // 3F Room 4 -> 2F Room 0 stairs (plays cutscene once, skip with finishCutscene)
  run("Object.assign(game.player, { x: 1350, y: 150 }); interact(); finishCutscene();");
  assert.equal(run('game.currentFloor'), 2);
  assert.equal(run('commanderFloor'), null);

  // 2F Room 0: stationary dummy facing player takes 2 normal knife hits
  assert.equal(run("floorNow().enemies.filter(e => e.roomId === 0 && e.tutorialDummy).length"), 1);
  assert.equal(run("floorNow().enemies.find(e => e.id === 't2-knife-dummy').angle"), Math.PI);
  assert.equal(run("floorNow().enemies.find(e => e.id === 't2-knife-dummy').hp"), 50);
  run("Object.assign(game.player, { x: 180, y: 150, weapon: 'knife', knifeTimer: 0 }); camera.x = 180; camera.y = 150; mouse.x = width / 2 + 100; mouse.y = height / 2; attack();");
  assert.equal(run("floorNow().enemies.find(e => e.id === 't2-knife-dummy').hp"), 15, 'first frontal knife hit must leave 15 HP');
  run("Object.assign(game.player, { knifeTimer: 0 }); attack();");
  assert.ok(run("floorNow().enemies.find(e => e.id === 't2-knife-dummy').hp") <= 0, 'second frontal knife hit must kill dummy');

  // 2F Room 1: stealth guard resets spotted player to entrance with 100 HP
  run(`
    const g = floorNow().enemies.find(e => e.tutorialStealth);
    g.angle = Math.PI;
    Object.assign(game.player, { x: 500, y: 110, hp: 100 });
    updateEnemies(0.016, []);
  `);
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.player.hp'), 100);
  assert.equal(run('game.player.x'), 345);
  assert.equal(run('game.player.y'), 150);

  // 2F Room 2: empty pistol + 6 ammo, gated until reloaded
  run(`
    loot(floorNow().furniture.find(o => o.tutorialLoot === 'emptyPistol'));
    loot(floorNow().furniture.find(o => o.tutorialLoot === 'ammo6'));
  `);
  assert.equal(run('game.player.hasPistol'), true);
  assert.equal(run('game.player.mag'), 0);
  assert.equal(run('game.player.reserveAmmo'), 6);
  run("Object.assign(game.player, { x: 880, y: 150 }); interact();");
  assert.equal(run("floorNow().doors.find(d => d.tutorialGate === 'reloaded').open"), false, 'door must stay locked until reloaded');
  run("switchWeapon('pistol'); beginAction('reload'); updateAction(CONFIG.reloadTime); interact();");
  assert.equal(run('game.player.mag'), 6);
  assert.equal(run("floorNow().doors.find(d => d.tutorialGate === 'reloaded').open"), true, 'door must open after reloading');

  // 2F Room 3: 6 stationary targets; emptying mag auto-opens door to Room 4
  assert.equal(run('floorNow().enemies.filter(e => e.roomId === 3 && e.tutorialDummy).length'), 6);
  run("Object.assign(game.player, { x: 975, y: 150, mag: 1, weapon: 'pistol', pistolTimer: 0 }); attack();");
  assert.equal(run('game.player.mag'), 0);
  assert.equal(run("floorNow().doors.find(d => d.tutorialGate === 'emptyMag').open"), true, 'emptying mag must auto-open door');

  // 2F Room 4 -> 1F Room 0 stairs (plays cutscene once, skip with finishCutscene)
  run("Object.assign(game.player, { x: 1350, y: 150 }); interact(); finishCutscene();");
  assert.equal(run('game.currentFloor'), 1);
  assert.equal(run('commanderFloor'), null);

  // 1F Room 0: safe room with 10 grenades (no enemies)
  assert.equal(run('floorNow().enemies.filter(e => e.roomId === 0).length'), 0, 'grenade pickup room must be safe');
  run("loot(floorNow().furniture.find(o => o.tutorialLoot === 'grenade10'));");
  assert.equal(run('game.player.grenades'), 10);

  // 1F Room 1: grenade summon zone spawns 1 dodging enemy when grenade detonates inside it
  assert.equal(run('floorNow().enemies.filter(e => e.roomId === 1).length'), 0, 'grenade demo room starts empty before summoning');
  assert.ok(run('!!floorNow().tutorialSummonZone'), 'grenade demo room must define summon zone');
  run("Object.assign(game.player, { x: 340, y: 150 }); detonateGrenade({ x: 525, y: 150, radius: 5 }, floorNow(), blockers(floorNow()));");
  assert.equal(run('floorNow().enemies.filter(e => e.roomId === 1 && e.hp > 0).length'), 1, 'detonating grenade inside summon zone must summon 1 enemy');
  run("detonateGrenade({ x: 525, y: 150, radius: 5 }, floorNow(), blockers(floorNow()));");
  assert.ok(run('floorNow().enemies.filter(e => e.roomId === 1 && e.hp > 0).length <= 1'), 'summon zone must not stack multiple enemies');

  // 1F Room 2 EXIT -> exit cutscene -> completion card -> normal 3-floor game
  run("Object.assign(game.player, { x: 750, y: 150 }); interact(); finishCutscene();");
  assert.equal(run('game.mode'), 'VICTORY');
  assert.equal(run('game.tutorial'), false);
  assert.match(run("$('panel').innerHTML"), /TUTORIAL COMPLETE/);

  run("$('screen').dispatchClick('start');");
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.floors.length'), 3);
  assert.equal(run('game.currentFloor'), 3);
  assert.ok(run('commanderFloor !== null'));
});
