# Implementation Roadmap — resumable task checklist
Status as of 2026-12-18: M0-M8 complete on feature/ai-commander; M9.1 next. Each milestone has concrete test gates. M0 can refine dependencies, split tasks, choose real file paths and reuse existing code; do not change confirmed behavior. Mark items [x] only with passing evidence and a checkpoint. A blocked task remains unchecked with reason.

## M0 — Repository audit (required before code)
- [x] M0.1 Inspect Git status/branch, existing contributor instructions, README/SPEC, package scripts/build/test config; reconcile feature instructions; create/select safe feature branch.
- [x] M0.2 Locate game loop, map/room/door definitions, room transition/loading, coordinate transforms, NPC spawn/movement/collision, existing combat and NPC perception; document actual game scope and current architecture.
- [x] M0.3 Audit walking/sprint/dash/gunfire/knife/player and NPC sound cues, visual detection, game clocks/pause, settlement UI, floor and session lifecycle.
- [x] M0.4 Run existing baseline tests/build or record manual baseline; verify game works without backend and preserve a regression checklist. Record exact commands/results.
- [x] M0.5 Record actual integration points, reusable functions, test framework and missing functionality in PROGRESS. Resolve implementation-only gaps: target coordinates/units, path/radius conventions, point validation/tolerances, sound timing/attenuation, thresholds, timeouts, bounded logging/context, default provider/dev startup. List decision blockers separately.
**Gate:** audit backed by real code paths and baseline evidence; task list adapted before coding; critical unresolved product decisions escalated. Do not assume the historical 3×25 rooms or a specific code layout.

## M1 — Room Graph & Navigation (M0)
Implementation mapping: classic scripts in `commander/`; `index.html` adapters reuse
makeFloor/room.links, roomDoors/doorApproach, blockers/canStand/moveActor and the
existing whole-floor updateEnemies loop. M1.1 can be verified independently;
M1.2 depends on M1.1 and M1.3's local planner, so implement M1.3 before M1.2.
M1.4 closes the integrated navigation gate. Defaults are in DECISIONS M0.5.
- [x] M1.1 Build/adapt graph from real floor connections; paths, neighbors, radius and unreachable handling. Verified by 5 graph unit tests plus generated-floor browser-VM integration (PROGRESS).
- [x] M1.2 Connect room route to actual legal movement/door transitions, including off-player-room simulation as required. Actual closed-door traversal fixture passes with speed, collision and approach-distance assertions; combined suite 19/19 (PROGRESS).
- [x] M1.3 Implement room-local navigation/arrival and stuck/unreachable outcomes, reuse existing geometry. Five unit tests and actual-game geometry adapter fixture pass; combined suite 18/18 (PROGRESS). Cross-room integration remains M1.2/M1.4.
- [x] M1.4 Test graph distances, disconnected paths, cross-room navigation and collisions. Combined suite 24/24: six directional routes across three furnished generated floors, closed/open portals, dynamic blockage, topology/lifecycle invalidation, doorway replacement/recovery (PROGRESS). Navigation simulation gate closed; real browser checks remain M12.
**Gate:** game NPC can reach valid targets across actual connected rooms without teleporting or getting stuck; unreachable routes fail cleanly; existing player movement unchanged.

## M2 — Task Controller (M1)
- [x] M2.1 Implement single assignment lifecycle, replacement/cancellation, effective task and persisted local progress. Six lifecycle unit tests plus browser-VM loading fixture; combined suite 31/31 (PROGRESS). Pure opt-in controller; command execution and behavior wiring remain below/M3.
- [x] M2.2 Implement MOVE, GUARD, IDLE. Three actual-game executor fixtures pass; full offline suite 34/34. Opt-in execution preserves local combat, consumes route outcomes, holds persistent tasks and cancels stale/dead/lifecycle work (PROGRESS). Reports/full arbitration remain M3/M4.
- [x] M2.3 Implement SEARCH with four inset corners + center, obstacle-safe validation, visit tracking; distinguish failure vs completed search. Three actual-game fixtures cover cross-room search, obstacle adjustments, three retained visits through combat, terminal reuse/replacement and bounded incomplete failure; full offline suite 37/37 (PROGRESS). Typed reporting remains M4.
- [x] M2.4 Implement PATROL graph-radius allowed set; transit, persistent patrol and radius 0. Three actual-game fixtures cover outside-range transit, persistent in-range movement, adjusted local points, interruption/idempotence/replacement and bounded failure; full offline suite 40/40 (PROGRESS).
- [x] M2.5 Implement INVESTIGATE using known clue estimates; use fixture/temporary injected authorized clue registry until M4/M5. Three actual-game fixtures cover copied authorized estimate, cross-room arrival/3s observation, 20s active-time cap, expiry/invalidity, bounded blockage, interruption/pause/replacement and lifecycle disposal; full offline suite 43/43 (PROGRESS).
- [x] M2.6 Implement fallback current-room patrol, terminal handling and behavior integration hooks. Three actual-game fixtures verify assignment-free fallback before/after finite task outcomes, room anchoring, bounded navigation/doorway recovery, combat/pause/replacement/disposal and unchanged terminal snapshots; full offline suite 46/46 (PROGRESS). M2 simulation gate closed; full reactive arbitration remains M3.
**Gate:** six commands independently runnable with deterministic fixtures; true completion/termination semantics; no task queue; task progress survives temporary interruption.

