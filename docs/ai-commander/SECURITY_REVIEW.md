# M12.3 local resilience and security review — 2026-12-18

Scope: the local/offline v1 feature on feature/ai-commander. This is a source review,
repeatable adversarial fixture test and browser download check. It is not a hosted
penetration test, a real-provider test or a frame-rate guarantee.

## Reviewed boundaries and evidence

| Boundary | Existing protection / verified behavior |
|---|---|
| World to Commander | Typed report/own-agent whitelists; ContextBuilder reconstructs authorized observations, limits relevant records and caps context at 64KiB. Private marker/source/header extras disappear in the flood/failure archive fixture. |
| Browser decision input | Correlated session/floor/request lifetime, immutable context, live browser order validation, fixed whole-envelope errors and independent per-order rejections. Tasks persist across latency/failure. |
| Network transport | Loopback same origin only; omitted credentials, no redirects/cache; streamed byte/UTF-8/JSON/content-type checks and fixed error categories. Abort/deadline settles even with a noncooperative fetch. Existing HTTP tests cover actual loopback outage/restart/disconnect. |
| Local server | Host/Origin/fetch-site guards; no permissive CORS; strict route/method/media/schema; 128KiB body, 8KiB parser header cap, read/provider deadlines, connection cap and disconnect abort. This is local-only protection, not hosted authentication/quota design. |
| Public assets | Exact allowlist only. Env/Git/server/prompt/fixture/docs/tests/tools and traversal routes remain private. New calibration JSON, measurement CLI and shared VM helper explicitly return 404; cross-site fetch metadata returns 403 without provider calls. |
| Model text to UI/export | No eval/model-generated code. Settlement HTML escapes dynamic text and JSON; schema-versioned download contains sanitized retained data. Invalid provider bodies/raw errors/headers are not archived. |
| Async failure | Single logical request; bounded cooldown/batch/backoff/retry; configured suspension for repeated/auth failures. New continuous fixture combines outstanding inference, flood, NETWORK, malformed reply and valid recovery without clearing the current task. |
| Lifecycle | Floor/session invalidation, sealed result, restart isolation and late-result rejection remain covered by full-session tests. Current floor memory never reads the whole-session archive. |

## Flood finding and fix

The original pipeline built full memory snapshots both before and after each report,
including clue/search collections and a history sort for relevant events. This made
per-event priority evaluation depend on growing history/clue collections.

CurrentState now maintains a 40-entry ranked relevant-event cache alongside the
complete floor history. Its discrete-before-position/freshness/ID selection order
and smaller requested caps remain unchanged. snapshotForPriority copies only
scope/time, own agent ID/HP/alive, observer visibility and aggregate authorized
player observation, plus a hasActiveClue boolean. The latest accepted clue time
allows exact common-TTL availability without traversing all clues. Shared observer
aggregation keeps the full and compact views consistent. EventPriority supports
both compact facts and the existing full snapshot contract.

The game uses compact facts for initialization and report pumping. A 5000-report
pump invokes zero full memory snapshots (instrumented test), while full history,
expired clues, copied normal snapshots, context validation and export remain intact.
No reports are silently coalesced out of floor history by this optimization.

Fixtures verify compact/full priority equivalence across multiple observers, loss,
death, movement and recovery, with exact clue-expiry behavior even without visual
history. A 6000-position history matches reference selection while retaining every
accepted report. The combined game fixture publishes 6000 sound reports before one
drain: the existing bus retains 5000 and counts 1000 drops; floor memory retains the
5000 delivered reports, context stays <=64KiB and diagnostics <=5000 entries/8MiB.

The combined fixture makes exactly three starts: pending NETWORK failure, malformed
reply and valid partial recovery. Simulation/input advances while inference is
pending; original task identity survives both failures. A floor change clears
knowledge, then GAME_OVER exports two retained floor segments with drop accounting
and a new restart works. Private test metadata is absent and hostile intent is
escaped in settlement. The resulting JSON has 1,292,391 characters in this fixture.

Measured 5000-report pump durations were 282ms and 304ms on this host in focused
runs. These are synchronous stress bursts, not normal frame budgets: a burst can
still hitch. The fix removes history-sized work per priority event; it does not
promise 60fps under arbitrary input. The report bus and session log have independent
drop counters; log dropped counts its own retention, not reports never delivered by
the bus. Floor history/clue/dedupe storage intentionally survives until floor reset
and can grow during a long floor; normal snapshots/export still cost in proportion
to retained data. No unbounded remote event injection endpoint exists.

## Real browser file verification

Chrome opened a temporary loopback fixture using the production settlement renderer,
CSS and download helper with a synthetic closed three-floor VICTORY session. Clicking
Download produced the actual file in the default Downloads directory:

`blind-spot-20261218T104500000Z-export-M12-3.json`

The saved UTF-8 file parsed successfully: schemaVersion 1, result VICTORY, three
floor segments, three typed reports and three diagnostics. The deliberately added
private-marker header field was absent. SHA-256:
`9D6DA3A3E836CAAC9D78CBA9309DD30DDAA5A3A7C840A2A34BD05CF1913EFA99`.

This closes the prior missing disk-artifact verification for Chrome. The original
in-app browser artifact-path capture remains a tooling limitation; no claim of
all-browser save coverage or a human full game is made. The synthetic downloaded
file remains in Downloads for review; temporary tab/server were closed. Unit tests
also verify real Blob JSON bytes/UTF-8, safe filename, cleanup, error status/retry
and complete retained data beyond display truncation.

## Reproduction and remaining scope

PowerShell: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`

Git Bash: `node.exe --test tests/resilience.test.cjs tests/current-state.test.cjs tests/event-priority.test.cjs tests/context-builder.test.cjs tests/static-assets.test.cjs tests/session-export.test.cjs`

PowerShell: `node.exe --test tests/*.test.cjs`

Git Bash: `node.exe --test tests/*.test.cjs`

Existing real HTTP rejection/timeout/outage/cancellation fixtures run with the new
adversarial scenarios in the full suite. No new service/dependency/credential,
provider, database or deployment is introduced. Human difficulty/audio, hard
real-time responsiveness and real-model latency/quality/cost remain unverified.
M10 and conditional M12.4 need explicit authorization/configuration for live tests;
M13 hosted auth/quota/abuse/security design remains a separate approval gate.
