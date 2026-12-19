# Architecture — AI Commander v1

Normative behavior lives in SPEC. These are logical modules, not mandated repository paths. Map them to existing files after M0.

## Runtime boundary
```text
Browser / game simulation
  Game World (ground truth) → NPC local Perception → Report bus
           ↑                      ↓                     ↓
   existing controls         Local Behavior FSM   Commander Memory
           ↑                      ↑                     ↓
    Movement & combat    Task Controller ← Orders ← Decision pipeline
                                ↑            ↑            ↓
                            RoomGraph     Validator   Context Builder
                                                          ↓
                                                  Async scheduler/client
                                                          │ HTTP
Stateless Commander server                                ↓
  Request validation → fixed prompt → Provider adapter → structured response
                                       ├ Mock (offline)
                                       └ real provider (authorized only)
Browser: whole-session sanitized diagnostics → settlement panel / export
```

The server never drives simulation ticks, does not receive engine state wholesale and need not retain conversation history or a game database. Browser owns accepted order state, memory and all floor lifecycle identifiers. Endpoint returns structured decision or error; provider cannot issue raw game actions.

## Responsibilities
| Logical module | Inputs | Outputs/ownership | Must not |
|---|---|---|---|
| Game world | simulation/input | canonical game state and time, collisions, game sound emissions | package player hidden state into Commander requests |
| RoomGraph | actual floor layout/doors | neighbor/path/distance/radius; initialized or updated for changing topology | treat grid adjacency as guaranteed connectivity |
| Navigation | task/local destination, geometry | room route + in-room movement, arrived/failed | teleport or read player truth outside observation |
| TaskController | validated order, completion/interruption | one task + local progress, transitions | queue multiple assignments or reset identical active task |
| Behavior FSM | current task and local sensor events | reactive behavior arbitration | wait on LLM for COMBAT or read others' vision |
| Perception | engine geometry, player visibility/sound | legitimate visual obs and noisy sound clue | expose exact hidden truth |
| ReportBus | typed events | dedup/route to memory, diagnostics | directly call provider |
| CommanderMemory | map, agent state, reports | current state, floor history, stale markers | use session log to restore cross-floor tactical memory |
| PriorityEvaluator | report and current state/last decision | urgency, reason | drop current state updates |
| DecisionScheduler | triggers, clock, transport | one logical request, pending event set, retry/timeout | block game loop, retry infinitely at zero delay |
| ContextBuilder | whitelisted memory snapshot | bounded immutable context | pass object references or unknowable information |
| OrderValidator & Dispatcher | response, request metadata, live state | partial acceptance, rejected reasons, effective changes | bypass identity or live validity checks |
| Transport/provider | context + rules | decision or typed error | store API keys in browser |
| SessionLog | authorized events, request/dispatch outcomes | cross-floor diagnostics and export | feed log into Commander after floor reset |

## Clocks and lifetime
Audit current simulation tick and pause/lifecycle behavior. All in-game report/observation ages use a consistent simulation clock (ms recommended); timestamps must distinguish floor age or game age. HTTP timeout/backoff use monotonic wall-clock elapsed time; scheduler should not spawn decisions when the game is paused/ended. Request metadata binds sessionId + floorEpoch + decisionId + snapshotVersion, which remain local even if server simply echoes requestId. floorId alone is insufficient when restarting a run or revisiting an identifier.
- New session: fresh IDs, logs, state; safe fallback.
- New floor: increment floor epoch, cancel/invalidate old inflight, drop old pending and tactical state, initialize current agents/topology; keep session diagnostics.
- Game over/victory: invalidate outstanding requests; stop scheduling; allow log export. No side effects from late responses.
- Old promises may physically finish after cancellation; discard with token/epoch checks before effects. A timed-out request also cannot apply its late result. An abort signal is desirable, but not relied on for correctness.

