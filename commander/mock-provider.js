'use strict';

// CommanderProvider: decide(immutableContext, optionalAbortSignal) -> Promise<decision>.
// A fixture source only: never reads world state, chooses tactics, or starts timers.
(function (root) {
  const { parseDecision } = typeof module === 'object' && module.exports
    ? require('./order-validator.js') : root.BlindSpotOrderValidator;
  function failure(kind) {
    const error = new Error(kind);
    error.name = 'CommanderProviderError';
    error.kind = kind;
    return error;
  }

  function createMockProvider({ decisions = [], wait = () => undefined } = {}) {
    if (!Array.isArray(decisions) || decisions.length > 128 || typeof wait !== 'function') {
      throw failure('CONFIG');
    }
    // Validate only envelopes. Invalid individual orders must reach partial acceptance.
    const script = decisions.map(value => {
      const result = parseDecision(value);
      if (!result.ok) throw failure('CONFIG');
      return result.decision;
    });
    let next = 0;
    return Object.freeze({
      decide(_context, signal) {
        if (signal !== undefined && (!signal || typeof signal.aborted !== 'boolean' ||
            typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function')) {
          return Promise.reject(failure('CONFIG'));
        }
        if (signal?.aborted) return Promise.reject(failure('CANCELLED'));
        // Allocate at invocation, not resolution, for deterministic delayed fixtures.
        const index = next;
        if (next < script.length) next++;
        const decision = structuredClone(script[index] || { tacticalIntent: '', orders: [] });
        return new Promise((resolve, reject) => {
          let settled = false;
          const finish = (error) => {
            if (settled) return;
            settled = true;
            signal?.removeEventListener('abort', abort);
            if (error) reject(error); else resolve(decision);
          };
          const abort = () => finish(failure('CANCELLED'));
          signal?.addEventListener('abort', abort, { once: true });
          if (signal?.aborted) { abort(); return; }
          // An injected barrier permits fake-clock/promise tests without background work.
          Promise.resolve().then(() => settled ? undefined : wait(index)).then(
            () => finish(signal?.aborted ? failure('CANCELLED') : null),
            () => finish(failure('SERVER_ERROR')));
        });
      }
    });
  }
  const api = Object.freeze({ createMockProvider });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BlindSpotMockProvider = api;
})(globalThis);
