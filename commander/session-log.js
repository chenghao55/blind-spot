'use strict';

(function (root) {
  const { sanitizeReport } = typeof module === 'object' && module.exports
    ? require('./report-bus.js') : root.BlindSpotReports;
  const id = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 128;
  const time = v => Number.isFinite(v) && v >= 0;
  // UTF-8 JSON size, including surrogate pairs, without requiring browser APIs.
  function bytes(value) {
    let size = 0;
    for (const c of JSON.stringify(value)) {
      const n = c.codePointAt(0);
      size += n <= 127 ? 1 : n <= 2047 ? 2 : n <= 65535 ? 3 : 4;
    }
    return size;
  }
  function createSessionLog({ sessionId, maxRecords = 5000, maxBytes = 8 * 1024 * 1024 }) {
    if (!id(sessionId) || !Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 5000 ||
        !Number.isSafeInteger(maxBytes) || maxBytes < 1024 || maxBytes > 8 * 1024 * 1024) throw TypeError('log config');
    const floors = [], records = [], seen = new Set();
    let current = null, enemies = new Set(), closed = false, accepted = 0, dropped = 0, recordBytes = 0;
    // Reserve envelope/counters and future closure metadata. Floor metadata is never evicted.
    let usedBytes = bytes({ schemaVersion: 1, sessionId, floors: [], records: [] }) + 256;
    const key = r => JSON.stringify([r.floorEpoch, r.eventId]);
    function evict() {
      const old = records.shift(); usedBytes -= old.size; recordBytes -= old.size; seen.delete(key(old.report)); dropped++;
    }
    function room(size) {
      while (usedBytes + size > maxBytes && records.length) evict();
      return usedBytes + size <= maxBytes;
    }
    return Object.freeze({
      beginFloor({ floorEpoch, floorId, enemyIds, startedAt }) {
        if (closed) return 'STALE_SCOPE';
        if (![floorEpoch, floorId].every(id) || !time(startedAt) || !Array.isArray(enemyIds) ||
            !enemyIds.every(id) || new Set(enemyIds).size !== enemyIds.length) return 'INVALID_FLOOR';
        if (floors.some(f => f.floorEpoch === floorEpoch)) return 'STALE_SCOPE';
        if (current && startedAt < current.startedAt) return 'INVALID_FLOOR';
        const floor = { floorEpoch, floorId, startedAt };
        const size = bytes(floor) + 1;
        if (floors.length === 5000 || usedBytes + size > maxBytes && !records.length) return 'CAPACITY';
        if (!room(size)) return 'CAPACITY';
        floors.push(floor); usedBytes += size; current = floor; enemies = new Set(enemyIds);
        return 'ACCEPTED';
      },
      appendReport(report) {
        if (closed || !current || report?.sessionId !== sessionId || report?.floorEpoch !== current.floorEpoch) return 'STALE_SCOPE';
        if (!enemies.has(report.enemyId)) return 'UNKNOWN_ENEMY';
        let clean;
        try { clean = sanitizeReport(report); } catch { return 'INVALID_REPORT'; }
        if (clean.timestamp < current.startedAt) return 'INVALID_REPORT';
        if (seen.has(key(clean))) return 'DUPLICATE';
        const size = bytes(clean) + 1;
        // An oversized record must not evict useful existing diagnostics.
        if (size + usedBytes - recordBytes > maxBytes) { dropped++; return 'CAPACITY'; }
        while (records.length >= maxRecords) evict();
        room(size);
        records.push({ report: clean, size }); usedBytes += size; recordBytes += size; seen.add(key(clean)); accepted++;
        return 'ACCEPTED';
      },
      snapshot: () => structuredClone({ schemaVersion: 1, sessionId, floors,
        records: records.map(r => r.report), accepted, dropped, closed }),
      close() { closed = true; enemies.clear(); }
    });
  }
  if (typeof module === 'object' && module.exports) module.exports = { createSessionLog };
  else root.BlindSpotSessionLog = Object.freeze({ createSessionLog });
})(globalThis);
