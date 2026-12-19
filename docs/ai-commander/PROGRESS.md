# BLIND SPOT AI Commander — Resume checkpoint

Last updated: 2026-12-19. Branch: feature/ai-commander. M0/M1 COMPLETE;
M2/M3/M4/M5/M6 COMPLETE;
M7/M8/M9 COMPLETE; M11 COMPLETE; M12 IN_PROGRESS (M12.1/M12.2/M12.3 COMPLETE; M12.4 APPROVAL_GATED);
M10.1/M10.2 COMPLETE; M10.3 COMPLETE_BOUNDED_TEST (2 successes/6 attempts, no remaining allowance); M13 APPROVAL_GATED.

## Manual checkpoint - D3-DOCS-SYNC (2026-12-19, prior HEAD 884bdec)
- Synced `README.md` with actual current gameplay and UI: `繃帶`, grenades (`G`, `2.2s` fuse, `260` radius, `140` dmg, self-damage, furniture/wall/door occlusion), knife cooldown (`0.35s`), enemy speeds (`43`/`95`) and aim time (`0.5s`), updated loot table (`35/20/10/10/25`), customizable 11-key settings, optional map seed (`0`–`4294967295`, initial map only), floor-wide gunfire hearing with attenuation + player spatial audio, and explicit AI Commander UI status labels.
- Noted audio license audit reminder for newly added `grenade.mp3`, `hit.mp3`, and `bandage.mp3` before public distribution.
- Validation: documentation-only diff/content review; PowerShell: `git diff --check`. Git Bash: `git diff --check`. Exit 0. No API calls, no `.env.local` use, no push/deploy.
- Next: user playtests fixed seeds (`1819049803`, `20261218`, `20261219`) for D2/D3 feedback; then D4 full offline test suite + clean demo package audit.

## Manual checkpoint - D2-BASELINE (2026-12-19, prior HEAD c80945e)
- Prepared offline D2 fixed-seed baseline (`tools/demo-d2-baseline.cjs`, generator `mulberry32-v1`, build `blind-spot-tactical-1`). No API calls, no `.env.local` use, no push/deploy.
- All 3 seeds pass `validateBuilding` with `validationErrors: []`:
  - `1819049803`: 3F spawn room `16`, `31` enemies (`3F:10 / 2F:10 / 1F:11`), `54` searchable (`20/23/11`, tight 1F loot).
  - `20261218`: 3F spawn room `14`, `30` enemies (`11/8/11`), `58` searchable (`22/19/17`).
  - `20261219`: 3F spawn room `12`, `25` enemies (`7/11/7`), `73` searchable (`21/29/23`, loot-rich).
- Limitation: fixed seed reproduces initial map geometry only (not full replay of player inputs, random combat, or AI replies). Human playtest comparisons and any real Gemini benchmark still require separate user run/authorization (M12.4 remains gated).
- Command:
  - PowerShell: `node.exe tools/demo-d2-baseline.cjs`
  - Git Bash: `node.exe tools/demo-d2-baseline.cjs`
  - Result: exit 0; all 3 seeds valid.
- Next: D3 usability/doc sync (update outdated `README.md` copy for bandage/grenade/keybindings/map-seed/hearing/UI status) while user playtests fixed seeds.

## Manual checkpoint - D1-STATUS-AND-TARGETS (2026-12-19, prior HEAD 4d466e2)
- Offline audit of remaining rejections in `C:/Users/ASAUS/Downloads/blind-spot-20261219T103723351Z-commander-9.json`: totals were `UNREACHABLE_TARGET: 7` (6 `SEARCH_PLAN` `PATROL` already fixed by `PATROL-01`; 1 `LOCAL_TARGET` on `floor-12` request `117` enemy `3-e2`, raw order stripped), `UNKNOWN_CLUE: 5` (fixed by `D1-UNKNOWN-CLUE`), `INVALID_TARGET: 2` (`floor-14` request `129` enemies `1-e11` and `1-e23`, `geometry: null`, raw orders stripped). Those 3 stripped rejections remain `BLOCKED_EVIDENCE_MISSING`; no speculative validator/movement change made.
- UI status distinction (`server/commander-server.cjs`, `commander/http-provider.js`, `index.html`): server includes optional non-sensitive `provider: 'mock' | 'gemini'` on `/api/commander/decide` responses (no keys/env); `http-provider.js` validates and forwards it via `onProvider`; `refreshCommanderStatus()` now clearly distinguishes `關閉（離線本地行為）`, `開啟 · 待連線`, `後端 Mock`, `後端 Gemini`, `已連線（未標示模式）`, `等待決策`, `冷卻 Xs`, `本局預算已用完`, `已暫停（CODE）`, and `失敗待重試（CODE）`.
- Tests (offline synthetic, no `.env.local`/real API):
  - PowerShell: `node.exe --test tests/commander-status-ui.test.cjs tests/commander-default.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs`
  - Git Bash: `node.exe --test tests/commander-status-ui.test.cjs tests/commander-default.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs`
  - Result: 17 passed / 0 failed, `15734.3049ms`.
- Next: D1 offline code/UI items complete. User may reload browser (and restart local server if testing HTTP) for manual acceptance; D2 fixed-seed playtests and live Gemini comparisons require separate user run/authorization.

## Manual checkpoint - D1-UNKNOWN-CLUE (2026-12-19, prior HEAD 1a9db4d)
- Offline investigation of 5 `UNKNOWN_CLUE` rejections in `C:/Users/ASAUS/Downloads/blind-spot-20261219T103723351Z-commander-9.json` (`diagnostic-510`, `floor-12`, request `119`, enemies `3-e13`, `3-e14`, `3-e2`, `3-e3`, `3-e5`). No API calls, no `.env.local` use, no push/deploy.
- Root cause: at `REQUEST_STARTED` (`32616.2ms`), all 20 clues sent in request `119` had `detectedAt` `18910–19193ms` (ages `13.42–13.71s < 15s`, `expired: false`). Response arrived at `34532.9ms` (`durationMs: 1957`), when all 20 clues were aged `15.34–15.62s >= 15s`. Because `index.html:1105` pre-filtered `&& !c.expired` in the shared `getClue` lookup, `order-validator.js` received `null` and reported `UNKNOWN_CLUE` instead of reaching line 71 (`EXPIRED_CLUE`).
- Limitation: `diagnostic-510` stripped raw rejected `clueId` fields (`invalid: true`), so per-order `clueId` attribution cannot be retroactively proven from the historical JSON alone.
- Fix (`index.html`): keep strict unexpired `getClue` for `enableEnemyTasks` (zero relaxation of TTL or information boundaries) and pass `getClueRecord` (unfiltered by `expired`) only to `createFloorDecisionRequests` so `order-validator.js` classifies expired clues accurately as `EXPIRED_CLUE` while still rejecting them and leaving truly missing clues as `UNKNOWN_CLUE`.
- Tests (offline synthetic pipeline, no `.env.local`/network):
  - PowerShell: `node.exe --test tests/order-validator.test.cjs tests/commander-default.test.cjs tests/commander-timeout.test.cjs`
  - Git Bash: `node.exe --test tests/order-validator.test.cjs tests/commander-default.test.cjs tests/commander-timeout.test.cjs`
  - Result: 14 passed / 0 failed (prior run before new test fix).
  - PowerShell: `node.exe --test tests/unknown-clue.test.cjs`
  - Git Bash: `node.exe --test tests/unknown-clue.test.cjs`
  - Result: 1 passed / 0 failed, `1541.3445ms`.
- Next unblocked D1 task: inspect `INVALID_TARGET` / `LOCAL_TARGET` offline and clarify UI distinction between backend Mock/Gemini, connection, waiting, cooldown, budget exhaustion, and failure.

## Manual checkpoint - DEMO-HANDOFF (2026-12-19, prior HEAD a767758)
- User requests Demo roadmap and transfer of coding work to Antigravity to reserve this chat for video work. Documentation only; no game/config/API changes.
- DEMO_HANDOFF.md centralizes current evidence, D1 bug/diagnostics → D2 fixed-seed playtests → D3 usability → D4 verified package; separates offline gameplay/scripted showcase from live Gemini, and marks human/live/deployment gates.
- Includes initial UNKNOWN_CLUE task, required files/external log path, environment-key caution and pasteable handoff prompt. No agent/tool installation or handover execution performed.
- Validation: content/diff review; PowerShell: `git diff --check`. Git Bash: `git diff --check`. Exit0; no runtime tests warranted for planning docs.
- Next: open original repo in receiving tool, paste handoff prompt, start D1 offline. This plan is not live API/publish/deploy approval.

## Manual checkpoint - PATROL-01 (2026-12-19, prior HEAD 6b296ba)
- Reproduced all6 original source positions/orders on seed1819049803. Cause: validator AND executor required complete five-point SEARCH for PATROL; original furniture permits4 candidates, removing furniture restores5.
- PATROL now skips unreachable candidates (nonempty required); SEARCH unchanged. Both planner consumers updated, PATROL_PLAN diagnostic added. Exact fixtures and cause/commands/results centralized in PATROL_VALIDATION.md.
- Scoped tests:2 exact-case/zero-point tests +1 telemetry test +21 boundary/export +9 game regression passed. No full-suite claim or API calls. Old single-corner-failure fixture updated to fully blocked room; other assertions retained.
- Began with user's dirty index/keybinding/grenade changes at cec0ab4. Preserved them; concurrent external commit6b296ba already captured the index patrol patch. Follow-up commit contains only remaining diagnostic/tests/docs; do not rewrite prior history.
- Next: reload and validate in a fresh game/export; no new live API testing performed or granted.

## Manual checkpoint - SEED-UI-01 (2026-12-19, prior HEAD 02297d3)
- Implemented optional map seed input + blank-for-random using existing `buildBuilding(seed)`, `game.mapSeed`, and JSON `metadata.mapSeed` (no parallel seed system, no backend/AI/prompt/generation-rule changes).
- Main menu adds `#map-seed-input` (`0`–`4294967295` decimal integer only; `0` valid; blank/whitespace = random) with `#map-seed-error` blocking start on invalid input, plus concise replay-scope note. `keydown` ignores events targeting `#map-seed-input`.
- Pause panel displays actual `game.mapSeed` with `#pause-seed-status` copy button (clipboard with manual-select fallback) and concise scope note. Restart reuses current optional seed setting (same seed if filled, random if blank) and `restart-confirm` reflects it.
- Limitations: initial-map reconstruction only (not full replay of player inputs, random combat, or AI replies). Seed setting is never sent to Gemini.
- Tests:
  - PowerShell: `node.exe --test tests/map-seed-input.test.cjs tests/tactical-diagnostics.test.cjs tests/session-export.test.cjs tests/commander-default.test.cjs`
  - Git Bash: `node.exe --test tests/map-seed-input.test.cjs tests/tactical-diagnostics.test.cjs tests/session-export.test.cjs tests/commander-default.test.cjs`
  - Result: 15 passed / 0 failed, 10053.5549ms. Covers blank/whitespace random, fixed seed determinism & restart reuse, seed `0` & `4294967295`, invalid inputs blocking start, pause seed display/copy fallback, JSON `metadata.mapSeed` export, and Commander context isolation.
- Next: reload browser to use map seed input; no push, deployment, or real API calls.

## Manual checkpoint - WORKFLOW-01 (2026-12-19, prior HEAD 052b6c2)
- User authorized AGENTS.md Token-efficient workflow, progress update and local commit; clean original feature/ai-commander, manual session.
- Read instructions/latest checkpoint once; targeted specs on demand, reuse unchanged context, expand for dependencies/uncertainty. Centralize task details with short TASKS links; restrict other doc edits to actual contract changes.
- Bounded searches/tool output and temporary logs; risk-based required verification, expand on failures, no redundant successful reruns. Concise updates and dual-shell runnable commands. Safety/approval/evidence/Supervisor Git ownership retained.
- Validation: reviewed instruction diff for consistency; documentation-only, no game test run needed. PowerShell: `git diff --check`. Git Bash: `git diff --check`. Exit0; staged check also required before commit.
- No runtime/config/API/key/live-ledger changes. Next: apply this workflow to subsequent authorized work; exact historical UNREACHABLE attribution still lacks original targets.

## Manual checkpoint - UNREACHABLE-01 (2026-12-19, prior HEAD a6137cd)
- User authorized original-project investigation of three UNREACHABLE_TARGET outcomes, necessary fixes, offline tests/progress/local commit. Clean feature/ai-commander outside Supervisor; current seven docs/instructions reviewed and M0 audit reused.
- All three concern2-e10 on game floor2, requests6/7/8, indexes2/0/0. Exact historical causes blocked by unrecoverable evidence loss: rejected commands/targets were stripped; response-time position is only sampled. Do not infer raw orders from TacticalIntent prose.
- tools/investigate-unreachable.cjs reconstructs recorded seed and samples without network/credentials. Six source positions are legal;150 hypothetical MOVE-to-center probes all accepted with original furniture. Findings/limitations/source hash in UNREACHABLE_INVESTIGATION.md and measurements/unreachable-01.json. This does not determine whether the original target was AI-selected badly, furniture-blocked or navigator-limited.
- Fixed diagnostic loss, not movement: fixed-stage validation/source position retained, narrowly normalized known-enemy staged geometry-rejected orders preserved as invalid:true. Nine stages; arbitrary malformed/unknown/raw fields stay redacted. Existing accept/reject codes/conditions and context/feedback unchanged.
- PowerShell: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/order-validator.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/unreachable-diagnostics.test.cjs tests/order-validator.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

21 passed/0 failed,1158.303ms.

PowerShell: `node.exe --test --test-name-pattern='order validator|order dispatcher' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='order validator|order dispatcher' tests/baseline.test.cjs`

6 passed/0 failed,7321.9132ms. New tests preserve sanitized room10 order/stage/source, reject extra fields/unknown stages, and reproduce legal centers plus an intentionally missing-door stage without assignment or door mutation. Existing six-command/clue/geometry/partial-dispatch checks retain their original assertions. No full-suite rerun or exact replay claim. Offline investigation tool additionally reproduced150/150 accepted hypothetical center probes.
- Reviewed diff/measurement and updated TASKS/PROGRESS for local commit. No real API/key use, env/provider settings, old live ledgers, paid activation, push or deployment changed.
- Next: fresh diagnostic export is needed for exact per-order attribution; no automated live test allowance granted. Exact historical attribution remains BLOCKED_EVIDENCE_MISSING. Independent investigation and evidence-preservation patch complete; no navigation changes justified.

## Manual checkpoint - DIAG-01 (2026-12-19, prior HEAD 112e168)
- User authorized original-project first-stage tactical records: map seed/version, enemy positions, command progress and terminal causes, existing JSON export, offline testing/progress/local commit. Started clean on feature/ai-commander outside Supervisor; reused M0 audit/current contracts.
- Added isolated mulberry32-v1 building seed and manually versioned buildVersion blind-spot-tactical-1. Same seed reproduces the initial building independent of ambient random draws; finally restores RNG. Gameplay RNG remains ordinary random outside building generation. This is not full battle replay; no player input stream/provider replay.
- Additive schemaVersion1 metadata survives floor transitions, bounded record eviction and closure. TACTICAL_STATE captures own-enemy room-local position, normalized task identity/status, whitelisted execution phase/navigation/reason/elapsed and SEARCH counts once per simulation second plus state changes. TASK_ENDED records active-task lifecycle cancellations; replacements, death and executor terminal progress retain causes by taskId. Not model context/hidden player telemetry.
- Existing5000-record/8MiB budget and explicit dropped count apply; historical logs cannot acquire missing data. New metadata is included in byte accounting. TACTICAL_DIAGNOSTICS.md details format, coordinate units, sampling and limitations.
- PowerShell: `node.exe --test tests/tactical-diagnostics.test.cjs tests/session-log.test.cjs tests/session-export.test.cjs`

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
- Reviewed runtime/test/doc diff and checkpointed TASKS/PROGRESS for local commit. No real credentials/API, provider/env settings, old live ledgers, paid activation, push or deployment changed. Next: refresh browser/start a fresh game, export JSON after play and inspect tactical results; M12.4/M13 remain separately gated.

## Manual checkpoint - COOLDOWN-01 (2026-12-19, prior HEAD 968aace)
User authorized original-project frontend cooldown synchronization, offline tests/progress/local commit. Started clean on feature/ai-commander outside Supervisor; reused audit and current contracts.

COOLDOWN-01 (2026-12-19): HTTP game admission now shares commanderHttpReadyAt across floors, sessions and mode changes in the loaded page. Reserve10s at request start; extend to10s after response/cancel/failure, or longer Retry-After. This conservative completion-based wait avoids outbound-start/transport boundary skew, rather than promising exact10s start spacing. Scheduler canStart blocks admission without a request/error record or priority acknowledgement. Frames continue pumping memory/events; meaningful pending work is reconsidered when eligible, and the next request builds a fresh context. Local Mock timing unchanged. Genuine upstream limits/backoff/suspension remain enforced. Reloading page resets this frontend hint; other clients/reloads may still encounter authoritative server limits. No backend, API key/env,30s deadline,30-attempt budget or historic ledger changes; no actual API requests.

PowerShell: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs tests/decision-scheduler.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs tests/decision-scheduler.test.cjs tests/http-provider.test.cjs`

27 passed/0 failed,10808.3136ms.

PowerShell: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`

Git Bash: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`

3 passed/0 failed,3990.3997ms. Synthetic upstream/loopback only; no full-suite rerun. New shipped-game test verifies pending observation retention, fresh snapshot, boundary admission, no RATE_LIMIT trace and mode/new-game cooldown continuity. Updated existing HTTP outage and timeout fixtures to advance beyond the new cooldown; initial old-time fixture failed as expected, final reruns pass.

Diff reviewed; checkpoint prepared for local commit. No push/deployment or actual API calls. Next: refresh game to load script changes; assess user's next exported session without assuming real-provider results. M12.4 comparative and M13 remain separately gated.
## Manual checkpoint - PLAY-01 (2026-12-19, prior HEAD 7b6ba9d)
PLAY-01 (2026-12-19): User authorized 10s Gemini outbound start spacing and30 attempts per game session, replacing60s/process3-or6 cap for normal gameplay. Counts are keyed by validated context.sessionId, shared across floors; attempts are reserved before fetch and include timeout/cancel/failure. One provider-wide in-flight request/spacing remains; server429 Retry-After/auth/config latches remain conservative. Budget exhaustion is BUDGET_EXHAUSTED, transported unchanged, immediately suspends scheduling and shows 本局 Gemini 呼叫預算已用完; active tasks/simulation continue. Existing30s deadlines unchanged. Default env/example remains Mock/live-disabled; existing ignored local max-request setting changed to30 without changing its user-selected provider/live flags. No real API or billing changes.

Quota counters are in-memory per server process, with at most128 retained session IDs and no eviction; new IDs beyond capacity fail closed as budget-exhausted. Restarting server resets counters; browser reload can reuse session IDs, so this is trusted local game-session accounting, not a durable/account-wide quota. New Game in the same page creates a new session/budget; floor changes and transport reselection do not. Historical bounded diagnostic tools/ledgers retain their separate exhausted limits; no new diagnostic authorization. Backend now retains quota counters only, not tactical memory.

- Tests (synthetic upstream only):
  PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/failure-policy.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/gemini-latency.test.cjs tests/gemini-live-smoke.test.cjs`
  Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/failure-policy.test.cjs tests/commander-timeout.test.cjs tests/http-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/gemini-latency.test.cjs tests/gemini-live-smoke.test.cjs`
  Exit0,64 passed/0 failed,26794.4422ms. First run63/64: new test tried mutating frozen context; corrected fixture to structuredClone, no runtime workaround.
  PowerShell: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs`
  Git Bash: `node.exe --test tests/commander-timeout.test.cjs tests/commander-default.test.cjs`
  Exit0,8 passed/0 failed,8461.3426ms, after final new UI test. No full-suite rerun claim.
