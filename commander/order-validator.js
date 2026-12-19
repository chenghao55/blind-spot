'use strict';

// Pure external-data boundary. Validation never assigns tasks or opens doors.
(function (root) {
  const { normalizeOrder } = typeof module === 'object' && module.exports
    ? require('./task-controller.js') : root.BlindSpotTaskController;
  const types = ['MOVE', 'SEARCH', 'GUARD', 'INVESTIGATE', 'PATROL', 'IDLE'];
  const id = value => typeof value === 'string' && value.length > 0 && value.length <= 128;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const exact = (value, keys) => object(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
  const invalid = () => ({ ok: false, code: 'INVALID_ENVELOPE' });
  function utf8Bytes(text) {
    let size = 0;
    for (const char of text) {
      const n = char.codePointAt(0);
      size += n <= 0x7f ? 1 : n <= 0x7ff ? 2 : n <= 0xffff ? 3 : 4;
    }
    return size;
  }
  function parseDecision(input) {
    try {
      // Copy JSON objects as well as transport strings. Never retain provider references.
      const text = typeof input === 'string' ? input : JSON.stringify(input);
      if (typeof text !== 'string' || text.length > 131072 || utf8Bytes(text) > 131072) return invalid();
      const decision = JSON.parse(text);
      if (!exact(decision, ['tacticalIntent', 'orders']) || typeof decision.tacticalIntent !== 'string' ||
          decision.tacticalIntent.length > 500 || !Array.isArray(decision.orders) || decision.orders.length > 128) return invalid();
      return { ok: true, decision };
    } catch { return invalid(); }
  }

  // Trusted live adapter supplies identity, geometry and the authorized clue registry.
  // Returned diagnostics contain fixed codes, never raw untrusted order fields.
  function validateDecision(input, live) {
    const parsed = parseDecision(input);
    if (!parsed.ok) return parsed;
    if (!live.isCurrent()) return { ok: false, code: 'STALE_SCOPE' };
    const now = live.now();
    if (!Number.isFinite(now) || now < 0) throw new TypeError('invalid live simulation time');
    const { tacticalIntent, orders } = parsed.decision;
    const counts = new Map(), accepted = [], rejected = [];
    for (const order of orders) if (object(order) && id(order.enemyId)) {
      counts.set(order.enemyId, (counts.get(order.enemyId) || 0) + 1);
    }
    for (const [index, order] of orders.entries()) {
      const enemyId = object(order) && id(order.enemyId) ? order.enemyId : undefined;
      const reject = (code,geometry) => rejected.push({ index, ...(enemyId === undefined ? {} : { enemyId }), code, ...(geometry?{geometry}:{}) });
      if (enemyId !== undefined && counts.get(enemyId) > 1) { reject('DUPLICATE_ENEMY'); continue; }
      if (!exact(order, ['enemyId', 'type', 'target']) || enemyId === undefined) { reject('INVALID_ORDER'); continue; }
      if (!types.includes(order.type)) { reject('INVALID_TYPE'); continue; }
      let normalized;
      try { normalized = normalizeOrder(order, enemyId); }
      catch { reject('INVALID_TARGET'); continue; }
      const enemy = live.getEnemy(enemyId);
      if (!enemy) { reject('UNKNOWN_ENEMY'); continue; }
      if (!enemy.currentFloor) { reject('WRONG_FLOOR'); continue; }
      if (!enemy.alive) { reject('DEAD_ENEMY'); continue; }
      let position = null;
      if (normalized.type === 'INVESTIGATE') {
        const clueId = normalized.target.clueId;
        // Generated clue IDs include the complete scope; unlike roster IDs they
        // can exceed 128 characters. The enclosing response byte limit bounds them.
        const clue = live.getClue(clueId), p = clue?.estimatedPosition;
        if (!clue || clue.clueId !== clueId || !Number.isFinite(clue.detectedAt) ||
            clue.detectedAt < 0 || clue.detectedAt > now || !p ||
            typeof p.roomId !== 'string' || !/^(0|[1-9]\d*)$/.test(p.roomId) ||
            !Number.isSafeInteger(Number(p.roomId)) || ![p.x, p.y].every(Number.isFinite)) {
          reject('UNKNOWN_CLUE'); continue;
        }
        if (clue.expired || now - clue.detectedAt >= 15000) { reject('EXPIRED_CLUE'); continue; }
        position = { roomId: p.roomId, x: p.x, y: p.y };
      } else if (normalized.type !== 'IDLE') {
        const t = normalized.target;
        position = { roomId: t.roomId, ...(normalized.type === 'GUARD' ? { x: t.x, y: t.y } : t.position || {}) };
      }
      if (position && (!live.hasRoom(position.roomId) ||
          (Object.hasOwn(position, 'x') && (position.x < 0 || position.x >= 300 || position.y < 0 || position.y >= 300)))) {
        reject('INVALID_TARGET'); continue;
      }
      const code = live.checkTarget(normalized, enemy, position);
      if (code) { reject(typeof code==='string'?code:code.code,typeof code==='object'?code.geometry:undefined); continue; }
      accepted.push({ index, order: normalized });
    }
    return { ok: true, tacticalIntent, accepted, rejected };
  }
  const api = Object.freeze({ parseDecision, validateDecision });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotOrderValidator = api;
})(globalThis);
