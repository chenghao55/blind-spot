# Test Plan — offline-first
M0 audited the dependency-free Node test/VM harness. Test IDs below are acceptance contracts; only scenarios with evidence in PROGRESS are verified. Prefer deterministic tests with fixtures, seeded RNG, injected clock and controllable promises; scripts must not call a paid provider. Record each run and command in PROGRESS.

## Baseline (M0 and M12)
| ID | Scenario | Expected |
|---|---|---|
| REG-01 | Existing start/restart, input, movement, room transitions, map, encounter/combat, death/escape and settlement | Existing behavior preserved except intentional AI additions |
| REG-02 | Commander disabled and backend absent | Game stays playable, NPC fallback and local reaction continue |
| REG-03 | Existing game build/test/lint (if defined) | No introduced regression; pre-existing issues separately documented |

## Navigation (M1)
Use a small synthetic graph with non-grid connection topology and disconnected node, plus fixture from actual generated floor.
| ID | Scenario | Expected |
|---|---|---|
| NAV-01 | A connected to B, B to C/D, D to E; radius 0/1/2 around B | {B}, {A,B,C,D}, {A,B,C,D,E}; no disconnected nodes |
| NAV-02 | Nearby room separated by missing doorway | Not treated as direct edge; shortest legal path or unreachable |
| NAV-03 | Same start and target, missing room, disconnected route | Same room valid, unknown/unreachable clear failure; no infinite loops |
| NAV-04 | Valid cross-room target in actual game and blocked destination | Follow traversable door(s) and geometry, no teleport/wall crossing; blocked target failure |
| NAV-05 | Active route invalidated by topology/lifecycle change | Revalidate, reroute or report failure; no old-floor movement |

M1.1 evidence: five `tests/room-graph.test.cjs` unit tests cover NAV-01–03's
graph-only cases plus validation, snapshot isolation and directed/cyclic links.
The baseline VM loads the browser module and checks a real generated floor's
625 room-pair routes and closed/open-door structural equivalence. NAV-04–05's
movement/lifecycle cases are now covered by M1.2/M1.4 below; graph results alone do not prove NPC traversal.
Run both suites:

- PowerShell: `node.exe --test tests/baseline.test.cjs tests/room-graph.test.cjs`
- Git Bash: `node.exe --test tests/baseline.test.cjs tests/room-graph.test.cjs`

M1.2/M1.4 evidence: the baseline VM tests actual off-player-room route ticks,
six multi-door routes in both directions across three furnished generated floors
(closed doors and already-open doors), continuous swept clearance, speed and
arrival. Explicit failures cover disconnected links, missing doors, blocked
destinations and dynamic portal occupants. Pause, combat priority, topology,
replacement, death, actual stair revisits, menu, finish and restart are covered,
including replacement/reset while standing in a doorway. No browser rendering,
input/audio or full game playthrough is claimed. Tasks/behavior FSM remain M2/M3.

- PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`
- Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`

## Tasks and autonomy (M2/M3)

M3.3/M3.4 evidence: five actual-game VM fixtures exercise authorized estimated
sound targets across rooms, hidden-motion independence, bounded navigation and
observation, priority/reacquisition/pause, three retained SEARCH visits and actual
combat firing with latest-task resumption. A three-reaction matrix checks changed
order cancellation, same-order no-op, invalid-order atomicity, stale routes and
active death/lifecycle disposal. Real sensors and typed reports remain M4; this
closes the fixture-driven M3 gate only, not a browser playthrough.

- PowerShell: `node.exe --test --test-name-pattern='sound reaction|changed orders end|sound interruption retains' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='sound reaction|changed orders end|sound interruption retains' tests/baseline.test.cjs`

M2.6 evidence: three actual-game fallback fixtures cover no assignment, terminal
MOVE/SEARCH/INVESTIGATE outcomes, cancellation, current-room anchoring after
cross-room travel, legal speed/clearance, combat and pause, replacement, disposal,
doorway recovery and bounded blocked legs. Prior SEARCH/PATROL terminal tests now
assert immutable failed task snapshots while allowing required fallback movement.
Full reactive arbitration and real sensors/reports remain M3/M4; no browser
playthrough is established by these simulation fixtures.

- PowerShell: `node.exe --test --test-name-pattern='fallback' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='fallback' tests/baseline.test.cjs`

M2.2 evidence: three actual-game VM fixtures cover MOVE room/point arrival,
blocked-target failure and terminal reassignment; persistent GUARD/IDLE,
combat interruption/latest-task resume, identical interrupted no-op, route
replacement, invalid-shape atomicity, pause, cancellation, death and lifecycle
disposal. Movement checks speed and collision clearance. Task outcome reports
and full fallback/arbitration integration remain M2.6/M3/M4.

- PowerShell: `node.exe --test --test-name-pattern='executor|GUARD and IDLE' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='executor|GUARD and IDLE' tests/baseline.test.cjs`

M2.1 evidence: `tests/task-controller.test.cjs` covers assignment-only parts of
TASK-05/08 and ORD-07: three retained SEARCH visits across interruption, same
active order equality for six command shapes, replacement/cancellation, stale
task callbacks, terminal reassignment, copied snapshots, atomic invalid input
and scope disposal. The browser VM loads the same script offline and confirms
an opt-in assignment leaves the actual NPC unchanged. This does not establish
command execution, fallback, sensing or reactive behavior integration.

- PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`
- Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`

