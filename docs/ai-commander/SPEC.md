# BLIND SPOT — AI Commander v1
**Status:** Confirmed behavioral specification, prepared 2026-12-18. Not yet reconciled with repository implementation.

## 1. Purpose and boundaries
BLIND SPOT is an original 2D top-down roguelike survival game. The player controls one character under limited information; a single AI Commander plays a fictional asymmetric strategy game by issuing high-level orders to game NPCs. The design seeks adaptive coordination and observable decision-making rather than frame-by-frame model control.

The existing design history describes three floors of 5 × 5 rooms (75 total), a 120° directional view, exploration, sound cues, combat, sprint/dash and a browser-based implementation. These are historical assumptions, not audited facts; preserve actual current game rules and mechanics unless explicitly authorized to change them. The earlier 5-floor/125-room design is superseded. M0 must establish the current game state and reconcile mismatches.

The Commander's sole stated game objective is: **Prevent the player from escaping the current floor.** The model receives game rules, available actions and information limitations, not prescribed tactical strategies. No multiplayer/Human Commander mode, advanced replay system, learned agent movement or rule-based Commander takeover is required in v1.

## 2. System rules (normative)
- One logical Commander per game, using floor-scoped memory and stateless LLM calls. No reliance on provider chat history.
- NPCs use fixed local algorithms (movement, collision, behavior state, perception and existing combat). Limited autonomy: the Commander selects tasks; NPCs execute them and react promptly to their own local observations.
- Information sharing is centralized. NPCs do not automatically receive other NPCs' observations. They know only their own sensed information, normal world knowledge needed for navigation, and their assigned commands.
- Engine truth and Commander knowledge must be separate. Commander knows the current floor topology, stairs/exits and its own agents' locations, HP, tasks and behaviors. It may know player position or visible weapon solely via authorized observations; never current hidden player position, HP, inventory or unobserved movements. Sound clues are estimates only.
- All decisions are asynchronous; game simulation continues during latency, failure, or absence of the backend. Orders are parsed, validated, then dispatched.
- Local-first and deployment-ready. Browser holds game state, memory, scheduler and validator; the stateless local server stores secret API credentials and delegates to an interchangeable provider. Cloud deployment is a later, approval-gated milestone.

## 3. Room graph, navigation and tasks
Represent rooms as nodes and actual traversable connections as edges. Only use real game connections, not spatial adjacency alone. Shortest number of traversable room transitions is the Graph Distance. RoomGraph supports neighbors, path lookup, distance and rooms within radius. For unweighted room transitions use BFS. Reuse existing intraroom navigation and collision handling when possible; if changes are required, isolate them and test. Avoid walls, invalid points and unreachable routes. Design must work with the actual current room lifecycle and coordinates.

Each living Enemy owns at most one assigned task (Single Task). Task is the goal; behavior is the current execution state. No queued future tasks. Non-identical valid new orders replace the task; identical active orders preserve progress. A completed/failed/cancelled task may be issued again. Tasks persist through temporary local behavior interruption; a replacement cancels the old task and clears its task-specific execution progress.

| Command | Target | Execution and completion |
|---|---|---|
| MOVE | room or room-local position | Navigate to the target; complete when reached. |
| SEARCH | room | Navigate there, visit five valid search points (four inset corners + center), sense continuously; complete after visiting points, report findings. |
| GUARD | valid room-local position | Navigate to the target and maintain local alertness; persistent until replaced/cancelled. |
| INVESTIGATE | known clue ID | Navigate to the authorized estimated position and perform bounded local observation; complete after investigation. |
| PATROL | center room + nonnegative integer radius in graph steps | Enter the allowed reachable room set and continue patrolling within it; radius 0 means center room only; persistent. |
| IDLE | none | Remain stationary while retaining local perception; persistent. |

All tasks needing a target implicitly navigate; MOVE remains a separate command for relocation without additional task intent. Each autonomous move obeys normal game geometry and speed rules. Room graph traversal and in-room movement are separate concerns. A PATROL's transit to its range may pass through other rooms; the patrol phase stays in the specified set. The exact choice of patrol order is implementation-defined and may reuse existing NPC movement.