- Three added tests cover30 attempts across floors/new session,9999/10000ms boundary, immediate budget pause, Chinese game notice and simulation continuity; HTTP budget mapping also covered.
- Diff reviewed; docs/tasks/progress updated for local commit. No real key use, upstream requests, paid activation, push or deployment. Reload game and restart the existing server manually to load new settings; server is not started here.
- Next: user's bounded gameplay; new automated real diagnostics require separate allowance. M12.4 comparative benchmark/M13 remain unperformed.

## Manual checkpoint - TIMEOUT-01 (2026-12-19, prior HEAD fa6f110)
- User explicitly requested original-project30s game Gemini wait, continuing simulation, no actual API, tests/progress/local commit. Clean feature/ai-commander, outside Supervisor; reused M0 audit/current contracts. No worktree, unrelated changes or new live allowance.
- Gemini default/maximum30000ms; configured min(server budget,30000). Server default/config/.env.example, browser HTTP, request identity gate and scheduler now30000ms so former8s/10s layers cannot cancel earlier. Explicit shorter server budgets remain respected. Input/read/header protections, request frequency, backoff, caps, default Offline Mock/live-disabled unchanged.
- Four new offline tests: configured fake Gemini success at15s; default30s boundary plus shorter12s override; browser HTTP30s abort; shipped HTTP game response at20s while frames/player movement/local pursuit continue,30s timeout/late GUARD isolation. Synthetic roster initially replaced before closing the existing floor, causing fixture-only changed-roster failure (3/4); close prior floor before substitution corrected it,4/4 pass. No production workaround.
- Updated existing timeout fixtures and allowed-provider-budget assertion. Regenerated offline calibration for current30s default with explicit former10s comparison; synthetic12s response no longer times out. Historical real ledgers unchanged; no real credential use/request/billing activation.
- Focused PowerShell: `node.exe --test tests/decision-requests.test.cjs tests/decision-scheduler.test.cjs tests/server-provider.test.cjs tests/http-provider.test.cjs tests/gemini-provider.test.cjs tests/gemini-latency.test.cjs`.
  Git Bash: `node.exe --test tests/decision-requests.test.cjs tests/decision-scheduler.test.cjs tests/server-provider.test.cjs tests/http-provider.test.cjs tests/gemini-provider.test.cjs tests/gemini-latency.test.cjs`.
  Exit0,54 passed/0 failed,872.1289ms.
- New-test PowerShell: `node.exe --test tests/commander-timeout.test.cjs`.
  Git Bash: `node.exe --test tests/commander-timeout.test.cjs`.
  Exit0,4 passed/0 failed,1575.2372ms after fixture correction.
- Calibration PowerShell: `node.exe tools/measure-commander.cjs --write`.
  Git Bash: `node.exe tools/measure-commander.cjs --write`.
  Exit0; data reproduced by full-suite calibration test.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit0,244 passed/0 failed/0 skipped,213006.289ms. Includes default pursuit/doors, full sessions, HTTP outage/recovery, cancellation, stale response and resilience. Only a historical-budget test title was clarified during run; no runtime/assertion changes after the full run started.
- SPEC/INTERFACES/ARCHITECTURE/DECISIONS/BALANCE/server README updated; diff reviewed and progress checkpointed for local commit. Refresh browser/new game and restart local server to load defaults; explicit old timeout environment overrides must be changed/removed. No native browser or new real-model performance claim.
- Next: use current Offline Mock build. Further live validation/M12.4 needs new explicit allowance (M10.3 and LATENCY-01 remain exhausted); M13 remains approval-gated. No push/deployment/automation.

## Manual checkpoint - LATENCY-01 (2026-12-19, prior HEAD 9c41e4d)
- User explicitly authorized original-project latency diagnosis: independent 30s tool deadline, at most three Free Tier requests, unchanged game timeouts, tests/progress/local commit. Outside Supervisor on feature/ai-commander; no new worktree.
- Verified key association / Free tier in authenticated AI Studio and local ignored env; no billing activation. Reused fixed authorized context and exact production request/parser without applying orders to game.
- Three manual calls consumed the entire new allowance: HTTP503 3859.050ms; HTTP200 10125.453ms; HTTP200 1951.088ms. No429/30s timeout. Two successes each returned seven shape-valid known-enemy orders; no live geometry/application claim.
- Successful body-EOF to parser completion 3.936/1.455ms; variation primarily before headers, inseparable connection/queue/generation. Three cold processes are not a comparative/reliability benchmark. Failed usage/billing and outputTokens unknown.
- Added separate bounded diagnostic tool and nine synthetic tests: lock/reservation/cap/cooldown/payload equality, deadlines/noncooperative late isolation, response bounds/encoding, parser and secret exclusion. No auto-retry.
- PowerShell: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`.
  Git Bash: `node.exe --test tests/gemini-latency.test.cjs tests/gemini-provider.test.cjs tests/gemini-live-smoke.test.cjs tests/commander-default.test.cjs`.
  Exit0, 34 passed/0 failed,18436.8021ms; synthetic network only. No full-suite rerun claimed.
- SHA256 confirms seven protected runtime/old-ledger files unchanged. Provider8s and outer/browser/scheduler10s remain; Mock/live-disabled env retained. Secret scan and diff review before local commit; no push/deployment.
- LATENCY_DIAGNOSTIC.md and measurements/latency-01.json record exact timing, partial usage and limits. LATENCY-01 3/3 and M10.3 6/6 both exhausted; M12.4 still NOT_RUN, M13 approval-gated. Next action needs a new explicit request allowance or an independent offline request; no further live calls authorized.

## Resume
UX-01 complete: shipped startup defaults to local automatic Mock and visible Off
choice is removed. Refresh/restart a game to load new startup. Native menu/HUD and
new default pursuit/approach-only door tests pass. Developer/backend off remains
for failure/regression only. No real model activation or ledger reset.

M10.3 was explicitly authorized for six Free Tier attempts and is now complete as
a bounded assessment: 2 successes/4 failures, 14 orders applied, allowance exhausted.
LATENCY-01 separately authorized three diagnostic calls, now also exhausted; see LATENCY_DIAGNOSTIC.md. See LIVE_TEST_M10_3.md and measurements/m10-3.json. Do not send another request,
reset/delete the ledger or assume M12.4 has a new allowance. Paid activation remains
prohibited. .env.local contains the user-provided key but stays ignored and all
persisted live flags remain false/Mock. M12.4 comparative work and M13 need their
own authorization; no unblocked task remains in this request. No push/deployment.

## Manual checkpoint - UX-01 default offline Mock (2026-12-19, prior HEAD 463be22)
- User explicitly requested default Offline Mock and removal of the visible Off
  option, and asked whether enemies open doors. This authorizes superseding the
  old opt-in UI behavior. Started clean on original feature/ai-commander, outside
  Supervisor. Read current rules/contracts; no new worktree or unrelated edits.
- Initialize configured local Mock with automatic scheduling before the menu;
  startGame installs existing task/vision/hearing reactions for actual NPCs.
  Remove Off DOM button and associated player selection/bindings; choices remain
  Offline Mock/server Commander. Developer configure defaults to mock; explicit
  internal/backend off remains for failure and historical regression paths.
  No server/credential/network required for the default. Neutral Mock does not
  provide invented tactics; existing local combat/pursuit/search/sound do the work.
- Verified existing routeEnemy opens only within32-unit approach and crosses real
  doors legally. Three new unmodified-production-startup tests cover default/no
  fetch/no Off/disabled HTTP on file origin, fresh restart/sensor wiring, frozen
  legitimate LKP pursuit and closed-door cross-room pursuit. No movement, sensor,
  collision, combat or timeout numerical changes made.
- Historical baseline/calibration/resilience fixtures explicitly use bootLegacy
  to retain their old pre-Commander/roster-before-wiring setup. Normal boot still
  executes shipped code unmodified and is used by production-default tests and
  the manual smoke tool. No runtime test flags/hooks. Replaced former Off-button
  test clicks with explicit developer off calls, preserving negative-mode checks.
- First edit script had a string syntax error and made no writes; corrected.
  New DOM assertion initially called unsupported stub getAttribute, corrected to
  existing stub storage. Resilience's synthetic roster fixture needed explicit
  legacy setup after default-enabled wiring; its original assertions then pass.
- PowerShell: `node.exe --test tests/commander-default.test.cjs tests/resilience.test.cjs`.
  Git Bash: `node.exe --test tests/commander-default.test.cjs tests/resilience.test.cjs`.
  Exit0, 6 passed/0 failed, 6836ms.
- PowerShell: `node.exe --test --test-name-pattern='routed NPC ticks|authorized LKP pursuit|browser HTTP pipeline dispatches|full session off|full session mock' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='routed NPC ticks|authorized LKP pursuit|browser HTTP pipeline dispatches|full session off|full session mock' tests/baseline.test.cjs`.
  Exit0, 6 passed/0 failed, 33627ms. Full-session cases cover floors/escape/restart/
  death/menu and stale replies; approach-only door opening and real HTTP pass.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Completed: 231 cases, 230 passed/1 failed/0 skipped, 229940ms. Only failure was
  the existing Gemini cancellation/timeout fixture: its20ms timer could reject
  before cancellation/assertion attachment under parallel load. Production logic
  unchanged. Fix test: attach rejection assertion before yielding, use normal8s
  deadline for cancellation case and20ms only for explicit timeout case.
- Corrected-file PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/commander-default.test.cjs tests/resilience.test.cjs`.
  Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/commander-default.test.cjs tests/resilience.test.cjs`.
  Exit0, 21 passed/0 failed, 4249ms after final runtime/test changes. All new
  startup/door checks also passed the full run. No claim of a second clean full
  run after this test-only race correction; unrelated passing cases not repeated.
- Actual hidden in-app browser against a temporary loopback Mock-only server:
  menu showed Offline Mock checked/no Off, Start Game showed3F/HP100 and Offline
  Mock ready; no captured page errors. Canvas Escape action unsupported, so no
  native pause claim; VM pause/lifecycle coverage remains. Tab closed and exact
  owned temporary server stopped after identifying its command/PID; user server
  was not stopped. No game browser state or real API was modified.
- Updated SPEC/DECISIONS/TASKS/TEST_PLAN/server instructions. Diff reviewed and
  checkpoint prepared for local commit. No real credential reads/calls, paid
  activation, cap reset, deployment/push or automation; M10.3 allowance stays0.
  Next: user refreshes page/new game; M12.4 or further live tests need new explicit
  authorization. No unblocked task remains in this requested UI change.

## Manual checkpoint - M10.3 bounded real test (2026-12-19, prior HEAD 8c8b67d)
- User explicitly authorized original-project M10.3, existing Gemini credentials,
  Free Tier verification and at most six real requests, with tests/progress/local
  commit and no paid activation. Started clean on feature/ai-commander, outside
  Supervisor. Read current instructions/contracts/evidence; M0 audit reused.
- Project initially had no .env.local/.env/process key. Created absent-only ignored
  local template with empty key and Mock/live-disabled defaults. User populated it.
  Initial key metadata did not match the stale two-key page; fresh user tab showed
  newly created blind spot key in the same Free Tier project, suffix then matched.
  Never displayed key values, saved them in tracked files, created keys, changed
  billing or expanded permissions. User retains control of the local secret.
- Authenticated AI Studio UI confirmed Free tier and model limits 15 RPM/250K
  input TPM/500 RPD. Its 28-day values are peaks, not remaining allowance, and can
  lag 15 minutes. No upgrade/paid setup clicked. Logs were disabled/paid-gated;
  only read that state, did not enable them. Account email/project IDs omitted.
- Added one-case manual CLI using shipped seeded game VM/real local HTTP server,
  configured Gemini adapter, browser transport and actual live geometry/task
  validation. Controlled authorized report fixtures, no hidden player source in
  context. Persist reservation BEFORE outbound, lock/cooldown/case/cumulative
  six-attempt guard across invocations; interrupted/failed calls consume allowance.
  Reviewed-fix permits explicit manual follow-up without deleting failures or
  overriding cap. No automatic retry, game autorun or paid/provider fallback.
- Six outbound attempts: (1) CONFIG .848s, (2) HTTP200 malformed 3.021s,
  (3) timeout 8.341s, (4) fresh-floor success 8.346s/7 applied/0 rejected,
  (5) visual-acquisition success 3.414s/7 applied/0 rejected,
  (6) global-loss timeout 8.337s. All six simulation-time checks advanced.
  Times include context/validation; outbound 8s and browser/server outer 10s not
  widened. Two timeouts remain a real limitation, not a stable gameplay claim.
- Investigated each failure before manual continuation. Initial raw error/status
  and rejected response2 shape/usage were not retained, so exact causes unknown.
  Removed generation grammar maxItems expansion (parser still enforces128),
  accepted/discarded documented opaque signatures/false thought flag but still
  rejected thought text/tool parts, and made MINIMAL/includeThoughts:false
  explicit. MINIMAL already is the model default, not a claim of no reasoning.
  Successful response4 confirmed signature metadata. No unobserved data backfilled.
- Actual available usage from two successes only: retained input4023/total4907;
  output fields incomplete and four failures unknown, so not a batch total.
  Cost remains null/unqueried; verified Free Tier/no paid activation is the claim.
  Ledger retains authorized contexts/hashes/intent/per-order outcomes; historical
  full order bodies missing. Future appliedOrders retention added and tested,
  without a seventh call. M12.4 comparison and other live contexts remain unrun.
- Real command, PowerShell: `node.exe --env-file=.env.local tools/gemini-live-smoke.cjs --case=0 --free-tier-verified`.
  Git Bash: `node.exe --env-file=.env.local tools/gemini-live-smoke.cjs --case=0 --free-tier-verified`.
  The first invocation failed CONFIG and consumed1. Manual reviewed follow-ups
  used --reviewed-fix for case0 (three calls), then case1 and case2 (one each),
  always waiting >=60s. No more live allowance; these are historical commands,
  not directions to execute again or authorization to reset the ledger.
- Offline PowerShell: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Git Bash: `node.exe --test tests/gemini-live-smoke.test.cjs tests/gemini-provider.test.cjs tests/order-validator.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Exit0, 49 passed/0 failed, 7885ms after final runtime/test edits. Initial new
  test JSON bracket typo was corrected before any real request; fixtures never
  use real keys/upstream. Seven smoke-tool tests plus signature/provider/server/
  transport/order tests cover caps, locking, durable reservations, reviewed-fix
  behavior, safe diagnostics and actual local dispatch. Last full suite remains
  M10.2's 220/220, not claimed rerun. No unrelated gameplay changes.
- Updated TASKS/DECISIONS/TEST_PLAN/provider/server/comparison docs and live report.
  Final key absence scan, ignored-file check and diff review performed before
  local commit. Default runtime stays Mock/off; no server left running, cloud,
  scheduling, push or additional model requests. Next: separately authorized
  additional comparative/latency work with a new allowance; until then stay off.

## Manual checkpoint - M10.2 Gemini adapter (2026-12-19, prior HEAD 7a08ac9)
- Continued user-authorized M10.1 Gemini Free Tier selection and M10.2 offline
  implementation in original feature/ai-commander, outside Supervisor. Existing
  pending changes were this task's interrupted work; no unrelated changes found.
  M10.1 selection was committed separately as 7a08ac9; no worktree/main/push.
- Added dependency-free fixed-endpoint Gemini generateContent provider with the
  six-part server-owned prompt, whitelisted canonical context and six-command
  responseJsonSchema. Model stays gemini-3.5-flash-lite. MOVE position optional,
  IDLE null; browser retains independent per-order/live partial validation.
- Adapter keeps one logical in-flight request, >=60s between starts, <=6 attempts
  per instance/process, complete input <=64KiB, output maxOutputTokens 4096,
  response <=256KiB and <=8s outbound deadline including body. Cancellation/timeout
  settles even for noncooperative transports, aborts and cancels active readers;
  late data cannot emit usage/apply orders. Upstream 429/auth/config latches until
  restart; no SDK/adapter retries, tools, caching, alternate endpoint or fallback.
- Strict STOP/single text candidate/UTF-8/JSON/envelope handling excludes blocked,
  truncated, tool/thought and oversized responses. Sanitized errors discard raw
  upstream bodies. Usage callback maps only safe numeric prompt/candidate/thought/
  total counts, preserving unknowns; server re-whitelists/copies into the existing
  optional HTTP usage envelope. No cost or private thought text is fabricated.
- Default remains Mock; .env.example explicitly keeps live/free-tier flags false.
  Disabled Gemini does not read GEMINI_API_KEY or call fetch. Future operator
  Free Tier confirmation cannot verify Google billing or force a paid key to be
  free. Six-attempt counters reset with process restart and are not persistent
  batch/account budgets. No real credential/account/API/billing operation occurred.
- Updated server docs, architecture/interfaces/decisions/test protocol and current
  M12.4 blocker. UI says server Commander because backend need not always be Mock;
  this changes labels only, no gameplay timing. No new native browser smoke claim.
- Added 14 focused Gemini tests. Initial fixture lacked live.checkTarget and a
  body-read cancellation fixture observed stream prefetch before reader ownership;
  corrected fixtures and reran successfully. Existing HTTP-pause game fixture now
  uses its existing five-second eventually helper instead of unbounded callbacks,
  preserving PAUSED/local-task/late-output checks. Earlier full runs stalled near
  the HTTP restart/pause region and were stopped only by verified owned PIDs;
  no definitive root cause is claimed from a passing rerun.
- Focused PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Resumed 2026-12-19: exit 0, 36 passed/0 failed, 494ms.
- Completed regression PowerShell: `node.exe --test --test-name-pattern='^(?!browser HTTP)' tests/*.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='^(?!browser HTTP)' tests/*.test.cjs`.
  Exit 0, 220 passed/0 failed/0 skipped/0 cancelled, 291299ms. Although intended
  as a partition, the actual output includes all three browser HTTP cases and all
  14 new tests: this Node run did NOT exclude them. Verified complete output and
  collected exit code after resuming; no filtered-out cases claimed as tested.