| ID | Scenario | Expected |
|---|---|---|
| TASK-01 | MOVE room/point reached | Complete once then fallback |
| TASK-02 | GUARD and IDLE | Persistent until replacement; normal local sensing; GUARD moves then maintains position, IDLE does not relocate without reactive behavior |
| TASK-03 | SEARCH valid room | Four inset corners+center visited via legal navigation; report once when all complete |
| TASK-04 | Search point obstructed or unreachable | Adjust to nearby legal/reachable point where possible; otherwise report incomplete/failure; never falsely claim full search |
| TASK-05 | SEARCH interrupted after 3 of 5 legitimate visits | Remaining points only on resume; no progress reset |
| TASK-06 | PATROL radius 0 and larger radius | After entering range, patrol stays in reachable graph radius; persistent |
| TASK-07 | INVESTIGATE known clue | Use only estimated point, bounded completion/failure then fallback |
| TASK-08 | New non-identical valid command | Cancel old task, assign one new task, no stale completion/callback overwriting new |
| TASK-09 | No active task before assignment/after completion/failure | Current-room fallback patrol, sensors remain active |
| AUT-01 | Vision acquired while executing any lower priority behavior | SPOTTED once, COMBAT immediately, task saved |
| AUT-02 | Sight lost in combat | LOST once with true last observation, pursue that location only |
| AUT-03 | Actual last observation is in another reachable room | May follow legitimate point across rooms; no unobserved player tracking |
| AUT-04 | Reach LKP and no reacquisition | Bounded local search then completion report and effective task/fallback |
| AUT-05 | Impossible LKP or timeout | Terminate bounded attempt cleanly; no indefinite stuck state |
| AUT-06 | Reacquire in pursuit/local search/sound investigation | SPOTTED again and COMBAT; no hidden state access |
| AUT-07 | Hear sound during ordinary task | Report estimated clue and investigate; finish/resume unless superseded |
| AUT-08 | Hear sound during higher priority pursuit/combat | Report sound but preserve higher priority |
| AUT-09 | New valid task during PURSUE/LOCAL_SEARCH/SOUND_INVESTIGATION | Non-identical order ends lower-priority autonomous behavior and activates new task |
| AUT-10 | New valid task during COMBAT | Update saved task, maintain live local combat; never resurrect cancelled task when resuming |
| AUT-11 | Repeated identical active task during interruption | No reset or reactive behavior cancellation |
| AUT-12 | Agent dies during navigation/investigation | Stop activity, remove active observer and ignore subsequent commands |

## Perception and reports (M4)
M4.2 automated evidence: four `hearing sensor` browser-VM fixtures exercise
actual sprint/dash/player-shot hooks, walk/knife/empty-mag/cooldown silence,
500ms sprint cadence, same-class dash, threshold/high range/furniture attenuation,
independent deterministic Gaussian axes, single sampling and sanitized payloads.
Actual closed/open portals, NPC-radius projection, off-map skip/project, bounded
pending reports/diagnostics, option validation atomicity, pause and sensor
replacement/death/floor invalidation are covered. Real behavior consumption and
shared report-bus deduplication remain M4.3/M4.4; balance remains M12.

- PowerShell: `node.exe --test --test-name-pattern='hearing sensor' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='hearing sensor' tests/baseline.test.cjs`

| ID | Scenario | Expected |
|---|---|---|
| SEN-01 | Actual sight vs behind geometry / outside perception | Only legitimate visibility produces observation |
| SEN-02 | Frames visible → lost → visible | One SPOTTED per acquisition, one LOST per loss, position updates only while visible |
| SEN-03 | Player moves away unseen after loss | Last observed position frozen, no hidden coordinate update |
| SEN-04 | Walking/knife compared with Sprint/Dash/gunfire | Only configured audible actions generate eligible NPC signals; sprint and dash same loudness class, gunfire higher |
| SEN-05 | Weak vs strong received strength and threshold | Weaker strength has wider configured Gaussian spread; below threshold no clue; seeded samples reproduce result |
| SEN-06 | Sample the same heard event over several frames | One stored estimate per detection, no frame-by-frame random re-sampling |
| SEN-07 | Estimated point obstructed/off map | Project to valid point or skip with reason; never substitute raw true source |
| SEN-08 | Sound-only observation | Event includes estimate/time/type, not actual player position, hidden state, or uncertainty radius |
| SEN-09 | Damage/death, task result, local and sound investigation outcomes | Authorized payload and unique IDs, correct timestamps, duplicate event handled |

Use fixed deterministic RNG for precise assertions. For distribution sanity, repeated seeded samples should show the expected relationship between configured standard deviation and error spread; avoid flaky statistical thresholding.

M4.1 automated evidence: three `strict visual sensor` fixtures in
tests/baseline.test.cjs cover SEN-01 through SEN-03, room-local conversion,
250ms report coalescing while retaining the last actual visible tick, immediate
reacquisition, scope/copy isolation, independent observers, pause/resume, death,
replacement/reset/menu invalidation and the bounded temporary report seam.
Actual furniture/closed-door blockers reject sight; opening the same door permits
sight. Legacy alert/lastSeen do not create reports. Real report-bus consumers and
autonomous sensor wiring remain M4.3/M4.4; browser playthrough remains M12.

## Memory/context (M5/M7)
M7.1 automated evidence: six context-builder tests cover CTX-01 through CTX-03
at the pure memory boundary: copied/frozen explicit fields, hidden/debug/source/
uncertainty exclusion, multiple observers and death, historical observation ages,
expired clues and search results, intent/feedback/trigger bounds, invalid scope/
room/time rejection, low-priority trimming, a multibyte flood at the default
64KiB cap, oversized core failure and unchanged floor history. A separate VM
loads classic browser modules without Node globals. Game pipeline wiring and
full browser scenarios remain M7.3/M12; server prompt remains M9.

- PowerShell: `node.exe --test tests/context-builder.test.cjs`
- Git Bash: `node.exe --test tests/context-builder.test.cjs`

M5.3 automated evidence: session-log tests cover all report families, copied
whitelists, floor retention/revisit rejection, new-session reset, closure,
retained-window dedupe, oldest-event eviction, oversized-event rejection,
UTF-8 byte budgets and bounded preserved segment metadata. The CurrentState
game-VM hearing/task fixture now fans the same real reports to diagnostics and
memory, verifying fresh tactical memory never imports old diagnostic events.
Automatic lifecycle/fan-out, decision records and settlement/export are pending
M7/M11; this is not a complete playable-session/export claim.

- PowerShell: `node.exe --test tests/session-log.test.cjs tests/report-bus.test.cjs`
- Git Bash: `node.exe --test tests/session-log.test.cjs tests/report-bus.test.cjs`

M5.2 automated evidence: three added CurrentState unit fixtures verify copied
floor history, retained expired clues and complete/incomplete search records,
simulation-time expiration boundaries/tuning, bounded flood selection, immutable
selected data, deterministic delayed/tied reports and atomic duplicate/stale/
invalid rejection. One added actual-game VM fixture consumes real hearing and
MOVE completion reports, advances clue expiration and verifies fresh revisit
memory rejects the old epoch. Full context byte limits remain M7; session-log
retention across floors remains M5.3/M11.

