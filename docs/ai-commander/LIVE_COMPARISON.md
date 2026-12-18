# M12.4 real-provider comparison protocol

Status 2026-12-19: comparative test NOT_RUN. M10.3 now completed its explicitly
authorized six Free Tier attempts: two successes/14 applied legal orders, one
CONFIG, one malformed response and two timeouts. See LIVE_TEST_M10_3.md and the
retained ledger. This is controlled integration smoke, not a Mock-vs-real quality
benchmark. All six real requests are consumed; no remaining M12.4 allowance.
No paid activation was authorized or performed. Default provider stays Mock.

## Confirmed current capability

Config accepts mock/off/gemini; default remains mock. Gemini requires separate
live enablement, Free Tier confirmation and server-only key. M10.3 temporarily
enabled these only inside its manual test processes; persisted defaults stay off.
Native REST adapter, strict response/body bounds, timeout/cancel, attempt/cooldown/
quota latches and numeric usage forwarding are exercised with fake transport only.
M10.3 timing/partial usage now has limited evidence; actual M12.4 quality comparison
and verified account cost remain unknown. Do not
label any synthetic fixture or Mock result as real-model evidence.

AGENTS.md requires explicit approval to use paid APIs, real API credentials or
incur costs. TASKS M12.4 is conditional on M10 approval; API-05 in TEST_PLAN skips
unapproved live tests. No key value should enter tracked documents, prompts,
fixtures, browser code, comparison output or chat. Use authorized local server-side
configuration only after the adapter/config contract has been implemented.

## Information needed to proceed

- Provider/model selected: Google Gemini Free Tier / gemini-3.5-flash-lite. Verify access for the actual project before future authorized testing.
- M10.1/M10.2 complete, M10.3 six-call allowance consumed; additional M12.4 execution needs a new explicit allowance.
- Explicit future request allowance and Free Tier/billing verification; current paid allowance is zero. Price verification
  and an estimated upper bound per call must precede any request.
- Authorized server-side credential source/configuration (name/location, no value).

M10.1 verified current official API/schema/usage/free-tier requirements; M10.2
implements offline-tested bounded parsing, cancellation and usage redaction.
Do not discover/use credentials or assume the selected account has free access.
Mock/off remain default-compatible; validate actual tier/access before any live work.
If a configured timeout differs from confirmed v1 timing, resolve that explicitly
rather than silently widening the client/server deadlines.

## Proposed comparison batch (requires authorization)

One candidate model, six fixed sanitized context checkpoints, one request per case,
no automatic retries, no game autorun, no paid judge calls. Six is a proposal, not
an approved allowance; use fewer cases if the authorized cap is smaller. A spending
cap is still required. Stop before an unsupported/unknown cost could exceed it.

| Checkpoint | Authorized facts / comparison focus |
|---|---|
| Fresh floor | Map and own agents, UNKNOWN player; valid legal partial updates |
| Actual visual acquisition | Observer-owned position/visible weapon only; valid targets |
| Global loss | Historical LKP/age, no hidden movement; observations remain historical |
| Estimated sound | Heard noisy point/type/time only, no source coordinate/radius |
| Task result | Own completion/failure and prior accepted short intent; no strategy rules |
| New floor | Fresh epoch, empty old-floor knowledge; reject stale prior-floor output |

Build contexts with the shipped ContextBuilder from deterministic fixtures and
retain immutable copies plus input byte counts/hashes. Give the same authorized
snapshots to Mock and the selected real adapter with the same server-owned rules.
Mock's scripted/empty output is a contract/control baseline, not a competitive
strategy or evidence that a model wins more games. Off mode supplies gameplay
continuity evidence; it has no decision-response metric.

For each completed real response, apply the ordinary live browser validator to a
matching controlled scope/roster and record envelope success, per-order statuses/
codes, accepted intent and task effects. Check game ticks/pause/floor cancellation
independently; never apply output from one checkpoint to another floor/session.
Do not inspect private chain-of-thought or add engine truth to a request.

## Stop conditions and result fields

Preflight the adapter/schema, final request count, conservative token/cost bounds
and authorized configuration before creating the first request. Enforce the limit
server-side in the bounded comparison runner, accounting for in-flight allowance.
Stop on cap reached, unknown/insufficient allowance, AUTH/CONFIG, timeout, abort or
unexpected response/usage shape; do not silently retry. Preserve current tasks and
fixed sanitized diagnostics. Do not start the automatic game scheduler for this
batch. Off/mock stays usable when live testing is disabled.

Record case ID, provider/model, sanitized scope/snapshot identity, request status,
validation counts/codes, monotonic request latency, available input/output/total
tokens and verified cost where derivable from official rates/actual usage. Unknown
usage/cost stays null with reason, never zero. Remove keys/headers/raw errors and
malformed raw output. Persist only the existing authorized/redacted log contract.

Current results:

| Field | Value |
|---|---|
| Live M10.3 requests sent (not comparative) | 6, allowance exhausted |
| Selected provider/model | Gemini Free Tier / gemini-3.5-flash-lite |
| Live latency/usage/cost | M10.3 timing/partial usage recorded; complete usage/cost unknown |
| Live legal-action rate / model quality | Unverified |
| Comparative conclusion | None; NOT_RUN |

Six isolated contexts cannot establish win rate, difficulty, production safety or
subjective tactical superiority. A later full-session comparison needs its own
explicit budget and protocol after this small gate passes.

## Checks completed while blocked

PowerShell: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

Git Bash: `node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs`

16 passed/0 failed (605ms). These verify current offline configuration/provider/
HTTP boundaries, including unsupported real modes failing closed. They do not
perform or substitute for M12.4 live tests. M12.3's last full offline suite remains
206/206; this checkpoint changes documentation only and does not rerun it.
