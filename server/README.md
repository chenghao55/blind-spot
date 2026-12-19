# Local Commander server

Run commands from the repository root with the installed Node runtime. No package
installation, API key or external model is needed. The server uses IPv4 loopback only and serves the game plus its decision endpoint.

## Default offline startup

PowerShell:
```powershell
node.exe server/commander-server.cjs
```

Git Bash:
```bash
node.exe server/commander-server.cjs
```

Open `http://127.0.0.1:8787/` in a desktop browser. The decision endpoint is POST
`/api/commander/decide`. Stop the foreground process with Ctrl+C.

At the menu or pause screen select **離線 Mock** or **伺服器 Commander**.
The default is automatic Offline Mock: local sensing, pursuit, hearing and tasks
are installed on every new game without a mode click. There is no player-facing
Off button. Offline Mock uses in-browser fixtures without a backend;
server Commander uses the same-origin HTTP endpoint and automatic scheduling;
backend configuration selects Mock or the separately gated Gemini adapter. The
status shows waiting, connected, coded retry or suspension; no tactical knowledge
is displayed during play. Press Esc to change mode. Active local tasks survive
offline/outage/mode changes. Server failure invokes bounded backoff while the game
continues; restart the server on the same port to allow the next eligible retry.
After retry exhaustion or CONFIG/AUTH suspension, reselect server Commander to retry.
Opening index.html as a local file defaults to offline Mock; server Commander
is disabled there. Different origins/ports and remote backends are not enabled.

## Optional local configuration

Create a local copy only when it does not already exist:

PowerShell:
```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
node.exe --env-file=.env.local server/commander-server.cjs
```

Git Bash:
```bash
if [ ! -e .env.local ]; then cp .env.example .env.local; fi
node.exe --env-file=.env.local server/commander-server.cjs
```

Node loads the file explicitly; the application does not discover env files.
Existing process environment values take precedence over the file. `.env` and
`.env.*` are ignored by Git, except the tracked `.env.example`. No key settings are
needed for these offline modes. Environment/configuration is read once at startup;
restart after changes. Relative fixture paths resolve from the repository root,
independently of the process working directory.

| Variable | Default | Supported values |
|---|---|---|
| COMMANDER_PROVIDER | mock | mock, off, or gemini (live disabled by default) |
| COMMANDER_PORT | 8787 | integer 1..65535 |
| COMMANDER_READ_TIMEOUT_MS | 5000 | integer 1..60000 |
| COMMANDER_PROVIDER_TIMEOUT_MS | 30000 | integer 1..60000 |
| COMMANDER_MOCK_FIXTURE | empty | optional local JSON file, <=128KiB |

Host remains `127.0.0.1`; unsupported COMMANDER_* variables, providers and invalid
values fail startup with fixed CONFIG. Other environment values are ignored, except server-only GEMINI_API_KEY when
Gemini is explicitly live-enabled; credentials never enter prompt or public config. Off returns HTTP 503 / CONFIG for valid
decision requests. Off cannot be combined with a fixture. A Gemini adapter is shipped but real requests remain disabled and unauthorized;
M10.3 live verification and any paid access are not part of M10.2.

## Explicit mock fixtures and prompt

The optional fixture file is an array of at most 128 decision envelopes. Each has
exactly `tacticalIntent` and `orders`; invalid individual orders remain available
for live browser rejection. Start with `server/fixtures/mock-decisions.example.json`,
which contains a neutral empty update, and uncomment its path in `.env.local`.
Scripted decisions are copied at startup, consumed in request invocation order,
and return empty updates after exhaustion. Scripts belong to the server process,
not a retained game conversation; targets must match current browser IDs. Keep
credentials out of fixtures. No decisions are inferred automatically from context.

The fixed server-owned prompt in `commander-prompt.cjs` has Role, Objective, World
Rules, Information Constraints, Available Orders and Output Schema. It describes
audited mechanics, authorized snapshots, six commands, partial updates and output
bounds. `createPromptRequest` separates fixed system text from validated immutable
context. The mock adapter uses explicit fixtures; the prompt is ready for a later
authorized provider adapter and does not imply real-model verification.

## Verification

PowerShell:
```powershell
node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs
```

Git Bash:
```bash
node.exe --test tests/server-provider.test.cjs tests/commander-server.test.cjs
```

Tests use temporary local fixture files and ephemeral loopback sockets, cleaned
up afterward. The server retains the M9.1 request/schema/response limits, local Host/Origin
guards, fixed errors and disconnect/timeout cancellation. Static GET/HEAD routes
are explicitly allowlisted: index.html, browser commander modules and three audio
files. Env files, .git, server/prompt/config, fixtures, tests and docs are not
public routes. Same-origin JSON requests omit credentials, reject redirects and
revalidate request IDs/output before live browser order dispatch. Hosted
safeguards and real providers remain separate approval-gated work.


