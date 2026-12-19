'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot } = require('./helpers/game-harness.cjs');
const { createHttpProvider } = require('../commander/http-provider.js');
const flush = () => new Promise(resolve => setImmediate(resolve));

test('UI clearly distinguishes offline local, pending HTTP, waiting, server Mock, Gemini, unknown mode, cooldown, and budget exhaustion', async () => {
  const calls = [];
  const run = boot(20261219, {
    origin: 'http://127.0.0.1:8787',
    fetchImpl: (_url, init) => new Promise(resolve => calls.push({ init, resolve }))
  });

  // 1. Default offline local mode
  assert.match(run("$('commander-status').textContent"), /關閉（離線本地行為）/);

  // 1b. Switch to HTTP on main menu before starting game -> must NOT show 連線中
  run("window.BlindSpotCommander.configure({ mode: 'mock', transport: 'http', automatic: false });");
  assert.equal(run("$('commander-status').textContent"), 'AI 指揮官：開啟');

  // 2. Start game in HTTP mode before connecting -> shows 連線中
  run(`
    startGame();
    let wall = 1000;
    performance.now = () => wall;
    window.BlindSpotCommander.configure({ mode: 'mock', transport: 'http', automatic: false });
  `);
  assert.match(run("$('commander-status').textContent"), /開啟 · 連線中/);

  // 3. In-flight decision shows 等待決策
  const p1 = run('window.BlindSpotCommander.decide()');
  await flush();
  run('refreshCommanderStatus();');
  assert.match(run("$('commander-status').textContent"), /等待決策/);

  // 4. Connected with backend mock -> 後端 Mock (never Gemini)
  const req1 = JSON.parse(calls[0].init.body);
  calls[0].resolve(new Response(JSON.stringify({
    requestId: req1.requestId,
    provider: 'mock',
    decision: { tacticalIntent: 'mock status test', orders: [] }
  }), { headers: { 'content-type': 'application/json' } }));
  assert.equal((await p1).ok, true);
  run('refreshCommanderStatus();');
  const mockLabel = run("$('commander-status').textContent");
  assert.match(mockLabel, /後端 Mock/);
  assert.doesNotMatch(mockLabel, /Gemini/);
  assert.match(mockLabel, /冷卻 \d+s/);

  // 5. Connected with backend gemini -> 後端 Gemini
  run('wall += 11000;');
  const p2 = run('window.BlindSpotCommander.decide()');
  await flush();
  const req2 = JSON.parse(calls[1].init.body);
  calls[1].resolve(new Response(JSON.stringify({
    requestId: req2.requestId,
    provider: 'gemini',
    decision: { tacticalIntent: 'gemini status test', orders: [] }
  }), { headers: { 'content-type': 'application/json' } }));
  assert.equal((await p2).ok, true);
  run('refreshCommanderStatus();');
  assert.match(run("$('commander-status').textContent"), /後端 Gemini/);

  // 6. Legacy response omitting provider -> 已連線（未標示模式）
  run('wall += 11000;');
  const p3 = run('window.BlindSpotCommander.decide()');
  await flush();
  const req3 = JSON.parse(calls[2].init.body);
  calls[2].resolve(new Response(JSON.stringify({
    requestId: req3.requestId,
    decision: { tacticalIntent: 'legacy test', orders: [] }
  }), { headers: { 'content-type': 'application/json' } }));
  assert.equal((await p3).ok, true);
  run('commanderBackendProvider = null; refreshCommanderStatus();');
  assert.match(run("$('commander-status').textContent"), /已連線（未標示模式）/);

  // 7. Budget exhausted clears backend claim and displays 本局預算已用完
  run('wall += 11000;');
  const p4 = run('window.BlindSpotCommander.decide()');
  await flush();
  calls[3].resolve(new Response(JSON.stringify({
    error: { code: 'BUDGET_EXHAUSTED' }
  }), { status: 503, headers: { 'content-type': 'application/json' } }));
  assert.equal((await p4).code, 'BUDGET_EXHAUSTED');
  run('refreshCommanderStatus();');
  const exhaustedLabel = run("$('commander-status').textContent");
  assert.match(exhaustedLabel, /本局預算已用完/);
  assert.doesNotMatch(exhaustedLabel, /後端 Gemini/);
});

test('http-provider rejects unexpected provider value as MALFORMED_RESPONSE', async () => {
  const http = createHttpProvider({
    origin: 'http://127.0.0.1:8787',
    fetchImpl: async () => new Response(JSON.stringify({
      requestId: 'r1',
      provider: 'other',
      decision: { tacticalIntent: 'bad provider', orders: [] }
    }), { headers: { 'content-type': 'application/json' } })
  });
  await assert.rejects(
    () => http.decide({}, new AbortController().signal, { requestId: 'r1' }),
    err => err?.kind === 'MALFORMED_RESPONSE'
  );
});
