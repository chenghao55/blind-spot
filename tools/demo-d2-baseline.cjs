'use strict';
// Offline D2 fixed-seed baseline report (no network, no API keys, no .env.local).
const { boot } = require('../tests/helpers/game-harness.cjs');

const SEEDS = [1819049803, 20261218, 20261219];

function inspectSeed(seed) {
  const run = boot(seed);
  run(`$('map-seed-input').value = '${seed}'; $('screen').dispatchClick('start');`);
  const summary = run(`(() => {
    const meta = commanderSession.log.snapshot().metadata;
    const floors = game.floors.map(f => ({
      floor: f.number,
      rooms: f.rooms.length,
      enemies: f.enemies.length,
      furniture: f.furniture.length,
      searchable: f.furniture.filter(o => o.searchable).length,
      closedDoors: f.doors.filter(d => !d.open).length,
      stairs: f.stairs.length,
      hasExit: !!f.exit
    }));
    const valid = validateBuilding(game.floors, { x: game.player.x, y: game.player.y, roomId: roomAt(game.player.x, game.player.y) });
    return {
      mapSeed: game.mapSeed,
      mapGenerator: meta.mapGenerator,
      buildVersion: meta.buildVersion,
      validationErrors: valid,
      spawnFloor: game.currentFloor,
      spawnRoom: roomAt(game.player.x, game.player.y),
      totalEnemies: floors.reduce((n, f) => n + f.enemies, 0),
      totalSearchable: floors.reduce((n, f) => n + f.searchable, 0),
      floors
    };
  })()`);
  return summary;
}

const results = SEEDS.map(inspectSeed);
console.log(JSON.stringify({ generatedAt: 'offline-d2-baseline', seeds: results }, null, 2));