SEARCH stores local progress for each active task (unvisited/visited points). Resume at remaining points after interruption. Corner inset must respect collision radius/walls; if a point is obstructed, choose a nearby reachable legal point and record adjustments; never silently count unreachable points as visited. Complete reports mean "searched and did not detect player" or describe observed results, not a guarantee about hidden truth. If valid points cannot be established/reached, report failure or explicitly incomplete search; do not loop forever. Corner offset, arrival tolerance, point order and local investigation duration are tunable post-audit.

A living Enemy with no valid task patrols its current room (Fallback Patrol) and remains responsive. Applies before assignment, after task completion/failure, and when backend unavailable if no other task exists. Backend latency/failure alone never cancels active tasks.

## 4. Limited autonomy and behavior priority
Priority (highest first): COMBAT > PURSUE > LOCAL_SEARCH > SOUND_INVESTIGATION > ASSIGNED_TASK > FALLBACK_PATROL.
- Vision acquiring a player in the game triggers PLAYER_SPOTTED, interrupts current behavior/task execution, and immediately invokes existing local COMBAT. Regaining vision after loss triggers PLAYER_SPOTTED again.
- Losing sight triggers PLAYER_LOST with the NPC's last actually observed position (LKP) and observation time. No updates from hidden engine truth after sight is lost.
- PURSUE navigates only to that last legitimate observation, even if another game room is involved. Do not expand the pursuit using hidden state or independently initiate long-range planning. Arrival at the LKP transitions to bounded LOCAL_SEARCH, then reports completion and resumes the current valid assigned task or fallback. If unreachable or timed out, terminate bounded pursuit and report appropriately. Reacquisition from any local state returns to COMBAT.
- SOUND_DETECTED produces a report. An eligible NPC autonomously investigates the estimated location, not the true source. If higher-priority behavior is active, do not displace it merely due to sound; still log/report the clue. Bound sound investigation; on completion, report and resume the effective task. Reacquiring sight overrides sound investigation.
- A valid non-identical new Commander order may interrupt PURSUE/LOCAL_SEARCH/SOUND_INVESTIGATION immediately and become the effective task. During COMBAT it replaces the saved task without disabling local combat. After combat/appropriate local response, resume the latest applicable task. For an assignment received during COMBAT, preserve reactive COMBAT priority. Identical active commands are no-ops, not interrupts.
- Temporary local behaviors are not additional queued tasks. Resume only an effective live task, never a stale cancelled one.
- Use bounded attempts for stuck navigation, pursuit and investigations. Numeric timeouts and thresholds are audit-driven configurable design details.

## 5. Perception
### Vision
Use the existing game NPC perception rules or establish equivalent tests if extending them. Sight must respect appropriate range, field of view and collision/occlusion in the actual engine. Persist an NPC's last valid visual observation. Send SPOTTED only on false→true visibility and LOST on true→false; POSITION_UPDATED may be coalesced while visible. A visible weapon is included only when actually observable under game rules. Keep tracking local to the observing NPC. On death remove that NPC as an active observer.

### Sound
Confirmed player sound-producing actions:
| Game action | NPC-audible | Relative loudness |
|---|---|---|
|Normal walking|No|—|
|Sprint|Yes|Medium|
|Dash|Yes|Medium (same class as Sprint)|
|Gunfire|Yes|High|
|Knife use|No|—|

M0 must inspect existing sound, movement and collision systems, and whether signals traverse rooms. Exact game-unit ranges, emission cadence, attenuation/propagation, and hearing threshold are not yet specified; decide via audit and balance tests, expose configuration and document defaults. Do not add unrelated sound sources without justification.

For each heard emission, compute received strength using game mechanics (not raw emission loudness); reject below threshold. Estimate one point using independent zero-mean normal offsets in x and y, with standard deviation decreasing as received strength increases. Sample once per detection, not every frame; bound/projection handling must produce a legal estimate or skip with a logged reason. Projection must not fall back to the hidden source coordinate. Use deterministic randomness in tests. Do not expose true source or an explicit uncertainty radius to NPC/Commander. Type, observation time and estimated position are allowed. Exact sigma mapping and caps are configurable implementation details to validate in M0/balance.