## Additional integration verification

PowerShell:
```powershell
node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs
node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs
```

Git Bash:
```bash
node.exe --test tests/http-provider.test.cjs tests/static-assets.test.cjs
node.exe --test --test-name-pattern='browser HTTP|frame timing' tests/baseline.test.cjs
```

These fixtures run the shipped game adapters with real ephemeral loopback HTTP,
including same-port server stop/restart and cancellation. A browser smoke check
covers menu/start/pause, connected status and mode controls. Full input/combat/
floor playthrough and balance remain M12; no live model execution is implied.


## Gemini implementation (M10.2; later bounded M10.3 evidence below)

Selected model: gemini-3.5-flash-lite, fixed Google Developer API generateContent
endpoint. No SDK/install, alternate endpoint, tools, grounding, cache or paid
fallback. Default .env.example remains Mock, with live flags false. Merely choosing
gemini returns CONFIG without reading a credential or sending a request.

| Variable | Default | Meaning |
|---|---|---|
| COMMANDER_LIVE_ENABLED | false | Explicit future live execution gate; keep false now |
| COMMANDER_GEMINI_FREE_TIER_CONFIRMED | false | Future operator confirmation, not a billing verification API |
| COMMANDER_GEMINI_MAX_REQUESTS | 6 | 1..6 outbound attempts per provider instance/process |
| GEMINI_API_KEY | absent | Server-only, read only for explicitly enabled Gemini; not included in config |

Both flags must be true before the adapter can send, with an authorized local key.
They stayed false during M10.2; future live work needs its own bounded approval
(the M10.3 six-call allowance described below is already exhausted). The request cannot force
Google to bill as Free Tier: before separate live approval verify the key's project
has Free Tier access and no paid billing activation. No project/account/key was
inspected, modified or used here. A paid-project key could incur charges despite
the local confirmation flag. Do not rely on it as a monetary enforcement mechanism.

Adapter allows one logical in-flight call and at least 60s between attempts, with
no internal retry. Global cap includes timeout/cancel/network failures; process
restart resets it, so it cannot enforce a cross-process or cumulative batch budget.
429, AUTH or upstream CONFIG latches this provider until process restart; local
cooldown returns RATE_LIMIT/Retry-After without outbound work. Browser's existing
finite retry policy is unchanged; do not use automatic mode in a future bounded
live test. Re-selecting UI transport does not clear server latches/cap.

Complete serialized request <=64KiB; this is bytes, not a verified token estimate.
Output maxOutputTokens=4096, candidateCount=1, outbound deadline min(configured
provider timeout,30000ms); browser and server outer default are 30000ms (TIMEOUT-01). Deadline
includes response-body read; caller abort/timeout settles even when injected
transport ignores AbortSignal. Response <=256KiB, strict UTF-8/JSON, one STOP text
candidate only; refusals, truncation, tool/thought parts and malformed envelope
are rejected. Browser still validates each order against live state independently.

Safe usageMetadata maps promptTokenCount to inputTokens; outputTokens is candidate
plus thought counts only when both are reported. totalTokens is reported total,
not fabricated. Missing usage stays unknown, no inferred monetary cost. Server
forwards copied numeric counts via the existing HTTP usage callback, never raw
provider metadata/error bodies. The UI transport is labelled server Commander
because that endpoint may use either Mock or Gemini; it does not imply live success.

Offline verification (fake upstream and fake key only; real loopback HTTP):

PowerShell: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

Git Bash: `node.exe --test tests/gemini-provider.test.cjs tests/server-provider.test.cjs tests/commander-server.test.cjs tests/http-provider.test.cjs`