## M3 — Autonomous Behavior (M2; stub authorized sensors until M4)
- [x] M3.1 Establish Behavior arbitration by specified priority; preserve existing local combat. Pure selector covers all 32 eligibility combinations; actual-game injected-reaction fixture verifies interruption, existing combat firing, latest-task/fallback resume, pause and death. Full offline suite 49/49 (PROGRESS). Reaction execution remains M3.2/M3.3; real sensors remain M4.
- [x] M3.2 Implement LKP tracking, bounded pursuit and local search state transitions; no hidden position access. Three actual-game fixtures cover copied/frozen authorized observations, identical trajectories with different hidden player positions, cross-room pursuit, 20s timeout, unreachable/STUCK, 4s local scanning, reacquisition, retained three-of-five SEARCH visits, pause/death/lifecycle and task resumption (PROGRESS). Real sensor/report wiring remains M4.
- [x] M3.3 Implement sound investigation state with bounds and estimated point; integrate interruption/new task behavior. Three actual-game fixtures cover copied cross-room estimates, hidden-motion independence, priority/pause/idempotence/replacement/reacquisition, bounded unreachable/STUCK/timeout and death/lifecycle disposal; full offline suite 55/55 (PROGRESS). Real hearing/reporting remains M4.
- [x] M3.4 Handle resuming latest task, retaining search progress, same-task no-op and combat priority; cover death/lifecycle cancellation. Three-reaction replacement matrix and integrated sound/SEARCH/combat fixture verify changed-order interruption, invalid/identical order atomicity, latest-task resume, retained visits, actual firing and active death/lifecycle stale-route disposal; full offline suite 57/57 (PROGRESS). M3 fixture gate closed; actual sensors/reports remain M4.
**Gate:** fixture events drive correct state transitions including reacquisition, new orders and timeout. Tasks resume only if still active.

## M4 — Perception & Report (M1, M3; may develop portions alongside earlier tests)
- [x] M4.1 Connect real visual observations and occlusion/range rules; emit SPOTTED on acquisition incl. reacquisition, LOST on loss and coalesced updates while visible. Three actual-game strict-sensor fixtures pass; full offline suite 60/60. Opt-in sensor keeps latest legitimate observation between 250ms reports, excludes legacy alerts, freezes loss data, isolates observers and clears stale lifetimes (PROGRESS). Shared bus/behavior consumption remain M4.3/M4.4.
- [x] M4.2 Extend/reuse actual sound emissions and hearing; normal walk/knife inaudible; sprint/dash medium; gunfire high. Four actual-game hearing fixtures verify action cadence, attenuation/threshold, independent deterministic Gaussian axes, single sampling, bounded legal projection/skip, sanitized payloads and sensor lifetimes; full offline suite 64/64 (PROGRESS). Shared bus/reactions remain M4.3/M4.4.
- [x] M4.3 Add typed reports for task outcomes, damage/death, local search and sound investigation completion; dedupe and floor identity checks. Three bus unit tests and three actual-game report fixtures pass; full offline suite 70/70. Whitelisted synchronous reports preserve terminal outcomes before disposal, reject duplicate/stale scopes and retain completed/incomplete search results (PROGRESS). Real sensor-to-reaction consumption remains M4.4.
- [x] M4.4 Connect real events to autonomous behaviors. Verify no hidden engine truth reaches reports. Three actual-game fixtures cover coalesced latest sight, immediate loss/pursuit/reacquisition and firing, hidden-motion-independent recovery, estimated sound reactions/ignored-clue reporting, priority, pause, scope/observer/death/lifecycle isolation; full offline suite 73/73 (PROGRESS). M4 simulation gate closed; automatic floor setup remains M7 and browser playthrough remains M12.
**Gate:** actual game sensors generate authorized reports and NPC reactions; no phantom visibility, sound leakage or per-frame resampling.

