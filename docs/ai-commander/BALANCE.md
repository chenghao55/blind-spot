# M12.2 offline calibration — 2026-12-18

The selected v1 defaults remain numerically unchanged. The measured tradeoffs
support the current settings without evidence for a gameplay change. This is a
seeded simulation calibration, not proof of optimal difficulty or model quality.
Normative SPEC timing/vision/game mechanics stay authoritative.

## Reproduction and scope

PowerShell: `node.exe tools/measure-commander.cjs --write`

Git Bash: `node.exe tools/measure-commander.cjs --write`

This writes [measurements/m12-2.json](measurements/m12-2.json). Omitting `--write`
prints the JSON instead. No dependencies, credentials, remote calls or DB needed.
The tool shares the shipped-script VM harness with baseline tests. The checked-in
report contains all candidate cases and is reproduced by the calibration test;
changes require regenerating/reviewing results, not manually editing measurements.

Seeds: 20261218/20261219/20261220. Hearing: 512 samples per case, paired RNG seeds
across alternatives; actual sensor and projection. Vision: actual sensor sampled
at 20ms simulation intervals. Navigation: actual geometry/planner/collision adapter
at 40ms simulation steps on generated furnished floors. Scheduling: real memory,
priority and scheduler modules, 50ms injected monotonic clock steps for 60 seconds
inclusive; provider latency is synthetic. CPU duration is not measured here.

## Detection and authorized reporting

| Setting | Selected value | Measured comparison / rationale |
|---|---|---|
| Visual range / field of view | 300 units / 120 degrees | Original mechanics retained. Range 299/300 visible, 301 invisible on axis; 59 degrees visible, 61 invisible; hard occlusion blocks sight. |
| Visual report interval | 250ms | Over 2s: intervals 100/250/500ms produced 19/7/4 position updates plus one initial sight each. Selected interval cuts update traffic versus 100ms while retaining more current reports than 500ms. |
| Acquisition/loss reaction | Every simulation sample | All interval candidates lost sight at 2020ms with last actual observation at 2000ms. Report coalescing did not delay the local observation state. |
| Medium/high sound base range | 360 / 750 units | Sprint and dash share medium; gunfire high. With threshold .1, medium detects at 60/180 but not 300; high detects at 300 and most at 600. Walls/closed doors remain hard blockers. |
| Received-strength threshold | .1 (compared .05/.2) | .05 admits medium at 300; .2 rejects high at 600. Selected .1 preserves a larger high-vs-medium reach without admitting the tested medium 300-unit emission. |
| Noise sigma minimum/span | 12 / 78 units | At medium distance 180, spans 48/78/108 gave mean errors 52.623/76.074/99.524. Keep the middle candidate rather than increasing precision or reducing usefulness without playtest evidence. |
| Furniture multiplier / projection | .5 / radius 60 | At medium distance 180, furniture raised mean error from 76.074 to 94.655; hard obstruction detected 0/512. Keep bounded legal projection, never hidden-source fallback. |

Default medium noise mean/p95 error: at 60 units 37.219/69.648; at 180 units
76.074/142.358. High at 300 units: 65.257/122.116. Mean x/y offsets in these
interior unoccluded cases stay within 2 units in this fixed sample. This does not
prove unbiased projection everywhere. The probe enemy is at (750,750), sources
along +x on the 1500-unit floor. At high distance 600, 506/512 estimates survived
legal/projection checks; boundary rejections/projection can bias retained noise.
These are aggregate measurement results, never added to Commander context/logs.

## Navigation and finite waits

51 route experiments: 45 room-local routes (five rooms x three arrival tolerances
x three furnished seeds), plus six eight-edge closed-door multi-room routes in
both directions. All ARRIVED; zero sampled actor collisions; final error bounded
by each configured arrival tolerance. Swept-clearance correctness is separately
covered by existing baseline navigation fixtures.

| Arrival tolerance | Local mean completion (simulation s) | Maximum final error |
|---|---:|---:|
| 2 | 3.973 | 1.724 |
| **4 (selected)** | **3.928** | **3.974** |
| 8 | 3.824 | 7.920 |

