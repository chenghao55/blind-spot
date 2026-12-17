# BLIND SPOT AI Commander — Resume checkpoint

Last updated: 2026-12-18. Branch: feature/ai-commander. M0 IN_PROGRESS (M0.1–M0.4 complete);
M1–M9/M11–M12 NOT_STARTED; M10/M13 APPROVAL_GATED.

## Resume
Read AGENTS.md and all seven feature documents, inspect status/diff/history, then
continue the first eligible unchecked task. Preserve unfinished changes. Do not
start feature code until M0.5 closes the audit gate. No external provider or
deployment is authorized. Supervisor/scheduling configuration is out of scope.

## Audit evidence

### M0.1 — instructions, repository and tooling
- Starting HEAD: 431707d; branch already feature/ai-commander; status and diff
  empty. No preceding uncommitted supervisor work was present.
- Only repository instruction file found: root AGENTS.md. Read README.md,
  root SPEC.md and all docs/ai-commander documents. No scoped instructions found.
- Tracked runtime: index.html plus three assets/audio/*.mp3 files. No package
  manifest, build configuration, test runner, dependencies or compilation step.
  README instructs opening index.html locally in a desktop browser.
- Root SPEC.md is historical (five floors, pistol start, no minimap); README and
  actual CONFIG reflect later mechanics. Commander SPEC explicitly supersedes
  historical floor assumptions and requires preserving actual game behavior.
  Preserve root SPEC as history; do not revert gameplay to its old values.
- Available local JavaScript runtime: node.exe v24.19.0. No installation needed.
- Verification (PowerShell): `node.exe --version`; `git diff --check` — exit 0.
  Git Bash equivalents: `node.exe --version`; `git diff --check`.
- No game code changed; source inspection is the acceptance evidence for this
  audit task. Runtime baseline is M0.4, not yet verified.

### M0.2 — actual world, geometry, navigation and combat
- Runtime is one classic inline script in index.html: CONFIG at 583–603,
  game state at 608, frame/update at 1192/1031. No room loading: each floor
  retains all rooms, furniture, doors and enemies in memory. Only floorNow()
  is updated/rendered; off-player rooms on that floor already tick. Other floors freeze.
- Actual scope: 3 floors × 25 rooms, 5×5 grid. Each floor is a continuous
  1500×1500 world; rooms are 300×300 world pixels. roomAt/center (661–662)
  use row-major IDs 0–24, x right/y down. Room-local conversion must subtract/add
  column*300 and row*300; current engine positions are floor-global.
- makeFloor (704–724) builds a randomized DFS spanning tree plus extra links;
  room.links is reciprocal and every link gets one shared physical door with
  roomA/roomB. Orthogonal adjacency alone is insufficient. Doors start closed;
  opening changes collision/occlusion, not the structural link list. No locks.
- Geometry helpers (665–691): rectHit/circleHit/cast/lineClear share ray tests;
  blockers returns walls + closed doors + furniture. canStand checks circle vs
  geometry and optionally living actors. moveActor subdivides motion into at
  most radius*.6 increments, slides x/y separately and optionally clamps bounds.
  canStand alone does not enforce map bounds; callers need walls/bounds validation.
- placeFurniture/reachableRoom (737–782) protect center, door approach, stair,
  exit and spawn anchors. reachableRoom is a 15-unit grid flood with doors
  treated as open and PLAYER radius 10. It is a generation check, not a reusable
  NPC path executor; NPC radius is 11, so route clearance needs its own validation.
- buildBuilding (796–826) pairs two bidirectional stair links, sets one 1F exit,
  places furniture then spawns at most one NPC per eligible room. Top-floor spawn
  and downward arrival rooms are safe. Enemy IDs include floor and birth room;
  restart reuses these IDs, so future session/epoch correlation is necessary.
- updateEnemies (987–1019) loops ALL living NPCs on current floor. Patrol selects
  one of 12 line-clear random points within ±110 of birth-room center; arrival
  <8 units, speed 43 units/s, turn 300 degrees/s. Movement clamps to birth room
  inset by wall 12 plus actor radius. There is no route planner, cross-room NPC
  movement, door operation, task controller, report bus or backend.
- Reuse movement/collision, ray tests, doorApproach (32-unit offset), anchors,
  generation validation, local aim/fire/damage and whole-floor tick. M1 must
  isolate route planning/door traversal and remove birth-room clamp only for
  intentional routed movement; preserve normal player interactions and collisions.
- Existing combat (900–1019): knife sector + occlusion, stealth kill; pistol
  hitscan damage 25; NPC HP 50, damage 30, aim .5s, cooldown 1.5s. README's
  1-second enemy aim is stale; CONFIG/code is authoritative. damageEnemy sets
  dead state and increments kills; living damage immediately alerts and turns.
- Verification: inspected the named code paths against README/root historical
  SPEC; source checks and `git diff --check` pass. No behavior changed. These
  are audit checks, not claims of runtime navigation coverage (M0.4 follows).

### M0.3 — sensors, sound, time and lifecycle
- Normal visual acquisition uses inEnemyVision (955): <=300 units, 120-degree
  cone, lineClear through walls/furniture/closed doors. updateEnemies additionally
  allows an alerted NPC any unobstructed player position without range/FOV limits.
  It stores lastSeen each visible tick, turns at bounded speed, then on occlusion
  holds aim toward lastSeen for .4s before returning to patrol. No pursuit exists.
- damageEnemy (900) deliberately reveals attacker coordinates even outside normal
  vision. This is existing local combat behavior, NOT an authorized visual report.
  M4 must keep a separate legitimate observation record and never emit SPOTTED,
  LOST/LKP or visible weapon merely by copying this damage-derived lastSeen.
  Preserve existing combat; test what counts as actual sight separately.
- sound (617–654) is optional Web Audio playback. MP3 loading only starts after
  unlock/user gesture. No AudioContext or failed fetch/decode is tolerated.
  attack plays pistol/knife; enemy fire also plays a shot; reload has timed audio.
  Playback volume is not NPC hearing strength. Walking/sprint/dash emit no NPC
  stimuli. There is no NPC hearing, Gaussian estimate, sound event or clue registry.
- guardFootsteps/footstepCue (964–986) serve PLAYER direction hints, not NPC
  hearing: after 26 units traveled, range 360; strength (1-distance/range)^1.4,
  furniture multiplier .5; walls/closed doors block. Open door sightlines allow
  cross-room hints. Visible footsteps suppressed; eight sectors, .7s hint life.
  Keep this UI intact; any future player sound bus must be separate and emit
  only sprint/dash/gunfire, never walk/knife/reload or enemy gunfire as player clues.
- game.runTime/dt are seconds, only frame (1192) calls update while PLAYING;
  performance.now is milliseconds, dt capped at .04s. Paused/controls/blur/hidden
  stop updates, action timers, cooldowns and effects. resume resets lastTime to
  avoid elapsed pause time entering simulation. Rendering continues while paused.
  Future report timestamps can convert runTime*1000; wall timeouts need their
  own clock. Paused scheduling must not launch/apply active-play decisions.
- startGame (828) replaces building/player/stats, clears effects/footsteps and
  resets runTime. menu stops simulation via mode; finish (701) stops sounds,
  sets GAME_OVER/VICTORY, clears input and shows stats/restart. No session IDs,
  epochs, async invalidation or diagnostics exist yet.
- interact (861) toggles nearest reachable door (cannot close over living actor),
  searches furniture once, switches stairs both directions or wins at exit.
  Stair landing tests several safe points against destination geometry/actors;
  blocked landing preserves floor. Successful transitions retain existing floor
  objects/NPC state, cancel player actions/dash, clear effects/hints, reset camera.
  Commander will need a new tactical epoch on EVERY transition, including return.
- settlement screen is generated by finish; stats contain survival time, kills,
  rooms/HP on victory or lowest floor on death. No expandable logs/export yet.
- Verification: inspected every sound.play call, sprint/dash update, sensor,
  input/pause and transition path; `git diff --check` passes. Runtime assertions
  and explicit UI limitations will be recorded in M0.4.

### M0.4 — repeatable offline baseline
- Added tests/baseline.test.cjs using built-in node:test/assert/vm, no dependencies,
  installs, server or background processes. It loads the actual inline script
  unchanged, uses seeded RNG 20261218, stubs DOM/Canvas/RAF and omits AudioContext.
  A fetch tripwire rejects network use; all execution is local. No feature code
  or runtime file changes before the M0.5 gate.
- Command (PowerShell): `node.exe --test tests/baseline.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs`.
  Final exit 0: 6 tests passed, 0 failed, duration 18.03s. The generation test
  validated 10 buildings / 750 rooms, including existing connectivity, anchor,
  stair-pair, exit and safe spawn checks. No production build exists to run.
- Other checks cover menu/start, default knife loadout, active simulation,
  pause freeze/resume, death/victory text and fresh restart; real door geometry
  movement/sight; normal sensor cone/range/occlusion and existing alert exception;
  bidirectional stair interaction with preserved state; exit interaction;
  reload/heal duration/resource changes and sprint/dash cancellation.
- Initial harness run: 4 passed / 2 failed (exit 1). The optional 100-building
  stress batch exceeded VM's 60s execution limit, and the Canvas stub lacked
  createRadialGradient. Added that stub and bounded routine baseline to 10
  seeded buildings; rerun above passed. No gameplay fix was needed, and no
  claim is made that the 100-building batch passed.
- Limits: no real browser input dispatch, pixel output, audio playback or complete
  walked playthrough verified. Stair/exit fixtures relocate player deliberately;
  they test actual interactions, not cross-room NPC navigation. Browser regression
  checklist remains in TEST_PLAN for later integration; baseline is simulation
  evidence only. M0.5 still must settle implementation defaults and close audit.
- Reviewed full tracking diff and new test file; `git diff --check` exit 0.

## Activity log
| Date | Task | Evidence / result | Next |
|---|---|---|---|
| 2026-12-18 | M0.1 | Audit evidence collected; local commit blocked by Git write permission | Restore authorized Git access |
| 2026-12-18 | M0.1 resumed | Clean HEAD daff899; host commit 0f38038 contains prior audit, daff899 delegates Git writes to Supervisor. Re-read instructions/docs; node v24.19.0 and diff check pass (exit 0). | M0.2 architecture audit |
| 2026-12-18 | M0.2 | Traced world/graph/geometry, whole-floor ticks, birth-room clamp and shared combat; source audit and diff check pass. | M0.3 sensors/lifecycle |
| 2026-12-18 | M0.3 | Audited vision vs damage alert, player-only footstep hints, optional audio, pause/clock, stairs and settlement; diff check passes. | M0.4 offline baseline |
| 2026-12-18 | M0.4 | Offline baseline 6/6 pass, 10 seeded buildings/750 rooms; runtime unchanged; regression checklist recorded. | M0.5 audit gate |

## Latest checkpoint
- Completed M0.1–M0.4 (four tasks) under current Supervisor checkpoint policy. Starting/prior HEAD daff899;
  status/diff initially empty. Prior audit ownership is established by host history.
- TASKS.md and PROGRESS.md updated; TEST_PLAN baseline checklist and tests added;
  no runtime changes. All changes left unstaged. No Git metadata writes attempted.
- Validation (PowerShell): `node.exe --version`; `git diff --check` — exit 0.
  Git Bash: `node.exe --version`; `git diff --check` — same commands.
- Baseline command/results and harness limitations are recorded in M0.4 above.
- No active audit blocker. Real provider/model/budget and cloud remain approval gated.
- Next exact action: M0.5, document implementation defaults/integration decisions
  (including closed-door NPC traversal and strict visual-report eligibility), adapt
  task dependencies as needed, and close the audit gate before M1 feature code.
- No secrets inspected, external provider requests, paid APIs or deployment used.

## Historical stop evidence (superseded by Supervisor policy and host commits)
PowerShell: `git add docs/ai-commander/TASKS.md docs/ai-commander/PROGRESS.md` and
`git commit -m 'docs(commander): audit repository instructions and tooling (M0.1)'`.
Git Bash: `git add docs/ai-commander/TASKS.md docs/ai-commander/PROGRESS.md` and
`git commit -m 'docs(commander): audit repository instructions and tooling (M0.1)'`.
Both failed with exit 128: Unable to create .git/index.lock: Permission denied.
The command batch exited 1. No permission bypass or global setting changes attempted.
Uncommitted TASKS/PROGRESS audit checkpoint intentionally preserved. No runtime files changed.
