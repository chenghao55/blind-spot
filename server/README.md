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

At the menu or pause screen select **關閉**, **離線 Mock**, or **伺服器 Mock**.
The default is off. Offline Mock uses in-browser fixtures without a backend;
server Mock uses the same-origin HTTP endpoint and automatic scheduling. The
status shows waiting, connected, coded retry or suspension; no tactical knowledge
is displayed during play. Press Esc to change mode. Active local tasks survive
offline/outage/mode changes. Server failure invokes bounded backoff while the game
continues; restart the server on the same port to allow the next eligible retry.
After retry exhaustion or CONFIG/AUTH suspension, reselect server Mock to retry.
Opening index.html as a local file still supports off/offline Mock; server Mock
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
| COMMANDER_PROVIDER | mock | mock or off only |
| COMMANDER_PORT | 8787 | integer 1..65535 |
| COMMANDER_READ_TIMEOUT_MS | 5000 | integer 1..60000 |
| COMMANDER_PROVIDER_TIMEOUT_MS | 10000 | integer 1..60000 |
| COMMANDER_MOCK_FIXTURE | empty | optional local JSON file, <=128KiB |

Host remains `127.0.0.1`; unsupported COMMANDER_* variables, providers and invalid
values fail startup with fixed CONFIG. Other environment values are ignored and
never passed to the provider or prompt. Off returns HTTP 503 / CONFIG for valid
decision requests. Off cannot be combined with a fixture. No live provider is
shipped; provider/model/credential selection and paid testing remain M10.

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
