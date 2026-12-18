'use strict';

(function (root) {
  const { createCurrentState } = typeof module === 'object' && module.exports
    ? require('./current-state.js') : root.BlindSpotCurrentState;
  const { sanitizeReport } = typeof module === 'object' && module.exports
    ? require('./report-bus.js') : root.BlindSpotReports;
  const bytes = value => new TextEncoder().encode(JSON.stringify(value)).length;
  const freeze = value => {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  const code = value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(value);

  // Only synchronous floor memory is read. Never accept a world or session-log adapter.
  function buildCommanderContext(memory, { previousTacticalIntent = null,
    validationFeedback = [], triggerReasons = [], maxBytes = 65536 } = {}) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || maxBytes > 65536) throw TypeError('context byte limit');
    let verifier;
    try {
      const s = memory.snapshot(), selected = memory.selectRelevant();
      if (!Number.isSafeInteger(s.revision) || s.revision < 0) throw TypeError('revision');
      verifier = createCurrentState({ sessionId: s.sessionId, floorEpoch: s.floorEpoch,
        snapshotAt: s.snapshotAt, floorMap: s.floorMap, enemies: s.enemies });
      const rooms = new Set(s.floorMap.rooms.map(r => r.id)), agents = new Set(s.enemies.map(e => e.enemyId));
      const position = p => {
        if (!rooms.has(p?.roomId) || ![p.x, p.y].every(v => Number.isFinite(v) && v >= 0 && v < 300)) throw TypeError('position');
      };
      const report = r => {
        const clean = sanitizeReport(r);
        if (clean.sessionId !== s.sessionId || clean.floorEpoch !== s.floorEpoch ||
            !agents.has(clean.enemyId) || clean.timestamp > s.snapshotAt) throw TypeError('report scope/time');
        const p = clean.payload;
        for (const point of [p.observation?.position, p.lastKnown?.position, p.clue?.estimatedPosition]) if (point) position(point);
        if (p.searchRecord && !rooms.has(p.searchRecord.roomId)) throw TypeError('search room');
        return clean;
      };
      const age = at => {
        if (!Number.isFinite(at) || at < 0 || at > s.snapshotAt) throw TypeError('observation time');
        return s.snapshotAt - at;
      };
      // Rebuild global visibility from whitelisted per-observer records, ignoring
      // any supplied player/debug/cache object. Dead observers remain historical.
      if (!Array.isArray(s.observers) || s.observers.length !== agents.size ||
          new Set(s.observers.map(o => o.enemyId)).size !== agents.size) throw TypeError('observers');
      for (const o of s.observers) {
        if (!agents.has(o.enemyId) || typeof o.visible !== 'boolean' || (o.visible && !o.lastObservation)) throw TypeError('observer');
        if (o.lastObservation) {
          const r = report({ eventId: o.enemyId, sessionId: s.sessionId, floorEpoch: s.floorEpoch,
            enemyId: o.enemyId, timestamp: s.snapshotAt, payload: o.visible
              ? { type: 'PLAYER_SPOTTED', observation: o.lastObservation }
              : { type: 'PLAYER_LOST', lastKnown: o.lastObservation } });
          if (verifier.applyReport(r, s.snapshotAt) !== 'ACCEPTED') throw TypeError('observer report');
        }
      }
      const clean = verifier.snapshot();
      const annotate = o => o && ({ position: o.position, observedAt: o.observedAt, ageMs: age(o.observedAt) });
      if (previousTacticalIntent !== null && typeof previousTacticalIntent !== 'string') throw TypeError('intent');
      if (!Array.isArray(validationFeedback) || !Array.isArray(triggerReasons)) throw TypeError('feedback');
      const context = { schemaVersion: 1, sessionId: s.sessionId, floorEpoch: s.floorEpoch,
        snapshotAt: s.snapshotAt, snapshotVersion: s.revision, map: clean.floorMap, enemies: clean.enemies,
        player: { ...clean.player, lastKnown: annotate(clean.player.lastKnown) },
        observers: clean.observers.map(o => ({ ...o, lastObservation: annotate(o.lastObservation) })),
        clues: [], searchRecords: [], recentEvents: [],
        previousTacticalIntent: previousTacticalIntent?.slice(0, 500) ?? null,
        validationFeedback: validationFeedback.slice(0, 10).map(f => {
          if (!code(f?.code) || (f.enemyId !== undefined && !agents.has(f.enemyId))) throw TypeError('feedback');
          return { ...(f.enemyId === undefined ? {} : { enemyId: f.enemyId }), code: f.code, message: f.code };
        }), triggerReasons: [...new Set(triggerReasons.slice(0, 10).map(r => {
          if (!code(r)) throw TypeError('trigger'); return r;
        }))], omitted: { recentEvents: 0, clues: 0, searchRecords: 0 } };
      for (const [key, cap] of [['recentEvents', 40], ['clues', 20], ['searchRecords', 25]]) {
        if (!Array.isArray(selected[key]) || selected[key].length > cap) throw TypeError('selection bound');
      }
      context.recentEvents = selected.recentEvents.map(r => ({ ...report(r), ageMs: age(r.timestamp) }));
      context.clues = selected.clues.map(c => {
        const r = report({ eventId: c.clueId, sessionId: s.sessionId, floorEpoch: s.floorEpoch,
          enemyId: c.reporterId, timestamp: c.detectedAt, payload: { type: 'SOUND_DETECTED', clue: c } });
        if (typeof c.expired !== 'boolean') throw TypeError('clue status');
        return { ...r.payload.clue, reporterId: c.reporterId, expired: c.expired, ageMs: age(c.detectedAt) };
      });
      context.searchRecords = selected.searchRecords.map(r => {
        const out = report({ eventId: 'search', sessionId: s.sessionId, floorEpoch: s.floorEpoch,
          enemyId: r.enemyId, timestamp: r.searchedAt, payload: { type: 'TASK_COMPLETED',
            taskId: 'search', orderType: 'SEARCH', searchRecord: r } });
        return { ...out.payload.searchRecord, ageMs: age(r.searchedAt) };
      });
      // Remove oldest low-priority entries first, preserving the entire core.
      const candidates = [
        ...context.recentEvents.map(value => ({ key: 'recentEvents', value, at: value.timestamp,
          rank: value.payload.type === 'PLAYER_POSITION_UPDATED' ? 0 :
            ['TASK_COMPLETED', 'TASK_FAILED', 'LOCAL_SEARCH_COMPLETED', 'SOUND_INVESTIGATION_COMPLETED'].includes(value.payload.type) ? 1 : 3 })),
        ...context.clues.map(value => ({ key: 'clues', value, at: value.detectedAt, rank: value.expired ? 1 : 2 })),
        ...context.searchRecords.map(value => ({ key: 'searchRecords', value, at: value.searchedAt, rank: 1 }))
      ].sort((a, b) => a.rank - b.rank || a.at - b.at);
      let byteLength = bytes(context);
      for (const item of candidates) {
        if (byteLength <= maxBytes) break;
        context[item.key].splice(context[item.key].indexOf(item.value), 1);
        context.omitted[item.key]++; byteLength = bytes(context);
      }
      if (byteLength > maxBytes) return Object.freeze({ ok: false, code: 'CONTEXT_TOO_LARGE' });
      return Object.freeze({ ok: true, context: freeze(context), byteLength });
    } catch { return Object.freeze({ ok: false, code: 'INVALID_CONTEXT' }); }
    finally { verifier?.dispose(); }
  }
  const api = Object.freeze({ buildCommanderContext });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotContextBuilder = api;
})(globalThis);
