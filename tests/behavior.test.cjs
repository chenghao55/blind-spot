'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { selectBehavior } = require('../commander/behavior.js');

test('all eligibility combinations select exactly the highest approved priority', () => {
  const keys = ['combat', 'pursue', 'localSearch', 'soundInvestigation', 'hasTask'];
  const states = ['COMBAT', 'PURSUE', 'LOCAL_SEARCH', 'SOUND_INVESTIGATION', 'ASSIGNED_TASK'];
  for (let mask = 0; mask < 32; mask++) {
    const input = Object.fromEntries(keys.map((key, i) => [key, !!(mask & (1 << i))]));
    const before = structuredClone(input);
    assert.equal(selectBehavior(input), states[keys.findIndex(key => input[key])] || 'FALLBACK_PATROL');
    assert.deepEqual(input, before);
  }
  assert.equal(selectBehavior(), 'FALLBACK_PATROL');
});

test('eligibility rejects truthy non-booleans and retains no previous reaction', () => {
  for (const key of ['combat', 'pursue', 'localSearch', 'soundInvestigation', 'hasTask']) {
    for (const value of [1, 'true', null, {}, []]) {
      assert.throws(() => selectBehavior({ [key]: value }), TypeError);
    }
  }
  assert.equal(selectBehavior({ pursue: true }), 'PURSUE');
  assert.equal(selectBehavior({ hasTask: true }), 'ASSIGNED_TASK');
  assert.equal(selectBehavior({}), 'FALLBACK_PATROL');
});
