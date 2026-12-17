'use strict';

// Eligibility comes from local authorized sensors/executors, never engine truth
// or Commander output. This selector owns no targets, timers, tasks or queue.
(function (root) {
  function selectBehavior({ combat = false, pursue = false, localSearch = false,
    soundInvestigation = false, hasTask = false } = {}) {
    if (![combat, pursue, localSearch, soundInvestigation, hasTask]
      .every(value => typeof value === 'boolean')) throw new TypeError('behavior eligibility must be boolean');
    if (combat) return 'COMBAT';
    if (pursue) return 'PURSUE';
    if (localSearch) return 'LOCAL_SEARCH';
    if (soundInvestigation) return 'SOUND_INVESTIGATION';
    return hasTask ? 'ASSIGNED_TASK' : 'FALLBACK_PATROL';
  }
  if (typeof module === 'object' && module.exports) module.exports = { selectBehavior };
  else root.BlindSpotBehavior = Object.freeze({ selectBehavior });
})(globalThis);