- Extra HTTP PowerShell: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='browser HTTP' tests/baseline.test.cjs`.
  Resumed run: exit 0, 3 passed/0 failed, 2843ms. No runtime/test changes after
  the completed regression, only tracking/documentation updates.
- An additional tool request was not executed when automatic approval review hit
  its usage limit, explicitly a review failure rather than an unsafe-action
  determination. User requested continuation; resumed checks succeeded normally.
- PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0 before
  final checkpoint (CRLF warnings only); final staged diff reviewed before commit.
- M10.2 complete offline; M10.3/M12.4 NOT_RUN because user expressly prohibited
  real calls and paid activation. Real Google schema/model access, free quota,
  latency, legal-action quality, actual usage/cost and billing stay unverified.
  No unblocked implementation remains in this requested scope. Next: separately
  authorized bounded live test after account/tier/quota/credential checks; until
  then keep live flags false and Mock/off usable. No deployment/automation.

## Manual checkpoint - M10.1 Gemini selected (2026-12-18, prior HEAD 4dcc0f7)
- Confirmed user choice replaces the earlier unaccepted Luna recommendation.
  Reviewed current official model, schema, generateContent REST and quota docs.
  Account access/quota and measured latency remain unknown; no claim of live fit.
- Selected free-tier target, no paid allowance or live request authorization.
  PROVIDER_EVALUATION records data-use conditions, billing verification limits,
  proposed conservative per-process safeguards and superseded pricing research.
- Existing M0 audit and subsequent offline milestones remain valid; clean original
  feature branch inspected. M10.2 offline adapter is being implemented separately.
- PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`.
  Exit 0: 34 passed, 0 failed, 828ms (includes working M10.2 fixtures). Initial
  fixture lacked live.checkTarget; corrected test adapter and rerun passed.
- Next: complete M10.2 offline integration/review/full regression and its checkpoint.

## Manual checkpoint - M10.1 evaluation ready (2026-12-18, prior HEAD d03d256)
- User authorized provider/model, fees and test-cap assessment in original repo,
  expressly no real API calls, with progress/local commit. Started clean on
  feature/ai-commander, outside Supervisor. Reviewed instructions, fixed prompt,
  schema/context/body/clock contracts and prepared M12.4 comparison protocol.
- Applied openai-docs onboarding/model-selection guidance; fetched current official
  OpenAI/Anthropic/Google model, price and structured-output docs dated 2026-12-18.
  Direct OpenAI API-reference opening failed; official indexed reference/accessibly
  fetched guides support design, with API parameter recheck needed for M10.2.
- Added PROVIDER_EVALUATION.md with source links, four candidate cost scenarios,
  proposed endpoint/schema/effort/tier/storage/error handling, timeout/account/
  latency limits and a concrete bounded batch. Recommend Luna as the initial
  engineering candidate, not a proven tactical winner; alternatives documented.
- Proposed six attempts / US$0.10 shared across M10.3 and M12.4, 16K complete-input
  and 4096 generated-output caps, no automatic retries/autorun/fallback. Cost
  estimates assume stated tiers/rates; true preflight accounting, unknown-usage
  reservation and server limits must be implemented before authorized live use.
  Arithmetic examples and reserve verified offline; no actual usage/cost measured.
- PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Exit 0, 16 passed/0 failed, 712ms. Node arithmetic assertions for candidate
  estimates/reservation pass; no new tests/runtime changes warrant a full rerun.
  Latest full suite remains 206/206 at M12.3, not claimed as newly rerun.
- Updated TASKS/DECISIONS/TEST_PLAN and M12.4 protocol: assessment ready, final
  choice USER_SELECTION_PENDING because original M10.1 requires selection with
  user. M10.2/.3 and actual M12.4 remain unimplemented/unrun. No API/key/env/account
  access, external model call, cost, package install, main/push or deployment.
- PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0.
  User-requested local documentation commit contains the reviewable recommendation.
- Next exact action: user adopts provider/model; then requested M10.2 offline
  adapter implementation. Before any live batch, obtain explicit credential use/
  attempt/spend approval and reverify current prices, model access and counters.

## Manual checkpoint - M12.4 blocked/prepared (2026-12-18, prior HEAD d95acc4)
- User requested M12.4 with testing/progress/local commit. Started clean on
  feature/ai-commander, outside Supervisor. Inspected actual config/provider and
  existing instructions/conditional task/API-05, not just the prior status label.
- Request authorizes work on the comparison, but missing provider/model and
  request/spend caps prevent choosing a paid execution plan. M10 real adapter
  is not implemented: configuration and factory accept only mock/off and fail
  other modes closed. M10.1/.2/.3 remain unchecked. No credentials were inspected
  or used, no external API/model call or paid action was made.
- Prepared LIVE_COMPARISON.md: concrete six-context proposed protocol, fixed
  authorized snapshots, Mock control interpretation, independent scope validation,
  strict no-autorun/no-retry batch, preflight cost/request accounting and stop
  conditions, required result fields and explicit NOT_RUN/unmeasured results.
  Six calls is proposed only, not permission to send them. No fake live evidence.
- Asked user for provider/model, max requests/total spend and whether completing
  M10 is in scope. AGENTS explicit paid/API-credential/cost approval rule and
  unresolved product choices are the reason; user need not paste a secret value.
- Readiness PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Exit 0, 16 passed/0 failed, 605ms. Offline service/config boundary verification
  only, not real-provider comparison. Last full suite stays 206/206 at M12.3;
  no runtime/test changes in this documentation-only checkpoint warrant rerun.
- PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0.
  Preserve M12.4 unchecked, live latency/usage/cost/quality unverified. Local
  documentation commit requested by user; no main/push/deployment/automation.
- Next exact action when details arrive: complete M10.1 official-doc/API/model/
  cost review for chosen provider, then M10.2 adapter/config/offline tests;
  execute only the specifically authorized bounded M10.3/M12.4 batch. Until then
  M12.4 remains BLOCKED/NOT_RUN; no unblocked offline implementation remains.

## Manual implementation increment - M12.3 (2026-12-18, prior HEAD ea791ad)
- User requested original-project M12.3, AGENTS testing/progress and automatic
  local commit. Started clean on feature/ai-commander, outside Supervisor. Reviewed
  reporting/memory/context, async errors/dispatch, transport/server guards,
  retention/UI/export and previous artifact-verification limit.
- Found full snapshots before/after every report caused history/clue-sized work
  per priority event. Added compact copied priority facts, shared observation
  aggregation and exact active-clue TTL marker; EventPriority keeps full-view
  compatibility. Game init/pump uses compact facts. No tactical/clock changes.
- Added bounded top-40 relevant-event index with the same discrete-before-position,
  timestamp/ID ordering and requested-limit semantics. All accepted floor history,
  historical/expired clues and normal copied snapshots remain preserved. No schema
  migration, truncated tactical history or engine/provider information expansion.
- Three new resilience tests cover full-vs-compact decisions, observer/loss/death/
  movement, exact expiry with no visual history, 6000 accepted position events and
  reference selection. Actual-game fixture publishes 6000 sound reports before
  drain (5000 delivered/1000 bus drops), with zero full snapshots in report pump.
- Continuous pending NETWORK -> malformed output -> valid partial recovery leaves
  current task identity intact and advances input/simulation. Context <=64KiB,
  archive <=5000 records/8MiB; typed/raw private metadata removed, hostile intent
  escaped, floor reset then GAME_OVER yields two segments and successful restart.
  Exactly three request starts; JSON fixture 1,292,391 characters. Focused pump
  observed 282ms initially/304ms finally; artificial synchronous burst can hitch,
  not a frame-rate guarantee. Bus/log drop counters have independent meanings.
- Extended static rejection to tools, measurement JSON/shared harness and cross-site
  fetch metadata. Reviewed existing Host/Origin/body/header/schema/deadline/error/
  abort protections; existing real loopback outage/restart/disconnect tests run.
- Initial related unit run exit 0, 20/20, 471ms; initial flood/static run exit 0,
  4/4, 4772ms. No test failures in this increment.
- Final focused PowerShell: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`.
  Git Bash: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`.
  Exit 0, 30 passed/0 failed, 5234ms.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 206 passed/0 failed/0 skipped, 308649ms. Calibration still reproduces
  tracked M12.2 data. Runtime/tests unchanged after final suite.
- Closed earlier disk-artifact gap using Chrome and production renderer/CSS/
  download helper on synthetic three-floor closed log. Actual downloaded
  blind-spot-20261218T104500000Z-export-M12-3.json parsed from Downloads:
  schema1/VICTORY/three segments/three reports/three diagnostics; no private-marker.
  SHA-256 recorded in SECURITY_REVIEW.md. File left for review; tab/server closed.
  Not a human game or all-browser verification; in-app capture remains tooling-only.
- Reviewed implementation/tests/docs and limits. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. User-authorized local feature commit;
  no main change/push/worktree, dependencies, live/paid APIs, keys or automation.
- M12.3 complete; offline M12.1-.3 evidence validated. Retained floor history grows
  until reset; snapshots/export cost proportional work and hard real-time behavior
  is unverified. Hosted auth/quota/abuse controls remain M13, human/audio/live-model
  difficulty/quality/latency/cost unverified. M12.4 explicitly NOT_RUN behind M10.
- Next exact action: no unblocked offline task remains. Await a user-authorized
  M10.1 provider/model selection before real-provider implementation/comparison;
  never enable real requests or deployment from this checkpoint alone.

## Manual implementation increment - M12.2 (2026-12-18, prior HEAD f24829e)
- User requested original-project M12.2, AGENTS tests/progress and automatic local
  commit. Started clean on feature/ai-commander, outside Supervisor. Reviewed
  normative timing/mechanics, current configurable parameters and existing evidence.
- Added deterministic offline tools/measure-commander.cjs and tracked aggregate
  measurements/m12-2.json, with BALANCE.md reproduction/candidate/selection report.
  Extracted the existing VM boot into tests/helpers/game-harness.cjs for both
  baseline and calibration; verified original function preserved except file paths.
- Actual shipped hearing: 22 cases x 512 paired seeded samples comparing .05/.1/.2
  thresholds, 48/78/108 sigma spans and hard/furniture obstruction. Three visual
  update intervals and six range/cone/occlusion probes measure report vs local
  observation timing. No hidden truth enters tactical memory/session archives.
- Navigation: three furnished seeds, 45 local 2/4/8-arrival comparisons and six
  closed-door eight-edge bidirectional routes; all 51 ARRIVED/zero sampled actor
  collisions, default-4 max error 3.974. Nine dynamic-blocker experiments compare
  1/2/3s windows; default 2s recovers a 3.5s blockage but fails a 6.5s one at 6s.
- Fourteen 60s injected-clock workloads exercise real memory/priority/scheduler:
  quiet, sound, oscillating sight, attrition, response latency and timing options.
  Movement 30/60/90 yields 29/20/1 starts; HP 5/10/20 yields 9/5/3. Quiet starts
  only once despite four periodic checks. All spacings respect configured minimum.
  Slow-response timeout alternatives are scheduler-only, not a pipeline change.
- Selected all existing numeric values after comparison. Preserve confirmed
  2000/2000/15000/10000ms scheduler profile, 250ms visual reports, hearing .1/12+78,
  arrival 4, 2s/two-replan recovery, movement 60/HP10 and original reaction limits.
  Consolidated frozen navigation/priority DEFAULTS and inline COMMANDER_TUNING;
  game speed remains CONFIG-owned. No new tuning UI, provider strategy or override.
- Final report generation PowerShell: `node.exe tools/measure-commander.cjs --write`.
  Git Bash: `node.exe tools/measure-commander.cjs --write`. Exit 0. Pure CLI without
  --write prints JSON. No credentials, HTTP provider, dependency or DB required.
- Focused PowerShell: `node.exe --test tests/balance-measurements.test.cjs tests/local-navigation.test.cjs tests/event-priority.test.cjs`.
  Git Bash: `node.exe --test tests/balance-measurements.test.cjs tests/local-navigation.test.cjs tests/event-priority.test.cjs`.
  Exit 0, 12 passed/0 failed, 33521ms. Calibration reproduces tracked aggregate
  report then checks physical/sensory/rate/deadline invariants, not only snapshots.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 203 passed/0 failed/0 skipped, 294203ms. Full-run calibration replay also
  passed (41966ms under concurrent test load; not a gameplay CPU benchmark).
  Runtime/tests/measurement data unchanged since the final run; no test failures.
- Reviewed runtime equivalence, harness extraction, all new tool/test/data paths
  and docs. PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0.
  User-authorized local feature commit; no main change/push/worktree/automation.
- M12.2 complete as reproducible offline calibration/default selection. Limited
  seeds, fixed source geometry/workloads and injected latency do not establish
  optimal human difficulty, real-model quality/latency/cost, audio/visual balance
  or frame-rate performance. M12.1 browser smoke remains UI evidence; no repeat
  browser activity needed for these unchanged constants. Browser download disk
  artifact retrieval, stress/security/export remain M12.3. M10/M13 stay gated.
- Next exact action: M12.3 review outage/malformed output/event-flood resilience,
  responsiveness/security and export, including the browser artifact limitation.

## Manual implementation increment - M12.1 (2026-12-18, prior HEAD 0e188ef)
- User requested original-project M12.1, AGENTS tests/progress and automatic local
  commit. Started clean on feature/ai-commander, outside Supervisor. Reviewed
  acceptance/contracts, existing component fixtures and shipped input/lifecycle.
- Extended test-only VM DOM with actual window/document/canvas event dispatch and
  class visibility checks. No runtime hook, dependency, gameplay or balance change.
- Two continuous off/mock scenarios (seeds 20261218/20261219) preserve generated
  furniture/walls/doors and enemy rosters. Exercise menu mode/start, movement,
  collision/open/cross door, one-time furniture loot, reload/heal, canvas pistol
  resource consumption, sprint/dash and Esc/blur/visibility pause/controls/resume.
- Actual E stair interactions follow 3/2/3/2/1 with unique epochs, empty new-floor
  history/intent/observation, preserved world objects/doors/loot/enemy HP, off zero
  requests and mock initial automatic plus floor requests. Exit E reaches VICTORY
  and serializes all five floor segments/result. Settlement mode selection retains
  archive; restart creates fresh world/session/memory; lethal damage produces
  GAME_OVER; stopped frames and menu preserve the sealed result.
- Third scenario (seed 20261220) holds a provider ignoring abort through pause,
  down/revisit, restart and death. Logical promises settle once, each request has
  exactly one terminal diagnostic, and late output changes neither successor
  inspection nor sealed archive. Subsequent restart remains playable.
- Initial fixture iterations failed on generated test string quoting, expected
  empty intent vs established null, and repeated VM const declaration. Corrected
  fixtures/scoping/actual canvas ID; no production defect found or mechanics changed.
- Focused PowerShell: `node.exe --test --test-name-pattern='full session' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='full session' tests/baseline.test.cjs`.
  Exit 0, 3 passed/0 failed, 30663ms. Then strengthened off-zero-request and
  exactly-one-terminal assertions; final full suite below includes those changes.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 202 passed/0 failed/0 skipped, 272945ms. Tests/runtime unchanged since.
- Production loopback browser smoke: default off menu/start with world/HUD,
  keyboard movement/Space hint/Esc pause, select local Mock/resume/pause, restart
  confirmation/fresh start and return to menu. Captured browser errors: empty.
  Space without held direction showed the expected hint; dash is proven by the
  VM input fixture. Temporary tab/server closed. No full human playthrough claim.
- Reviewed tests/doc diff and acceptance consistency. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. User-authorized local feature commit
  contains tests/checkpoint only; no main change/push, worktree or automation.
- M12.1 complete as reproducible continuous integration plus native UI smoke.
  Explicit fixture relocation at interaction checkpoints and controlled resources/
  damage are not unassisted navigation, loot strategy or combat-balance evidence.
  Audio, human full completion and browser-download disk artifact retrieval remain
  unverified. M12.2 empirical tuning/M12.3 stress/export follow-up remain open.
  M10/M13 remain approval-gated; no live/paid provider, keys or deployment changes.
- Next exact action: M12.2 measure configurable detection/navigation/timeouts/
  decision-frequency behavior and document evidence/defaults before any tuning.

## Manual implementation increment - M11.3 (2026-12-18, prior HEAD 84eddf8)
- User requested original-project M11.3, testing/progress and automatic local commit.
  Started clean on feature/ai-commander, outside Supervisor; reviewed rules and the
  existing sealed session schema/settlement/lifecycle contracts. M10 remains gated.
- Added settlement JSON download with a safe bounded filename and UTF-8 JSON Blob.
  Explicit existing version-1 envelope includes final result, all retained floor
  segments/revisits, reports, diagnostics and capacity counters, without UI display
  truncation. Only sanitized SessionLog.snapshot is supplied; no engine object,
  provider internals, server upload, storage, database or tactical import.
- Guard the delegated action to GAME_OVER/VICTORY; off/no log has no button.
  Fixed inline error/status handling never exposes exceptions or blocks restart.
  Hidden anchors removed in finally; URL revoked after 1000ms on success or
  immediately on failure. Download started is browser handoff, not a saved-file
  promise. New session archive remains isolated from prior final results.
- Added five export unit fixtures and one actual-game delegated action fixture.
  Tests include redaction, UTF-8/JSON parse, schema/result/all floors, retained
  budgets, large complete payload, malformed/open handling, download bytes/MIME,
  safe filename, cleanup/retry and active/off/restart isolation. No test failures.
- Focused PowerShell: `node.exe --test tests/session-export.test.cjs tests/settlement-view.test.cjs`.
  Git Bash: `node.exe --test tests/session-export.test.cjs tests/settlement-view.test.cjs`.
  Exit 0, 10 passed/0 failed, 171ms.
- Game PowerShell: `node.exe --test --test-name-pattern='session export settlement' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='session export settlement' tests/baseline.test.cjs`.
  Exit 0, 1 passed/0 failed, 6480ms. Actual shipped adapters drive two-floor mock
  requests and sealed VICTORY/GAME_OVER exports through the settlement handler.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 199 passed/0 failed/0 skipped, 261603ms. Runtime/tests unchanged since.
- Browser smoke: production helper/renderer/CSS, synthetic three-floor VICTORY
  log on temporary loopback fixture. Button/retention notice rendered. Initial
  download-event capture stalled and continuation expired; rebound existing tab,
  native click confirmed Download started. Tool returned no saved artifact path;
  no matching fixture file in default Downloads. Browser disk save/parse remains
  unverified; automated Blob bytes/JSON parse evidence passed. Tab/server closed.
- Initial read command used unsupported PowerShell brace syntax and failed before
  execution; reran with explicit paths. Reviewed runtime/test/doc diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0. Local feature commit
  is user-authorized; no new worktree/main change/push or external automation.
- M11.3 and M11 complete based on export/unit/game evidence; browser artifact
  retrieval limitation is documented for M12. No full human playthrough, live
  model/cost or cross-browser save claim. No paid/API-key/deployment changes.
- Next exact action: M12.1 full off/mock playable-session integration across
  floors, restart, game end, memory/stale isolation and original gameplay.

## Manual implementation increment - M11.2 (2026-12-18, prior HEAD 01d4d23)
- User requested original-project M11.2, AGENTS testing/progress and automatic
  local commit. Started clean on feature/ai-commander, outside Supervisor.
- Added pure classic/CommonJS settlement renderer and scoped styles. After final
  floor drain/sealing, finish renders initially collapsed AI statistics, event
  history and decision panels alongside original results and restart/menu actions.
  No active-play/menu/pause tactical display; off/no log has an empty-state message.