## M5 — Commander Memory (M4)
- [x] M5.1 CurrentState, actual floor topology and own-agent snapshot; per-observer player state and latest legitimate observation. Five unit tests plus actual-game fixture cover observer aggregation/death, out-of-order/tied observations, copied whitelist boundaries, real map/agent conversion, scope/lifecycle rejection and hidden-player independence; full offline suite 79/79 (PROGRESS). History/clue retention remains M5.2; automatic pipeline wiring M7.
- [x] M5.2 EventHistory, clue records and expiration, search records; bounded selector input; floor reset and old event rejection. Three added unit fixtures plus actual-game hearing/task history fixture verify copied retention, 15s expiration, bounded selection, deterministic delayed events and fresh-epoch isolation; full offline suite 83/83 (PROGRESS). Full context byte cap remains M7.
- [x] M5.3 Begin minimal session diagnostics sink for all events (extend UI/export M11). Three unit tests cover typed whitelist/copy isolation, cross-floor retention, stale/duplicate rejection, new-session reset, closure and bounded UTF-8/count retention; real hearing/task VM fan-out fixture passes. Full offline suite 86/86 (PROGRESS). Automatic fan-out/lifecycle remains M7, decision records/UI/export M11.
**Gate:** multiple-observer cases, out-of-order observations, stale clues/old epochs and floor transitions pass; no cross-floor tactical leak.

## M6 — Order Processing (M2, M5)
- [x] M6.1 Build parser/envelope and per-order validator; verify target validity, reachability, clue ID, duplicates, and live NPC identity. Five unit tests and three actual-game fixtures pass; full offline suite 94/94. Read-only geometry probes preserve live tasks/routes/doors, reject duplicate groups and invalid targets independently, and recheck authorized clue age/roster/lifetime. Review fix for long generated clue IDs passes all five unit tests (PROGRESS). Dispatch/request correlation remain M6.2/M6.3.
- [x] M6.2 Implement dispatcher for partial acceptance/update, idempotent task matching, current COMBAT preservation and log reasons. Three actual-game fixtures cover partial/empty/malformed updates, duplicate/absent task preservation, retained SEARCH/PATROL progress, combat firing, terminal reassignment and unavailable/stale executors; full offline suite 97/97 (PROGRESS). Structured outcomes ready for M11; async request correlation remains M6.3.
- [x] M6.3 Add request token/session/floor correlation/invalidation primitives; mock stale responses before full scheduler. Five fake-clock/delayed-promise unit tests and two actual-game fixtures cover local token/echo checks, timeout/cancel/supersession, pause, changed observations/live death, replacement and lifecycle invalidation; full offline suite 104/104 (PROGRESS). Automatic promise scheduling remains M8.
**Gate:** valid independent orders applied, invalid rejected with reason, same task keeps progress, absent orders preserve tasks, wrong-floor/dead NPC not affected.

## M7 — Mock Commander (M5, M6)
- [x] M7.1 Build ContextBuilder whitelist using immutable snapshot, authorized time/status and bounded relevant events; attach tactical intent/feedback. Six offline tests cover copied/frozen whitelists, observer aggregation/death, ages/expiry, intent/feedback limits, selection validation, UTF-8 64KiB truncation/core failure and classic browser compatibility (PROGRESS). Pipeline loading/wiring verified in M7.3.
- [x] M7.2 Build Provider interface and deterministic local MockProvider/fixture scripted responses; no network credentials. Six offline tests cover copies, empty/partial/six-command fixtures, per-order invalidity, cancellation/late barriers, safe errors and browser loading; related suite 22/22 (PROGRESS). Game wiring verified in M7.3.
- [x] M7.3 Wire full pipeline in manually controlled/mock mode: event → memory → context → decision → validator → autonomous NPC; support backend-off/fallback mode. Developer off/mock API wires real sensors, report/memory fan-out, immutable context, scripted provider, request gate and live dispatch. Five actual-game VM tests verify six commands, SEARCH completion, partial/empty output, off continuity, in-flight responsiveness, timeout/pause/cancellation, floor/revisit/restart isolation and bounded traces. Full offline suite 121/121 (PROGRESS). M7 simulation gate closed; automatic scheduling M8 and browser playthrough M12 remain.
**Gate (offline command system):** actual game scenario with mock orders exercises six commands and partial/empty output; no hidden player data or network need. Debug traces show requests/outcomes.

