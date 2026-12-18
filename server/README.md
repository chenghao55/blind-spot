# Local Commander server

Run commands from the repository root with the installed Node runtime. No package
installation, API key or external model is needed. The endpoint currently uses
IPv4 loopback only; static game serving/browser HTTP transport remain M9.3.

## Default offline startup

PowerShell:
```powershell
node.exe server/commander-server.cjs
```

Git Bash:
```bash
node.exe server/commander-server.cjs
```

The endpoint is POST `http://127.0.0.1:8787/api/commander/decide`. Stop the foreground
process with Ctrl+C. GET `/` currently returns 404. Existing browser off/manual/mock
modes continue to work without this server.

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
up afterward. The server retains the M9.1 request/schema/response limits, local
Host/Origin guards, fixed errors and disconnect/timeout cancellation. This is a
local mock workflow; browser HTTP integration and hosted safeguards are separate.