- Counts explicitly describe retained records and capacity drops, outcome status,
  mean wall latency and independently available token fields. Unknown usage stays
  unknown; no inferred costs. Pair requests by floor epoch plus ID and identify
  missing endpoints. Limit recent events/decisions and JSON body lengths with
  truncation labels; escape all dynamic text. Underlying archive stays unchanged.
- Updated explicit server module allowlist and actual browser-script VM loader.
  Added five focused unit tests and one game lifecycle fixture. Existing static
  test now fetches the added shipped module. No runtime dependencies/services.
- Initial focused unit/static run: 6 passed/1 failed (test fixture inherited two
  outcomes for a cancelled request). Corrected fixture to an empty outcome list;
  no runtime correction required. Initial editing script also stopped on Windows
  default cp950 reading; resumed with explicit UTF-8, preserving partial edits.
- Final focused PowerShell: `node.exe --test tests/settlement-view.test.cjs tests/static-assets.test.cjs`.
  Git Bash: `node.exe --test tests/settlement-view.test.cjs tests/static-assets.test.cjs`.
  Exit 0, 7 passed/0 failed, 321ms.
- Final game PowerShell: `node.exe --test --test-name-pattern='settlement diagnostics' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='settlement diagnostics' tests/baseline.test.cjs`.
  Exit 0, 1 passed/0 failed, 4364ms; off/death, mock/victory, original controls,
  active-play absence and successful fresh restart use actual shipped adapters.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 193 passed/0 failed/0 skipped, 269993ms. Runtime/tests unchanged since.
- Browser smoke used production renderer/CSS with synthetic closed-session data
  on a temporary loopback page: collapsed defaults, statistics expand/collapse,
  nested decision expansion, escaped literal hostile HTML, narrow wrapping and
  scrolling verified. This was a renderer fixture, not a human full playthrough.
  Temporary browser tab/server closed; lifecycle integration evidence is VM-based.
- Reviewed implementation/tests/spec consistency and explicit changed paths.
  PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0.
  User-authorized local feature commit; no main change/push or new worktree.
- M11.2 complete. M11 overall IN_PROGRESS pending M11.3 JSON browser export with
  all retained floor segments/result. M10 remains approval-gated; no live model,
  paid requests, keys, database, deployment or Supervisor changes introduced.
- Next exact action: implement M11.3 browser JSON download from the sanitized
  session snapshot, test schema/result/floors/isolation and update checkpoint.

## Manual implementation increment - M11.1 (2026-12-18, prior HEAD b00a52b)
- User requested original-project M11.1 with testing/progress/local commit.
  Started clean on feature/ai-commander; reviewed instructions, observability,
  existing report log, pipeline/transport and lifecycle contracts. M10 stays gated.
- Extended version-1 log with copied typed diagnostics alongside existing report
  records, shared 5000-entry/8MiB budget/eviction, retained floor segments, bounded
  ISO start metadata and sealed final result. No server persistence/database.
- Added request/context, result/latency/accepted-output/coded-rejection, optional
  usage, sampled compact own-agent state, retry/control/lifecycle and fixed error
  records. Reuse existing validators/whitelists, drop raw hidden/debug/header/
  malformed output fields. Unknown/empty usage null; no fabricated cost metrics.
- Wired session-wide capture across floor entries/revisits and game reset/end.
  Logs do not feed tactical memory. Cancellation emits one result before teardown,
  late promises cannot overwrite it, and capacity/rejection never blocks dispatch.
  Positions/angles/progress are not per-frame logged; observed stable state
  transitions coalesce. M11.2 settlement and M11.3 download not implemented here.
- Moved browser log script after its pure context/order dependencies; transport
  forwards only validated available usage through a nonblocking diagnostic hook.
- Initial existing log suite exit 0, 3/3 (256ms). Existing manual/real HTTP game
  fixtures exit 0, 8/8 (16399ms). Initial expanded unit run 14/14 (248ms) and
  new game fixtures 3/3 (4634ms), all without failures.
- Final focused PowerShell: `node.exe --test tests/session-log.test.cjs tests/http-provider.test.cjs`.
  Git Bash: `node.exe --test tests/session-log.test.cjs tests/http-provider.test.cjs`.
  Exit 0, 15 passed/0 failed, 239ms (includes strict ISO and empty usage checks).
- Final game PowerShell: `node.exe --test --test-name-pattern='whole-session diagnostics' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='whole-session diagnostics' tests/baseline.test.cjs`.
  Exit 0, 3 passed/0 failed, 7607ms. Tests exercise actual adapters, not browser
  pixels/full playthrough. No test failures in this increment.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 187 passed/0 failed/0 skipped, 214260ms. Runtime/tests unchanged after
  final run. M11.1 complete; M11 overall remains IN_PROGRESS.
- Reviewed runtime/log/transport/tests and documentation. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0. User-authorized local
  feature commit includes implementation/tests/checkpoint; no main change/push.
- Limits: offline unit/HTTP/VM evidence, optional usage from fixtures only; no
  live model, actual cost, settlement UI/download, hosted or production claim.
  No keys, paid calls, global services, Supervisor changes, deployment or push.
- Next exact action after checkpoint: M11.2 collapsible settlement AI statistics,
  events and decision records while preserving game result/restart controls.

## Manual implementation increment - M9.3 (2026-12-18, prior HEAD d017c67)
- User requested original-project implementation, tests/progress and local commit.
  Started clean on feature/ai-commander; read policy and feature contracts/current
  server/provider/scheduler/browser seams. Original game remains backend optional.
- Added fixed static HTML/browser-module/audio allowlist, GET/HEAD/MIME and private
  route rejection. No env/server/prompt/fixture/test/Git files served. Same-origin
  loopback HTTP provider bounds body/stream bytes, validates correlation/envelope,
  omits credentials/redirects and sanitizes errors/rate waits. Existing request
  token/epoch/live validation and M8 pending/cancel/backoff retained.
- Added local/http transport and menu/pause off/offline/server Mock controls,
  public connection/error status only. File-mode HTTP disabled, default off,
  active tasks survive mode/outage changes. Updated dual-shell local run docs.
- Initial manual pipeline run exit 0, 5/5, 6646ms. Initial HTTP/server focused run
  exit 0, 21/21, 459ms. Static run 2/2 (205ms); first real HTTP game run exit 1,
  2 passed/1 failed (2557ms): fixture expected mode switch to bypass existing
  cooldown. Advanced its fake wall clock; no cooldown behavior change. Added
  normal HTTP-80 Host handling during review.
- Final HTTP/static/server PowerShell: `node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs tests/commander-server.test.cjs tests/server-provider.test.cjs`.
  Git Bash: `node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs tests/commander-server.test.cjs tests/server-provider.test.cjs`.
  Exit 0, 23 passed/0 failed, 481ms. Real HTTP game rerun 3/3, 2467ms.
- Actual browser smoke found stale RAF dt<0 at start/resume, throwing in strict
  local controllers and stopping rendering. Clamped frame delta to [0,maxFrame],
  added regression, reloaded and verified complete HUD, server Mock connected,
  pause/off/local controls and menu return. Temporary tab and loopback server
  closed; no service left running. No audio/full playthrough claim.
- Final focused PowerShell: `node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs`.
  Exit 0, 4 passed/0 failed, 7278ms after frame fix.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 177 passed/0 failed/0 skipped, 192574ms. Runtime/tests unchanged after
  final run. M9.3 complete and M9 local mock integration gate closed.
- Reviewed runtime/transport/static/server/tests and docs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0. Local feature commit
  explicitly authorized by user includes implementation/tests/checkpoint; no push.
- Limits: offline unit/HTTP/game-VM plus actual browser smoke, not full input/
  combat/floor/audio/balance or real model/cost/hosting verification. No secret,
  paid call, deployment, push, global settings or Supervisor changes. No blocker.
- Next exact action after checkpoint: M11.1 whole-session sanitized decision/
  request/state diagnostics. M10 remains provider/model/budget approval-gated;
  continue independent offline log/UI work without real requests.

## Manual implementation increment - M9.2 (2026-12-18, prior HEAD 6889a3d)
- User requested original-project M9.2, testing/progress and automatic local
  commit. Started clean on feature/ai-commander; reviewed instructions, prompt/
  provider/server contracts and M9.1 checkpoint. No existing work overwritten.
- Added frozen server config, mock/off provider adapter, six-section fixed prompt,
  credential-free .env.example and fixture example, env ignore rules and server
  README with dual-shell setup/start/test commands. No dependency installation.
- CLI now validates whitelisted environment before binding fixed loopback. Values,
  paths and raw config/filesystem failures are never logged. Unrelated environment
  credentials are not forwarded. Mock uses bounded explicit JSON fixtures copied
  once and existing cancellation; off returns CONFIG without a provider call.
- Prompt contains role/objective/audited mechanics/information constraints/six
  orders/output schema without tactical prescriptions. Fixed system text is
  separate from validated context; mock deliberately uses fixtures, not inference.
  Real provider/model remains M10 gated. No HTTP/static browser change (M9.3).
- Reviewed longer configurable body deadlines and raised the native request
  deadline above them so the explicit read timer stays authoritative.
- Initial focused PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`.
  Exit 0, 16 passed/0 failed, 731ms. Added long-body deadline assertion; final same
  commands exit 0, 16 passed/0 failed, 645ms. No test failures this increment.
- Node syntax checks for config/provider/prompt/server files exit 0. Tests verify
  actual env example through installed Node, fixed CLI error exit before listening,
  ignored local env paths and configured mock/off over ephemeral loopback HTTP.
  Temporary test files/sockets cleaned, no service left running.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 166 passed/0 failed/0 skipped, 242075ms. No runtime/test changes after
  final run. M9.2 complete; M9 overall remains IN_PROGRESS.
- Reviewed prompt/config/provider/server/test and documentation changes. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0. Local feature commit
  explicitly authorized by user includes implementation/tests/checkpoint; no push.
- Limits: offline unit/HTTP/VM evidence, no real LLM prompt execution, provider cost,
  browser HTTP playthrough, hosted security or production readiness claim. No real
  secrets, live/paid calls, push, deploy, global or Supervisor changes. No blocker.
- Next exact action after checkpoint: M9.3 same-origin local static serving/browser
  transport, off/mock toggle/status and server stop/restart resilience tests.

## Manual implementation increment - M9.1 (2026-12-18, prior HEAD 1f58448)
- User requested original-project implementation, tests/progress and local commit.
  Started clean on feature/ai-commander; reviewed root policy, server/context/
  partial-acceptance contracts and audited M0.5 Node http/loopback/8787 defaults.
- Added dependency-free server/commander-server.cjs and request-schema.cjs. Narrow
  POST decision route defaults to existing neutral offline mock; no env/API key,
  database, install, real provider or browser runtime change. Static game serving,
  browser transport M9.3; six-part prompt/provider configuration M9.2.
- Strict raw body (128KiB) and context (64KiB) bounds, UTF-8 JSON/schema, copied/
  frozen authorized context via existing ContextBuilder and exact canonical
  comparison. Reject hidden/unknown fields and inconsistent scopes/ages/state.
  Preserve omission counts. Existing bounded response parser retains individually
  invalid orders for live browser rejection; server cannot validate engine truth.
- Local Host/Origin/fetch-site guards, no CORS grants, bounded header/connections,
  5s body / 10s provider deadlines. Disconnect/reply/timeout abort and clear timers;
  ignore late results. Error bodies use fixed codes/rate delay only, no raw data.
- First focused PowerShell: `node.exe --test tests/commander-server.test.cjs`.
  Git Bash: `node.exe --test tests/commander-server.test.cjs`.
  Exit 1, 7 passed/1 failed, 348ms: GET fixture sent body without explicit length,
  producing a second parser error after the method response. Fixed test framing
  and hardened closing sockets against duplicate parser replies. Rerun 8/8 passed
  (315ms); added exact/multibyte body boundaries and raw parser/header coverage.
- Final focused same PowerShell/Git Bash command: exit 0, 9 passed/0 failed,
  342ms. Node syntax checks for both server files exit 0. Tests use ephemeral
  127.0.0.1 sockets and injected mock/error adapters, closed after every fixture.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 159 passed/0 failed/0 skipped, 199261ms. No source/test changes after
  final run. M9.1 complete; M9 overall remains IN_PROGRESS.
- Reviewed server/schema/tests and documentation; PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. User-authorized local feature commit
  includes code/tests/checkpoint; no main change or push.
- Reviewed boundaries and implementation; local-only evidence, not browser HTTP
  transport/playthrough, paid API, cloud security or production readiness. CLI
  8787 documented; tests bind ephemeral ports, no service left running. No blocker,
  external automation, secrets, deployment, push or global configuration changes.
- Next exact action after checkpoint: M9.2 provider adapter/prompt/local config/env
  examples using the same contract and offline mock; real model remains M10 gated.

## Manual implementation increment - M8.4 (2026-12-18, prior HEAD e492840)
- User requested original-project M8.4 and an automatic local commit. Started
  clean on feature/ai-commander; reviewed instructions, failure contracts, audited
  M0.5 retry defaults, scheduler, mock provider and pipeline boundaries.
- Added pure failure-policy.js for fixed-code classification, retry state and
  validated options. Reused audited 2/4/8/16/30s delays, five consecutive automatic
  retries (six attempts), auth/config suspension and success reset. Provider rate
  delay can exceed exponential cap. No immediate/unbounded retry or takeover.
- Scheduler admission checks backoff/suspension before requests; due retry can
  proceed from retained work without waiting on periodic/medium timing. Existing
  cooldown, one logical request, pause/cancel and stale-ticket guards retained.
  Actual failures/timeouts counted once; cancellation preserves existing policy.
- Pipeline sanitizes typed provider exceptions before tracing, including only
  code and valid RATE_LIMIT delay. Local tasks and current knowledge continue.
  Inspect exposes failure status; exhausted/auth/config suspension shows a coded
  notice. Explicit reconfiguration resets policy while preserving cooldown.
- Initial scheduler regression PowerShell: `node.exe --test tests/decision-scheduler.test.cjs`.
  Git Bash: `node.exe --test tests/decision-scheduler.test.cjs`.
  Exit 1, 8 passed/1 failed, 360ms: legacy timeout assertion expected permanent
  suspension, superseded by M8.4 bounded retry. Updated to 11999/12000ms boundary.
- Final focused PowerShell: `node.exe --test tests/failure-policy.test.cjs tests/decision-scheduler.test.cjs`.
  Git Bash: `node.exe --test tests/failure-policy.test.cjs tests/decision-scheduler.test.cjs`.
  Exit 0, 17 passed/0 failed, 490ms. Earlier 17-test run also passed (525ms).
- Integration PowerShell: `node.exe --test --test-name-pattern='failure recovery|async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='failure recovery|async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`.
  Exit 0, 10 passed/0 failed, 97478ms. Typed offline adapters test auth/network/
  rate limits; no live provider or HTTP service is involved.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 150 passed/0 failed/0 skipped, 319320ms. Runtime/tests unchanged after
  the final run. TASKS marks M8.4 complete; M8 offline simulation gate closed.
- Reviewed policy, scheduler, runtime, tests and documentation. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0. Local feature commit
  explicitly authorized by user includes implementation/tests/checkpoint; no push.
- Limits: unit/game-VM evidence, not browser pixels/audio/playthrough, hosted
  outage, live model/cost or production claims. No secrets, paid calls, background
  services, deployment, push or Supervisor configuration. No current blocker.
- Next exact action after checkpoint: M9.1 local structured decision endpoint,
  strict body/schema validation and sanitized errors using audited local stack.

## Manual implementation increment - M8.3 (2026-12-18, prior HEAD b555454)
- User requested original-project implementation and automatic local commit.
  Started clean on feature/ai-commander; reviewed root policy, feature lifecycle
  requirements, scheduler, request gate, pipeline and test contracts.
- Scheduler caller settlement now independent of provider promises. Cancel/pause/
  reset/dispose/timeout invalidate ownership and resolve fixed results immediately
  even for permanently unresolved/noncooperative providers. Late success/rejection
  cannot affect a new ticket; stale errors are consumed. Existing pipeline abort,
  token/pending identity/live-scope checks remain independent of scheduler safety.
- pause() immediately cancels manual and scheduled inference. Chosen policy:
  cancel rather than defer paused output. Preserve tasks, intent/feedback and
  pending events; resume replans after cooldown without restoring old output.
  Cancellation is not a provider failure; timeout/failure suspension remains M8.4
  work. Explicit developer cancel cancels inference, not automatic mode itself.
- Three new scheduler unit tests and two actual-game fixtures exercise stubborn
  providers across nine lifecycle boundaries and successor ownership/rejection;
  added safe pause/resume replan assertion. No live/network provider involved.
- Unit PowerShell: `node.exe --test tests/decision-scheduler.test.cjs`.
  Git Bash: `node.exe --test tests/decision-scheduler.test.cjs`.
  Exit 0, 9 passed/0 failed, 107ms (initial unchanged six-test run also passed).
- Integration PowerShell: `node.exe --test --test-name-pattern='async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='async lifecycle|async cancellation|scheduled mock|manual pipeline' tests/baseline.test.cjs`.
  Exit 0, 8 passed/0 failed, 33848ms.
- After adding pause/resume assertion, final targeted PowerShell:
  `node.exe --test --test-name-pattern='async lifecycle|async cancellation' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='async lifecycle|async cancellation' tests/baseline.test.cjs`.
  Exit 0, 2 passed/0 failed, 18562ms. No test failures this increment.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 140 passed/0 failed/0 skipped, 212503ms. No runtime/test edits after
  the final full run. M8.3 complete; M8 overall remains IN_PROGRESS.
- Reviewed runtime/module/tests/documentation diff. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. Local feature-branch commit explicitly
  authorized by user includes implementation, tests and progress checkpoint.
- Limits: offline unit/VM simulation, not browser visuals/audio/playthrough or
  production provider evidence. No credentials, paid calls, background services,
  global settings, deployment, push or Supervisor configuration changes.
- Next exact action after checkpoint: M8.4 failure classification, bounded backoff,
  rate-limit handling, success reset and auth/config pause with fake-clock tests.

## Manual implementation increment - M8.2 (2026-12-18, prior HEAD 9175b2b)
- User requested original-project M8.2 implementation and automatic local commit.
  Started clean on feature/ai-commander, reviewed instructions and timing contracts,
  current priority/request/memory/manual adapters. No Supervisor configuration.
- Added commander/decision-scheduler.js: injected monotonic wall time, validated
  configurable timing defaults, synchronous single-flight reservation, independent
  pipeline availability, cooldown, medium batching, periodic meaningful/task-work
  checks and wall timeout during pause. No background timers or network.
- Opt-in automatic:true schedules offline mock from real frames; manual-only
  fixtures remain compatible. Context/validation/pending watermark path reused;
  events/current memory continue during inference. Inspect includes copied
  scheduler counters/config/status. Default off behavior remains available.
- Failed/timed-out attempts suspend auto work pending explicit reconfiguration;
  classified retry/backoff remains M8.4. Review hardened reconfiguration reset:
  preserve last-start cooldown and ignore obsolete ticket completions. M8.3
  remains open for broader lifecycle/deferred-response async policy.
