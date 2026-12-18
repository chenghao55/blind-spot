'use strict';

// Client-owned correlation only: no timers, provider calls, retries or game ticks.
(function (root) {
  let serial = 0;
  function createDecisionRequests({ sessionId, floorEpoch, dispatch, isCurrent,
    isPlaying, wallNow, timeoutMs = 30000 }) {
    if (![sessionId, floorEpoch].every(id => typeof id === 'string' && id.length > 0) ||
        ![dispatch, isCurrent, isPlaying, wallNow].every(fn => typeof fn === 'function') ||
        !Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new TypeError('invalid request adapters');
    let active = null, disposed = false, lastWall = -Infinity;
    const fail = code => ({ ok: false, code });
    function now() {
      const time = wallNow();
      if (!Number.isFinite(time) || time < 0 || time < lastWall) throw new TypeError('invalid monotonic wall time');
      lastWall = time;
      return time;
    }
    function status(token) {
      if (disposed || !isCurrent()) { active = null; return 'STALE_SCOPE'; }
      if (!active || active.token !== token) return 'STALE_REQUEST';
      if (now() - active.startedAt >= timeoutMs) { active = null; return 'TIMEOUT'; }
      return null;
    }
    return Object.freeze({
      begin({ requestedAt, snapshotVersion }) {
        if (disposed || !isCurrent()) { active = null; return fail('STALE_SCOPE'); }
        if (!isPlaying()) return fail('PAUSED');
        if (!Number.isFinite(requestedAt) || requestedAt < 0 ||
            !Number.isSafeInteger(snapshotVersion) || snapshotVersion < 0) throw new TypeError('invalid snapshot metadata');
        const startedAt = now();
        if (active && startedAt - active.startedAt < timeoutMs) return fail('IN_FLIGHT');
        const requestId = JSON.stringify([sessionId, floorEpoch, ++serial]);
        const token = Object.freeze({ requestId, decisionId: requestId, sessionId, floorEpoch, requestedAt, snapshotVersion });
        active = { token, startedAt };
        return { ok: true, token };
      },
      check: token => { const code = status(token); return code ? fail(code) : { ok: true }; },
      cancel(token) {
        // Token identity prevents an old promise from cancelling its successor.
        if (!active || active.token !== token) return fail('STALE_REQUEST');
        active = null;
        return { ok: true };
      },
      dispose() { disposed = true; active = null; },
      receive(token, response) {
        const code = status(token);
        if (code) return fail(code);
        // Caller retains a deferred response and retries on resume (M8).
        if (!isPlaying()) return fail('PAUSED');
        active = null; // Every completed attempt is single-use, including malformed output.
        if (!response || typeof response !== 'object' || Array.isArray(response) ||
            response.requestId !== token.requestId || !Object.hasOwn(response, 'decision')) return fail('INVALID_RESPONSE');
        // Snapshot revisions are correlation metadata, not a freshness veto.
        // The dispatcher revalidates targets and living agents against current state.
        return dispatch(response.decision);
      }
    });
  }
  const api = Object.freeze({ createDecisionRequests });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotDecisionRequests = api;
})(globalThis);
