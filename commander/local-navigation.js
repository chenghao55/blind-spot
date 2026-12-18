'use strict';

(function (root) {
  const DEFAULTS=Object.freeze({speed:43,arrival:4,stuckSeconds:2,maxReplans:2});
  const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // A single 300px room: 21 * 21 candidates, cardinal BFS only. Geometry
  // adapters check full swept segments, including exact endpoint connectors.
  function planLocalPath(start, target, origin, legal, clear) {
    if (![start, target, origin].every(point)) return null;
    const inside = p => p.x >= origin.x && p.x <= origin.x + 300 &&
      p.y >= origin.y && p.y <= origin.y + 300;
    if (![start, target].every(p => inside(p) && legal(p))) return null;
    if (clear(start, target)) return [{ ...target }];
    const nodes = Array.from({ length: 441 }, (_, i) => ({
      x: origin.x + (i % 21) * 15, y: origin.y + Math.floor(i / 21) * 15
    }));
    const valid = nodes.map(legal), parents = new Map(), queue = [];
    const candidates = nodes.map((p, i) => i).filter(i => valid[i])
      .sort((a, b) => distance(start, nodes[a]) - distance(start, nodes[b]) || a - b);
    for (const i of candidates) if (clear(start, nodes[i])) {
      parents.set(i, null); queue.push(i);
    }
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      if (clear(nodes[i], target)) {
        const path = [{ ...target }];
        for (let cursor = i; cursor !== null; cursor = parents.get(cursor)) path.push({ ...nodes[cursor] });
        return path.reverse();
      }
      const col = i % 21, row = Math.floor(i / 21);
      for (const next of [col > 0 ? i - 1 : -1, col < 20 ? i + 1 : -1,
        row > 0 ? i - 21 : -1, row < 20 ? i + 21 : -1]) {
        if (next < 0 || !valid[next] || parents.has(next) || !clear(nodes[i], nodes[next])) continue;
        parents.set(next, i); queue.push(next);
      }
    }
    return null;
  }

  function createLocalNavigation(actor, target, { plan, move, clear, speed = DEFAULTS.speed,
    arrival = DEFAULTS.arrival, stuckSeconds = DEFAULTS.stuckSeconds, maxReplans = DEFAULTS.maxReplans }) {
    if (!point(actor) || !point(target) || ![speed, arrival, stuckSeconds].every(n => Number.isFinite(n) && n > 0) ||
      !Number.isSafeInteger(maxReplans) || maxReplans < 0 || maxReplans > 2) throw new TypeError('invalid navigation configuration');
    target = { ...target };
    let path = plan(actor, target), index = 0, stalled = 0, replans = 0;
    let status = path ? 'MOVING' : 'FAILED', reason = path ? null : 'UNREACHABLE';
    let best = path ? distance(actor, path[0]) : Infinity;
    const result = () => ({ status, reason, replans });
    return Object.freeze({
      getResult: result,
      tick(dt) {
        if (!Number.isFinite(dt) || dt < 0 || dt > .04) throw new RangeError('dt must be 0..0.04 simulation seconds');
        if (status !== 'MOVING' || dt === 0) return result();
        if (distance(actor, target) <= arrival && clear(actor, target)) {
          status = 'ARRIVED'; return result();
        }
        // Intermediate waypoints are approached precisely; never snap or skip
        // a corner using the looser final arrival tolerance.
        if (distance(actor, path[index]) < .001 && index < path.length - 1) {
          index++; best = distance(actor, path[index]); stalled = 0;
        }
        const next = path[index], before = distance(actor, next);
        if (clear(actor, next) && before > 0) {
          const step = Math.min(speed * dt, before);
          move(actor, (next.x - actor.x) / before * step, (next.y - actor.y) / before * step, dt);
        }
        const remaining = distance(actor, next);
        stalled += dt;
        if (remaining < best - .1) { best = remaining; stalled = 0; }
        if (stalled + 1e-9 >= stuckSeconds) {
          if (replans >= maxReplans) { status = 'FAILED'; reason = 'STUCK'; }
          else {
            replans++; path = plan(actor, target); index = 0; stalled = 0;
            if (!path) { status = 'FAILED'; reason = 'UNREACHABLE'; }
            else best = distance(actor, path[0]);
          }
        }
        if (status === 'MOVING' && distance(actor, target) <= arrival && clear(actor, target)) status = 'ARRIVED';
        return result();
      }
    });
  }
  const api = Object.freeze({ planLocalPath, createLocalNavigation, DEFAULTS });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotLocalNavigation = api;
})(globalThis);