- PowerShell: `node.exe --test tests/current-state.test.cjs`
- Git Bash: `node.exe --test tests/current-state.test.cjs`
- PowerShell: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`

| ID | Scenario | Expected |
|---|---|---|
| MEM-01 | E01 sees player, E02 sees too, E01 loses | Global VISIBLE with correct remaining active observer |
| MEM-02 | Last living observer loses sight/dies | Global LOST with latest legitimate observation retained |
| MEM-03 | No sight yet; sound only | UNKNOWN and independent sound clue |
| MEM-04 | Older report arrives after newer observation | Latest by observation time remains; no regression due to arrival order |
| MEM-05 | Clue expires, later context built | Mark expired; floor history retains it, context selector bounded; not presented as live truth |
| MEM-06 | Search record NOT_DETECTED | Never represents guaranteed absence |
| MEM-07 | Floor change and delayed events | Tactical memory/history, previous intent and observers cleared; old epoch ignored; session log retained |
| CTX-01 | Build context while actual player hidden | Contains only whitelisted observations/own agent data and authorized map; no hidden location/HP/inventory/raw sound |
| CTX-02 | Context created, events mutate memory during pending request | Existing input immutable; next input reflects latest legal state |
| CTX-03 | Many events/clues, old intent, partial feedback | Bounded relevant context with timestamps, selected stale annotations, prior intent and feedback; core data survives truncation |
| CTX-04 | Prompt inspection | Correct audited rules, available orders/limitations/objective, no tactical prescriptions or secret credentials |

## Order Processing (M6)
M6.3 evidence: five request-gate unit tests use fake monotonic time and delayed
mock promises for single-flight admission, immutable client metadata, forged
token copies, echoed-ID rejection, replay, cancellation/supersession, timeout
including pause, scope invalidation and disposal. Two actual-game `decision
requests` fixtures cover newer authorized sight revision acceptance, live death
revalidation, task/intent preservation while paused/stale, malformed decisions,
client replacement and the floor/menu/end/restart invalidation hooks. Automatic
pipeline and deferred promise storage remain M7/M8; no network is exercised.

- PowerShell: `node.exe --test tests/decision-requests.test.cjs`
- Git Bash: `node.exe --test tests/decision-requests.test.cjs`
- PowerShell: `node.exe --test --test-name-pattern='decision requests' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='decision requests' tests/baseline.test.cjs`

M6.2 evidence: three actual-game `order dispatcher` fixtures cover mixed valid/
invalid/duplicate/absent entries, empty and malformed decisions, intent retention,
fresh death checks, unavailable/wrong-scope executors and lifecycle disposal.
Identical SEARCH at three visited points and active PATROL keep exact task
snapshots; changed orders preserve real combat firing, and completed MOVE can be
issued anew. Async request correlation remains M6.3; automatic wiring remains M7.

- PowerShell: `node.exe --test --test-name-pattern='order dispatcher' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='order dispatcher' tests/baseline.test.cjs`

M6.1 evidence: five order-validator unit tests cover strict bounded envelope
parsing, empty/partial decisions, all six canonical shapes, copied results,
invalid targets/types/radii, live NPC identity, reject-all duplicate groups,
authorized clue age/scope fields and long generated clue IDs. Three actual-game
VM fixtures cover cross-room closed doors, no mutation of live tasks/routes/doors,
hidden-player independence, physical portal recovery, disconnected links, missing
doors, walls/furniture barriers, unavailable search/patrol points, real hearing
registry input, expiry without refresh, removed/dead/other-floor NPCs and lifecycle
invalidation. Dispatch and request correlation remain M6.2/M6.3.

- PowerShell: `node.exe --test tests/order-validator.test.cjs`
- Git Bash: `node.exe --test tests/order-validator.test.cjs`
- PowerShell: `node.exe --test --test-name-pattern='order validator' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='order validator' tests/baseline.test.cjs`

| ID | Scenario | Expected |
|---|---|---|
| ORD-01 | Valid individual order and no other entries | Only named enemy receives assignment |
| ORD-02 | Empty orders | Legal no change; tactical intent can update |
| ORD-03 | Valid order mixed with invalid room or unknown NPC | Valid independent accepted; invalid rejected, prior task preserved |
| ORD-04 | Broken JSON/bad top-level shape | Entire response rejected/logged; no mutation |
| ORD-05 | Unsupported command, illegal coordinate, unreachable room, unauthorized clue, negative/fractional radius | Rejected with reason, unaffected tasks preserved |
| ORD-06 | Duplicate orders for same agent | No more than one assignment; reject conflicting group as documented; other valid agents unaffected |
| ORD-07 | Identical active SEARCH (3 points visited), identical PATROL | Preserve task ID/progress; completed task may be assigned anew |
| ORD-08 | Dead NPC or changed floor during inference | Reject NPC order or whole mismatched request as applicable |
| ORD-09 | Observations changed, but valid current-room target | Not rejected solely for changed snapshot revision; apply if legal, pending changes considered |
| ORD-10 | Late response after timeout, restart, game end | No commands or intent applied to stale run |

## Scheduler (M8)
Use controllable fake clock, provider resolution/rejection and abort observation. Test wall clock timeout separately from simulation time and pause policy.
| ID | Scenario | Expected |
|---|---|---|
| SCH-01 | High priority event when eligible | One request begins; game executes ticks during inference |
| SCH-02 | More high/medium events while in-flight | Accumulate, update memory immediately; never concurrently dispatch two logical requests |
| SCH-03 | Multiple events within min interval | No request start <2 s since previous start; eligible pending work eventually evaluated |
| SCH-04 | Medium events near each other | 2 s batching with high-priority override subject to min interval; no starvation |
| SCH-05 | Periodic 15 s, no significant pending information or work | Check occurs, no needless API request |
| SCH-06 | Minor same-room movement vs observed room change; repeated small damage vs meaningful damage | Routine coalescing, meaningful shifts elevated; latest information retained |
| SCH-07 | Request times out at 10 s then resolves late | Invalidate, ignore late resolution, log and preserve task/continue game |
| SCH-08 | Failure streak, rate limit, success | Bounded exponential backoff with provider delay respected; reset after success |
| SCH-09 | Invalid credentials/config | Pause real calls, visible error/diagnostic, mock/off remains usable |
| SCH-10 | Floor switch, pause, restart or finish while pending | Invalidate old epochs/finished game; no accidental old state mutations or decisions during inactive play |
| SCH-11 | Pending event version arrives after snapshot; completion of previous request | Earlier consumed events acknowledged correctly; new meaningful pending changes preserved; no endless duplicate loop |

## Provider/transport, UI and full session (M7/M9–M13)
| ID | Scenario | Expected |
|---|---|---|
| API-01 | Mock provider with no key | End-to-end legal decision loop works |
| API-02 | Local mock endpoint, malformed request, oversized input | Valid structured result; invalid requests rejected with sanitized error |
| API-03 | Server stopped, timeout/invalid external JSON/rate limit | No simulation freeze; error logged, tasks/fallback continue |
| API-04 | Inspect front-end source/build/log/export/env examples | No real credentials, auth headers or raw secret configuration |
| API-05 | Approved bounded real test | Confirm model returns legal JSON/partial updates, usage if available, record latency and actual costs where known; skip if unauthorized |
| LOG-01 | Two floors with several decisions and invalid orders | Whole session diagnostics retained; previous floor absent from new floor context |
| LOG-02 | Finish game and open collapsible panels | Readable stats, event/decision entries, original restart still works |
| LOG-03 | Export JSON | Parseable UTF-8, schemaVersion, session/floor correlation and sanitized events/request metadata; no secret; unavailable token usage omitted/null documented |
| E2E-01 | Full game in offline/no Commander and mock modes | No regression, valid transitions, original end conditions |
| E2E-02 | Stress burst of reports/failing provider | Bounded request rate, responsiveness, no unbounded logging or stuck tasks |
| DEP-01 | Hosted test only after approval | Auth/abuse limits, TLS, configured origins, budget controls, secret isolation, failure-safe UI and tested rollback |

## Audited offline baseline and browser regression checklist (M0.4)
Run locally using built-in Node, with no installation:
- PowerShell: `node.exe --test tests/baseline.test.cjs`
- Git Bash: `node.exe --test tests/baseline.test.cjs`

The six baseline tests execute the shipped script in a seeded VM. They cover
10 generated buildings (750 rooms), start/pause/resume/end/restart, door movement
and sight blocking, sensor cone/range/occlusion and the existing alert exception,
stair state persistence/exit, reload/heal timing and sprint/dash cancellation.
Canvas/DOM are stubs, audio unavailable and network forbidden by the fixture.
Passing this suite does not constitute a browser playthrough or Commander E2E.

Preserve these manual browser checks when integrating feature code (not yet run):
- [ ] Local index.html: menu, keyboard/mouse controls, resize and readable HUD.
- [ ] Directional darkness/occlusion, minimap discovery and hidden footstep hints.
- [ ] Door E interaction/open/close obstruction, furniture search once, legal movement/dash.
- [ ] Knife sector/stealth, pistol single-click/collision, NPC turning/aim/damage/death.
- [ ] Pause/controls/blur/hidden tab freezes timers; resume and restart confirmation work.
- [ ] Down/up stairs retain world state; safe arrival, 1F exit, death/victory/restart.
- [ ] Optional audio playback and failed audio loading both leave gameplay usable.

## M5.1 automated evidence
M5.1 automated evidence: five CurrentState unit tests cover independent live
observers, out-of-order observations/transitions, deterministic equal-time ties,
death removal, stale scopes/duplicate IDs, map/roster/time validation, copied
whitelisted snapshots, atomic refresh failure, damage ordering and sound/search
not implying visibility/absence. One actual-game CurrentState fixture verifies
real links, stairs/exits, room-local coordinates, own tasks, real visual reports,
hidden-player changes leaving memory unchanged and lifecycle invalidation.
Automatic pipeline wiring and browser playthrough remain M7/M12.

- PowerShell: `node.exe --test tests/current-state.test.cjs`
- Git Bash: `node.exe --test tests/current-state.test.cjs`
- PowerShell: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`