Official sources checked 2026-12-18: [REST](https://aistudio.google.com/api-reference/generate-content),
[structured output](https://aistudio.google.com/docs/structured-output),
[model/free pricing](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite),
[rate limits](https://aistudio.google.com/docs/rate-limits),
[free-tier data terms](https://aistudio.google.com/docs/terms).


## M10.3 manual live smoke (allowance exhausted)
The user-authorized six Free Tier attempts were completed: two successes applied
14 orders, one CONFIG, one malformed output and two timeouts. See
[results](../docs/ai-commander/LIVE_TEST_M10_3.md). Default .env.local/.env.example
settings stay Mock/live-disabled. No paid billing setup or continuous live mode.

The manual tools/gemini-live-smoke.cjs runs ONE controlled case per invocation
through the actual game VM, configured server, provider, browser HTTP client and
live validator/task assignment. It persists reservations/results in
docs/ai-commander/measurements/m10-3.json before sending and uses a process lock,
60s minimum start spacing and cumulative six-attempt cap. Failed/unfinished calls
consume allowance. --reviewed-fix is an explicit acknowledgement of prior reviewed
failures, not automatic retry or a cap override. Never reset/delete the ledger
to reuse exhausted allowance. No new batch/extra live work without authorization.

Historical invocation (not permission to rerun; cap is already reached):

PowerShell: `node.exe --env-file=.env.local tools/gemini-live-smoke.cjs --case=0 --free-tier-verified`

Git Bash: `node.exe --env-file=.env.local tools/gemini-live-smoke.cjs --case=0 --free-tier-verified`

Adapter generation schema omits maxItems to avoid grammar expansion; prompt and
parser retain the strict128 cap. MINIMAL thinking/includeThoughts:false are
explicit. Opaque text-part thoughtSignature and thought:false are accepted then
discarded, never retained/replayed; thought:true/tool parts still fail closed.
Response-shape diagnostics contain only fixed enums/counts/booleans, no signatures
or raw provider error text. Missing usage/cost stay unknown. The full report states
which historical raw/normalized data was not retained; none was fabricated.


## UX-01 startup and enemy doors (2026-12-19)
User requested default Offline Mock and removal of the Off choice. Refresh the
page and start a new game to load this version. Menu/pause offer only Offline Mock
and server Commander. Default local automatic scheduling never calls a model API,
reads credentials or needs a server. Mock emits neutral empty decisions unless
explicitly scripted; pursuit/hearing are fixed NPC reactions, not model tactics.

Existing routeEnemy opens a closed door only within its 32-unit approach and then
crosses legally; remote opening is forbidden. Tasks, pursuit of last legitimately
observed position and sound investigation reuse that navigation. Seeing a player
still prioritizes local aiming/shooting; loss of sight triggers LKP pursuit/search.
Developer/off backend paths remain available for regression and failure handling,
but are no longer player menu choices. No Gemini settings/allowance changed.

## LATENCY-01 separate diagnostic (2026-12-19)
Completed three separately authorized Free Tier calls with an independent30s tool ceiling; allowance now zero. No automatic retry or further live invocation authorized. Game provider8s and server/browser/scheduler10s remain unchanged; persisted Mock/live-disabled configuration retained. The standalone tool reuses exact production request/parser with one actual fetch and cached replay, never applies decisions to game. See ../docs/ai-commander/LATENCY_DIAGNOSTIC.md for historical dual-shell commands/results and limits. Do not reset either exhausted ledger to continue; M12.4 remains unperformed.

## TIMEOUT-01 current game wait (2026-12-19)
Gemini and the full game request chain now wait up to30s by default while rendering/input/local NPC behavior continue. Browser HTTP, request gate and scheduler deadlines match the server/provider30s budget. Shorter explicit COMMANDER_PROVIDER_TIMEOUT_MS values still apply; Gemini clamps longer server budgets at30s. Refresh the game and restart the local server to load changed defaults; an explicit old10000ms environment override must be changed to30000 or removed. Offline Mock remains the default, live flags remain disabled; this change performs no actual API requests and grants no new live allowance. Prior diagnostic sections describe historical settings.

## PLAY-01 current gameplay limits
PLAY-01 (2026-12-19): User authorized 10s Gemini outbound start spacing and30 attempts per game session, replacing60s/process3-or6 cap for normal gameplay. Counts are keyed by validated context.sessionId, shared across floors; attempts are reserved before fetch and include timeout/cancel/failure. One provider-wide in-flight request/spacing remains; server429 Retry-After/auth/config latches remain conservative. Budget exhaustion is BUDGET_EXHAUSTED, transported unchanged, immediately suspends scheduling and shows 本局 Gemini 呼叫預算已用完; active tasks/simulation continue. Existing30s deadlines unchanged. Default env/example remains Mock/live-disabled; existing ignored local max-request setting changed to30 without changing its user-selected provider/live flags. No real API or billing changes.

Quota counters are in-memory per server process, with at most128 retained session IDs and no eviction; new IDs beyond capacity fail closed as budget-exhausted. Restarting server resets counters; browser reload can reuse session IDs, so this is trusted local game-session accounting, not a durable/account-wide quota. New Game in the same page creates a new session/budget; floor changes and transport reselection do not. Historical bounded diagnostic tools/ledgers retain their separate exhausted limits; no new diagnostic authorization. Backend now retains quota counters only, not tactical memory.
