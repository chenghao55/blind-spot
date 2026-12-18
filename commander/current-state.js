'use strict';

(function (root) {
  const { createReportBus } = typeof module === 'object' && module.exports
    ? require('./report-bus.js') : root.BlindSpotReports;
  const { normalizeOrder } = typeof module === 'object' && module.exports
    ? require('./task-controller.js') : root.BlindSpotTaskController;
  const id = v => typeof v === 'string' && v.trim().length > 0;
  const time = v => Number.isFinite(v) && v >= 0;
  const roomId = v => typeof v === 'string' && /^(0|[1-9]\d*)$/.test(v) && Number.isSafeInteger(Number(v));
  const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const behaviors = ['COMBAT', 'PURSUE', 'LOCAL_SEARCH', 'SOUND_INVESTIGATION', 'ASSIGNED_TASK', 'FALLBACK_PATROL'];
  const statuses = ['ASSIGNED', 'EXECUTING', 'INTERRUPTED', 'COMPLETED', 'FAILED', 'CANCELLED'];

  // This boundary accepts own-agent data and typed observations, never player truth.
  function createCurrentState({ sessionId, floorEpoch, floorMap, enemies, snapshotAt = 0, clueMaxAgeMs = 15000 }, isCurrent = () => true) {
    if (![sessionId, floorEpoch, floorMap?.floorId].every(id) || !time(snapshotAt) ||
        !Array.isArray(floorMap.rooms) || !Array.isArray(floorMap.exits) || typeof isCurrent !== 'function' ||
        !Number.isFinite(clueMaxAgeMs) || clueMaxAgeMs <= 0) throw TypeError('memory scope/map');
    const rooms = new Set(floorMap.rooms.map(r => r.id));
    if (rooms.size !== floorMap.rooms.length || !rooms.size || ![...rooms].every(roomId)) throw TypeError('rooms');
    function position(p) {
      if (!p || !rooms.has(p.roomId) || ![p.x, p.y].every(v => Number.isFinite(v) && v >= 0 && v < 300)) throw TypeError('position');
      return { roomId: p.roomId, x: p.x, y: p.y };
    }
    const map = { floorId: floorMap.floorId, rooms: floorMap.rooms.map(r => {
      if (!Array.isArray(r.neighbors) || r.neighbors.some(n => !rooms.has(n))) throw TypeError('neighbors');
      return { id: r.id, neighbors: [...new Set(r.neighbors)].sort(compare) };
    }).sort((a, b) => compare(a.id, b.id)), exits: floorMap.exits.map(e => {
      if (!id(e.id) || !['STAIRS', 'EXIT'].includes(e.type) || (e.type === 'STAIRS' && !id(e.toFloor))) throw TypeError('exit');
      return { id: e.id, type: e.type, ...position(e), ...(e.type === 'STAIRS' ? { toFloor: e.toFloor } : {}) };
    }) };
    function agent(e) {
      if (!id(e?.enemyId) || !time(e.hp) || typeof e.alive !== 'boolean' || e.alive !== (e.hp > 0) || !behaviors.includes(e.behavior)) throw TypeError('agent');
      let task = null;
      if (e.task !== null) {
        if (!id(e.task?.taskId) || !statuses.includes(e.task.status)) throw TypeError('task');
        task = { taskId: e.task.taskId, order: normalizeOrder(e.task.order, e.enemyId), status: e.task.status };
      }
      return { enemyId: e.enemyId, position: position(e.position), hp: e.hp, alive: e.alive, task, behavior: e.behavior };
    }
    function roster(input) {
      if (!Array.isArray(input)) throw TypeError('roster');
      const result = new Map(input.map(e => { const clean = agent(e); return [clean.enemyId, clean]; }));
      if (result.size !== input.length) throw TypeError('duplicate agent');
      return result;
    }
    let agents = roster(enemies), revision = 0, disposed = false, now = snapshotAt;
    const observers = new Map([...agents.keys()].map(enemyId => [enemyId,
      { enemyId, visible: false, lastObservation: null, transition: null }]));
    const agentAt = new Map([...agents.keys()].map(key => [key, now]));
    const dead = new Set([...agents.values()].filter(e => !e.alive).map(e => e.enemyId));
    const history = [], relevantEvents = [], clues = new Map(), searches = [];
    let latestClueAt = null;
    const live = () => !disposed && isCurrent();
    const bus = createReportBus({ sessionId, floorEpoch, enemyIds: [...agents.keys()] }, live);
    function clock(at) { if (!time(at) || at < now) throw TypeError('non-monotonic snapshot time'); }
    function remember(observer, observation) {
      const old = observer.lastObservation;
      if (!old || observation.observedAt > old.observedAt ||
          (observation.observedAt === old.observedAt && compare(JSON.stringify(observation), JSON.stringify(old)) > 0)) {
        observer.lastObservation = observation;
      }
    }
    const newest = (a, b) => b.timestamp - a.timestamp || compare(a.eventId, b.eventId);
    const storedClues = () => [...clues.values()].map(c => ({ ...c, expired: now - c.detectedAt >= clueMaxAgeMs }));
    const relevance = (a,b) => Number(a.payload.type === 'PLAYER_POSITION_UPDATED') - Number(b.payload.type === 'PLAYER_POSITION_UPDATED') || newest(a,b);
    function observationState() {
      const seen=[...observers.values()].sort((a,b)=>compare(a.enemyId,b.enemyId));
      const activeObservers=seen.filter(o=>o.visible&&!dead.has(o.enemyId)).map(o=>o.enemyId);
      const observations=seen.filter(o=>o.lastObservation).sort((a,b)=>b.lastObservation.observedAt-a.lastObservation.observedAt||compare(a.enemyId,b.enemyId));
      const lastKnown=observations[0]?.lastObservation||null;
      return {seen,player:{status:activeObservers.length?'VISIBLE':lastKnown?'LOST':'UNKNOWN',activeObservers,lastKnown}};
    }
    function selectRelevant({ maxEvents = 40, maxClues = 20, maxSearchRecords = 25 } = {}) {
      for (const [value, cap] of [[maxEvents, 40], [maxClues, 20], [maxSearchRecords, 25]]) {
        if (!Number.isSafeInteger(value) || value < 0 || value > cap) throw TypeError('selection limit');
      }
      // Preserve discrete transitions/results ahead of repetitive position updates;
      // relevance here is only freshness/type, never an inferred tactical strategy.
      const recentEvents = relevantEvents.slice(0,maxEvents).sort(newest);
      return structuredClone({ recentEvents,
        clues: storedClues().sort((a, b) => Number(a.expired) - Number(b.expired) ||
          b.detectedAt - a.detectedAt || compare(a.clueId, b.clueId)).slice(0, maxClues)
          .map(c => ({ ...c, ageMs: now - c.detectedAt })),
        searchRecords: [...searches].sort((a, b) => b.record.searchedAt - a.record.searchedAt ||
          compare(a.eventId, b.eventId)).slice(0, maxSearchRecords)
          .map(s => ({ ...s.record, ageMs: now - s.record.searchedAt })) });
    }
    return Object.freeze({
      advance(at) {
        if (!live()) return 'STALE_SCOPE';
        clock(at);
        if (at !== now) { now = at; revision++; }
        return 'ACCEPTED';
      },
      getHistory: () => structuredClone(history),
      // Fixed-size priority facts: no floor map, history, task payloads or clue list.
      snapshotForPriority() {
        const {seen,player}=observationState();
        return structuredClone({sessionId,floorEpoch,snapshotAt:now,
          enemies:[...agents.values()].map(({enemyId,hp,alive})=>({enemyId,hp,alive})),
          observers:seen.map(({enemyId,visible})=>({enemyId,visible})),player,
          hasActiveClue:latestClueAt!==null&&now-latestClueAt<clueMaxAgeMs});
      },
      selectRelevant,
      syncAgents(input, at) {
        if (!live()) return 'STALE_SCOPE';
        clock(at);
        const next = roster(input);
        if (next.size !== agents.size || [...next.keys()].some(key => !agents.has(key))) throw TypeError('changed roster');
        for (const [key, e] of next) {
          if (dead.has(key) && e.alive) throw TypeError('dead agent resurrection');
        }
        for (const [key, e] of next) {
          if (!e.alive) { dead.add(key); observers.get(key).visible = false; }
          agentAt.set(key, at);
        }
        agents = next; now = at; revision++; return 'ACCEPTED';
      },
      applyReport(report, at) {
        if (!live()) return 'STALE_SCOPE';
        clock(at);
        if (!time(report?.timestamp) || report.timestamp > at) return 'INVALID_REPORT';
        // Validate against the real map before accepting/deduplicating the event.
        try {
          const p = report.payload;
          for (const point of [p?.observation?.position, p?.lastKnown?.position, p?.clue?.estimatedPosition]) if (point) position(point);
          if (p?.searchRecord && !rooms.has(p.searchRecord.roomId)) return 'INVALID_REPORT';
        } catch { return 'INVALID_REPORT'; }
        const result = bus.publish(report);
        if (result !== 'ACCEPTED') return result;
        const clean = bus.takeReports()[0], p = clean.payload, key = clean.enemyId;
        history.push(clean);
        relevantEvents.push(clean);relevantEvents.sort(relevance);if(relevantEvents.length>40)relevantEvents.pop();
        if (p.clue) {
          latestClueAt=Math.max(latestClueAt??0,p.clue.detectedAt);
          const candidate = { ...p.clue, reporterId: key }, previous = clues.get(p.clue.clueId);
          if (!previous || candidate.detectedAt > previous.detectedAt ||
              (candidate.detectedAt === previous.detectedAt && compare(JSON.stringify(candidate), JSON.stringify(previous)) > 0)) {
            clues.set(candidate.clueId, candidate);
          }
        }
        if (p.searchRecord) searches.push({ eventId: clean.eventId, record: p.searchRecord });
        const observer = observers.get(key), e = agents.get(key);
        if (p.observation || p.lastKnown) {
          remember(observer, p.observation || p.lastKnown);
          // Loss wins a same-tick tie; event ID then makes all other ties stable.
          const rank = [clean.timestamp, p.type === 'PLAYER_LOST' ? 1 : 0, clean.eventId];
          const previous = observer.transition;
          if (!previous || rank[0] > previous[0] || (rank[0] === previous[0] &&
              (rank[1] > previous[1] || (rank[1] === previous[1] && compare(rank[2], previous[2]) > 0)))) {
            observer.transition = rank;
            observer.visible = !dead.has(key) && p.type !== 'PLAYER_LOST';
          }
        } else if (p.type === 'ENEMY_DIED') {
          dead.add(key); e.alive = false; e.hp = 0; observer.visible = false;
        } else if (p.type === 'ENEMY_DAMAGED' && !dead.has(key) && clean.timestamp >= agentAt.get(key)) {
          e.hp = clean.timestamp === agentAt.get(key) ? Math.min(e.hp, p.currentHp) : p.currentHp;
          agentAt.set(key, clean.timestamp);
          if (e.hp === 0) { dead.add(key); e.alive = false; observer.visible = false; }
        }
        now = at; revision++; return 'ACCEPTED';
      },
      snapshot() {
        const {seen,player}=observationState();
        return structuredClone({ sessionId, floorEpoch, snapshotAt: now, revision, floorMap: map,
          clues: storedClues().sort((a, b) => compare(a.clueId, b.clueId)),
          searchRecords: [...searches].sort((a, b) => b.record.searchedAt - a.record.searchedAt ||
            compare(a.eventId, b.eventId)).map(s => s.record),
          recentEvents: selectRelevant().recentEvents,
          enemies: [...agents.values()].sort((a, b) => compare(a.enemyId, b.enemyId)),
          observers: seen.map(({ enemyId, visible, lastObservation }) => ({ enemyId, visible, lastObservation })),
          player });
      },
      dispose() { disposed = true; bus.dispose(); }
    });
  }
  if (typeof module === 'object' && module.exports) module.exports = { createCurrentState };
  else root.BlindSpotCurrentState = Object.freeze({ createCurrentState });
})(globalThis);