- Focused PowerShell: `node.exe --test tests/decision-scheduler.test.cjs`.
  Git Bash: `node.exe --test tests/decision-scheduler.test.cjs`.
  Initial 5 tests passed (108ms); final 6 passed/0 failed, exit 0, 92ms.
- Integration PowerShell: `node.exe --test --test-name-pattern='scheduled mock|manual pipeline|event priority integration' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='scheduled mock|manual pipeline|event priority integration' tests/baseline.test.cjs`.
  Initial 7 tests passed (9297ms); final 7 passed/0 failed, exit 0, 10288ms.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 135 passed/0 failed/0 skipped, 178283ms. Final behavior/tests unchanged
  after the run; pipeline comment corrected during execution. M8.2 complete,
  M8 overall remains IN_PROGRESS. No focused or full test failures this increment.
- PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0.
  Local feature commit explicitly requested by user contains code/tests/checkpoint;
  no push, main changes, live API or deployment.
- Review: source/runtime/tests/documents checked; tests require no provider, paid
  activity, credentials or services. Browser pixels/audio/playthrough and live
  integration remain unverified. No blockers, global settings or deployment.
- Next exact action after checkpoint: M8.3 asynchronous cancellation/stale response,
  session/floor/reset isolation and paused response policy over the scheduler.

## Manual implementation increment - M8.1 (2026-12-18, prior HEAD bee410b)
- User requested original-project implementation and local automatic commit.
  Started clean on feature/ai-commander, reviewed root instructions, feature
  requirements, memory/report and manual-pipeline adapters. No Supervisor changes.
- Added commander/event-priority.js over trusted accepted memory transitions;
  reports update CurrentState first. Dynamic acquisition, aggregate sight loss,
  death, cumulative displacement/room change and effective HP changes are high;
  sounds/useful recovery medium; routine results/small changes low.
- Configurable defaults 60 displacement units / 10 HP, measured against last
  significant anchors so small changes accumulate. No hidden player/world reads.
  Numeric defaults await M12 balance testing. See INTERFACES/DECISIONS for policy.
- Bounded agent/reason summaries preserve maximum urgency/count/time/revision;
  memory/history remains independent. Fresh floor INITIAL_PLAN, copied diagnostics,
  scope/death/observer-aware transitions and disposal. Manual context carries
  meaningful codes and successful responses acknowledge only their captured
  watermark, retaining newly merged work. No automatic calls or scheduling.
- Added five unit tests using real CurrentState and one actual-game pipeline
  fixture. Focused PowerShell: `node.exe --test tests/event-priority.test.cjs`.
  Git Bash: `node.exe --test tests/event-priority.test.cjs`.
  Exit 0, 5 passed/0 failed, 210ms.
- Integration PowerShell: `node.exe --test --test-name-pattern='event priority integration|manual pipeline' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='event priority integration|manual pipeline' tests/baseline.test.cjs`.
  Exit 0, 6 passed/0 failed, 12943ms. Includes existing manual-mode regressions.
- Review found lethal DAMAGE may already set alive=false before ENEMY_DIED.
  Added a floor-scoped death-seen set and regression so first actual death remains
  HIGH even when the final damage was below threshold. Final focused PowerShell:
  `node.exe --test tests/event-priority.test.cjs`.
  Git Bash: `node.exe --test tests/event-priority.test.cjs`.
  Exit 0, 6 passed/0 failed, 250ms. Earlier full run intentionally interrupted
  without a claimed result; restarted full regression on this final runtime.
- Final full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 128 passed/0 failed/0 skipped, 151108ms. No runtime/test changes after
  this final run. TASKS marks M8.1 complete; M8 overall remains IN_PROGRESS.
- Local feature-branch commit explicitly authorized by the user; implementation,
  tests and progress checkpoint included together. No push or main-branch change.
- Reviewed module, runtime, tests and documentation. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. No failures in focused/integration runs.
- Limits: offline VM/unit evidence; no browser playthrough, empirically tuned
  balance, real provider, network, deployment or scheduler claims. No blockers.
- Next exact action after checkpoint: M8.2 implement single in-flight scheduler,
  pending summaries and injected clock timing (2s minimum/batching, 15s periodic,
  10s timeout). M8.3/M8.4 retain lifecycle and retry/failure responsibilities.

## Manual implementation increment - M7.3 (2026-12-18, prior HEAD 135cd23)
- User explicitly requested implementation in the original repository and an
  automatic local commit. This is manual development outside the host Supervisor;
  no scheduler/supervisor configuration was changed. Branch feature/ai-commander.
- Preserved and reviewed the existing unstaged M7.2 provider, tests and four
  documentation changes. They are a required dependency of M7.3 and will be
  checkpointed together with M7.3 after successful verification, not discarded/replaced.
- Loaded ContextBuilder/MockProvider in index.html and added the developer-only
  window.BlindSpotCommander configure/decide/inspect API. Default off preserves
  legacy play until explicit opt-in; configured off/mock installs scoped local
  autonomy and report/memory fan-out independent of manual inference.
- Fresh run session and entry/revisit epochs own report bus, real sensors, task
  executors, memory, request gate and dispatcher. Current own-agent snapshots and
  reports refresh after ticks and at decision boundaries. Known unexpired clue
  estimates are the only INVESTIGATE registry. Contexts remain copied/immutable.
- Scripted partial/empty decisions asynchronously pass through live validation
  and dispatch. Switching off preserves tasks; timeout/pause/configuration/floor/
  menu/end/restart cancel pending effects. Token and local pending identity guard
  late promises independently of abort. No automatic calls, retries or network.
- Developer traces retain 32 request/result entries with dropped count. Session
  report diagnostics retain existing bounded cross-floor records; fresh floor
  memory/intent/feedback never read prior diagnostics. M11 owns persistent
  decision records, settlement UI/export and usage statistics.
- Added five actual-game VM integration fixtures (coverage in TEST_PLAN). First
  four-test run: exit 1, 3 passed/1 failed, 7819ms. Fake-clock fixture incorrectly
  restored wall time backwards after timeout; removed that reset, preserving the
  monotonic-clock contract. No runtime failure in that run.
- Focused PowerShell: `node.exe --test --test-name-pattern='manual pipeline' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='manual pipeline' tests/baseline.test.cjs`.
  Final exit 0, 5 passed/0 failed, 13169ms.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 121 passed/0 failed/0 skipped, 201396ms. No runtime or test changes
  after this full run. M7 simulation gate closed; TASKS and resume summary updated.
- Local commit authorized by the user includes prior M7.2 dependency and M7.3
  implementation/tests/documentation; no push or main-branch change.
- Reviewed runtime/source/test/documentation diffs. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0, line-ending warnings only.
- Limits: real-game VM simulation evidence, not browser pixels/audio/input or a
  complete human playthrough. No live/paid provider, credentials, deployment,
  background services or global settings. M8 scheduler and M9 transport absent.
- Next action after successful regression/checkpoint: M8.1 dynamic event priority
  and meaningful-state coalescing, while current memory continues updating.

## Latest supervisor increment - M7.2 (2026-12-18, prior HEAD 135cd23)
- Started clean on feature/ai-commander; read root instructions/all seven feature
  docs and inspected status/diff/history. No interrupted work or ownership
  ambiguity. Completed one focused task, M7.2; M7 integration gate remains open.
- Added commander/mock-provider.js implementing decide(context, signal) promises.
  Copied scripted envelopes are allocated in invocation order; no world reads,
  context retention or strategy generation. Empty/default/exhausted scripts yield
  neutral empty output. M6 envelope parser bounds fixtures while preserving
  invalid individual orders for partial acceptance.
- Injected promise barriers support deterministic delay/failure without timers,
  services or network. Cancellation rejects promptly, removes listeners and
  ignores late settlement; pre-abort consumes no step, active abort consumes its
  reserved step. Raw errors/reasons become fixed codes. Interface and rationale
  documented in INTERFACES/DECISIONS.
- Six tests cover copied config/output, empty/partial/six-command fixtures, live
  partial validation, invocation vs resolution order, cancellation/listener
  cleanup, late rejection, sanitized failures/config errors, real ContextBuilder
  input/request-gate correlation and browser loading without Node/network/timers.
- Initial focused run: exit 1, 5 passed/1 failed, 174ms. Cancellation fixture reused
  a rejected barrier for the next call; scoped it to the first call. No runtime
  change was needed.
- Final PowerShell: `node.exe --test tests/mock-provider.test.cjs tests/context-builder.test.cjs tests/decision-requests.test.cjs tests/order-validator.test.cjs`.
  Git Bash: `node.exe --test tests/mock-provider.test.cjs tests/context-builder.test.cjs tests/decision-requests.test.cjs tests/order-validator.test.cjs`.
  Exit 0, 22 passed/0 failed, 213ms. Existing game runtime unchanged; checks target
  the new module and its context/validation/request seams.
- Reviewed source/tests and documentation diff. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0. TASKS/PROGRESS updated; changes unstaged
  for host checkpoint. No Git metadata writes or blocker.
- Limits: standalone provider, not loaded by index.html until M7.3. Full game
  pipeline, scheduler, transport, browser playthrough/pixels/audio and live
  integration unverified. No external/paid requests, secrets, background services,
  global changes or deployment.
- Next exact action: M7.3 wire manual off/mock pipeline over report bus, memory,
  ContextBuilder, provider, request gate and dispatcher. Own fresh session/floor
  identity, scoped intent/feedback and lifecycle teardown. Test six commands,
  partial/empty output, off-mode continuation and stale/reset isolation using
  actual-game VM fixtures. Automatic scheduling remains M8.

## Latest supervisor increment - M7.1 (2026-12-18, prior HEAD a1730be)
- Started clean on feature/ai-commander; read root instructions and feature
  documents, inspected status/diff/history. No interrupted work or ownership
  ambiguity. Completed one focused task, M7.1; M7 integration gate remains open.
- Added commander/context-builder.js, a synchronous pure memory boundary with
  copied explicit fields and recursive freezing. Reuses map/agent and typed-report
  sanitizers, reconstructs aggregate visibility from authorized observers and
  retains historical observations after death. No world/session-log/history read.
  Includes source revision, simulation ages, selected clue expiry/search results,
  bounded intent, coded feedback/triggers and explicit omission counts.
- Enforces 65536 serialized UTF-8 bytes (configurable downward), evicting oldest
  low-priority selections first. Core map/agents/player/observers remain intact;
  oversized core returns CONTEXT_TOO_LARGE. Bad scope/room/time/shape returns
  INVALID_CONTEXT without exposing raw input/error details.
- Six deterministic tests cover whitelist injection, input mutation/frozen output,
  observer/death aggregation, ages/expiry, count/continuity limits, truncation
  priority, default-cap multibyte flood, oversized core, invalid selection and
  classic browser-module loading without Node globals. No network or timers.
- Focused PowerShell: `node.exe --test tests/context-builder.test.cjs`.
  Git Bash: `node.exe --test tests/context-builder.test.cjs`.
  Exit 0, 6 passed/0 failed, 214ms. Initial five-test run also passed (212ms);
  added the explicit default-cap multibyte flood assertion before the final run.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 109 passed/0 failed, 207239ms. This run loaded the original five
  context tests before the sixth default-cap flood test was added; that final
  test-only addition is covered by the six-test focused run above. No runtime
  changes after the full run started; no test failures in this increment.
- Reviewed new source/tests and documentation diff. TASKS/PROGRESS updated;
  PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0,
  line-ending warnings only. Changes remain unstaged for host checkpoint.
  No Git metadata writes.
- Limits: standalone context module, deliberately not loaded by index.html until
  M7.3 pipeline wiring. No provider, scheduler, transport or automatic lifecycle
  setup. Browser playthrough/pixels/audio and live integration remain unverified.
  No blocker, external/paid calls, secrets, background services, global changes
  or deployment.
- Next exact action: M7.2 add dependency-free CommanderProvider contract and a
  deterministic scripted MockProvider returning copied structured decisions as
  promises. Exercise empty/partial/six-command fixtures and cancellation without
  credentials, network or strategy takeover; then M7.3 wires the manual pipeline
  and resets floor-owned intent/feedback on lifecycle transitions.

## Latest supervisor increment - M6.3 (2026-12-18, prior HEAD bae9d26)
- Started clean on feature/ai-commander; read root instructions and all seven
  feature documents, inspected status/diff/history. No interrupted changes or
  ownership ambiguity. Completed one task, M6.3; M6 simulation gate closed.
- Added commander/decision-requests.js with frozen client-owned scope, request,
  decision and snapshot metadata, local object-identity and transport echo checks,
  single-flight admission, single-use results, explicit cancellation and expiry
  supersession. Timeout uses injected monotonic wall time (10s default).
- Opt-in createFloorDecisionRequests gates the fresh existing dispatcher, clears
  its predecessor and disposes requests/intent at existing floor/menu/end/restart
  invalidation. Paused responses remain eligible until their wall deadline; no
  dispatch/start during pause. M8 will own deferred response storage and abort.
  New observations do not invalidate a request solely by revision; live agent
  and target validation still applies before assignment.
- Five unit tests cover frozen metadata, forged token copies, echoes/replay,
  cancel/supersession, delayed mock promises, timeout during pause, scope/disposal
  and invalid configuration. Two actual-game fixtures cover newer authorized
  sight, live death, persistent task/intent during pause/stale output, malformed
  decisions, client replacement and floor/menu/end/restart invalidation hooks.
- Unit PowerShell: `node.exe --test tests/decision-requests.test.cjs`.
  Git Bash: `node.exe --test tests/decision-requests.test.cjs`.
  Exit 0, 5 passed/0 failed, 148ms.
- Focused PowerShell: `node.exe --test --test-name-pattern='decision requests' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='decision requests' tests/baseline.test.cjs`.
  First run exit 1, 1 passed/1 failed (8387ms): fixture called nonexistent
  memory.refresh. Replaced with an authorized PLAYER_SPOTTED report through
  applyReport, proving revision change with real memory validation. Rerun exit
  0, 2 passed/0 failed, 10440ms. No runtime change needed for this test failure.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 104 passed/0 failed, 154194ms. Runtime/tests unchanged after full run.
- Reviewed new module/tests and runtime/harness/documentation diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS/PROGRESS updated; changes left unstaged for host checkpoint.
- Limits: opt-in correlation primitives, no automatic full pipeline, scheduler,
  transport or provider. VM/simulation evidence only; browser playthrough,
  visuals/audio and live integration unverified. No blocker, Git metadata writes,
  external/paid requests, secrets, global settings, services or deployment.
- Next exact action: M7.1 implement ContextBuilder over copied CurrentState and
  bounded selectRelevant output, whitelist map/agents/authorized observations,
  ages/status, intent and feedback; enforce the documented 64KiB byte cap and
  fail safely for oversized core map/agents. Test snapshot isolation, hidden-data
  exclusion and bounded truncation without reading session diagnostics.

## Prior supervisor increment - M6.2 (2026-12-18, prior HEAD a3233ae)
- Started clean on feature/ai-commander; read root instructions/all seven feature
  documents and inspected status/diff/history. No interrupted changes or ownership
  ambiguity. Completed one focused task, M6.2; M6 gate remains open.
- Added opt-in commander/order-dispatcher.js and createFloorOrderDispatcher.
  Each synchronous dispatch validates fresh live state before applying independent
  accepted entries to existing matching scoped executors. Missing/disposed/wrong-
  scope executors reject UNAVAILABLE_EXECUTOR. No automatic setup or network.
- Ordered APPLIED/UNCHANGED/REJECTED records carry local task ID or fixed reason
  for M11 logging. Omitted/invalid/duplicate NPC tasks remain intact. Existing
  normalized active orders keep task/progress; changed orders preserve COMBAT.
  Valid empty/all-rejected envelopes update intent; malformed/stale input retains
  it. Disposal clears intent and seals dispatch. New epoch setup remains M7.
- Three actual-game VM fixtures cover mixed/empty/malformed updates, reason
  codes, death/lifecycle checks, unavailable/mismatched executors, three retained
  SEARCH visits, exact PATROL snapshots, actual combat firing and terminal reuse.
- Focused PowerShell: `node.exe --test --test-name-pattern='order dispatcher' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='order dispatcher' tests/baseline.test.cjs`.
  First run: exit 1, 2 passed/1 failed (3634ms): injected visual sight was still
  active in terminal MOVE fixture. Added the legitimate sight-loss signal before
  assignment; rerun exit 0, 3 passed/0 failed, 4401ms. No runtime fix needed.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 97 passed/0 failed, 150027ms. No runtime/test edits after this run.
- Reviewed runtime/new module/test and documentation diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS/PROGRESS updated; changes left unstaged for host checkpoint.
- Limits: synchronous opt-in dispatch only; async token/timeout/supersession
  isolation remains M6.3, automatic wiring M7, persistence of decision records
  M11. No browser playthrough/visual/audio/provider claims. No blocker, Git writes,
  secrets, external/paid requests, global changes, deployment or background service.
- Next exact action: M6.3 add client-owned request tokens tied to session/floor,
  decision ID and snapshot version; invalidate on timeout/cancel/supersession and
  lifecycle. Reject stale responses before task or intent mutation; allow changed
  observation revisions when current targets are still valid. Test mock delayed
  responses deterministically before building the M7/M8 async pipeline.

## Prior supervisor increment - M6.1 (2026-12-18, prior HEAD ec6222e)
- Started clean on feature/ai-commander; read root instructions/all seven feature
  documents and inspected status/diff/history. No interrupted work or ownership
  ambiguity. Completed one focused task, M6.1; M6 gate remains open. All changes
  remain unstaged for the host Supervisor; no Git metadata writes.
- Added commander/order-validator.js: bounded strict JSON envelope parsing,
  canonical six-command normalization, independent accepted/rejected entries,
  reject-all duplicate NPC groups, live floor/alive identity, legal target and
  authorized unexpired clue checks. Invalid whole envelopes expose a fixed code;
  per-order diagnostics retain only index/optional enemyId/reason. No task changes.
- Opt-in createFloorOrderValidator checks the executor's actual shortest route
  and static local geometry using existing bounded planners on copied actors and
  open door copies. Includes doorway recovery, physical doors/swept portal legs,
  legal endpoint checks, SEARCH points and nearest allowed PATROL entry. Never
  ticks a probe, opens a live door, installs a route or reads hidden player truth.
- Five unit fixtures cover parsing/bounds, copied six-command normalization,
  invalid shapes/types/targets/radii, partial/empty output, duplicate groups,
  live identity and authorized clue age/copying. Three game-VM fixtures cover
  closed-door routes, unchanged live task/route/world, hidden-player independence,
  disconnected/missing-door/blocked geometry, actual hearing registry/expiry,
  dead/removed/other-floor NPCs, doorway recovery and lifecycle invalidation.
- Focused PowerShell: `node.exe --test tests/order-validator.test.cjs`.
  Git Bash: `node.exe --test tests/order-validator.test.cjs`.
  Exit 0, 5 passed, 0 failed, 659ms.
