'use strict';

(function (root) {
  const id = v => typeof v === 'string' && v.trim().length > 0;
  const time = v => Number.isFinite(v) && v >= 0;
  const commands = ['MOVE', 'SEARCH', 'GUARD', 'INVESTIGATE', 'PATROL', 'IDLE'];
  const results = ['COMPLETED', 'TIMED_OUT', 'UNREACHABLE', 'INTERRUPTED'];
  function position(p) {
    if (!p || !/^(0|[1-9]\d*)$/.test(p.roomId) || typeof p.roomId !== 'string' ||
        ![p.x, p.y].every(v => Number.isFinite(v) && v >= 0 && v < 300)) throw Error('position');
    return { roomId: p.roomId, x: p.x, y: p.y };
  }
  function observation(o) {
    if (!o || !time(o.observedAt)) throw Error('observation');
    return { position: position(o.position), observedAt: o.observedAt };
  }
  function payload(p, enemyId) {
    const out = { type: p?.type };
    switch (p?.type) {
      case 'PLAYER_SPOTTED': case 'PLAYER_POSITION_UPDATED':
        out.observation = observation(p.observation); break;
      case 'PLAYER_LOST': out.lastKnown = observation(p.lastKnown); break;
      case 'SOUND_DETECTED': {
        const c = p.clue;
        if (!id(c?.clueId) || !['SPRINT', 'DASH', 'GUNFIRE'].includes(c.soundType) || !time(c.detectedAt)) throw Error('clue');
        out.clue = { clueId: c.clueId, soundType: c.soundType, detectedAt: c.detectedAt,
          estimatedPosition: position(c.estimatedPosition) }; break;
      }
      case 'ENEMY_DAMAGED':
        if (!time(p.currentHp) || !time(p.previousHp) || p.previousHp <= p.currentHp) throw Error('hp');
        out.previousHp = p.previousHp; out.currentHp = p.currentHp; break;
      case 'ENEMY_DIED': break;
      case 'TASK_COMPLETED': case 'TASK_FAILED':
        if (!id(p.taskId)) throw Error('task');
        out.taskId = p.taskId;
        if (p.type === 'TASK_COMPLETED') {
          if (!commands.includes(p.orderType)) throw Error('command');
          out.orderType = p.orderType;
        } else {
          if (!id(p.reason)) throw Error('reason');
          out.reason = p.reason.slice(0, 120);
        }
        if (p.searchRecord) {
          const s = p.searchRecord;
          if (s.enemyId !== enemyId || !time(s.searchedAt) || !['DETECTED', 'NOT_DETECTED', 'INCOMPLETE'].includes(s.result)) throw Error('search');
          position({ roomId: s.roomId, x: 0, y: 0 });
          out.searchRecord = { roomId: s.roomId, enemyId, searchedAt: s.searchedAt, result: s.result };
        }
        break;
      case 'LOCAL_SEARCH_COMPLETED': case 'SOUND_INVESTIGATION_COMPLETED':
        if (!results.includes(p.result)) throw Error('result');
        out.result = p.result;
        if (p.type === 'SOUND_INVESTIGATION_COMPLETED') {
          if (!id(p.clueId)) throw Error('clue');
          out.clueId = p.clueId;
        }
        break;
      default: throw Error('type');
    }
    return out;
  }
  function sanitizeReport(report) {
    if (![report?.eventId, report?.sessionId, report?.floorEpoch, report?.enemyId].every(id) || !time(report.timestamp)) throw TypeError('report');
    const clean = payload(report.payload, report.enemyId);
    const observed = clean.observation?.observedAt ?? clean.lastKnown?.observedAt ?? clean.clue?.detectedAt ?? clean.searchRecord?.searchedAt;
    if (observed > report.timestamp) throw TypeError('future observation');
    return { eventId: report.eventId, sessionId: report.sessionId, floorEpoch: report.floorEpoch,
      enemyId: report.enemyId, timestamp: report.timestamp, payload: clean };
  }
  function createReportBus({ sessionId, floorEpoch, enemyIds }, isCurrent = () => true) {
    if (![sessionId, floorEpoch].every(id) || !Array.isArray(enemyIds) || !enemyIds.every(id) || typeof isCurrent !== 'function') throw TypeError('report scope');
    const enemies = new Set(enemyIds), seen = new Set();
    let pending = [], disposed = false, dropped = 0;
    return Object.freeze({
      publish(report) {
        if (disposed || !isCurrent() || report?.sessionId !== sessionId || report?.floorEpoch !== floorEpoch) return 'STALE_SCOPE';
        if (!enemies.has(report.enemyId)) return 'UNKNOWN_ENEMY';
        if (!id(report.eventId) || !time(report.timestamp)) return 'INVALID_REPORT';
        if (seen.has(report.eventId)) return 'DUPLICATE';
        let clean;
        try { clean = sanitizeReport(report); } catch { return 'INVALID_REPORT'; }
        seen.add(report.eventId);
        if (pending.length === 5000) { pending.shift(); dropped++; }
        pending.push(clean);
        return 'ACCEPTED';
      },
      takeReports() { const reports = structuredClone(pending); pending = []; return reports; },
      getStats: () => ({ accepted: seen.size, pending: pending.length, dropped, disposed }),
      dispose() { disposed = true; }
    });
  }
  if (typeof module === 'object' && module.exports) module.exports = { createReportBus, sanitizeReport };
  else root.BlindSpotReports = Object.freeze({ createReportBus, sanitizeReport });
})(globalThis);