## Test reporting template
- Date/time, branch, revision or working-tree state:
- Milestone/task/test IDs:
- Exact commands and exit codes:
- Passed/failed/skipped:
- Manual scenario/fixture and reproducible expected/actual evidence:
- Failure reason/blocker and next step:
- Confirm no paid or external provider requests unless authorized:


M4.3 automated evidence: three report-bus unit tests exercise all report families,
copy/whitelist boundaries, malformed/future reports, duplicate/old-scope/unknown
agent rejection, sealed final drain and 5000-record buffer accounting. Three
actual-game `typed reports` fixtures cover sensor pending import/live publishing,
MOVE success/failure, complete/incomplete SEARCH records, sound/local-search
completion, replacement interruption, lethal HP reports and death disposal.
No hidden damage lastSeen or raw sound source enters these reports. Real sensor
reaction wiring remains M4.4; browser visuals/full session remain M12.

- PowerShell: `node.exe --test tests/report-bus.test.cjs`
- Git Bash: `node.exe --test tests/report-bus.test.cjs`
- PowerShell: `node.exe --test --test-name-pattern='typed reports' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='typed reports' tests/baseline.test.cjs`

M4.4 automated evidence: three actual-game `real perception` fixtures connect
strict sensors, reports and task executors. They verify the latest observation
between coalesced reports, immediate loss/pursuit, bounded search/task resumption,
reacquisition with actual firing, and identical pursuit/recovery traces for two
different hidden player locations. Hearing uses the sampled estimate, reports
ignored detections during combat/pursuit/active investigation, never queues them,
and completes with bounded scanning. Pause, same-task progress, observer/scope
isolation, executor replacement, death and lifecycle invalidation are covered.
Browser visuals/audio/input and full playable sessions remain unverified (M12).

- PowerShell: `node.exe --test --test-name-pattern='real perception' tests/baseline.test.cjs`
- Git Bash: `node.exe --test --test-name-pattern='real perception' tests/baseline.test.cjs`


## M7.3 manual pipeline evidence
Five actual-game VM tests use shipped classic scripts and real floor adapters:
- Six command fixtures, real sound-clue authorization, five-point SEARCH completion
  and historical result, partial/empty updates, absent-agent retention, off-mode
  task continuity and report fan-out.
- Simulation ticks during delayed inference, immutable snapshots, sight loss and
  current-memory updates, sanitized provider failure with active-task continuity.
- Pause/timeout/disable cancellation and no late task application.
- Actual stairs down/up, fresh floor epochs and empty tactical state/intent,
  retained cross-floor session reports, saved-client invalidation, finish/menu.
- Bounded debug retention, atomic invalid configuration and pending restart/new
  session isolation. Browser pixels/audio/playthrough remain M12 checks.

PowerShell: `node.exe --test --test-name-pattern='manual pipeline' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='manual pipeline' tests/baseline.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`


## M8.1 automated evidence
Six event-priority unit tests use real CurrentState transitions: initial planning,
multiple observers/global loss/death, cumulative movement/damage, room changes,
300-update flood without memory/history loss, copied summaries and in-flight
watermarks, sound/useful recovery vs routine outcomes, delayed visual observations,
configuration, stale scope, disposal and lethal damage preceding death. One actual-game VM integration checks
initial trigger propagation, sight during pending manual inference, memory updates,
acknowledgement preserving new work, subsequent consumption and lifecycle clearing.
The five existing manual pipeline fixtures are rerun alongside that integration.

PowerShell: `node.exe --test tests/event-priority.test.cjs`

