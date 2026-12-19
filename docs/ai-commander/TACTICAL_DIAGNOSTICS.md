# Tactical diagnostics — DIAG-01

This is first-stage diagnostic telemetry, not replay. New sessions export schemaVersion1 with additive metadata:
- buildVersion: blind-spot-tactical-1 (manually versioned diagnostic build identity, not a Git SHA).
- mapSeed: unsigned32 seed; mapGenerator: mulberry32-v1.
- sampleIntervalMs:1000; replay:false.

Building generation now uses an isolated seeded RNG during buildBuilding(seed). Rooms, doors, stairs, furniture, spawn and initial enemies are generated with this RNG; restoration is guaranteed by finally. Normal gameplay RNG is unchanged outside generation. Same seed with this generator/version reproduces the initial building, not player inputs, loot, combat, hearing randomness, provider responses or a complete battle. The generated seed is retained in game.mapSeed and session metadata. Existing saved logs have no invented seed/version.

TACTICAL_STATE records use existing session/floor scope and simulation-ms timestamps. Enemy position is room-local roomId/x/y; doorway traversal may put coordinates outside the room square. Samples are taken once per simulation second and additionally on HP/alive/behavior/task identity/status changes. This is not frame-by-frame movement. Records include taskId, normalized order, status, whitelisted phase/navigation/reason/result and available elapsed/patrol fields; SEARCH includes visitedCount/searchPointCount (max5), not unrestricted internal objects. Unknown fields are stripped. Non-finite positions/progress and unknown identities fail closed.

Completed/failed/cancelled task snapshots have terminationReason; dead enemies use DEAD. Actual failure reasons come from executor progress, falling back to terminal status when unavailable. Existing TASK_COMPLETED/TASK_FAILED reports remain correlated by taskId. Replacing an active task adds endedTask with its previous taskId and REPLACED; assigning after a terminal task is not falsely reported as replacing active work. TASK_ENDED records mark still-active tasks CANCELLED with FLOOR_CHANGED/MENU/RESTART/VICTORY/GAME_OVER at floor closure, alongside existing FLOOR_ENDED. Observed samples/reports together describe task lifecycle; intermediate within-frame transitions can still be coalesced.

All data stays in the existing local SessionLog/JSON export path; no additional model input, player hidden state, raw errors, headers or credentials. Records share the existing5000-record/8MiB retention budget; oldest records may be evicted and dropped counts explicitly report loss. Metadata is reserved in the byte budget and survives record eviction, floors and closure. No database, replay engine or real API calls.

Refresh the browser and start a new game to collect this version; old sessions cannot acquire missing diagnostic history retrospectively.

## UNREACHABLE-01 supplement
Geometry-rejected commands now retain a fixed validation stage and exact own-enemy source position. Canonical staged MOVE/GUARD/SEARCH/PATROL may retain their rejected order with invalid:true; raw invalid fields stay redacted. Older logs lack this evidence permanently. See UNREACHABLE_INVESTIGATION.md for source limitations and stage list.
