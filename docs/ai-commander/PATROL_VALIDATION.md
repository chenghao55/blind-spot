# PATROL-01 — seed1819049803

Six exact PATROL(radius1) rejections from blind-spot-20261219T103723351Z-commander-9.json were reproduced offline: requests124/125/126, enemies1-e19 and1-e23, rooms19/23. Exact validation source coordinates, normalized orders, source SHA256 and before results are in tests/fixtures/patrol-01.json.

## Cause and correction
Before: all6 reject SEARCH_PLAN. Every source can reach its room center. The validator **and executor** both call enemySearchPlan; this requires all four inset corners plus center, adjusting each by at most60px. So this was not just a validator/executor mismatch: PATROL itself inherited a full SEARCH coverage requirement.

With original furniture, each of these6 cases has4 reachable candidate points, but the complete five-point plan fails. Removing furniture restores all5. This establishes a layout-triggered coverage restriction, not a disconnected whole room. It does not assert that every blocked corner is physically unreachable at arbitrary navigation resolution.

PATROL now uses enemyPatrolPlan: reuse legal-point/nearest-reachable checks but skip candidates that cannot be reached; require at least one point. Both validation and execution use this plan. SEARCH still requires all5; no collision/radius/speed/door/graph-range limits are relaxed. No legal point still rejects/fails, now with diagnostic stage PATROL_PLAN. Paths remain bounded and obey active combat/task/lifecycle handling.

After: all6 accept, each plans4 points and actually completes at least one patrol leg. Every simulated step obeys43px/s, circle clearance and graph-radius range; validation does not mutate doors. SEARCH remains rejected on the unchanged original layouts; furniture-free SEARCH yields5 points.

## Verification
PowerShell: `node.exe --test tests/patrol-validation.test.cjs`

Git Bash: `node.exe --test tests/patrol-validation.test.cjs`

Initial2 cases passed,57561.4215ms: six exact source scenarios plus fully blocked room. Then added the separate PATROL_PLAN JSON-whitelist case:

PowerShell: `node.exe --test --test-name-pattern='PATROL_PLAN telemetry' tests/patrol-validation.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='PATROL_PLAN telemetry' tests/patrol-validation.test.cjs`

1 passed,198.2354ms.

PowerShell: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/session-log.test.cjs tests/order-validator.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/session-log.test.cjs tests/order-validator.test.cjs tests/session-export.test.cjs`

21 passed,1967.0729ms.

PowerShell: `node.exe --test --test-name-pattern='PATROL|order validator|order dispatcher' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='PATROL|order validator|order dispatcher' tests/baseline.test.cjs`

Final9 passed,24168.747ms. First8/9 exposed an old fixture expecting a single blocked corner to invalidate PATROL. Updated it to cover the entire room, preserving unknown/disconnected/zero-point/topology/living-blocker failure assertions. No full-suite or real-model run; all33 distinct scoped tests pass in the recorded batches. No API/credential use.

## Concurrent workspace changes
Started at cec0ab4 with pre-existing index.html keybinding/grenade changes and tests/grenade.test.cjs changes. Those were preserved. During testing, external commit6b296ba captured index.html including the patrol patch. Do not rewrite that commit. This follow-up checkpoints the remaining telemetry/test/doc changes only. Seed generation, AI prompt and provider settings were not changed by PATROL-01.