## M8 — Decision Scheduler (M7)
- [x] M8.1 Dynamic event priority evaluator and meaningful-state change logic; coalesce repetitive event floods while updating knowledge. Six unit tests and one actual-game VM integration cover aggregate sight/death, cumulative thresholds, useful recovery, flood/history preservation, captured watermark acknowledgement and lifecycle isolation. Full offline suite 128/128 (PROGRESS). No automatic scheduling yet; M8 gate remains open.
- [x] M8.2 Single in-flight + pending events, 2 s minimum request interval, 2 s medium batch, 15 s periodic check, 10 s timeout; config and injected clocks. Six deterministic scheduler tests and one actual-frame mock fixture pass; complete offline suite 135/135 (PROGRESS). Opt-in automatic mode reuses current memory, pending watermarks and live validator. Failure suspension prevents unbounded retries until M8.4; broader async policy M8.3.
- [x] M8.3 Handle asynchronous stale/cancelled response, request lifecycle, floor/session reset and late promise isolation. Scheduler cancellation settles callers independently of provider cooperation; immediate cancel-on-pause retains tasks/pending work and replans after cooldown. Nine scheduler tests and actual-game nine-boundary/noncooperative-provider fixtures verify late success/rejection isolation, reset/disposal and successor ownership. Complete offline suite 140/140 (PROGRESS). M8.4 remains open.
- [x] M8.4 Implement failure classification, bounded backoff, rate-limit handling, success reset, auth/config pause, safe no-Commander continuity. Pure typed-error policy enforces audited 2/4/8/16/30s delays, five automatic retries, provider retry delay, immediate auth/config pause and success reset. 17 failure/scheduler unit tests plus two new actual-game recovery fixtures pass; full offline suite 150/150 (PROGRESS). M8 offline simulation gate closed; browser playthrough/live transport remain M12/M9.
**Gate:** deterministic fake provider/fake-clock tests cover events during requests, timeout, late response, retries, floor/reset and pause/end; gameplay stays responsive.

## M9 — Local Commander Server (M7/M8)
- [ ] M9.1 Select existing-compatible local server/framework in audit; expose narrow structured decision endpoint, strict body size/schema and sanitized errors.
- [ ] M9.2 Provider adapter(s), mock server route, static six-part mechanics-aware minimal prompt and local config/env example with no secrets.
- [ ] M9.3 Browser transport integration and local run instructions, off/mock toggle and clear status; no database. Check CORS/local-only defaults and key isolation.
**Gate:** local end-to-end transport using mock provider without paid access, browser resumes after server stop and restart; no secret in bundles/logs. Document exact local start commands.

## M10 — Real LLM Integration (M9; approval gated)
- [ ] M10.1 Select provider/model with user and verify current official API docs/structured output requirements, latency and budget.
- [ ] M10.2 Implement configured real provider adapter, usage reporting when supported, strict response parsing and timeout/cancellation.
- [ ] M10.3 With explicit user authorization/configuration only, perform small bounded live test; record results and cost/latency if known.
**Gate (AI RTS):** authorized live LLM can return legal actions using only permitted context; malformed or delayed output cannot freeze simulation. If no authorization, keep mock usable, record BLOCKED and continue permitted independent tests/UI.

## M11 — Session Log & UI (M5, M6, M8; independent of real provider)
- [ ] M11.1 Session diagnostics across floors, request input/output, latency, optional usage, errors, order validation and state/task transitions; redact credentials. JSON schema version.
- [ ] M11.2 Add settlement screen collapsible AI statistics, event history and decision records while preserving original UI/restart.
- [ ] M11.3 Export JSON from browser; include game result and all floor segments; no database needed.
**Gate:** complete offline/mock session can export valid JSON; floor reset does not erase log; no hidden-source leakage in context or secrets in log.

## M12 — Integration Testing & balance (M1–M9, M11; real tests depend on M10)
- [ ] M12.1 Full playable session in off and mock modes, floors/restart/game end, memory and stale isolation, original gameplay regression.
- [ ] M12.2 Tune configurable detection, navigation/arrival, timeouts and decision frequency empirically; document results and chosen defaults.
- [ ] M12.3 Review security and game responsiveness under outage, malformed output and event flood, ensure log export.
- [ ] M12.4 If M10 approved, run bounded real-provider comparative test and record observations. Otherwise clearly label unverified live integration.
**Gate (analyzable game):** offline regression and integration gates pass; real provider claims limited to actual authorized evidence; no unresolved critical defects.

## M13 — Cloud deployment (separate approval gate; after local integration)
- [ ] M13.1 Research current host/LLM usage costs, limits, hosting compatibility and security. Choose host with user; no assumption of free compute/model inference.
- [ ] M13.2 Plan server credentials via secret env vars, request limits, authentication/abuse prevention, allowed origins, budget caps, TLS, monitoring, rollback and failure-safe frontend.
- [ ] M13.3 Only after consent deploy, test limited real traffic and document exact endpoint/config and teardown.
**Gate:** approval plus verified deployment and safeguards; not required for offline v1.

## Separate follow-up: overnight Codex continuation (not in scope of feature implementation)
User requested discussion after specification is ready. Use the tracked task/checkpoint/Git process above first. Windows PowerShell Supervisor + Task Scheduler + Codex CLI may be feasible. Before implementation, verify current official CLI flags, non-interactive invocation, authentication, actual usage-limit behavior/reset observability, safe exit classification, job lock, capped retries, stop conditions and clean shutdown. Do not assume automatic resumption at exact reset time or bypass service limits. Never silently run paid APIs or grant broad unattended approvals. Do not install/enable supervisor without user authorization.