Git Bash: `node.exe --test tests/event-priority.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='event priority integration|manual pipeline' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='event priority integration|manual pipeline' tests/baseline.test.cjs`

Full regression commands remain as documented above. No provider/network required.


## M8.2 automated evidence
Six fake-clock tests cover immediate high admission, synchronous single-flight
reservation, 1999/2000ms boundaries, medium batch/flood stability, high override,
15s periodic skip vs task outcomes, 9999/10000ms timeout including pause, failure
suspension, config/clock errors, disposal and reconfiguration preserving cooldown
while ignoring old completions. One actual-game frame fixture covers automatic
mock dispatch, fresh sight while waiting, current memory, cooldown, timeout with
local-task continuity and lifecycle disposal. Existing manual/priority fixtures
are included in the focused integration run. No real provider or network.

PowerShell: `node.exe --test tests/decision-scheduler.test.cjs`

Git Bash: `node.exe --test tests/decision-scheduler.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='scheduled mock|manual pipeline|event priority integration' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='scheduled mock|manual pipeline|event priority integration' tests/baseline.test.cjs`


## M8.3 automated evidence
Three additional scheduler tests (nine total) exercise permanently unresolved
providers, immediate cancel/pause/reset/dispose/timeout settlement, activity loss
before invocation, old fulfilled/rejected results while a successor is active,
non-failure cancellation and sealed disposal. Two new actual-game VM tests cover
nine boundaries (pause, explicit cancel, timeout, off, stairs, restart, menu,
death, victory) with providers that ignore abort. Assert caller completion before
provider settlement, no late task/intent effects, fresh floor scope, pause/resume
replanning, latest-task/absent-agent retention and no old-error leakage or successor
suspension. Existing manual/scheduled regressions run alongside these fixtures.

PowerShell: `node.exe --test tests/decision-scheduler.test.cjs`

Git Bash: `node.exe --test tests/decision-scheduler.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='async lifecycle|async cancellation' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='async lifecycle|async cancellation' tests/baseline.test.cjs`


## M8.4 automated evidence
Five pure failure-policy tests cover typed/unknown/hostile errors, sanitized shape,
2/4/8/16/30s finite retry budget, reset, provider delay beyond cap, invalid delays,
neutral cancellation, auth/config pause, copied snapshots and config/time bounds.
Three added scheduler tests (12 total) cover exact rate-limit admission, success
reset, six-attempt ceiling, auth/config reconfiguration and typed rejections;
legacy timeout expectations now assert 11999/12000ms backoff admission instead of
permanent suspension. Two new actual-game fixtures verify rate/network recovery,
current memory/task continuity, no raw error leakage, coded auth/config notice,
suspended-call suppression and corrected mock configuration. Existing manual,
pause/cancel, scheduled and nine-boundary noncooperative-provider tests rerun.

PowerShell: `node.exe --test tests/failure-policy.test.cjs tests/decision-scheduler.test.cjs`

Git Bash: `node.exe --test tests/failure-policy.test.cjs tests/decision-scheduler.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='failure recovery|async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='failure recovery|async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`

Full offline gate uses the previously documented node test wildcard. Browser
pixels/audio/playthrough, hosted outage and live provider claims remain unverified.


## M9.1 automated evidence
Nine tests exercise strict request-schema copying/freezing and actual ContextBuilder
output, unknown/hidden fields, inconsistent ages/scope/player state and budgets;
real ephemeral loopback POST correlation/default mock/partial individual orders;
wrong route/method/media/encoding/Host/Origin/fetch-site rejection before provider;
invalid JSON/UTF-8, declared/chunked body bytes, exact 128KiB acceptance and multibyte
limits; typed provider error redaction/status/rate delay; malformed whole output;
provider timeout with noncooperative late rejection; slow-body deadline and client
disconnect abort; raw malformed framing and oversized headers with fixed errors.
Every server/socket is closed by fixtures. No external provider/network service,
key, install or paid call; static/browser transport gate remains M9.3.

PowerShell: `node.exe --test tests/commander-server.test.cjs`

Git Bash: `node.exe --test tests/commander-server.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`


## M9.2 automated evidence
Seven new tests cover whitelisted/frozen config and unrelated secret-value
exclusion; unsupported providers/hosts/options/ranges; six fixed prompt sections,
audited mechanics and system/context separation; bounded copied scripted fixtures,
pre-abort and neutral exhaustion; invalid/missing/oversized/non-UTF8 fixture error
redaction; configured HTTP mock/off factory; explicit Node env-file example,
redacted CLI failure before listening and Git ignore rules. Long configured body
timeout is not preempted by Node's native request deadline. The nine M9.1 boundary
tests rerun alongside these. Tests clean ephemeral sockets and exact temporary
files; no real provider, credential, paid call or persistent service.

PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Server README documents setup/start commands for both shells. Full gate remains
the existing offline wildcard suite; browser transport and live-model claims are
outside this increment.


## M9.3 automated/browser evidence
Five HTTP-adapter tests cover context/ID-only credentialless requests, envelope/
correlation/partial output, forbidden origins and request budget, coded errors,
body/header/date retry delays, response byte/UTF-8/type limits, independent abort/
timeout and late failure isolation. Two static HTTP fixtures fetch all public
assets and HEAD/MIME, reject private/traversal routes and verify no provider call.
Three actual-game VM fixtures use real loopback sockets: partial dispatch via UI
mode handlers, no hidden source data, off/local task continuity, file-mode HTTP
disabling, server stop/restart recovery at the same port and real pause/disconnect
cancellation with late-output isolation. One frame fixture covers a stale RAF
stamp clamping to zero after resume. Existing manual pipeline fixtures also rerun.

PowerShell: `node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs tests/commander-server.test.cjs tests/server-provider.test.cjs`

Git Bash: `node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs tests/commander-server.test.cjs tests/server-provider.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs`

Actual in-app browser smoke over a temporary local server verified menu mode
selection, start with complete HUD/rendering, connected server Mock on pause,
off/local selection and return to menu. Initial negative-dt RangeError was fixed
and the page reloaded before successful repetition. Temporary tab/server closed.
This is a smoke test; full human input/combat/floor/audio/session balance remains
M12 and real-provider/cost/hosted-security claims remain unverified.


## M11.1 automated evidence
Six added session-log fixtures (nine total) cover authorized request/output
whitelists and mutation isolation; raw header/error/hidden source rejection;
accepted normalization vs rejected sentinels; typed state/retry/control/error/
lifecycle records; cross-floor scope/sealing/final result; shared count/UTF-8
budgets with oversize preservation; malformed envelope, invalid/unknown/empty
usage and bounded ISO metadata. One HTTP test adds copied validated usage and
nonblocking callback failure. Three actual-game VM fixtures cover correlated
latency/output, state change coalescing, floor-retained diagnostics with empty
new-floor tactical context, game result/restart, coded errors/retries, single
cancel result with late-output isolation, optional usage and successful task
dispatch even when a tiny log rejects the request snapshot for capacity.