- VM PowerShell: `node.exe --test --test-name-pattern='order validator' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='order validator' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 2881ms.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 94 passed, 0 failed, 144032ms. Review found generated clue IDs can
  exceed 128 chars because they include the complete scope. Removed that clue-ID
  limit (whole response still capped at 128KiB), added regression and reran the
  five unit tests: same PowerShell/Git Bash unit command, exit 0, 5/5, 265ms.
  No game-adapter changes after full suite; this final clue-policy adjustment is
  covered by the focused rerun. No failed tests in this increment.
- Reviewed runtime/test/new module and documentation diff; PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS and PROGRESS updated for host checkpoint.
- Limits: validation only; no dispatch, accepted-intent storage or active request
  correlation yet. Static conservative geometry may reject tight/alternate paths;
  transient actor occupancy stays execution-time bounded navigation. No complete
  browser playthrough, visuals/audio or provider claims. No blocker, external or
  paid requests, secrets, services, global changes, deployment or Git writes.
- Next exact action: M6.2 add partial dispatcher over fresh validator results and
  existing taskExecution.assign; preserve absent/invalid NPC tasks, identical
  active SEARCH/PATROL progress and live COMBAT. Return sanitized per-entry
  APPLIED/UNCHANGED/rejected reasons for M11 logging, and preserve intent on whole
  envelope rejection. M6.3 then binds dispatch to local session/floor/request
  tokens and rejects stale responses before any assignment or intent update.

## Prior supervisor increment - M5.3 (2026-12-18, prior HEAD 6554851)
- Started clean on feature/ai-commander; inspected Git status/diff/history,
  root instructions and all seven feature docs. Prior M5.2 work is in the host
  checkpoint; no unfinished changes or ownership ambiguity. Completed one task,
  M5.3; M5 simulation gate closed. Changes left unstaged for host checkpoint.
- Added opt-in commander/session-log.js: schemaVersion 1, session-scoped copied
  reports, floor segments including revisits, active-roster/scope validation,
  new-session isolation and sealed readable snapshots. Shared pure sanitizer
  extracted from report bus so every existing typed event uses the same whitelist.
  No hidden source/debug/engine objects enter this boundary.
- Bounds default to 5000 retained events/8MiB UTF-8, including preserved floor
  metadata and envelope allowance. Oldest events evict with dropped count;
  oversized events reject without erasing retained records. Floor metadata caps
  at 5000 segments and the byte budget, returning CAPACITY on exhaustion. Dedupe
  covers retained event IDs only; the bus remains full-floor dedupe authority.
  DECISIONS documents this bounded-storage choice and caller responsibilities.
- Three new unit fixtures cover every report family, copied whitelist boundaries,
  stale/unknown/malformed/duplicate rejection, floor retention, session reset,
  closure, eviction/drop counters, multibyte UTF-8 limits and metadata capacity.
  Extended real-game CurrentState hearing/task fixture to fan out reports into
  both sinks, preserving diagnostics while fresh revisit memory stays empty.
- Focused PowerShell: `node.exe --test tests/session-log.test.cjs tests/report-bus.test.cjs`.
  Git Bash: `node.exe --test tests/session-log.test.cjs tests/report-bus.test.cjs`.
  Exit 0, 6 passed, 0 failed, 143ms.
- VM PowerShell: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Exit 0, 2 passed, 0 failed, 1621ms.
- Full PowerShell: `node.exe --test tests/*.test.cjs`.
  Git Bash: `node.exe --test tests/*.test.cjs`.
  Exit 0, 86 passed, 0 failed, 105689ms. No runtime/test edits after full run.
- Reviewed new source/tests and existing runtime/report/harness changes plus
  documentation diff. PowerShell: `git diff --check`; Git Bash:
  `git diff --check` - exit 0, line-ending warnings only. TASKS/PROGRESS updated.
- Limits: opt-in API only; M7 must create/close logs and fan out drained reports
  during the automatic lifecycle. M11 adds decision/result records, settlement
  UI and export. No complete browser session/visual/audio verification claimed.
  No blocker, Git writes, external/paid requests, secrets, background services,
  global setting changes or deployments.
- Next exact action: M6.1 build envelope parser (whole-response structural errors
  versus per-order errors), validate against live enemy identity, actual graph/
  geometry and authorized unexpired clue registry. Reject all conflicting orders
  for a duplicate enemy while keeping other independent valid orders. Reuse task
  normalization; preserve assignments on rejection. Dispatch is M6.2, request
  correlation/invalidation M6.3. Use deterministic local fixtures only.

## Latest supervisor increment - M5.2 (2026-12-18, prior HEAD 1783550)
- Resumed on feature/ai-commander with unfinished M5.2 changes in
  commander/current-state.js, tests/current-state.test.cjs and
  tests/baseline.test.cjs. Inspected status, history and full diff; all changes
  consistently implement the next unchecked task. Preserved them without
  overwriting or discarding work. Read root instructions and all feature docs.
- Floor memory retains sanitized EventHistory, clue records marked expired at
  15s simulation age (configurable), and historical complete/incomplete searches.
  advance ages data without needing a report. selectRelevant returns copied
  bounded selections (40 events/20 clues/25 searches); retained records are not
  deleted. Deterministic delayed/tied clue handling and selection rules are
  documented in DECISIONS. No hidden truth or session-log input introduced.
- Three added unit fixtures cover expiration boundaries/tuning, copied history/
  selections, flood bounds, delayed/tied events, atomic rejection and fresh scopes.
  Added actual-game VM fixture consumes real hearing/MOVE completion reports,
  verifies expiry and seals old epoch memory on lifecycle invalidation/revisit.
- Focused PowerShell: `node.exe --test tests/current-state.test.cjs`.
  Git Bash: `node.exe --test tests/current-state.test.cjs`.
  Exit 0, 8 passed, 0 failed, 152ms.
- Focused PowerShell: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Exit 0, 2 passed, 0 failed, 2404ms.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs tests/current-state.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs tests/current-state.test.cjs`.
  Exit 0, 83 passed, 0 failed, 127781ms. Runtime/tests unchanged after this run.
- Reviewed full source/test and documentation diffs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending
  warnings only. Completed one task (M5.2); TASKS/PROGRESS updated, changes
  left unstaged for the host. No blocker, Git metadata writes, external/paid
  requests, secrets, background processes, global changes or deployments.
- Limits: opt-in memory API; automatic refresh/report drain remains M7. The
  selector bounds entries; M7 must additionally enforce the 64KiB context cap
  and avoid passing full diagnostic snapshots/history into requests. Session
  log retention remains M5.3/M11; browser playthrough remains M12.
- Next exact action: M5.3 implement a minimal copied/whitelisted whole-session
  diagnostics event sink with scoped floor segments and the audited 5000-record/
  8MiB bounds/drop accounting. Test cross-floor retention, new-session reset,
  duplicate/stale rejection and isolation from tactical memory. Extend decision
  records, UI/export later in M11. No external approval needed for this task.

## Latest supervisor increment - M5.1 (2026-12-18, prior HEAD 9a890e6)
- Started clean on feature/ai-commander; inspected root instructions, all seven
  feature documents and Git status/diff/history. No unfinished changes or ownership
  ambiguity. Completed one task, M5.1; M5 gate remains open.
- Added commander/current-state.js with copied/whitelisted topology, own agents,
  tasks (without local progress), observer state, latest legitimate observation,
  snapshotAt and revision. Reuses report bus validation/deduplication and exported
  task-order normalization. No engine player object or session log input.
- Multiple live observers aggregate independently; a loss cannot clear another
  observer. Transition ordering uses report time; LKP uses observedAt. Stable
  equal-time ties are documented in DECISIONS. Death removes active sight and
  prevents resurrection; delayed damage cannot roll back newer own snapshots.
  Sound and negative search findings do not change global visual knowledge.
- Opt-in createFloorCurrentState/ownAgentSnapshots adapters copy actual room.links,
  staircase destinations and exit positions, converting floor pixels to room-local
  pixels. Existing aim maps to COMBAT. Navigation epoch/current floor guard seals
  updates after lifecycle invalidation. No automatic tick/drain wiring yet (M7).
- Five unit tests cover aggregation, delayed/tied reports, terminal death,
  atomic roster refresh, whitelist/copy isolation, damage ordering, malformed/map/
  identity/time rejection and fresh epochs. Actual-game VM fixture verifies real
  map/stairs/exit/agent task conversion, strict visual reports, hidden player
  changes leaving knowledge unchanged and lifecycle sealing.
- Focused PowerShell: `node.exe --test tests/current-state.test.cjs`.
  Git Bash: `node.exe --test tests/current-state.test.cjs`.
  Exit 0, 5 passed, 0 failed, 308ms.
- Focused PowerShell: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='CurrentState' tests/baseline.test.cjs`.
  Exit 0, 1 passed, 0 failed, 1155ms. Initial fixture runs failed from assuming
  the starting floor had an exit and incorrect player/reset identifiers; corrected
  to explicit floor 1, game.player and invalidateEnemyRoutes. No existing game
  behavior changed to accommodate the fixture. Review corrected legacy combat
  mapping from nonexistent combat state to the actual aim state before full run.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs tests/current-state.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs tests/current-state.test.cjs`.
  Exit 0, 79 passed, 0 failed, 95204ms. Runtime/tests unchanged after full run.
- Reviewed new module/tests and runtime/normalizer/harness/decisions/test-plan/
  checklist/checkpoint diff. PowerShell: `git diff --check`; Git Bash:
  `git diff --check` - exit 0, line-ending warnings only. Changes remain unstaged
  for host checkpoint; no Git metadata writes or background processes.
- Limits: this is opt-in CurrentState only; accepted sound/search reports are
  validated but not retained here until M5.2 adds history/clues/search records.
  Do not drain live reports into it for the full pipeline before that work.
  Automatic floor setup remains M7, browser visuals/input/audio/playthrough M12.
  No blockers, external/paid requests, secrets, global changes or deployments.
- Next exact action: M5.2 extend the same sanitized acceptance boundary with
  floor EventHistory, copied clue records marked expired at the audited 15s age,
  search records and bounded relevant selection. Retain expired clues/history,
  reject old epochs and test floor reset without reading prior session logs.

## Latest supervisor increment - M4.4 (2026-12-18, prior HEAD 8ec6b28)
- Started clean on feature/ai-commander; read root instructions and all seven
  feature documents, inspected status/diff/history. No unfinished work or ownership
  ambiguity. Completed one task, M4.4; M4 simulation gate closed. Changes remain
  unstaged for the host Supervisor; no Git metadata writes.
- Strict vision delivers each latest actual observation directly to the same
  NPC's matching live executor, independent of report coalescing/drains. Loss
  freezes that observation and starts bounded pursuit/local search immediately.
  Matching opt-in NPCs use strict sight to select existing combat firing/turning;
  legacy alert/grace cannot track hidden movement or delay the loss reaction.
  Ordinary NPC combat retains its existing path. No backend or network required.
- Hearing publishes accepted clues before offering only their authorized estimate
  to local arbitration. Combat/pursuit/active investigation ignore new reactions
  while still reporting detections; no sound queue or per-frame resampling.
  Session/floor/death/disposal checks prevent stale or cross-NPC delivery.
- Three actual-game VM fixtures verify acquisition/coalesced latest LKP/loss,
  identical pursuit/recovery traces for different hidden player locations,
  bounded local search and task resumption, reacquisition with actual firing,
  sound estimate targeting/completion, priority/ignored reports, same-task
  persistence, pause, observer/scope isolation, replacement, death and floor reset.
- Focused PowerShell: `node.exe --test --test-name-pattern='real perception' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='real perception' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 3165ms. No failed test runs.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs`.
  Exit 0, 73 passed, 0 failed, 86928ms. Runtime/tests unchanged after full run.
- Reviewed runtime/test/decision/test-plan/checkpoint diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS and PROGRESS updated; all changes left unstaged.
- Limits: opt-in components; automatic floor initialization remains M7, memory
  M5 and full browser visuals/input/audio/playthrough M12. No external/paid
  requests, secrets, deployment, global settings or background services. No blocker.
- Next exact action: M5.1 implement a copied/whitelisted floor CurrentState with
  actual link/exit topology and own-agent snapshots. Aggregate live observers
  without one observer's loss clearing another; choose newest legitimate
  observedAt with deterministic ties, clear active observers on death, reject
  stale identity/events and test out-of-order reports without hidden player data.

## Latest supervisor increment - M4.3 (2026-12-18, prior HEAD d57c147)
- Started clean on feature/ai-commander; read AGENTS and all seven feature docs,
  inspected status/diff/history. No unfinished work or ownership ambiguity.
  Completed one task, M4.3; M4 gate remains open. Changes unstaged for host.
- Added typed commander/report-bus.js with whitelisted copied payloads, scoped
  enemy roster, duplicate/floor/session rejection and timestamp validation.
  Pending delivery caps at 5000 with drop accounting; dedupe retains accepted
  IDs for the floor. Disposal seals publishing but preserves the final drain.
- Opt-in enableFloorReports imports existing sensor pending seams and receives
  new sensor reports synchronously. Task finish emits only on accepted terminal
  transition; SEARCH reports historical complete/incomplete results. Bounded
  pursuit/search and sound outcomes emit once, including interruption. Actual
  HP loss and lethal death report before executor disposal; no legacy lastSeen,
  raw sound source or hidden player fields are copied. Lifecycle seals old bus.
- Three bus unit tests exercise all typed families, whitelist/copy isolation,
  invalid/future reports, duplicate/stale/unknown identity rejection and bounds.
  Three actual-game VM fixtures cover sensor import/publication, MOVE terminal
  results, SEARCH completion/failure, sound/local-search outcomes, replacement,
  lethal damage and final drain. Initial reaction fixture needed enough ticks
  for return-to-LKP after fallback movement; initial blocked-search fixture used
  wrong furniture shape. Corrected fixtures; no runtime fix for either failure.
- Focused PowerShell: `node.exe --test tests/report-bus.test.cjs`.
  Git Bash: `node.exe --test tests/report-bus.test.cjs`.
  Exit 0, 3 passed, 0 failed, 126ms.
- Focused PowerShell: `node.exe --test --test-name-pattern='typed reports' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='typed reports' tests/baseline.test.cjs`.
  Final exit 0, 3 passed, 0 failed, 2867ms.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs tests/report-bus.test.cjs`.
  Exit 0, 70 passed, 0 failed, 89050ms. Runtime/tests unchanged after full run.
- Reviewed runtime, new module/tests, test-plan/decisions/tracking diff.
  PowerShell: `git diff --check`; Git Bash: `git diff --check` - exit 0,
  line-ending warnings only. TASKS/PROGRESS updated; changes left unstaged.
- Limits: opt-in report transport only; consumers must drain regularly. M5 owns
  tactical memory/history and observer removal; M4.4 still must feed actual
  sensor data into local reactions. Browser pixels/input/audio and complete
  playable sessions remain unverified. No blocker, external/paid requests,
  secrets, Git metadata writes, deployment, global settings or background service.
- Next exact action: M4.4 connect strict visual sensor state (including latest
  observation between coalesced reports) and authorized hearing clues to the
  existing executor. Test acquisition/loss/reacquisition, priority, ignored-sound
  reporting, frozen hidden-motion-independent pursuit and death/floor isolation.

## Latest supervisor increment - M4.2 (2026-12-18, prior HEAD 95a9504)
- Started clean on feature/ai-commander; read root instructions and seven feature
  documents, inspected status/diff/history. No unfinished work or ownership ambiguity.
  Completed one task; M4 gate remains open. All changes unstaged for host checkpoint.
- Opt-in hearing sensors now receive actual moved sprint emissions at 500ms cadence,
  dash once per activation and successful player gunfire once per shot. Walk, knife,
  empty magazine and cooldown attempts are silent. Audio playback remains separate.
- Uses audited 360/750px ranges, distance exponent 1.4, furniture multiplier .5,
  walls/closed-door blocking and .1 threshold. Four deterministic RNG draws produce
  independent Gaussian axes once per listener/emission. Sigma uses received strength.
  Legal estimates retain room-local coordinates only; projection checks at most 81
  candidates within 60px of the sample, never substitutes the true source. Failure
  records sanitized NO_LEGAL_ESTIMATE/time. Reports/diagnostics cap at 64 each.
- Four actual-game VM fixtures cover action hooks/cadence, medium/high strength,
  threshold/furniture, actual closed/open doors, explicit Gaussian axes, no repeated
  sampling, payload whitelist, off-map/obstacle projection and skip, configuration
  validation before sensor replacement, pause/death/replacement/lifecycle disposal.
- Focused PowerShell: `node.exe --test --test-name-pattern='hearing sensor' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='hearing sensor' tests/baseline.test.cjs`.
  Final exit 0, 4 passed, 0 failed, 3598ms. Initial 3-test run failed the cadence
  fixture at a floating-point boundary; checked just beyond 500ms, then 3/3 passed.
  Added edge fixture initially failed twice: expected 15px then 30px while passing
  empty blockers. Corrected to actual wall geometry; final four fixtures pass.
- Interim full suite: 63/63 passed, 75645ms. Review then bounded projection loops
  explicitly and added configuration/off-map fixture. Final full PowerShell:
  `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 64 passed, 0 failed, 81895ms. Runtime/tests unchanged after final run.
- Reviewed runtime/tests/decisions/test-plan/tracking diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS/PROGRESS updated. No Git metadata writes, external/paid requests,
  secrets, global settings, deployment or background processes.
- Limits: opt-in hearing report seam only; shared typed bus/deduplication M4.3,
  real autonomous sensor consumption M4.4 and balance M12 remain. No browser
  visuals/audio/input or full playable-session verification claimed. No blocker.
- Next exact action: M4.3 build scoped typed report bus, dedupe/stale-epoch checks,
  consume visual/hearing pending seams and emit task outcomes, damage/death,
  local-search/sound-investigation completion exactly once. Preserve terminal
  outcomes through disposal so death reporting cannot be lost. Test payload
  whitelist, duplicate/stale rejection and real executor/combat outcomes.

## Latest supervisor increment - M4.1 (2026-12-18, prior HEAD 4703556)
- Started clean on feature/ai-commander; read root instructions and all seven
  feature docs, inspected Git status/diff/history. No unfinished changes or
  ownership ambiguity. Completed one focused task; M4 gate remains open.
- Added opt-in enableEnemyVision sampled by the real whole-floor enemy loop
  before combat turning. Reuses strict 300px/120-degree/occlusion sight, excludes
  legacy alerted/lastSeen damage data and omits weapon/hidden player properties.
  Copies room-local visual data and trusted session/floor/enemy identity.
- SPOTTED includes reacquisition, visible updates coalesce at configurable 250ms,
  and LOST preserves the last actual observation/time even between reports.
  Unique sensor/sequence event IDs, copied snapshots/reports, per-observer state,
  pause freeze and death/replacement/reset/menu disposal are covered. Pending
  reports are a bounded 64-entry drain seam with dropped count, not floor history;
  M4.3 must consume it into the shared bus, M4.4 wires real reactive behavior.
- Three actual-game VM fixtures cover cone/range/furniture, actual closed/open
  doors, acquisition/loss/reacquisition, frozen loss after hidden movement,
  coalescing, local coordinates, identity/copy isolation, independent observers,
  pause/resume, bounded buffering and stale lifetime disposal.
- Focused PowerShell: `node.exe --test --test-name-pattern='strict visual sensor' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='strict visual sensor' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 2326ms. No failing test runs.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 60 passed, 0 failed, 66892ms. Runtime/tests unchanged after full run.
- Reviewed runtime/test/decision/test-plan/tracking diffs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS and PROGRESS updated; all changes unstaged for host checkpoint.
- No blocker, Git metadata writes, external/paid requests, secrets, deployment,
  global setting changes or background services. Browser visuals/input/audio and
  full playable sessions remain unverified. Ordinary NPC combat is unchanged.
- Next exact action: M4.2 add actual sprint cadence/dash/gunfire emissions with
  configured attenuation, threshold, independently sampled Gaussian axes and
  legal estimate projection; walking/knife remain inaudible. Use deterministic
  RNG, test once-per-listener/emission sampling and absence of raw source fields.

## Latest supervisor increment - M3.4 (2026-12-18, prior HEAD b1cf1a5)
- Completed two tasks this session: M3.3 and M3.4. M3 fixture-driven simulation
  gate closed; no claim of real sensor/report integration or browser playthrough.
- Changed valid assignments now end live pursuit/local-search reactions with
  INTERRUPTED/NEW_TASK, as sound already does, invalidating old navigation.
  Identical orders and normalization failures preserve reaction/task state.
  Authorized visual history and COMBAT priority remain; later actual loss may
  initiate a new pursuit. Task resume always reads the latest effective task.
- Added a three-reaction matrix for changed/identical/invalid orders, cancellation
  to fallback, and active death/lifecycle disposal with saved-route immobility.
  Integrated sound fixture retains three SEARCH visits, resumes that assignment,
  preserves actual local combat firing across two task replacements, then resumes
  only the newest task after bounded pursuit/local search.
- Initial focused run: exit 1, 1 passed/1 failed, 2846ms. Fixture used nonexistent
  game.bullets; corrected to the existing game.effects enemy-shot records.
  Focused rerun: exit 0, 2 passed, 0 failed, 2880ms. After strengthening active
  death/lifecycle matrix, final focused run: exit 0, 2 passed, 0 failed, 2939ms.
  PowerShell: `node.exe --test --test-name-pattern='changed orders end|sound interruption retains' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='changed orders end|sound interruption retains' tests/baseline.test.cjs`.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 57 passed, 0 failed, 56789ms. Runtime/tests unchanged after this run.
- Reviewed source/test/decision/test-plan and tracking diffs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS/PROGRESS updated; changes left unstaged for host checkpoint.
- No blocker, Git metadata writes, secrets, network/paid requests, deployment,
  global changes or background services. Actual hearing, strict vision/report
  wiring remain M4; browser pixels/input/audio and full sessions unverified.
- Next exact action: M4.1 derive opt-in per-enemy observations from strict
  inEnemyVision only, emit acquisition/reacquisition/loss and 250ms coalesced
  updates with session/floor identity. Exclude legacy alerted/lastSeen damage
  data; test cone/range/occlusion, frozen loss point, pause and death/lifecycle.
  Build the narrow visual event seam for later M4.3 typed report-bus integration.

## Latest supervisor increment - M3.3 (2026-12-18, prior HEAD b1cf1a5)
- Started clean on feature/ai-commander; read root instructions/seven feature
  documents, inspected status/diff/history. No interrupted work or ownership ambiguity.
- Added trusted observeSound seam: whitelist/copy estimated room-local point,
  clue identity/type/time; reject malformed, future, expired and unknown-room data.
  Never read the emitter or hidden player location. Preserve higher-priority
  combat/pursuit/local search; do not queue sounds received while ineligible.
- Navigate with existing bounded routeEnemy, observe for 3 active seconds and
  cap total execution at 20 active seconds. Pause/combat suspend execution;
  vision or a changed task interrupts sound, identical active orders preserve it.
  Copied outcome retained for M4 reporting; task/fallback resumes after termination.
- Three actual-game fixtures verify cross-room speed/clearance, identical traces
  under different hidden player positions, input/snapshot isolation, priority,
  pause, same-task identity, replacement/reacquisition, invalid/expired clues,
  bounded UNREACHABLE/STUCK/timeout and death/lifecycle stale-route disposal.
- Focused PowerShell: `node.exe --test --test-name-pattern='sound reaction' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='sound reaction' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 2937ms.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 55 passed, 0 failed, 52785ms; no failed runs.
- Reviewed runtime/tests and tracking/decision diff. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0, line-ending warnings only. Changes unstaged.
  No Git metadata writes, external requests, secrets, paid APIs or background services.
- Limits: trusted sensor fixture seam only; real hearing/vision and typed reports
  remain M4. Browser pixels/input/audio and complete playable sessions unverified.
  No blocker. Next: M3.4 cancel pursuit/local search on changed orders and verify
  latest-task resume, retained SEARCH visits, combat priority and lifecycle disposal.

## Latest supervisor increment - M3.2 (2026-12-18, prior HEAD 6972702)
- Started clean on feature/ai-commander; read AGENTS and all seven feature
  documents, inspected status/diff/history. No unfinished changes or ownership
  ambiguity. Completed one task, M3.2; M3 gate remains open.
- Opt-in executor now accepts trusted observeVisual observations, copying only
  room-local position and observedAt. Rejects malformed/unknown/future/non-newer
  observations atomically. Loss freezes the last legitimate point; repeated loss
  cannot restart pursuit. No legacy lastSeen/damage data populates this state.
- Pursuit reuses bounded collision-safe routeEnemy across rooms with a 20s active
  cap. Arrival scans in place at normal turn speed for 4s; completion/unreachable/
  timeout outcomes remain in a copied getReaction snapshot for M4 reporting.
  No hidden target refresh or independent room expansion. Pause/combat suspend
  execution; reacquisition clears reaction navigation and preserves combat priority.
- Three actual-game VM fixtures cover copied observations/snapshots, identical
  trajectories under different hidden player positions, physical cross-room speed/
  clearance, malformed/stale data, bounded blocked/STUCK/timeout cases, stable
  results, reacquisition, three retained SEARCH visits, same-order identity,
  task resumption, pause, death and lifecycle disposal.
- Focused PowerShell: `node.exe --test --test-name-pattern='LKP' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='LKP' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 3118ms. No failed runs this increment.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 52 passed, 0 failed, 49410ms. Runtime/tests unchanged after this run.
- Reviewed runtime/test and decision/tracking diffs. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0 (line-ending warnings only). TASKS/PROGRESS
  updated; changes left unstaged for host checkpoint. No Git metadata writes,
  external requests, secrets, paid APIs, global changes or background services.
- Limits: trusted fixture sensor seam only. Actual vision/report wiring remains
  M4; autonomous sound execution M3.3 and new-order reaction cancellation M3.4.
  Browser pixels/input/audio and complete playable sessions remain unverified.
  No blocker. Next exact action: M3.3 accept copied authorized sound estimates,
  preserve higher-priority pursuit/search/combat, bound navigation/observation,
  and test interruption, estimate isolation, timeout and effective-task resumption.

## Latest supervisor increment - M3.1 (2026-12-18, prior HEAD ab756d4)
- Started clean on feature/ai-commander; read root instructions and seven feature
  documents, inspected status/diff/history. No interrupted work or ownership
  ambiguity. Completed one small task, M3.1; M3 gate remains open.
- Added pure commander/behavior.js priority selector with boolean eligibility:
  COMBAT > PURSUE > LOCAL_SEARCH > SOUND_INVESTIGATION > ASSIGNED_TASK >
  FALLBACK_PATROL. It retains no targets/observations or queued reactions.
- Opt-in enableEnemyTasks accepts trusted synchronous getReactions as its fifth
  argument (default empty). Reaction eligibility suspends task/fallback ticks,
  preserving effective assignment/progress. Existing combat/alert grace still
  execute first and bypass lower-priority callback reads; no observation is
  inferred from legacy alerted/lastSeen data. Ordinary NPC behavior is unchanged.
- Two unit tests cover all 32 eligibility combinations, input isolation, invalid
  booleans and stateless selection. Actual-game VM fixture verifies competing
  reactions, stationary interrupted task/progress, identical assignment, pause,
  actual combat firing, replacement during combat, latest-task/fallback resume
  and death disposal. Browser module loading harness updated for fifth script.
- Focused PowerShell: `node.exe --test tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/behavior.test.cjs`.
  Exit 0, 2 passed, 0 failed, 80ms.
- Focused PowerShell: `node.exe --test --test-name-pattern='behavior arbitration' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='behavior arbitration' tests/baseline.test.cjs`.
  Exit 0, 1 passed, 0 failed, 787ms. No failed test runs this increment.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs tests/behavior.test.cjs`.
  Exit 0, 49 passed, 0 failed, 46306ms. Runtime/tests unchanged after this run.
- Reviewed runtime, new module/tests, decision and tracking diffs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0 (line-ending warnings
  only). TASKS/PROGRESS updated; changes left unstaged for host checkpoint.
- Limits: eligibility injection is a trusted test/integration seam, not a
  reaction executor or external order interface. Bounded pursuit/local search
  and sound execution remain M3.2/M3.3; new-order reaction cancellation M3.4;
  actual sensor/report wiring M4. Browser pixels/input/audio and full playthrough
  remain unverified. No blocker, Git metadata writes, external requests, secrets,
  paid APIs, deployment, global changes or background services.
- Next exact action: M3.2 add copied per-enemy authorized visual observations
  and frozen LKP; route only to that point with 20s pursuit cap, then bounded
  4s local search. Test hidden-player motion independence, cross-room pursuit,
  reacquisition, unreachable/timeout and latest effective task resumption.

## Latest supervisor increment - M2.6 (2026-12-18, prior HEAD 15adaa5)
- Started clean on feature/ai-commander; read instructions and all seven feature
  documents, inspected Git status/diff/history. No interrupted work or ownership
  ambiguity. Completed one task, M2.6; M2 simulation gate closed.
- Task-enabled enemies now explicitly patrol the room currently occupied when
  no effective assignment exists. Fallback creates no task, preserves terminal
  snapshots, uses bounded collision-safe routes and portal recovery, and releases
  terminal routes. Up to 12 legal local target samples; 0.2s wait after arrival,
  1s after failure, using active simulation time. No legacy bounds snapping.
- Existing combat/sensing remains first; replacement invalidates fallback routes,
  pause freezes execution, death/lifecycle disposal seals old references.
  getBehavior exposes last selected COMBAT/ASSIGNED_TASK/FALLBACK_PATROL, null
  after disposal, as a hook for M3. No full reactive FSM claimed yet.
- Three new actual-game VM fixtures cover fallback before assignment and after
  MOVE/SEARCH/INVESTIGATE completion/failure/cancellation, current-room confinement
  after cross-room transit, speed/clearance, combat/IDLE replacement, pause,
  lifecycle disposal, doorway cancellation and bounded living-actor blockage.
- Focused PowerShell: `node.exe --test --test-name-pattern='fallback' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='fallback' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 5605ms. Then strengthened missing-clue and blocked
  route setup checks; these passed in both full suite runs.
- Initial full suite: exit 1, 44 passed/2 failed, 82079ms. Older SEARCH/PATROL
  terminal fixtures expected no movement after failure. Updated them to require
  immutable failed-task snapshots and legal current-room fallback movement,
  matching the approved M2.6 requirement. No runtime change after initial run.
- Final PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 46 passed, 0 failed, 83696ms. Runtime/tests unchanged after this run.
- Reviewed runtime/test/decision/test-plan/tracking diffs. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings
  only. TASKS and PROGRESS updated; all changes unstaged for host checkpoint.
- No blocker, network/provider requests, secrets, paid APIs, background services
  or Git metadata writes. Opt-in simulation/VM evidence only; ordinary NPC patrol
  remains unchanged. Browser pixels/input/audio and full playthrough unverified.
  Typed reports remain M4; real clue registry remains M4/M5.
- Next exact action: M3.1 introduce deterministic behavior arbitration using
  authorized injected sensor fixtures: COMBAT > PURSUE > LOCAL_SEARCH >
  SOUND_INVESTIGATION > ASSIGNED_TASK > FALLBACK_PATROL. Reuse the executor's
  interruption/resume hooks and keep existing local combat; implement actual
  bounded pursuit/sound executors in M3.2/M3.3, real sensor wiring in M4.

## Latest supervisor increment - M2.5 (2026-12-18, prior HEAD 9a4da3c)
- Completed M2.4 and M2.5 this session. M2 gate remains open for M2.6.
- INVESTIGATE uses an injected trusted floor-scoped clue lookup, default empty.
  It copies only ID/estimated room-local position once, rejects malformed,
  unknown, future or >=15s-old/expired clues, navigates with existing collision
  handling, then observes for 3 active seconds. Total execution is capped at 20s;
  pause/combat freeze timers. Same orders preserve progress, replacement clears
  routes, and death/lifecycle invalidation uses the existing executor hooks.
- Three actual-game fixtures verify cross-room estimated-point arrival and
  whitelist copying, registry mutation isolation, persistent observation progress,
  pause/combat/same-order/replacement, lifecycle disposal, unknown/expired/bad
  clues, unreachable points, living-actor STUCK and total timeout. No raw source
  or player state is read to resolve an investigation target.
- Focused PowerShell: `node.exe --test --test-name-pattern='INVESTIGATE' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='INVESTIGATE' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 5831ms; no failed INVESTIGATE runs.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 43 passed, 0 failed, 80701ms. No runtime/test changes after this run.
- Reviewed runtime/tests and decision/tracking diffs. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0, line-ending warnings only. TASKS and
  PROGRESS updated; all changes left unstaged for host checkpoint.
- No blocker, network/provider requests, secrets, paid APIs, background services
  or Git metadata writes. This is opt-in offline/VM verification; real hearing,
  typed reports/registry and full reactive arbitration remain M3-M5, browser
  pixels/input/audio remain unverified. No live integration claims.
- Next exact action: M2.6 verify fallback before assignment and after each finite
  task's completion/failure/cancellation, current-room anchoring after cross-room
  travel and doorway termination, bounded recovery and continued local sensing.
  Preserve effective-task progress and expose behavior hooks for M3.

## Latest supervisor increment - M2.4 (2026-12-18, prior HEAD 9a4da3c)
- Started clean on feature/ai-commander; inspected status/diff/history and read
  AGENTS and all seven feature docs. No interrupted work or ownership ambiguity.
- PATROL enters the nearest reachable member of the actual graph-radius set,
  cycles collision-validated local points and chooses least-visited allowed
  neighbors. Radius zero repeats locally. Patrol legs use single allowed edges;
  progress survives combat and identical orders; replacement invalidates routes.
  Impossible geometry, topology changes and living blockers fail boundedly.
- Focused PowerShell: `node.exe --test --test-name-pattern='PATROL' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='PATROL' tests/baseline.test.cjs`.
  Final exit 0, 3 passed, 0 failed, 9495ms. Two prior runs each had 2 pass/1 fail:
  corrected fixture counter initialization, then placed its visible player inside
  the room rather than behind a wall. No production fixes needed for these failures.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 40 passed, 0 failed, 73930ms. Reviewed runtime/test diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` - exit 0, line-ending warnings only.
- TASKS and PROGRESS updated; changes unstaged for host checkpoint. No Git writes,
  network, secrets, paid APIs or background services. Simulation/VM evidence only;
  browser pixels/input/audio remain unverified. Typed reports remain M4.
- Next: M2.5 bounded INVESTIGATE from a temporary injected authorized clue registry;
  resolve/copy estimated room-local position only, reject unknown/expired clues,
  test arrival/observation, interruptions, timeout, replacement and route failure.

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
### M1.1 — structural room graph
- Added commander/room-graph.js: pure snapshot of integer-ID room.links, stable
  numeric neighbor ordering, BFS path/distance/radius, explicit null for unknown
  or disconnected routes, range validation and topology validation. Copies input
  and output arrays; supports directed edges without manufacturing reverse links.
- Loaded as a classic script before the game, also CommonJS-exported for tests.
  Baseline VM now loads that exact browser script before the unchanged inline
  game. No task controller or NPC movement consumes the graph yet.
- Five unit tests cover irregular links/radii 0–2, same/unknown/disconnected rooms,
  malformed IDs/topology/radii, snapshot isolation, rebuild, cycles/directed edges
  and deterministic shortest-path ties. Generated-floor integration checks all
  625 room pairs against real links and closed/open-door structural equivalence.
- PowerShell: `node.exe --test tests/baseline.test.cjs tests/room-graph.test.cjs`
  — exit 0, 12 passed, 0 failed, 25246ms.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/room-graph.test.cjs`.
- Reviewed graph source/tests and runtime/harness diff; `git diff --check` exit 0.
  Browser pixels/input/audio and cross-room navigation remain unverified; M1 gate
  remains open. Next: M1.3 local planner using real NPC-radius geometry.

### M0.5 — audit gate closed (Supervisor resume from c3913e1)
- Clean status/diff at start on feature/ai-commander; host history contains prior
  audit docs and baseline test. No interrupted changes or ownership ambiguity.
- Read AGENTS and all seven feature docs, inspected original game code and baseline
  harness. DECISIONS now records implementation-only defaults for coordinates,
  local path/search planning, closed-door operation, strict report sight eligibility,
  hearing, thresholds/expiry, clocks/pause, bounded context/logging/retries and local
  mock server startup. These are initial tunables to test at their milestones,
  not claims that hearing/navigation/provider functionality already exists.
- Reuse makeFloor/room.links for graph; roomDoors/doorApproach for portal routing;
  blockers/canStand/moveActor for geometry/motion; updateEnemies for whole-floor
  ticks; inEnemyVision for legitimate sight; startGame/interact/finish/menu for
  lifecycle hooks. Missing: all task/reactive navigation, NPC hearing/reporting,
  Commander memory/validation/scheduler, transport/server and diagnostics UI.
- Use built-in Node test/VM harness; dependency-free classic browser modules keep
  direct local-file startup. TASKS explicitly places M1.3 before M1.2 to supply
  its local route planner. No critical product decision blocks M1; live provider,
  budget and cloud remain approval gated, scheduling automation out of scope.
- Verification PowerShell: `node.exe --test tests/baseline.test.cjs` — exit 0,
  6/6 pass, 16881ms; `git diff --check` — exit 0.
  Git Bash: `node.exe --test tests/baseline.test.cjs`; `git diff --check`.
- Reviewed TASKS/DECISIONS diff. M0.5 complete; runtime unchanged at this increment.
  Next: M1.1 pure room graph and tests.

| Date | Task | Evidence / result | Next |
|---|---|---|---|
| 2026-12-18 | M0.1 | Audit evidence collected; local commit blocked by Git write permission | Restore authorized Git access |
| 2026-12-18 | M0.1 resumed | Clean HEAD daff899; host commit 0f38038 contains prior audit, daff899 delegates Git writes to Supervisor. Re-read instructions/docs; node v24.19.0 and diff check pass (exit 0). | M0.2 architecture audit |
| 2026-12-18 | M0.2 | Traced world/graph/geometry, whole-floor ticks, birth-room clamp and shared combat; source audit and diff check pass. | M0.3 sensors/lifecycle |
| 2026-12-18 | M0.3 | Audited vision vs damage alert, player-only footstep hints, optional audio, pause/clock, stairs and settlement; diff check passes. | M0.4 offline baseline |
| 2026-12-18 | M0.4 | Offline baseline 6/6 pass, 10 seeded buildings/750 rooms; runtime unchanged; regression checklist recorded. | M0.5 audit gate |

## Prior checkpoint — M1.3
- Completed M1.3 this Supervisor session, starting HEAD f0efab3 on
  feature/ai-commander. Initial status/diff empty; no interrupted work to overwrite.
- Added commander/local-navigation.js: 15px cardinal grid BFS, bounded to 441
  candidates per room, exact endpoint connectors, copied target, arrival within
  4px without snapping, simulation-time stuck detection and at most two replans
  after 2s without progress each. Explicit ARRIVED / UNREACHABLE / STUCK outcomes.
- index.html adapter uses actual canStand/rectHit/moveActor, NPC radius/speed and
  turn speed; conservatively expanded rectangle sweeps prevent thin-obstacle
  tunneling. Dynamic living actors are checked by movement. Adapter uses floor
  coordinates and room bounds; it is opt-in, not yet wired into whole-floor NPC
  updates. Existing player and patrol paths remain unchanged.
- Five new unit tests cover detour/endpoints, finite bounded planning, legal
  speed/arrival, terminal stability, simulation dt validation, two-retry exhaustion,
  recovery and unreachable replan. Browser-VM fixture exercises the actual game
  geometry adapter: furniture detour, radius/bounds/speed checks, invalid target
  and live actor blockage. Existing baseline and graph tests also pass.
- PowerShell: `node.exe --test tests/local-navigation.test.cjs tests/baseline.test.cjs tests/room-graph.test.cjs`
  — exit 0, 18 passed, 0 failed, final duration 14239ms.
  Git Bash: `node.exe --test tests/local-navigation.test.cjs tests/baseline.test.cjs tests/room-graph.test.cjs`.
- Reviewed full runtime/harness diff and both new source/test files. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` — exit 0. TASKS and PROGRESS
  updated; changes left unstaged, including new files, for host checkpoint.
- Limits: conservative box expansion can reject tight rounded-corner routes;
  no browser pixels/audio/input or cross-room traversal claimed. M1 gate remains
  open. No active blocker, no Git metadata writes, external requests or secrets.
- Next exact action: M1.2 integrate room graph routes with doorApproach, opening
  only at 32px approach and collision-safe portal traversal, ticking routed NPCs
  throughout the current floor. Add closed/open-door and off-player-room tests;
  invalidate stale floor routes. M1.4 then closes the navigation gate.

## Historical stop evidence (superseded by Supervisor policy and host commits)
PowerShell: `git add docs/ai-commander/TASKS.md docs/ai-commander/PROGRESS.md` and
`git commit -m 'docs(commander): audit repository instructions and tooling (M0.1)'`.
Git Bash: `git add docs/ai-commander/TASKS.md docs/ai-commander/PROGRESS.md` and
`git commit -m 'docs(commander): audit repository instructions and tooling (M0.1)'`.
Both failed with exit 128: Unable to create .git/index.lock: Permission denied.
The command batch exited 1. No permission bypass or global setting changes attempted.
Uncommitted TASKS/PROGRESS audit checkpoint intentionally preserved. No runtime files changed.
## Supervisor increment M1.2 — 2026-12-18
- Started clean on feature/ai-commander at 3a15d26; read all feature documents,
  root instructions and Git history/status/diff. No unfinished work or ownership ambiguity.
- Added opt-in routeEnemy adapter: actual link BFS, room-local approach, physical
  door opening within 32.01px (32px plus numeric tolerance), straight swept portal
  crossing, then local destination navigation. Existing movement/turn speed,
  radius, collisions, living actors and player footstep hints are reused.
- Whole-current-floor updateEnemies ticks routes after existing local combat;
  routes hold terminal outcomes for the M2 controller. No tasks/provider wired yet.
  Route replacement, death, topology changes and lifecycle invalidation fail safely;
  pause freezes route execution. Floor/menu/end/restart hooks invalidate routes.
- PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`.
  Exit 0, 19 passed, 0 failed, 17737ms. Added actual-game closed-door/off-player-room
  test asserts approach-only opening, <=43px/s steps and collision-safe arrival.
- Initial test before loop integration: 18 passed/1 failed, route remained MOVING;
  completed updateEnemies hook and reran successfully. Python was unavailable;
  no installs were attempted. Reviewed runtime/test diff; PowerShell:
  `git diff --check`; Git Bash: `git diff --check` — exit 0 (line-ending warnings only).
- Changes unstaged for host. No external requests, Git metadata writes or secrets.
  Next: M1.4 expand multiple-door/furnished geometry, blocked route and lifecycle
  regression cases; navigation gate stays open until those tests pass.

## Latest checkpoint — M1.4 (2026-12-18, prior HEAD 3a15d26)
- Completed two tasks this session: M1.2 and M1.4. M1 simulation navigation gate
  closed; next task is M2.1. All changes remain unstaged for host checkpoint.
- Five additional baseline tests verify six directional routes over three seeded,
  furnished generated floors (longest routes from room 0, both directions, doors
  closed/open). Each step checks speed, physical circle clearance and conservative
  swept rectangle clearance. No teleporting or hidden player-state dependency.
- Failure fixtures cover disconnected links, missing physical doors, separately
  blocked destination, living portal occupant (bounded STUCK), stable terminal
  failure, changed topology, route replacement and death. Lifecycle fixtures use
  actual down/up stairs with revisit, plus pause/resume, menu/end/restart; saved
  references cannot move after invalidation. Existing local combat takes priority.
- Review found replacement/reset inside a doorway needed legal recovery to the
  current room's approach. Added shared portal geometry/recovery and a regression
  test; fallback boundary recovery also prevents the old patrol clamp snapping
  an NPC after route reset. Terminal recovery remains for M2 to consume.
- Initial expanded fixtures: 2 pass/2 fail because player was null and footstep UI
  requires a player. Corrected fixture to a distant player; all 6 focused route
  tests pass (13119ms). No production footstep code change required.
- PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs`.
  Exit 0, 24 passed, 0 failed, 33707ms. Then strengthened the blocked-destination
  fixture to keep the starting actor outside the obstacle. PowerShell:
  `node.exe --test --test-name-pattern='route failures' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='route failures' tests/baseline.test.cjs`.
  Exit 0, 1 passed, 0 failed, 179ms. Runtime unchanged after the full suite.
- Reviewed runtime, tests and tracking diff; PowerShell: `git diff --check`;
  Git Bash: `git diff --check` — exit 0, line-ending warnings only.
- Limits: simulation/VM evidence only; browser pixels/input/audio and complete
  playable sessions remain unverified. Conservative geometry may reject tight
  paths; it fails rather than clips. No tasks, Commander provider or network added.
  No blocker, paid requests, secrets, background processes or Git writes.
- Next exact action: M2.1 implement/test one effective assignment per NPC,
  cancellation/replacement, same-active-order no-op, persistent local progress
  through interruptions and terminal reassignment. Reuse routeEnemy outcomes;
  M2.6 will consume terminal navigation and restore fallback current-room patrol.

## Latest checkpoint — M2.1 (2026-12-18, prior HEAD b652718)
- Started clean on feature/ai-commander; read root instructions and all seven
  feature documents, inspected status/diff/history. No interrupted changes or
  ownership ambiguity. Completed one focused task, M2.1; M2 gate remains open.
- Added commander/task-controller.js with explicit session/floor/enemy scope,
  unique assignment identities, one effective task, cancellation/replacement,
  same-active normalized order no-op, copied local progress and snapshots,
  interruption/resume and terminal reassignment. Replaced/terminal task IDs
  cannot advance/finish/cancel the current assignment. Disposal cancels and
  seals an old controller. No task queue or network dependency introduced.
- Browser loads the module, but execution adapters are intentionally still
  pending M2.2–M2.6. Geometry/live-target validation remains M6 and behavior
  arbitration remains M3; this checkpoint does not claim those integrations.
- Six unit tests cover retained three-of-five SEARCH visits, equality of all
  six order shapes, stale callbacks, terminal reuse, atomic invalid assignment,
  scope identity/disposal and snapshot isolation. Added actual browser-script
  VM loading smoke test with unchanged ordinary NPC state.
- PowerShell: `node.exe --test tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/task-controller.test.cjs`.
  Exit 0, 6 passed, 0 failed, 93ms.
- First combined run exited 1: 30 passed / 1 failed, 30947ms; new browser
  smoke fixture referenced nonexistent floor() helper. Corrected to floorNow()
  (an intermediate currentFloor() edit was corrected before rerunning).
- Final PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 31 passed, 0 failed, 37255ms. Existing navigation/game baseline passes.
- Reviewed new module/tests and runtime/harness/tracking diff. PowerShell:
  `git diff --check`; Git Bash: `git diff --check` — exit 0, line-ending warnings
  only. TASKS and PROGRESS updated; changes remain unstaged for host checkpoint.
- No blocker, external requests, paid APIs, secrets, background processes or
  Git metadata writes. Browser pixels/input/audio remain unverified.
- Next exact action: M2.2 implement MOVE/GUARD/IDLE executors over routeEnemy
  and this controller, converting canonical room IDs/local pixels explicitly;
  verify MOVE arrival/failed route, persistent GUARD/IDLE, interruptions and
  replacement without disrupting existing local combat. Lifecycle/fallback
  hooks will be completed in M2.6/M3; preserve bounded navigation outcomes.

## Latest checkpoint - M2.2 (2026-12-18, prior HEAD f75d7a8)
- Started clean on feature/ai-commander; inspected status/diff/history, root
  instructions and all seven feature documents. No unfinished work or ownership
  ambiguity. Completed one task, M2.2; M2 gate remains open.
- Added opt-in enableEnemyTasks over the existing task controller and routeEnemy.
  MOVE room/room-local point completes or fails with bounded navigation reason;
  GUARD navigates then holds persistently, renavigating if displaced; IDLE holds
  while the existing sensor/combat loop remains active. No backend required.
- Existing combat and alert grace interrupt execution; identical active orders
  preserve task identity/progress, replacement updates the saved task during
  combat, and latest assignment resumes. Terminal/cancelled tasks release routes.
  Death and existing navigation lifecycle reset dispose executors; stale saved
  routes/controllers cannot move or accept assignments after invalidation.
- Three actual-game VM fixtures test cross-room MOVE, local-point conversion,
  blocked target, terminal reuse, persistent GUARD/IDLE, combat/latest assignment,
  identical interruption, replacement, invalid-shape atomicity, pause, cancel,
  death and reset. MOVE steps assert <=43px/s and legal circle clearance.
- Focused PowerShell: `node.exe --test --test-name-pattern='executor|GUARD and IDLE' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='executor|GUARD and IDLE' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 2625ms.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 34 passed, 0 failed, 59270ms. No runtime/test changes after this run.
- Reviewed runtime/test diff and tracking changes. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0, line-ending warnings only.
  TASKS/PROGRESS updated; all changes unstaged for host checkpoint.
- Limits: opt-in trusted scope only; external validation/reporting remains M4/M6,
  full behavior arbitration M3 and fallback/controller integration M2.6. Existing
  ordinary patrol handles no effective task. No browser pixels/input/audio or
  complete session verification claimed. No blocker, network/provider requests,
  secrets, background processes or Git metadata writes.
- Next exact action: M2.3 extend executor with SEARCH: five ordered inset points,
  nearest reachable adjustment within 60px, explicit adjustment/visited progress,
  failure/incomplete distinction and retained visits through interruption. Test
  furniture obstruction and bounded unreachable paths using the actual geometry.

## Latest checkpoint - M2.3 (2026-12-18, prior HEAD de0b734)
- Started clean on feature/ai-commander; read root instructions and all seven
  feature documents, inspected status/diff/history. No unfinished work or ownership
  ambiguity. Completed one focused task, M2.3; M2 gate remains open.
- SEARCH now plans four 36px inset corners then center, using real NPC-radius
  geometry from the current room position or final portal approach. Obstructed
  or unreachable points select the nearest reachable 15px grid point within
  60px, recording original/adjusted room-local coordinates. No candidate means
  FAILED/INCOMPLETE; bounded route failure preserves visits and its reason.
- Existing routeEnemy handles cross-room travel and collision-safe visits.
  Only actual arrival adds a visit. Same active order and combat interruption
  retain points/visits; replacement clears search state and invalidates old
  navigation. Completion records DETECTED or NOT_DETECTED using strict local
  sight during the assignment, never a guarantee of hidden player absence.
  Existing alerted combat exception is excluded from search detection data.
- Three actual-game VM fixtures cover cross-room transit, blocked corner/center
  adjustment, legal speed/clearance, three-of-five visits retained through combat,
  identical-order no-op, replacement, terminal reuse, unreachable points,
  living-actor blockage with bounded STUCK and stable failed outcomes.
- Focused PowerShell: `node.exe --test --test-name-pattern='SEARCH' tests/baseline.test.cjs`.
  Git Bash: `node.exe --test --test-name-pattern='SEARCH' tests/baseline.test.cjs`.
  Exit 0, 3 passed, 0 failed, 3218ms.
- Full PowerShell: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Git Bash: `node.exe --test tests/baseline.test.cjs tests/local-navigation.test.cjs tests/room-graph.test.cjs tests/task-controller.test.cjs`.
  Exit 0, 37 passed, 0 failed, 60680ms. Runtime/tests unchanged after this run.
- Reviewed runtime/test/decision/tracking diff. PowerShell: `git diff --check`;
  Git Bash: `git diff --check` - exit 0, line-ending warnings only. TASKS and
  PROGRESS updated; all changes remain unstaged for host checkpoint.
- Limits: opt-in trusted task adapter; typed reports remain M4, full behavior
  arbitration M3 and fallback integration M2.6. Browser pixels/input/audio and
  complete playable sessions remain unverified. No blocker, external requests,
  secrets, paid APIs, background processes or Git metadata writes.
- Next exact action: M2.4 implement PATROL using reachable graph-radius room
  sets, legal transit into range, persistent movement within range and radius 0.
  Test initial transit from outside the range, local geometry, interruptions,
  replacement, and prevention of out-of-range movement during patrol phase.


## 2026-12-19 checkpoint — Stairs cutscene redesign (COMPLETE, focused tests passed)

User request: replace the geometric stairs animation with a suspense / sci-fi horror first-person "slow descent" WebGL raymarched cutscene (`assets/js/stairs-cutscene.js`), played on every stair use.

Done:
- `assets/js/stairs-cutscene.js`: UMD module `BlindSpotStairsFx` = `{ GEOMETRY, TIMING, createTimeline, createRenderer }`.
- `index.html`: wired `BlindSpotStairsFx` with 2D fallback, removed `playedStairCutscenes`, added `game.arrivalFade`, loaded `assets/js/stairs-cutscene.js` after `settlement-view.js`. Verified 0 `playedStair` hits and 1 `stairs-cutscene.js` script tag.
- `server/static-assets.cjs`: added `/assets/js/stairs-cutscene.js` (`application/javascript; charset=utf-8`).
- `tests/static-assets.test.cjs`: updated script count `17 -> 18`.
- `tests/helpers/game-harness.cjs`: updated script count `18 -> 19`, loaded `assets/js/stairs-cutscene.js` before `scripts[18]`.
- `tests/stairs-cutscene.test.cjs`: removed hardcoded `duration 4.6` assertion; added `createTimeline` tests covering both `down` and `up` directions, path continuity, start/end `groundY`, end fades, and figure-only-on-descent rules.

Verification:
- `node.exe --test tests/static-assets.test.cjs` (outside sandbox for loopback socket): **2/2 pass** (205ms).
- `node.exe --test tests/stairs-cutscene.test.cjs tests/tutorial.test.cjs tests/grenade.test.cjs tests/commander-default.test.cjs tests/map-seed-input.test.cjs`: **16/16 pass** (15.5s).

Skipped / unverified:
- Headless Edge screenshot of scratch WebGL preview exited 0 without writing PNG in this environment; shader compilation and lighting should be visually checked in the user's browser.
- Full `node.exe --test tests/*.test.cjs` hung inside `tests/baseline.test.cjs` (>8 min) and was cancelled; pre-existing baseline stairs lifecycle assertions still expect instant `game.currentFloor` switches without calling `finishCutscene()`.


## 2026-12-20 checkpoint — Tutorial, WebGL cutscenes, audio & UI polish (`4ce0760` → `3ee514c`)

Completed and locally committed on `feature/ai-commander`:
- `4ce0760` — 3-floor 13-room offline tutorial (`tests/tutorial.test.cjs`), summon zone for grenade demo, enemy vision cone in `2F Room 0`.
- `c31f207`, `4bea79c`, `5c539c5` — WebGL raymarched stairwell cutscene (`assets/js/stairs-cutscene.js`): enclosed to 2 floors with doors on both landings, shadow figure and glance up/down removed, capped to `scales = [0.34, 0.42, 0.5]` and `96` march steps, dark navy-black minimalist palette and clean post-FX.
- `3a1d081` — Out-of-game fading BGM (`assets/audio/bgm.mp3`, `MENU`/`PAUSED`/`VICTORY`/`GAME_OVER`) and higher in-game ambience (`0.62`).
- `ea57957` — Trimmed menu hover SFX (`assets/audio/switch.mp3` cut to `0.10s` / `2,781B` via ffmpeg, `findOnset` + menu `sound.unlock()`), removed stair footsteps, boosted stairwell ambience (`2.6×`, cap `2.2`).
- `1d90943` — Moved `#commander-controls` above `開始遊戲` on main menu (`width: fit-content`, safe rescue in `showPanel`).
- `d6e925a` — WebGL morning-daylight exit cutscene (`assets/js/exit-cutscene.js`) for both normal game & tutorial exit, fixed end-wall lighting cutoff, `1.2s` whiteout hold, `#white-fade` overlay, `4.5s` BGM fade-in.
- `3ee514c` — WebGL wake-up blink intro cutscene (`assets/js/intro-cutscene.js`, `6.8s`, two blinks looking at flickering fluorescent ceiling light, black fade-out into `game.arrivalFade`) for both `startGame` and `startTutorial`.

Verification (latest commits):
- `node.exe --test tests/static-assets.test.cjs` (outside sandbox for loopback socket): **2/2 pass** (350ms).
- `node.exe --test tests/intro-cutscene.test.cjs tests/exit-cutscene.test.cjs tests/stairs-cutscene.test.cjs tests/tutorial.test.cjs`: **8/8 pass** (2.49s).
- `node.exe --test tests/commander-status-ui.test.cjs tests/commander-default.test.cjs tests/map-seed-input.test.cjs tests/tutorial.test.cjs`: **10/10 pass** (14.9s).

Remaining (D4 / playtest):
- Regenerate stale `docs/ai-commander/measurements/m12-2.json` (floor-wide gunfire change).
- Update `tests/baseline.test.cjs` stairs/start calls to dismiss cutscenes (`finishCutscene()`) and run full offline suite.
- Add clean Demo packaging check script (excluding `.env*`, keys, `.git`, tests, private logs) and verify extracted offline run.
- Audit audio licenses before public distribution (`grenade`, `hit`, `bandage`, `ambience`, `heart_beat`, `bgm`, `switch`).
- External human playtest (3+ testers) and low-spec WebGL visual verification.