## 6. Reporting and knowledge
Enemy events: PLAYER_SPOTTED, PLAYER_LOST, PLAYER_POSITION_UPDATED, LOCAL_SEARCH_COMPLETED, TASK_COMPLETED, TASK_FAILED, ENEMY_DAMAGED, ENEMY_DIED, SOUND_DETECTED. Sound investigation completion also needs a distinct report or documented equivalent (proposed SOUND_INVESTIGATION_COMPLETED). Each report includes unique ID, agent, floor/session identity at the transport boundary, simulation timestamp and typed authorized payload. Do not trigger API directly from reporting.

CurrentState stores topology, agent state, task/behavior, per-observer visibility, latest LKP, sound clues and room search records. EventHistory appends floor-scoped relevant observations, transitions and results. GameSessionLog retains authorized decision/debug records across all floors until game ends. On floor change invalidate old requests, reset CurrentState/EventHistory, tactical intent, scheduler pending work, tasks and observer/clue state; keep whole-game diagnostics only, not accessible in next-floor LLM context.
- Global VISIBLE iff at least one live observer currently reports visible; LOST iff nobody sees the player and some prior visual observation exists; UNKNOWN otherwise.
- Last observation derives from the newest legitimate observedAt (not order of delivery). One NPC losing vision must not erase another NPC's active observation.
- Keep observedAt timestamps and distinguish live, historical and stale information. Mark expired clues rather than deleting them during the floor. Use age criteria configured/documented after audit. Global observation state is not changed by sound alone. Search result is historical, not authoritative player absence.
- Context uses a bounded relevant selection from history; it must not contain all logs or unrelated private data. No hidden state leaks from cached or debug objects.

## 7. Decision pipeline
Events update memory first; dynamic priority determines decision urgency, not data retention. High: fresh actual sight, global loss of sight, agent death, meaningful player movement (observed room change or significant displacement), meaningful agent health reduction. Medium: sound, bounded local-investigation result when useful; routine task completion/failure and local search completion are low priority unless context makes intervention important. Minor movement or repetitive damage can update/coalesce without high-frequency model calls.
Confirmed startup defaults:
- Minimum request interval 2 s (between request starts).
- Medium-priority batch window 2 s.
- Periodic decision check 15 s; skip if no meaningful new information or task changes require planning.
- API timeout 30 s (TIMEOUT-01, user-confirmed 2026-12-19); game simulation/input/local reactions continue while waiting.
- At most one logical in-flight request; new events accumulate as pending, never discarded solely due to inference. Evaluate pending changes after completion and call again only if warranted and allowed. Timings are configurable. Define clock units/time origin and cancellation in M0; test paused vs active simulation and wall-clock timeout separately.
- First floor initialization needs a decision opportunity (proposed initial trigger, subject to audit); local fallback works without it.
- Use current state on every response; invalidate all responses from wrong session/floor, timed-out or superseded request. Do not reject solely because observations changed during inference. Revalidate target validity and living enemy identity; handle per-order errors.
- Structured partial updates: omitted Enemy keeps current task; empty orders is legal. A short Tactical Intent from previous accepted decision provides continuity; no imperative rules are inferred from this text.
- Partial acceptance: whole response malformed → reject entire response. Valid envelope with invalid individual orders → accept valid independent orders, reject invalid ones with reasons. Duplicate commands for one enemy must not cause multiple assignments; document deterministic handling (recommend reject all orders for that duplicate enemy, not other enemies).
- Validation includes command enum, shape, enemy exists/alive/current floor, target shape, reachable legal target, clue authorization, unique enemy, request/session/floor identity. Idempotent matching uses normalized type+target, not generated order ID.
- Model output is untrusted data, not executable. Validate in the browser even if server also checks.

## 8. Context and prompt
Context contains mission/rules, floor topology with valid room/exit information, own agent state, authorized visual knowledge, sound clues (point estimate), search records, bounded recent events, prior tactical intent and relevant validation feedback. Include age/timestamps and clarify snapshot is not live; prompt must explain limitations, no guarantee that unobserved areas are clear, timing, single task semantics, partial updates and allowed commands. Do not provide predetermined strategies. See INTERFACES for suggested contract. No need for private chain-of-thought; accept a concise tactical intent only.