## Task vs behavior
Two layers:
```text
Assigned task: ASSIGNED → EXECUTING ↔ INTERRUPTED
                        ↘ COMPLETED / FAILED / CANCELLED
Local behavior selected by priority every relevant transition:
COMBAT > PURSUE > LOCAL_SEARCH > SOUND_INVESTIGATION > task > fallback
```
- Each task has its own identity and progress. Terminal tasks are not executed. Replacement causes cancellation and initializes new task state once. Interruptions preserve active task progress.
- Active combat takes priority over any ordinary new task. A new non-identical task clears lower-priority autonomous behaviors when not in combat; ensure old callbacks cannot overwrite a current assignment. A same task is idempotent.
- Pursuit and sound investigation use only legitimate sensed points; on failure/timeout transition without loops. On local recovery, choose latest task, not an old captured object.
- Use existing movement/combat code as an adapter or refactor minimally. If engine unloads non-player rooms, audit how to simulate NPCs there before selecting full-floor tick/abstract state; preserve existing room loading semantics where possible.

## Scheduler lifecycle sketch
1. Report updates floor memory; mark relevant changes pending with priority/reason. Agent state feeds current state independently.
2. When no request is active and cooldown/backoff permits, high event opens decision opportunity; medium batch expires; periodic tick considers meaningful outstanding changes. Coalesce floods (positions/damage/sound) without losing current snapshot or important event history.
3. Build immutable context; capture metadata + pending revision and relevant event IDs through that snapshot. Start request, record last start; arrivals afterwards remain pending. Game keeps ticking.
4. When response arrives, verify active token/epoch and not timed out. Parse envelope, validate each order against live state, dispatch only legitimate normalized commands, record errors and accepted tactical intent consistently. Clear inflight. For error, retain needed triggers for retry and keep current tasks.
5. Reevaluate only genuinely new/unhandled work; avoid immediate endless re-call due solely to old events. On failure apply capped backoff. Reset after success; auth/config pause until reconfigured.
6. Timer and async callbacks must be independently unit-testable (inject clocks and provider). Full-replacement batches, multi-LLM concurrency, hidden player tracking, per-tick API calls and automatic strategy injection are excluded.

## Provider boundary and local dev
Proposed endpoint: POST /api/commander/decide with versioned request/response; retain existing framework/style where possible. Browser local config sets base URL, mock/off switch and request timeout; backend uses env vars for model selection/key, limited request bodies, schema validation, and redacted errors. Mock must be reachable without key or network provider. Use same contract for all providers. A hosted backend might need CORS restricted to the game's known origin, request authentication or abuse protection, quotas and monitoring; CORS alone is not authorization. No deployment or live paid request is permitted by this package. Actual framework/host/API model remains M0/user choice.

## Observability
Log enough to correlate session/floor/decision/request/task/event IDs and reason codes. Use sanitized structured records only, not entire engine objects, model internals, secrets, or private prompts beyond the intended game rules/context. Session logs are never read by memory except explicitly constructing allowed state from actual reports. Export at game over using stable schema. Consider developer-only debug view later; not v1 requirement.


### M11.2 settlement boundary
The pure settlement renderer reads only the sealed session snapshot after the
final floor drain. The game injects three initially collapsed native disclosures
alongside original results/restart controls. Rendering never feeds tactical memory
or appears during active play. Retained-only statistics, limited recent history
and floor/request-correlated decisions label omissions and unavailable usage.
Bounded, escaped JSON text provides request/output inspection without a replay UI.
Browser/static allowlist and VM harness load the same standalone classic module.


### M11.3 download boundary
Settlement download serializes the sealed sanitized SessionLog snapshot directly,
including version/result/floor segments and all retained records with drop counters.
Only local UTF-8 Blob/anchor download APIs are used; no HTTP upload, server archive,
storage or database. Compact output is independent of UI display truncation.
Download errors are fixed status values, temporary anchors/URLs are cleaned up and
restart/menu stay available. Neither diagnostics nor exported JSON feed tactics.


### M12.2 calibration tooling
Tests and the offline calibration CLI share one actual classic-script VM harness.
Calibration drives shipped perception/navigation adapters and pure authorized
memory/priority/scheduler modules under explicit seeded inputs/injected clocks.
It records aggregate experiment data in tracked docs, never in tactical memory
or production session logs. Frozen default constants consolidate retained numeric
values. No tuning UI, provider strategy, server route or public asset is added.
See BALANCE.md and measurements/m12-2.json for evidence and its limits.


