'use strict';

// Execute the shipped inline script without modifying it or exposing test hooks.
// Canvas calls are stubs: this verifies simulation/UI text, not browser visuals/audio.
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

function boot(seed = 20261218) {
  const html = readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 3, 'review harness if runtime script layout changes');
  assert.equal(scripts[0][0], '<script src="commander/room-graph.js"></script>');
  assert.equal(scripts[1][0], '<script src="commander/local-navigation.js"></script>');
  const context2d = Object.fromEntries([
    'setTransform', 'fillRect', 'strokeRect', 'save', 'restore', 'translate',
    'scale', 'rotate', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'clip',
    'stroke', 'fill', 'arc', 'fillText', 'clearRect', 'rect', 'setLineDash'
  ].map(name => [name, () => {}]));
  context2d.createRadialGradient = () => ({ addColorStop() {} });
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        innerHTML: '', textContent: '', style: { setProperty() {} },
        classList: {
          add: c => classes.add(c), remove: c => classes.delete(c),
          toggle(c, force) { if (force ?? !classes.has(c)) classes.add(c); else classes.delete(c); }
        },
        addEventListener() {}, getContext: () => context2d
      });
    }
    return elements.get(id);
  }
  const math = Object.create(Math);
  math.random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const context = vm.createContext({
    Math: math, console, performance: { now: () => 1000 },
    document: { getElementById: element, documentElement: element('root'), addEventListener() {} },
    window: { innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, addEventListener() {} },
    requestAnimationFrame() {},
    fetch() { throw new Error('Baseline must not access network'); }
  });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/room-graph.js'), 'utf8'),
    context, { filename: 'commander/room-graph.js', timeout: 10000 });
  vm.runInContext(readFileSync(require('node:path').join(__dirname, '../commander/local-navigation.js'), 'utf8'),
    context, { filename: 'commander/local-navigation.js', timeout: 10000 });
  vm.runInContext(scripts[2][1], context, { filename: 'index.html', timeout: 10000 });
  return code => vm.runInContext(code, context, { timeout: 60000 });
}

test('offline boot and seeded 10-building generation baseline', () => {
  const run = boot();
  assert.equal(run('game.mode'), 'MENU');
  const result = run('window.BLIND_SPOT.testGeneration(10)');
  assert.equal(result.passed, true);
  assert.equal(result.rooms, 750);
});

test('browser graph uses actual generated links, not adjacency or door open state', () => {
  const run = boot();
  assert.equal(run(`(() => {
    const f = makeFloor(1), graph = BlindSpotRoomGraph.createRoomGraph(f.rooms);
    for (const room of f.rooms) {
      if (JSON.stringify(graph.getNeighbors(room.id)) !== JSON.stringify([...room.links].sort((a,b) => a-b))) return false;
      for (const target of f.rooms) {
        const path = graph.findPath(room.id, target.id);
        if (!path || path[0] !== room.id || path.at(-1) !== target.id) return false;
        if (graph.getDistance(room.id, target.id) !== path.length - 1) return false;
        if (path.some((id,i) => i > 0 && !f.rooms[path[i-1]].links.includes(id))) return false;
      }
    }
    const door = f.doors[0], before = graph.getDistance(door.roomA, door.roomB);
    door.open = true;
    return before === 1 && graph.getDistance(door.roomA, door.roomB) === 1;
  })()`), true);
});

test('local NPC adapter detours with real radius/collision and bounds dynamic blockers', () => {
  const run = boot();
  const result = run(`(() => {
    const e = { x: 45, y: 150, radius: CONFIG.enemyRadius, hp: 50 };
    const f = { rooms: [{ id: 0 }], walls: [], doors: [],
      furniture: [{ bounds: { x: 125, y: 60, w: 50, h: 180 } }], enemies: [e] };
    const target = { x: 255, y: 150 }, nav = localEnemyNavigation(f, 0, e, target);
    let steps = 0, detoured = false;
    while (nav.getResult().status === 'MOVING' && steps++ < 1000) {
      const before = { x: e.x, y: e.y }; nav.tick(.04);
      if (!canStand(e, e.radius, blockers(f)) || e.x < 11 || e.x > 289 || e.y < 11 || e.y > 289) return 'collision';
      if (distance(before, e) > CONFIG.enemySpeed * .04 + .00001) return 'speed';
      if (e.y < 49 || e.y > 251) detoured = true;
    }
    if (nav.getResult().status !== 'ARRIVED' || distance(e, target) > 4 || !detoured) return 'arrival';
    if (localEnemyNavigation(f, 0, e, { x: 150, y: 150 }).getResult().reason !== 'UNREACHABLE') return 'blocked target';
    if (localEnemyNavigation(f, 0, e, { x: 301, y: 150 }).getResult().reason !== 'UNREACHABLE') return 'room bounds';
    // A living actor occupies the endpoint after planning. It must not be
    // ignored by execution or silently counted as arrival.
    f.furniture = []; e.x = 45; e.y = 150;
    const blocked = localEnemyNavigation(f, 0, e, { x: 100, y: 150 });
    f.enemies.push({ x: 100, y: 150, radius: 11, hp: 50 });
    for (let i = 0; i < 400 && blocked.getResult().status === 'MOVING'; i++) blocked.tick(.04);
    return blocked.getResult().reason === 'STUCK' && e.x <= 78.01 ? 'ok' : 'actor collision';
  })()`);
  assert.equal(result, 'ok');
});