## 9. Provider/service resilience
Local backend exposes a narrow decision endpoint, is stateless with respect to floors and sessions, and holds server-side credentials. Adapter supports Mock now; real provider requires configuration and authorization. No database needed. Provider timeout, malformed output, network error or rate limit must not stop the game. Keep active tasks, local reactions and fallback. Log errors; apply bounded exponential backoff and reset after success. Invalid auth/config pauses calls with clear status; respect applicable rate-limit/retry timing. No automatic paid usage, no rule-based takeover in v1. Deployment is a separate step requiring approval and server-side abuse controls.

## 10. Logging and acceptance
Whole session log retains floor and event timestamps, authorized observations, assigned tasks/transitions, sanitized decision input and output, request duration, available token usage, validation outcomes, failures and game result. Never include credentials, authorization headers or hidden truthful coordinates in Commander's context. On settlement screen show collapsible AI statistics/events/decisions and export JSON. Log access during active play must not expose the NPC information advantage to the player unless intentionally using developer-only debugging. Logs can be bounded/exportable as appropriate and must not block game. Log schema versioned.
Acceptance criteria: original game playable; cross-room tasks and local fallback work offline; mock drives full loop; floor/session isolation and async invalidation pass; real integration is tested only with approval; summary/export works. See TEST_PLAN and TASKS.


## Confirmed startup update — UX-01 (2026-12-19)
User explicitly requested default Offline Mock and removal of the visible Off
choice. Startup therefore installs the local automatic Mock provider and enables
NPC task/perception/reaction wiring for every new session without a mode click.
Menu/pause offer Offline Mock and server Commander only. Offline default requires
no backend, credential or network. Existing internal/backend off/failure paths
remain for testing and resilience; this supersedes prior opt-in UI assumptions.
Neutral Mock does not prescribe tactics. Door/navigation, information boundaries,
COMBAT-before-PURSUE semantics and model authorization limits stay unchanged.

## PLAY-01 current gameplay limits
PLAY-01 (2026-12-19): User authorized 10s Gemini outbound start spacing and30 attempts per game session, replacing60s/process3-or6 cap for normal gameplay. Counts are keyed by validated context.sessionId, shared across floors; attempts are reserved before fetch and include timeout/cancel/failure. One provider-wide in-flight request/spacing remains; server429 Retry-After/auth/config latches remain conservative. Budget exhaustion is BUDGET_EXHAUSTED, transported unchanged, immediately suspends scheduling and shows 本局 Gemini 呼叫預算已用完; active tasks/simulation continue. Existing30s deadlines unchanged. Default env/example remains Mock/live-disabled; existing ignored local max-request setting changed to30 without changing its user-selected provider/live flags. No real API or billing changes.

Quota counters are in-memory per server process, with at most128 retained session IDs and no eviction; new IDs beyond capacity fail closed as budget-exhausted. Restarting server resets counters; browser reload can reuse session IDs, so this is trusted local game-session accounting, not a durable/account-wide quota. New Game in the same page creates a new session/budget; floor changes and transport reselection do not. Historical bounded diagnostic tools/ledgers retain their separate exhausted limits; no new diagnostic authorization. Backend now retains quota counters only, not tactical memory.

## COOLDOWN-01 frontend HTTP admission
COOLDOWN-01 (2026-12-19): HTTP game admission now shares commanderHttpReadyAt across floors, sessions and mode changes in the loaded page. Reserve10s at request start; extend to10s after response/cancel/failure, or longer Retry-After. This conservative completion-based wait avoids outbound-start/transport boundary skew, rather than promising exact10s start spacing. Scheduler canStart blocks admission without a request/error record or priority acknowledgement. Frames continue pumping memory/events; meaningful pending work is reconsidered when eligible, and the next request builds a fresh context. Local Mock timing unchanged. Genuine upstream limits/backoff/suspension remain enforced. Reloading page resets this frontend hint; other clients/reloads may still encounter authoritative server limits. No backend, API key/env,30s deadline,30-attempt budget or historic ledger changes; no actual API requests.

## DIAG-01 first-stage tactical telemetry (2026-12-19)
User authorized isolated map seed/version metadata, enemy-position/task-progress samples and terminal causes in existing JSON export. See TACTICAL_DIAGNOSTICS.md for exact whitelist, coordinates, lifecycle, retention and limits. Seeded map generation is isolated to building creation; gameplay randomness/model inputs unchanged. New diagnostic types TACTICAL_STATE/TASK_ENDED share current scope/capacity safeguards. No full replay/API calls or invented historical metadata.
