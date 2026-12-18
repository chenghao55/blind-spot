'use strict';

// Synchronous partial update boundary. Never accept cached validation results.
(function (root) {
  function createOrderDispatcher({ validate, assign, isCurrent }) {
    if (![validate, assign, isCurrent].every(fn => typeof fn === 'function')) {
      throw new TypeError('dispatcher requires live adapters');
    }
    let intent = null, disposed = false;
    return Object.freeze({
      getTacticalIntent: () => intent,
      dispose() { disposed = true; intent = null; },
      dispatch(input) {
        if (disposed || !isCurrent()) return { ok: false, code: 'STALE_SCOPE' };
        const result = validate(input);
        if (!result.ok) return result;
        const outcomes = result.rejected.map(entry => ({ ...entry, status: 'REJECTED' }));
        for (const { index, order } of result.accepted) {
          // Trusted adapter checks executor availability/scope before assignment.
          const assigned = assign(order);
          outcomes.push({ index, enemyId: order.enemyId,
            ...(assigned.ok ? { status: assigned.changed ? 'APPLIED' : 'UNCHANGED', taskId: assigned.taskId }
              : { status: 'REJECTED', code: assigned.code }) });
        }
        intent = result.tacticalIntent;
        outcomes.sort((a, b) => a.index - b.index);
        return { ok: true, tacticalIntent: intent, outcomes };
      }
    });
  }
  const api = Object.freeze({ createOrderDispatcher });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotOrderDispatcher = api;
})(globalThis);
