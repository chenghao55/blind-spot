'use strict';
const crypto = require('node:crypto');

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const ab = Buffer.from(a, 'utf8'), bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * In-memory rate limiter for /api/commander/decide:
 *   1. Per-IP cooldown + hourly cap
 *   2. Global hourly + daily cap
 *   3. Per-sessionId cap
 * A valid bypassCode skips limits 1, 2, and 3 (never bypasses upstream quotas).
 */
function createRateLimiter({
  ipCooldownMs = 10000,
  ipMaxPerHour = 30,
  globalMaxPerHour = 120,
  globalMaxPerDay = 500,
  sessionMaxRequests = 45,
  bypassCode = '',
  now = () => Date.now()
} = {}) {
  const HOUR_MS = 3600 * 1000;
  const DAY_MS = 24 * HOUR_MS;
  const ipLast = new Map();
  const ipHours = new Map();
  const sessions = new Map();
  let globalHour = [];
  let globalDay = [];

  const prune = (arr, cutoff) => {
    let i = 0;
    while (i < arr.length && arr[i] <= cutoff) i++;
    return i > 0 ? arr.slice(i) : arr;
  };
  const pruneMap = (map, cutoff) => {
    if (map.size < 256) return;
    for (const [k, arr] of map) {
      const next = prune(arr, cutoff);
      if (next.length) map.set(k, next); else map.delete(k);
    }
  };

  function check({ ip = 'unknown', sessionId = '', code = '' } = {}) {
    if (bypassCode && safeEqual(code, bypassCode)) return { ok: true, bypassed: true };
    const t = now();
    const hourCutoff = t - HOUR_MS;
    const dayCutoff = t - DAY_MS;

    // 1. Per-IP cooldown
    const last = ipLast.get(ip);
    if (last !== undefined && ipCooldownMs > 0 && t - last < ipCooldownMs) {
      return { ok: false, code: 'RATE_LIMIT', scope: 'ip_cooldown', retryAfterMs: ipCooldownMs - (t - last) };
    }
    // 1b. Per-IP hourly cap
    pruneMap(ipHours, hourCutoff);
    const ih = prune(ipHours.get(ip) || [], hourCutoff);
    if (ipMaxPerHour > 0 && ih.length >= ipMaxPerHour) {
      return { ok: false, code: 'RATE_LIMIT', scope: 'ip_hour', retryAfterMs: Math.max(1000, ih[0] + HOUR_MS - t) };
    }
    // 2. Global hourly cap
    globalHour = prune(globalHour, hourCutoff);
    if (globalMaxPerHour > 0 && globalHour.length >= globalMaxPerHour) {
      return { ok: false, code: 'RATE_LIMIT', scope: 'global_hour', retryAfterMs: Math.max(1000, globalHour[0] + HOUR_MS - t) };
    }
    // 2b. Global daily cap
    globalDay = prune(globalDay, dayCutoff);
    if (globalMaxPerDay > 0 && globalDay.length >= globalMaxPerDay) {
      return { ok: false, code: 'BUDGET_EXHAUSTED', scope: 'global_day', retryAfterMs: Math.max(1000, globalDay[0] + DAY_MS - t) };
    }
    // 3. Per-session cap
    if (sessionId && sessionMaxRequests > 0) {
      const count = sessions.get(sessionId) || 0;
      if (count >= sessionMaxRequests) {
        return { ok: false, code: 'BUDGET_EXHAUSTED', scope: 'session' };
      }
    }

    // Reserve slot
    ipLast.set(ip, t);
    ih.push(t);
    ipHours.set(ip, ih);
    globalHour.push(t);
    globalDay.push(t);
    if (sessionId) {
      if (sessions.size > 4096) sessions.clear();
      sessions.set(sessionId, (sessions.get(sessionId) || 0) + 1);
    }
    return { ok: true, bypassed: false };
  }

  return Object.freeze({ check });
}

module.exports = { createRateLimiter, safeEqual };