PowerShell: `node.exe --test tests/session-log.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/session-log.test.cjs tests/http-provider.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='whole-session diagnostics' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='whole-session diagnostics' tests/baseline.test.cjs`

Existing manual and real-loopback HTTP game fixtures are rerun, plus the full
wildcard suite. UI settlement/export gates remain open until M11.2/M11.3.


## M11.2 automated and browser evidence
Pure settlement tests cover retained-only counts, wall latency, cancellation and
partial/unknown usage, escaped hostile tactical text/IDs/JSON, floor-scoped request
pairing, orphan endpoints, typed report/state history, record/body display caps,
empty/off and unclosed session handling. Updated static tests fetch the new module
through the production allowlist. Actual-game VM test verifies no active-play
panel, off/death settlement, mock decision/victory panels, preserved restart/menu
controls and successful fresh restart. Existing game/HTTP regression suite runs.

PowerShell: `node.exe --test tests/settlement-view.test.cjs tests/static-assets.test.cjs`

Git Bash: `node.exe --test tests/settlement-view.test.cjs tests/static-assets.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='settlement diagnostics' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='settlement diagnostics' tests/baseline.test.cjs`

Actual in-app browser smoke used production renderer/CSS with synthetic closed
session data on a temporary loopback fixture page. Verified collapsed defaults,
statistics expand/collapse, decision/group expansion, literal hostile HTML text
and narrow viewport wrapping/scrolling. This is a renderer fixture, not a full
human playthrough; game lifecycle is covered by VM tests. Temporary tab/server
closed. JSON download remains M11.3; full playthrough/balance remains M12.


## M11.3 JSON export evidence
Five export fixtures verify UTF-8/parse roundtrip and exact version-1 snapshot,
all three floor segments/result, report/diagnostic sanitizer redaction, safe bounded
filename, retention counters under a tiny budget, no UI display truncation in a
larger archive, missing/open/unserializable/unsupported-version rejection, exact
JSON Blob/anchor filename/body, deferred revocation/removal and failure/retry cleanup.
Actual-game VM test drives two-floor mock requests and the delegated settlement
export action, verifies sanitized VICTORY archive, guards active play, restarts into
a distinct GAME_OVER archive, and preserves restart after download failure. Off/no
session has no download button. Existing tests cover cancellation/late isolation.

PowerShell: `node.exe --test tests/session-export.test.cjs tests/settlement-view.test.cjs`

Git Bash: `node.exe --test tests/session-export.test.cjs tests/settlement-view.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='session export settlement' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='session export settlement' tests/baseline.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Browser smoke used the shipped renderer/download helper/CSS and a synthetic sealed
three-floor VICTORY log on a temporary loopback page. Download button and retention
notice rendered; native click returned Download started. Initial download-event
capture stalled and the browser tool continuation expired. Rebound the existing
tab and verified the action directly; no artifact path was returned. No matching
fixture file appeared in the default Downloads directory. Therefore actual disk
save/parse through browser automation is unverified; automated Blob bytes and
JSON content tests passed. No claim of a completed human game playthrough or
cross-browser save coverage. Temporary tab/server closed. M12 covers full sessions.


## M12.1 continuous session regression
Three new baseline VM scenarios execute the shipped classic scripts and real
window/document/canvas input listeners. The harness now retains listeners,
dispatches key/mouse/blur/visibility events and exposes class visibility checks;
these are test-only seams, not runtime debug controls.

| Scenario | Evidence |
|---|---|
| Off, seed 20261218 | UI mode/start; frames with no backend; zero decision starts in final archive; real local agent reports |
| Offline Mock, seed 20261219 | UI initial automatic request succeeds; manual neutral requests on subsequent floor entries; full retained archive |
| Both complete lifecycles | Input movement, closed-door collision/open/cross, searchable generated furniture charged once, reload/heal completion, canvas pistol shot resource consumption, sprint/dash, Esc/blur/visibility pause and controls/back/resume |
| Persistent floors | Actual stair E interactions traverse 3/2/3/2/1; preserve generated floor references, open door, searched furniture and enemy HP; five unique epochs, empty new-floor history/intent/observation |
| End and restart | Actual exit E interaction reaches VICTORY; sealed JSON has five segments/result; mode change at settlement retains archive; restart creates new world/session/empty memory; lethal damage reaches GAME_OVER; stopped frames and menu preserve result |
| Late Mock, seed 20261220 | Provider deliberately ignores cancellation; logical calls settle at pause, downstairs, revisit, restart and death; one terminal result each; late output changes neither successor inspection nor sealed archive; fresh restart remains playable |

Generated furniture/walls/doors and enemy rosters stay intact. Fixtures relocate
the player to legal interaction checkpoints (stairs/exit included), grant known
inventory/HP for input resource checks and apply controlled enemy/player damage.
They do not demonstrate an unassisted walk, random-loot acquisition strategy,
combat balance, human completion time, or graphics/audio correctness. Existing
navigation/perception/combat/HTTP/cancellation tests remain in the full regression.
No gameplay changes or balance tuning were needed for these passing scenarios.

PowerShell: `node.exe --test --test-name-pattern='full session' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='full session' tests/baseline.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Actual in-app browser smoke opened the production loopback game, default off start
with rendered world/HUD, keyboard movement and Space input, Esc pause, offline Mock
selection/resume, restart confirmation/fresh start and return to menu. Captured
browser error list was empty. Space without held direction showed the expected
hint; successful dash mechanics are verified by the VM input scenario. This is
smoke evidence, not a human three-floor playthrough. Temporary tab/server closed.
M11.3 actual download artifact retrieval remains unverified; M12.3 retains that
follow-up. M12.2 empirical tuning and M12.4 authorized real-provider comparison
remain separate; no live model or cost claim follows from these fixtures.


## M12.2 empirical calibration evidence
[Selected defaults and candidate tradeoffs](BALANCE.md) and raw
[seeded measurements](measurements/m12-2.json) document the experiment. The standalone
CLI uses the shared shipped-script VM and never a backend/paid provider.
22 hearing cases x 512 samples compare strength threshold/noise span/occlusion;
three visual report intervals and six visibility boundary cases verify immediate
local observation independent of report coalescing. Forty-five local furnished
routes compare 2/4/8 arrival plus six eight-edge forward/reverse routes; nine
blocker cases compare 1/2/3s windows with .5/3.5/6.5s obstruction. Fourteen scheduler
workloads compare quiet/sound/motion/attrition, movement/HP thresholds, injected
latencies and experimental timing alternatives to the confirmed profile.

