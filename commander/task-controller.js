'use strict';

// Local assignment state only. M6 validates live identities, geometry and clues;
// command execution and behavior arbitration belong to the game adapters.
(function (root) {
  let sequence = 0;
  const active = task => task && ['ASSIGNED', 'EXECUTING', 'INTERRUPTED'].includes(task.status);
  const copy = value => structuredClone(value);

  function normalizeOrder(order, enemyId) {
    function exact(value, keys) {
      if (!value || typeof value !== 'object' || Array.isArray(value) ||
          Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) {
        throw new TypeError('invalid order shape');
      }
    }
    function room(id) {
      if (typeof id !== 'string' || !/^(0|[1-9]\d*)$/.test(id) || !Number.isSafeInteger(Number(id))) {
        throw new TypeError('room ID must be a canonical decimal string');
      }
      return id;
    }
    function point(p) {
      exact(p, ['x', 'y']);
      if (![p.x, p.y].every(Number.isFinite)) throw new TypeError('invalid point');
      return { x: p.x === 0 ? 0 : p.x, y: p.y === 0 ? 0 : p.y };
    }
    exact(order, ['enemyId', 'type', 'target']);
    if (order.enemyId !== enemyId) throw new TypeError('wrong enemy');
    const t = order.target;
    let target;
    switch (order.type) {
      case 'MOVE':
        exact(t, Object.hasOwn(t || {}, 'position') ? ['roomId', 'position'] : ['roomId']);
        target = { roomId: room(t.roomId) };
        if (Object.hasOwn(t, 'position')) target.position = point(t.position);
        break;
      case 'SEARCH':
        exact(t, ['roomId']); target = { roomId: room(t.roomId) }; break;
      case 'GUARD': {
        exact(t, ['roomId', 'x', 'y']);
        target = { roomId: room(t.roomId), ...point({ x: t.x, y: t.y }) }; break;
      }
      case 'PATROL':
        exact(t, ['roomId', 'radius']);
        if (!Number.isSafeInteger(t.radius) || t.radius < 0) throw new TypeError('invalid radius');
        target = { roomId: room(t.roomId), radius: t.radius === 0 ? 0 : t.radius }; break;
      case 'INVESTIGATE':
        exact(t, ['clueId']);
        if (typeof t.clueId !== 'string' || !t.clueId) throw new TypeError('invalid clue ID');
        target = { clueId: t.clueId }; break;
      case 'IDLE':
        if (t !== null) throw new TypeError('IDLE target must be null');
        target = null; break;
      default: throw new TypeError('invalid order type');
    }
    return { enemyId, type: order.type, target };
  }

  function createTaskController({ sessionId, floorEpoch, enemyId }) {
    if (![sessionId, floorEpoch, enemyId].every(id => typeof id === 'string' && id.length > 0)) {
      throw new TypeError('task scope requires session, floor epoch and enemy IDs');
    }
    let task = null, disposed = false;
    const snapshot = () => task ? copy(task) : null;
    const matches = id => !disposed && active(task) && task.taskId === id;
    return Object.freeze({
      getTask: snapshot,
      getEffectiveTask() { return active(task) ? snapshot() : null; },
      assign(order, assignedAt, progress = {}) {
        if (disposed) throw new Error('task controller is disposed');
        const normalized = normalizeOrder(order, enemyId);
        if (!Number.isFinite(assignedAt) || assignedAt < 0) throw new TypeError('invalid simulation timestamp');
        if (active(task) && JSON.stringify(task.order) === JSON.stringify(normalized)) {
          return { changed: false, task: snapshot(), cancelled: null };
        }
        // Prepare all potentially failing data before cancelling the old task.
        const initialProgress = copy(progress);
        if (sequence === Number.MAX_SAFE_INTEGER) throw new Error('task identity exhausted');
        let cancelled = null;
        if (active(task)) { task.status = 'CANCELLED'; cancelled = snapshot(); }
        task = { taskId: JSON.stringify([sessionId, floorEpoch, enemyId, ++sequence]),
          order: normalized, assignedAt, status: 'ASSIGNED', progress: initialProgress };
        return { changed: true, task: snapshot(), cancelled };
      },
      start(id) {
        if (!matches(id)) return false;
        task.status = 'EXECUTING'; return true;
      },
      interrupt(id) {
        if (!matches(id)) return false;
        task.status = 'INTERRUPTED'; return true;
      },
      setProgress(id, progress) {
        if (!matches(id) || task.status !== 'EXECUTING') return false;
        task.progress = copy(progress); return true;
      },
      finish(id, status) {
        if (!['COMPLETED', 'FAILED'].includes(status)) throw new TypeError('invalid terminal status');
        if (!matches(id) || task.status !== 'EXECUTING') return false;
        task.status = status; return true;
      },
      cancel(id) {
        if (!matches(id)) return false;
        task.status = 'CANCELLED'; return true;
      },
      dispose() {
        if (active(task)) task.status = 'CANCELLED';
        disposed = true;
      }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { createTaskController, normalizeOrder };
  else root.BlindSpotTaskController = Object.freeze({ createTaskController, normalizeOrder });
})(globalThis);
