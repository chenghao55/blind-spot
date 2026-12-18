'use strict';
// Accepted memory transitions only. No engine reads, timers, provider or task writes.
(function(root) {
  const DEFAULTS=Object.freeze({movementThreshold:60,hpThreshold:10});
  const rank = { LOW: 1, MEDIUM: 2, HIGH: 3 };
  function createEventPriority(initial, { movementThreshold = DEFAULTS.movementThreshold, hpThreshold = DEFAULTS.hpThreshold } = {}) {
    if (![movementThreshold, hpThreshold].every(n => Number.isFinite(n) && n > 0)) throw TypeError('priority thresholds');
    const { sessionId, floorEpoch } = initial;
    const roster = new Set(initial.enemies.map(e => e.enemyId));
    const deaths = new Set(initial.enemies.filter(e=>!e.alive).map(e=>e.enemyId));
    const health = new Map(initial.enemies.map(e => [e.enemyId, e.hp]));
    let anchor = structuredClone(initial.player.lastKnown), revision = 0, disposed = false;
    const pending = new Map();
    function add(enemyId, reason, priority, at) {
      const key = JSON.stringify([enemyId, reason]), old = pending.get(key);
      const value = { enemyId, reason, priority: old && rank[old.priority] > rank[priority] ? old.priority : priority,
        firstAt: old?.firstAt ?? at, lastAt: Math.max(old?.lastAt ?? at, at), revision: ++revision,
        count: Math.min(Number.MAX_SAFE_INTEGER, (old?.count || 0) + 1) };
      pending.set(key, value);
    }
    add(null, 'INITIAL_PLAN', 'HIGH', initial.snapshotAt);
    return Object.freeze({
      observe(report, before, after) {
        if (disposed || [report,before,after].some(s => s.sessionId !== sessionId || s.floorEpoch !== floorEpoch) ||
            !roster.has(report.enemyId)) return false;
        const p = report.payload, id = report.enemyId, at = report.timestamp;
        let reason = p.type, priority = 'LOW';
        if (before.player.status === 'VISIBLE' && after.player.status === 'LOST') {
          add(id, 'GLOBAL_SIGHT_LOST', 'HIGH', at);
        }
        const was = before.observers.find(o=>o.enemyId===id), now = after.observers.find(o=>o.enemyId===id);
        if (p.observation && after.player.lastKnown &&
            p.observation.observedAt === after.player.lastKnown.observedAt) {
          const sight = after.player.lastKnown, a = anchor?.position, b = sight.position;
          if (p.type === 'PLAYER_SPOTTED' && !was?.visible && now?.visible) {
            priority = 'HIGH'; anchor = structuredClone(sight);
          } else if (anchor && sight.observedAt >= anchor.observedAt && (a.roomId !== b.roomId || Math.hypot(a.x-b.x,a.y-b.y) >= movementThreshold)) {
            priority = 'HIGH'; reason = a.roomId !== b.roomId ? 'OBSERVED_ROOM_CHANGED' : 'SIGNIFICANT_MOVEMENT';
            anchor = structuredClone(sight);
          } else if (!anchor) anchor = structuredClone(sight);
        } else if (p.type === 'ENEMY_DIED') {
          // Lethal DAMAGE may already have set alive=false before DIED arrives.
          if (!deaths.has(id)) { priority = 'HIGH'; deaths.add(id); }
        } else if (p.type === 'ENEMY_DAMAGED') {
          const hp = after.enemies.find(e=>e.enemyId===id).hp;
          if (health.get(id) - hp >= hpThreshold) { priority='HIGH'; reason='SIGNIFICANT_DAMAGE'; health.set(id,hp); }
        } else if (p.type === 'SOUND_DETECTED') priority = 'MEDIUM';
        else if (['SOUND_INVESTIGATION_COMPLETED','LOCAL_SEARCH_COMPLETED'].includes(p.type) &&
            after.player.status !== 'VISIBLE' && (after.player.lastKnown || (after.hasActiveClue ?? after.clues.some(c=>!c.expired)))) priority='MEDIUM';
        add(id, reason, priority, at);
        return true;
      },
      snapshot: () => structuredClone({ revision, priority: [...pending.values()].reduce((best,e)=>rank[e.priority]>rank[best]?e.priority:best,'LOW'),
        meaningful: [...pending.values()].some(e=>e.priority!=='LOW'), entries: [...pending.values()] }),
      acknowledge(through) {
        if (!Number.isSafeInteger(through) || through < 0 || through > revision) throw TypeError('priority watermark');
        for(const [key,value] of pending) if(value.revision <= through) pending.delete(key);
      },
      dispose() { disposed=true; pending.clear(); health.clear(); deaths.clear(); anchor=null; }
    });
  }
  const api=Object.freeze({ createEventPriority, DEFAULTS });
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.BlindSpotEventPriority=api;
})(globalThis);