The new calibration test independently reruns and matches the recorded experiment,
then checks zero collisions/all arrivals within tolerance, visual loss/latest
observation, hearing attenuation/hard rejection, bounded blocker recovery, quiet
skip, relative trigger pressure, min start spacing and slow-response deadlines.
Existing navigation/priority units and full game regression verify the retained
runtime values after the small default-ownership/harness extraction changes.

PowerShell: `node.exe tools/measure-commander.cjs --write`

Git Bash: `node.exe tools/measure-commander.cjs --write`

PowerShell: `node.exe --test tests/balance-measurements.test.cjs tests/local-navigation.test.cjs tests/event-priority.test.cjs`

Git Bash: `node.exe --test tests/balance-measurements.test.cjs tests/local-navigation.test.cjs tests/event-priority.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

No browser interaction is needed to verify the unchanged constants; M12.1 native
smoke remains the UI evidence. This does not add a human full-playthrough/audio,
real-provider latency/cost or frame-rate measurement. M12.3 stress/security/export
checks and the prior browser disk-artifact retrieval limitation remain open.


## M12.3 resilience/security/export evidence
See [local review](SECURITY_REVIEW.md). Three new tests cover compact/full priority
equivalence, history selection after 6000 accepted updates, fresh-vs-expired clue
availability without sight, and actual-game flood + pending NETWORK + malformed
reply + valid partial recovery + cross-floor final export/restart. The game test
instruments zero full memory snapshots during a 5000-report pump, confirms bus
1000-drop accounting, preserved task/input/simulation, <=64KiB request contexts,
<=5000/8MiB diagnostic retention, dropped raw private metadata and escaped hostile
intent. Static tests additionally reject new tools/measurement/helper routes and
cross-site fetch metadata. Existing HTTP body/header/schema/redaction/abort/outage
fixtures continue to cover the real loopback boundary.

PowerShell: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Actual Chrome native click on a temporary production-renderer/download-helper
fixture saved blind-spot-20261218T104500000Z-export-M12-3.json to Downloads. Disk
UTF-8/JSON parse confirmed schema1/VICTORY/three floor segments/three reports/three
diagnostics and absent private-marker. Hash/file evidence is in the review.
This closes prior disk-artifact verification for Chrome, not all-browser coverage.
The tab/server closed; no actual game playthrough or real model was used. Focused
5000-report pump timing 282–304ms is a host observation, not a frame-rate assertion.


## M10.1 research-only evidence
PROVIDER_EVALUATION.md links checked official model/price/schema/reasoning/tier
sources (2026-12-18) and separates recommendation, token-fee arithmetic, proposed
limits and unverified live performance. Direct API reference opening failed;
indexed official reference plus accessible guides support the proposal, with
parameter recheck required during M10.2. No generated model response or account
lookup was used. Offline arithmetic verified four price scenarios and six-call
Luna cache-write reservation $0.024288 below proposed $0.10; neither is actual spend.

PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Exit 0, 16 passed/0 failed, 712ms. Documentation-only work; full M12.3 evidence
stays 206/206. API-05/live quality, deadline success, usage/cost and account access
remain unverified; M10.1 selection with the user remains open.


## M10.2 Gemini offline acceptance

Selected Gemini Free Tier model is not a live result. All upstream responses and
keys in tests are fixtures; only loopback HTTP uses a real socket. Gemini tests
cover disabled/no-key-read/no-fetch behavior; config gates and cap; fixed endpoint
with key header (not URL), system/context separation and six-branch schema; six
commands and optional MOVE position; canonical context and complete input byte
rejection; malformed/blocked/truncated/multiple/tool/thought/UTF-8/body boundaries;
safe usage including thoughts and unknowns; shared concurrency/cooldown/cap;
no internal retries and quota/auth/config latches; caller cancellation, deadline
including stalled body, noncooperative late response, and read cancellation.
Real local server -> browser HTTP adapter verifies usage and exact decision
roundtrip, plus server rejection of unsafe metadata. Mock/off regression remains.
The existing game HTTP-pause fixture now uses the existing bounded eventually
helper for provider-start/abort observation instead of unbounded callback waits;
its PAUSED/local-task/late-output assertions remain unchanged.

PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

API-05/M10.3/M12.4 are NOT_RUN, explicitly excluded by user. Actual Google schema
acceptance, model access/free quota, measured latency/quality, usage/cost and billing
state stay unverified. No account/billing operation or real credential access.
The only UI edit is transport label; no new native browser smoke is claimed.

Historical M10.1 research evidence above is superseded by the user-confirmed
Gemini choice and current PROVIDER_EVALUATION; selection is no longer pending.

M10.2 completed regression evidence: exact successful command (PowerShell):
`node.exe --test --test-name-pattern='^(?!browser HTTP)' tests/*.test.cjs`.
Git Bash: `node.exe --test --test-name-pattern='^(?!browser HTTP)' tests/*.test.cjs`.
Exit 0, 220 passed, 0 failed, 0 skipped, 291299ms. The attempted filter actually
included all three browser HTTP cases, confirmed in output, so this covers the
entire 220-case inventory. Prior interrupted/stalled runs are not success evidence;
the reason for their stall is not definitively established. Resumed focused
36/36 and isolated HTTP 3/3 also pass; details are in PROGRESS.


## M10.3 actual bounded evidence (2026-12-19)
User authorized six Free Tier attempts; all six now consumed, two successes applied
14 legal orders, CONFIG/malformed/two timeouts recorded. See LIVE_TEST_M10_3.md
and measurements/m10-3.json for exact evidence and limitations. All six advanced
controlled game simulation while waiting; no native-browser full session claim.

Seven new smoke-tool tests cover canonical six fixtures (only three distinct
contexts were actually sent), no-key/verification gate, durable reservation before
fetch, real local HTTP/game application and safe usage, failure/lock/cooldown/case/
six-attempt cap, manual reviewed-fix preserving failures/cap, unresolved reservation
stop. A new provider test accepts and discards only documented signature metadata
while continuing to reject thought text. Generation schema complexity is reduced,
but the original prompt/parser response limits remain unchanged.

PowerShell: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

49 passed/0 failed, 7885ms. No real API or local key use by tests. This is current
relevant regression evidence; full220 remains M10.2 historical evidence, not rerun.
No further live tests are authorized by the exhausted six-request allowance.


## UX-01 default Offline Mock / doors
Three new tests use the unmodified shipped startup: local automatic Mock without
a mode click or backend/fetch; tasks/vision/hearing and fresh restart; frozen LKP
pursuit; closed-door cross-room pursuit that only opens at <=32-unit approach.
Legacy baseline/calibration fixtures explicitly select bootLegacy for their old
setup/roster assumptions; this does not change production startup or add game
test flags. Former Off-button tests now invoke the retained developer API.

PowerShell: `node.exe --test tests/commander-default.test.cjs tests/resilience.test.cjs`

Git Bash: `node.exe --test tests/commander-default.test.cjs tests/resilience.test.cjs`

PowerShell: `node.exe --test --test-name-pattern='routed NPC ticks|authorized LKP pursuit|browser HTTP pipeline dispatches|full session off|full session mock' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='routed NPC ticks|authorized LKP pursuit|browser HTTP pipeline dispatches|full session off|full session mock' tests/baseline.test.cjs`

Both selected runs pass6/6. Hidden in-app browser on a temporary loopback Mock
server verified menu Offline Mock selected, no Off choice, Start Game and HUD
Offline Mock ready, with no captured page errors. Escape targeting on canvas was
not supported by this browser action path; no native pause claim, VM lifecycle
checks still cover pause. Temporary tab/server closed; no real provider or key.

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

UX-01 full run completed 231 cases:230 passed/1 failed (229940ms), only the old
Gemini cancel/timeout fixture's20ms competing timer/assertion-attachment race.
Production deadlines unchanged; corrected that test's cancellation deadline to
normal8s and installed the rejection assertion before yielding.

PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/commander-default.test.cjs tests/resilience.test.cjs`

Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/commander-default.test.cjs tests/resilience.test.cjs`

Final changed-file verification:21 passed/0 failed,4249ms. Full run was not repeated
after this test-only fixture correction; do not report a clean231-case rerun.

## LATENCY-01 bounded diagnostic verification (2026-12-19)
Nine new synthetic tests cover preflight/key/free flag/deadline, unchanged request/parser, late fetch/body cancellation, cap/reservation/lock/old-ledger protection, cooldown/payload equality, fixed429 errors, encoding/size and secret exclusion.

PowerShell: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`

Git Bash: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`

34 passed/0 failed,18436.8021ms. Three separately authorized live calls are now exhausted:503/200/200; exact timing/partial usage in LATENCY_DIAGNOSTIC.md. Hash checks protect runtime deadlines and old six-call ledger. No full-suite rerun, geometry/application or comparative benchmark claim.

## TIMEOUT-01 game wait verification (2026-12-19)
User-selected30s replaces former8s Gemini/10s game chain. Four new offline tests in tests/commander-timeout.test.cjs cover configured Gemini15s success,30s timeout/short override, HTTP default30s abort, and actual shipped VM with20s accepted response while player movement/local pursuit/frames continue; timeout at30s rejects late output. Existing lifecycle/cancel/timeout fixtures updated, offline calibration regenerated with explicit historical10s comparison.

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Exit0,244 passed/0 failed/0 skipped,213006.289ms. All upstream responses synthetic; loopback HTTP only. No real key use/API calls, live ledger changes, paid activation or native browser performance claim. Focused commands/results and corrected synthetic-roster setup recorded in PROGRESS.

## PLAY-01 current gameplay limits
PLAY-01 commands/results:

PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/failure-policy.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/gemini-latency.test.cjs tests/gemini-live-smoke.test.cjs`

Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/failure-policy.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/gemini-latency.test.cjs tests/gemini-live-smoke.test.cjs`

64/64 pass,26794.4422ms.

PowerShell: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs`

Git Bash: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs`

8/8 pass,8461.3426ms. Synthetic upstream only; no full-suite rerun. Session floors/count/cooldown, budget transport/pause/UI and retained playable simulation verified.

## COOLDOWN-01 frontend HTTP admission
PowerShell: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs tests/decision-scheduler.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs tests/decision-scheduler.test.cjs tests/http-provider.test.cjs`

27 passed/0 failed,10808.3136ms.

PowerShell: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`

3 passed/0 failed,3990.3997ms. Synthetic upstream/loopback only; no full-suite rerun. New shipped-game test verifies pending observation retention, fresh snapshot, boundary admission, no RATE_LIMIT trace and mode/new-game cooldown continuity. Updated existing HTTP outage and timeout fixtures to advance beyond the new cooldown; initial old-time fixture failed as expected, final reruns pass.

## DIAG-01 tactical diagnostic verification
PowerShell: `node.exe --test tests/tactical-diagnostics.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/tactical-diagnostics.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

17 passed/0 failed,8883.7326ms after final runtime changes.

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Full run:251 tests,248 passed/3 failed,208844.6577ms. New diagnostics and existing export/security/calibration tests passed. Three failures were test-only assumptions exposed by different generated buildings: NPC facing was not fixed in the vision report fixture, and Canvas stub lacked quadraticCurveTo in two full-session scenarios. Set explicit facing and add the missing no-op drawing method; preserve all original assertions.

PowerShell: `node.exe --test --test-name-pattern='typed reports capture actual tasks|full session' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='typed reports capture actual tasks|full session' tests/baseline.test.cjs`

Final corrected regression:4 passed/0 failed,27447.9737ms (vision report and three full-session/lifecycle scenarios). Runtime unchanged after full run; no claim of a second clean251-test run. Earlier new tests caught metadata missing from snapshot; fixed before these final results. One exploratory full run was interrupted to add explicit lifecycle task termination; not counted as a completed run.

PowerShell: `node.exe tools/measure-commander.cjs --write`

Git Bash: `node.exe tools/measure-commander.cjs --write`

Exit0; regenerated offline calibration was byte-identical and full-suite reproduction passed. All upstream calls synthetic or loopback only.

## UNREACHABLE-01 investigation tests
PowerShell: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/order-validator.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/order-validator.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

21 passed/0 failed,1158.303ms.

PowerShell: `node.exe --test --test-name-pattern='order validator|order dispatcher' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='order validator|order dispatcher' tests/baseline.test.cjs`

6 passed/0 failed,7321.9132ms. New tests preserve sanitized room10 order/stage/source, reject extra fields/unknown stages, and reproduce legal centers plus an intentionally missing-door stage without assignment or door mutation. Existing six-command/clue/geometry/partial-dispatch checks retain their original assertions. No full-suite rerun or exact replay claim. Offline investigation tool additionally reproduced150/150 accepted hypothetical center probes.
