'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../server/rate-limiter.cjs');
const { loadCommanderConfig } = require('../server/config.cjs');
const { createHttpProvider } = require('../commander/http-provider.js');

test('rate limiter enforces per-IP cooldown & hourly, global hourly & daily, per-session cap, and bypass code', () => {
  let now = 1_000_000;
  const lim = createRateLimiter({
    ipCooldownMs: 10000,
    ipMaxPerHour: 2,
    globalMaxPerHour: 3,
    globalMaxPerDay: 4,
    sessionMaxRequests: 2,
    bypassCode: 'vip-secret',
    now: () => now
  });

  // IP cooldown
  assert.equal(lim.check({ ip: '1.1.1.1', sessionId: 's1' }).ok, true);
  const cd = lim.check({ ip: '1.1.1.1', sessionId: 's1' });
  assert.equal(cd.ok, false);
  assert.equal(cd.code, 'RATE_LIMIT');
  assert.equal(cd.scope, 'ip_cooldown');

  // Bypass code skips cooldown immediately
  assert.deepEqual(lim.check({ ip: '1.1.1.1', sessionId: 's1', code: 'vip-secret' }), { ok: true, bypassed: true });
  // Wrong code does NOT bypass
  assert.equal(lim.check({ ip: '1.1.1.1', sessionId: 's1', code: 'wrong' }).ok, false);

  // Advance past cooldown -> 2nd request for ip 1.1.1.1 & s1 succeeds
  now += 15000;
  assert.equal(lim.check({ ip: '1.1.1.1', sessionId: 's1' }).ok, true);

  // 3rd request for ip 1.1.1.1 hits per-IP hourly cap
  now += 15000;
  const ih = lim.check({ ip: '1.1.1.1', sessionId: 's2' });
  assert.equal(ih.ok, false);
  assert.equal(ih.scope, 'ip_hour');

  // Different IP hits global hourly cap after 1 more request
  assert.equal(lim.check({ ip: '2.2.2.2', sessionId: 's2' }).ok, true);
  const gh = lim.check({ ip: '3.3.3.3', sessionId: 's3' });
  assert.equal(gh.ok, false);
  assert.equal(gh.scope, 'global_hour');

  // Advance 1 hour -> global hourly resets, 4th total request hits global daily cap on 5th
  now += 3600_000 + 1000;
  assert.equal(lim.check({ ip: '4.4.4.4', sessionId: 's4' }).ok, true);
  const gd = lim.check({ ip: '5.5.5.5', sessionId: 's5' });
  assert.equal(gd.ok, false);
  assert.equal(gd.code, 'BUDGET_EXHAUSTED');
  assert.equal(gd.scope, 'global_day');

  // Bypass still works even after daily cap exhausted
  assert.deepEqual(lim.check({ ip: '5.5.5.5', sessionId: 's5', code: 'vip-secret' }), { ok: true, bypassed: true });
});

test('per-session cap blocks same session across different IPs', () => {
  const lim = createRateLimiter({
    ipCooldownMs: 0, ipMaxPerHour: 100, globalMaxPerHour: 100, globalMaxPerDay: 100,
    sessionMaxRequests: 2, bypassCode: 'ok'
  });
  assert.equal(lim.check({ ip: '1.1.1.1', sessionId: 'same' }).ok, true);
  assert.equal(lim.check({ ip: '2.2.2.2', sessionId: 'same' }).ok, true);
  const res = lim.check({ ip: '3.3.3.3', sessionId: 'same' });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BUDGET_EXHAUSTED');
  assert.equal(res.scope, 'session');
  assert.equal(lim.check({ ip: '3.3.3.3', sessionId: 'same', code: 'ok' }).bypassed, true);
});

test('loadCommanderConfig accepts remote Render env vars with safe local defaults', () => {
  const local = loadCommanderConfig({});
  assert.equal(local.host, '127.0.0.1');
  assert.equal(local.port, 8787);
  assert.equal(local.publicOrigin, '');
  assert.equal(local.trustProxy, false);
  assert.equal(local.rateLimits.ipCooldownMs, 10000);
  assert.equal(local.rateLimits.sessionMaxRequests, 45);

  const remote = loadCommanderConfig({
    PORT: '10000',
    COMMANDER_HOST: '0.0.0.0',
    COMMANDER_PUBLIC_ORIGIN: 'https://blind-spot-demo.onrender.com',
    COMMANDER_TRUST_PROXY: 'true',
    COMMANDER_BYPASS_CODE: 'abc123',
    COMMANDER_GLOBAL_MAX_PER_DAY: '250'
  });
  assert.equal(remote.host, '0.0.0.0');
  assert.equal(remote.port, 10000);
  assert.equal(remote.publicOrigin, 'https://blind-spot-demo.onrender.com');
  assert.equal(remote.trustProxy, true);
  assert.equal(remote.rateLimits.bypassCode, 'abc123');
  assert.equal(remote.rateLimits.globalMaxPerDay, 250);
});

test('http-provider allows same-origin https and forwards optional X-Commander-Code header', async () => {
  let seenUrl, seenHeaders;
  const fetchImpl = async (url, init) => {
    seenUrl = url;
    seenHeaders = init.headers;
    return {
      ok: true,
      headers: { get: k => k.toLowerCase() === 'content-type' ? 'application/json' : null },
      body: {
        getReader: () => {
          const data = new TextEncoder().encode(JSON.stringify({ requestId: 'r1', decision: { tacticalIntent: '', orders: [] } }));
          let done = false;
          return {
            read: async () => done ? { done: true } : (done = true, { value: data, done: false }),
            releaseLock() {}
          };
        }
      }
    };
  };
  const provider = createHttpProvider({
    origin: 'https://blind-spot-demo.onrender.com',
    fetchImpl,
    getAccessCode: () => 'vip-pass'
  });
  await provider.decide({ scope: { sessionId: 's1' } }, undefined, { requestId: 'r1' });
  assert.equal(seenUrl, 'https://blind-spot-demo.onrender.com/api/commander/decide');
  assert.equal(seenHeaders['X-Commander-Code'], 'vip-pass');
});