### M12.3 event flood hot path
Priority evaluation consumes CurrentState compact copied facts instead of full
map/history/clue snapshots per report. A bounded relevant-event index preserves
selection semantics without rescanning/sorting floor history. Complete accepted
history and historical clues remain floor-scoped; bounded diagnostics/request
selection remain separate. No provider/engine information boundary changes.
SECURITY_REVIEW.md records local guards, adversarial recovery, retention/drop
limits and actual Chrome file-download verification, including performance limits.


### M10.2 default-disabled Gemini adapter

server/gemini-provider.cjs implements fixed-endpoint stateless REST generation
without dependencies. Configuration stays mock by default; disabled Gemini fails
closed without key access. Live execution requires separate explicit flags and
server-only credentials, not a browser setting. No paid activation is implemented.
No remote request is needed for tests: injected fetch responses drive canonical
prompt/context/schema, usage, cancellation, timeout and failure paths through the
real loopback server and shipped browser HTTP adapter. Both request/body handling
are bounded; one active request, a six-attempt process cap, 60s start spacing and
upstream 429/auth/config latches sit behind the existing browser scheduler.
No persistent account tier/budget verification or production live claim follows.

## TIMEOUT-01 asynchronous deadline update (2026-12-19)
The full game request chain now defaults to30s (Gemini provider, server outer/config, browser HTTP, request identity gate and scheduler). Frames/input/local reactions/active tasks continue while the single request waits; pending events accumulate and outputs are revalidated against current game state. Pause/reset/end still cancel immediately; late/cancelled/expired responses cannot apply. No provider selection or live gate is enabled by this setting. Explicit shorter server budgets remain valid.

## PLAY-01 current gameplay limits
PLAY-01 (2026-12-19): User authorized 10s Gemini outbound start spacing and30 attempts per game session, replacing60s/process3-or6 cap for normal gameplay. Counts are keyed by validated context.sessionId, shared across floors; attempts are reserved before fetch and include timeout/cancel/failure. One provider-wide in-flight request/spacing remains; server429 Retry-After/auth/config latches remain conservative. Budget exhaustion is BUDGET_EXHAUSTED, transported unchanged, immediately suspends scheduling and shows 本局 Gemini 呼叫預算已用完; active tasks/simulation continue. Existing30s deadlines unchanged. Default env/example remains Mock/live-disabled; existing ignored local max-request setting changed to30 without changing its user-selected provider/live flags. No real API or billing changes.

Quota counters are in-memory per server process, with at most128 retained session IDs and no eviction; new IDs beyond capacity fail closed as budget-exhausted. Restarting server resets counters; browser reload can reuse session IDs, so this is trusted local game-session accounting, not a durable/account-wide quota. New Game in the same page creates a new session/budget; floor changes and transport reselection do not. Historical bounded diagnostic tools/ledgers retain their separate exhausted limits; no new diagnostic authorization. Backend now retains quota counters only, not tactical memory.

## COOLDOWN-01 frontend HTTP admission
COOLDOWN-01 (2026-12-19): HTTP game admission now shares commanderHttpReadyAt across floors, sessions and mode changes in the loaded page. Reserve10s at request start; extend to10s after response/cancel/failure, or longer Retry-After. This conservative completion-based wait avoids outbound-start/transport boundary skew, rather than promising exact10s start spacing. Scheduler canStart blocks admission without a request/error record or priority acknowledgement. Frames continue pumping memory/events; meaningful pending work is reconsidered when eligible, and the next request builds a fresh context. Local Mock timing unchanged. Genuine upstream limits/backoff/suspension remain enforced. Reloading page resets this frontend hint; other clients/reloads may still encounter authoritative server limits. No backend, API key/env,30s deadline,30-attempt budget or historic ledger changes; no actual API requests.

## DIAG-01 first-stage tactical telemetry (2026-12-19)
User authorized isolated map seed/version metadata, enemy-position/task-progress samples and terminal causes in existing JSON export. See TACTICAL_DIAGNOSTICS.md for exact whitelist, coordinates, lifecycle, retention and limits. Seeded map generation is isolated to building creation; gameplay randomness/model inputs unchanged. New diagnostic types TACTICAL_STATE/TASK_ENDED share current scope/capacity safeguards. No full replay/API calls or invented historical metadata.