test('start, simulation, pause, resume, settlement and fresh restart without backend/audio', () => {
  const run = boot();
  run('startGame()');
  assert.equal(run('game.mode'), 'PLAYING');
  assert.equal(run('game.player.weapon'), 'knife');
  assert.equal(run('game.player.hasPistol'), false);
  assert.equal(run('window.BLIND_SPOT.validate().length'), 0);
  run('frame(1016)');
  assert.equal(run('game.runTime'), .016);
  run('pause(); frame(2016)');
  assert.equal(run('game.runTime'), .016);
  run('resume(); frame(1016)');
  assert.equal(run('game.runTime'), .032);
  run('hurtPlayer(100); frame(3016)');
  assert.equal(run('game.mode'), 'GAME_OVER');
  assert.equal(run('game.runTime'), .032);
  assert.equal(run("$('panel').innerHTML.includes('GAME OVER')"), true);
  run('const priorFloors = game.floors; startGame()');
  assert.equal(run('game.floors !== priorFloors && game.runTime === 0 && game.player.hp === 100'), true);
  run('finish(true)');
  assert.equal(run("game.mode === 'VICTORY' && $('panel').innerHTML.includes('ESCAPED')"), true);
});

test('actual closed/open door geometry blocks movement and sight', () => {
  const run = boot();
  run(`startGame(); const f = floorNow(), d = f.doors[0];
    const a = doorApproach(d, d.roomA), b = doorApproach(d, d.roomB);
    const actor = { ...a, radius: CONFIG.playerRadius, hp: 100 };`);
  assert.equal(run('lineClear(a, b, blockers(f))'), false);
  run('moveActor(actor, b.x-a.x, b.y-a.y, blockers(f))');
  assert.equal(run('distance(actor, b) > 10'), true);
  run('d.open = true; Object.assign(actor, a); moveActor(actor, b.x-a.x, b.y-a.y, blockers(f))');
  assert.equal(run('lineClear(a, b, blockers(f)) && distance(actor, b) < .001'), true);
});

test('normal sight obeys cone/range/occlusion; existing alert exception is explicit', () => {
  const run = boot();
  run('const observer = {x: 100, y: 100, angle: 0};');
  assert.equal(run('inEnemyVision(observer, {x:200,y:100}, [])'), true);
  assert.equal(run('inEnemyVision(observer, {x:0,y:100}, [])'), false);
  assert.equal(run('inEnemyVision(observer, {x:401,y:100}, [])'), false);
  assert.equal(run('inEnemyVision(observer, {x:200,y:100}, [{x:140,y:80,w:12,h:40}])'), false);
  run(`startGame(); const guard = {id:'fixture', roomId:0, x:100, y:100,
    angle:0, hp:50, radius:11, aim:0, cooldown:99, flash:0, alerted:true};
    floorNow().enemies = [guard]; Object.assign(game.player, {x:500,y:100});
    updateEnemies(.016, []);`);
  assert.equal(run('guard.lastSeen.x'), 500, 'alerted line-of-sight bypasses normal range in existing combat');
});

test('stair interactions retain floor objects and state in both directions, exit wins', () => {
  const run = boot();
  // Fixture relocation only: verifies actual interaction/lifecycle, not a walked route.
  run(`startGame(); const top = floorNow(), down = top.stairs.find(s => s.toFloor === 2);
    top.doors[0].open = true; Object.assign(game.player, {x:down.x,y:down.y});`);
  assert.equal(run("interactionCandidates()[0].type"), 'stairs');
  run('interact()');
  assert.equal(run('game.currentFloor'), 2);
  run(`const up = floorNow().stairs.find(s => s.id === down.id);
    Object.assign(game.player, {x:up.x,y:up.y}); interact();`);
  assert.equal(run('floorNow() === top && top.doors[0].open'), true);
  run(`game.currentFloor = 1; Object.assign(game.player, floorNow().exit); interact();`);
  assert.equal(run('game.mode'), 'VICTORY');
});

test('reload/heal finish only at duration, sprint/dash cancel without resource charge', () => {
  const run = boot();
  run(`startGame(); Object.assign(game.player, {hasPistol:true, weapon:'pistol', mag:0, reserveAmmo:8});
    beginAction('reload'); updateAction(1.49);`);
  assert.equal(run('game.player.mag'), 0);
  run('updateAction(.02)');
  assert.equal(run('game.player.mag === 6 && game.player.reserveAmmo === 2'), true);
  run("Object.assign(game.player, {hp:50, medkits:1}); beginAction('heal'); updateAction(1.99)");
  assert.equal(run('game.player.hp === 50 && game.player.medkits === 1'), true);
  run('updateAction(.02)');
  assert.equal(run('game.player.hp === 80 && game.player.medkits === 0'), true);
  run("game.player.medkits = 1; beginAction('heal'); keys.add('KeyD'); keys.add('ShiftLeft'); update(.01)");
  assert.equal(run('game.player.action === null && game.player.medkits === 1'), true);
  run("keys.delete('ShiftLeft'); beginAction('heal'); startDash()");
  assert.equal(run('game.player.action === null && game.player.dash !== null && game.player.medkits === 1'), true);
});