Going from 4 to 8 saved only .104s mean in this sample while approximately doubling
possible stopping error. Tightening to 2 costs .045s without a demonstrated task
benefit; retain 4. The six eight-edge routes completed in 65.16–76.92 simulation
seconds at the original 43-unit/s NPC speed. Do not interpret this as an LKP or
sound reaction timeout: deliberate MOVE tasks may traverse the floor, whereas
local reactive behaviors have intentionally bounded reach/time.

Stuck-window candidates 1/2/3s all use at most two replans. A simulated 3.5s dynamic
obstruction fails at 3s with window 1, but window 2 recovers and arrives at 5.76s.
A 6.5s obstruction fails at 6s with window 2; window 3 recovers at 8.76s, at the
cost of a 9s worst-case stationary wait. Retain 2s/two replans (6s total stationary
budget). These blocker experiments inject stopped movement; they are not a crowd
performance benchmark. Existing reaction limits remain pursuit 20s, local search
4s, sound transit 20s, sound observation 3s; previous finite-reaction regression
fixtures remain their evidence, not the eight-edge route duration.

## Decision frequency and timeouts

Motion workload: authorized sight updates every 250ms at x=150+80*sin(t/2000),
y=150, same room. Sound workload: one estimated sound every 500ms. Attrition:
one HP every 1500ms from a 50-HP own agent. Mixed combines motion and sound.
These fixed synthetic inputs compare alternatives; they are not forecasts of API
usage/cost or representative player strategies.

| Candidate | Measured request starts over [0,60s] | Selection |
|---|---:|---|
| Motion movement threshold 30 / 60 / 90 | 29 / 20 / 1 | Keep 60; 30 creates more calls, 90 never crosses the anchor in this bounded oscillation. |
| Attrition HP threshold 5 / 10 / 20 | 9 / 5 / 3 | Keep 10; preserve cumulative damage sensitivity without a high trigger per small wound. |
| Quiet, default profile | 1; four periodic checks | Unchanged information does not cause periodic API calls. |
| Sound every 500ms, 250ms response | 25; minimum start spacing 2500ms | Batch window avoids a call per sound. |
| Motion threshold 30, min spacing 1 / 2 / 4s | 38 / 29 / 16 | Keep confirmed 2s; 1s increases pressure, 4s reduces responsiveness. |
| Mixed, latency 1.5s, default timing | 25; minimum spacing 2s | Useful events arriving in-flight remain eligible without concurrent requests. |
| Mixed, latency 12s, timeout 5 / 10 / 15s | 5 / 4 / 6 starts; 5 / 4 / 0 timeouts | Keep confirmed 10s and bounded backoff. No real provider data justifies extending the deadline. |

All HP threshold candidate details are retained in the JSON. Starts at 60s count
even when not yet completed.
The confirmed scheduler profile stays min spacing 2000ms, medium batch 2000ms,
periodic check 15000ms and API timeout 10000ms. All measured start spacings respected
the configured minimum. Failure delay and retry cap remain governed by M8 policy.
No retry/timeout change is justified by synthetic latency alone. Timing alternatives
exercise the scheduler alone: browser request correlation and the HTTP adapter
still have their original 10s deadlines. Raising one scheduler option would not
extend the integrated pipeline deadline.

## Configuration ownership and limits

`commander/local-navigation.js` and `commander/event-priority.js` now export frozen
DEFAULTS used by their optional configuration arguments. The browser consumes the
navigation arrival default; CONFIG.enemySpeed remains the game speed authority.
`index.html` COMMANDER_TUNING holds the retained vision/reaction settings. HEARING
and scheduler DEFAULTS remain their existing authorities. This consolidation changes
no values or player flow and adds no public tuning UI or mutable global option.

This calibration covers three navigation seeds and fixed sensory/workload probes,
not all procedural buildings or real human strategies. Human difficulty/subjective
balance, visual/audio experience, real-model response distributions/quality/cost
and browser frame-rate profiling remain unverified. M12.3 stress/security/export
checks and approval-gated M10/M12.4 live comparisons remain separate.

## TIMEOUT-01 override (2026-12-19)
User selected30s after LATENCY-01 showed a valid10.125s response exceeding the former8s/10s chain. This replaces the old retained timeout choice, not other tuning. Regenerated measurements/m12-2.json offline with current30s default and an explicit10s comparison alongside5s/15s; synthetic12s responses remain accepted under30s. This is not new live or human balance evidence. Existing recorded LATENCY-01/M10.3 files remain unchanged; both allowances exhausted.
