# BLIND SPOT — AI Commander: Agent Instructions

Scope: AI Commander feature of the existing BLIND SPOT browser game. This document is a proposed repository-root instruction file for the feature branch, not a replacement for unknown existing contributor instructions. If an existing AGENTS.md exists, merge these compatible rules without overwriting it; follow more specific existing instructions within their scopes. Report conflicts and stop only the affected task.

## Start / resume every session
1. Read this file and `docs/ai-commander/{SPEC,ARCHITECTURE,INTERFACES,TASKS,TEST_PLAN,DECISIONS,PROGRESS}.md`. The latest confirmed decisions and normative SPEC are the feature's source of truth; implementation examples are illustrative.
2. Inspect Git status, current branch, latest commits, and applicable repository instructions. Protect any existing user changes; do not reset, stash without permission, or overwrite unrelated files. Outside Supervisor, if not on the dedicated branch, use/create `feature/ai-commander` when safe; do not commit to main. Under Supervisor, inspect Git state read-only and leave branch/worktree management and all Git metadata changes to the host Supervisor.
3. Start or resume the first unblocked task whose dependencies are satisfied. M0 repository audit is mandatory before code changes. Reuse existing functionality and conventions.
4. Work in small independently testable increments. Implement, test, review the diff, and update TASKS and PROGRESS. Under Supervisor, leave changes unstaged for the host to checkpoint; never stage or commit yourself. Outside Supervisor, make a local Git commit containing the code/tests and checkpoint; if it fails, record why and preserve changes. Never mark work done without evidence.
5. Continue to the next unblocked task without waiting for routine confirmations. At safe stopping points leave the repo usable and record the exact next action. On interruption, a new agent should be able to resume from tracked files and actual Git history, not chat history.

## Allowed autonomously
- Read repository code, add focused feature modules and tests, modify necessary existing code while preserving its behavior, run local non-destructive build/test commands, and fix regressions. Local feature-branch commits are allowed only during manual development outside Supervisor; under Supervisor, the host exclusively owns staging and local checkpoint commits.
- Choose reasonable implementation details not fixed by the SPEC (file locations, types, adapters, internal algorithms), with rationale and tests. Record material choices in DECISIONS under implementation notes.
- Use mock providers and local fixtures for repeatable tests without sending real requests.
- If a task is blocked, document the specific blocker, evidence, dependencies and possible options; continue independent work only.

## Require explicit user approval
- Change a confirmed feature requirement, remove existing game behavior, perform broad unrelated refactors, discard user changes or history, use paid APIs, real API credentials or incurred costs, push/merge to main, publish or deploy to cloud.
- Install or run unfamiliar external software requiring elevated access; request approval where the environment requires it. Do not bypass policy.
- Modify or activate external unattended-resume scheduling or supervisor automation. That is a separate follow-up task.
- Stop before guessing an unresolved product decision that affects the game materially.

## Engineering rules
- Keep the existing game playable without any Commander backend; do not make rendering, input, simulation or game progression depend on network completion.
- The Commander only receives the authorized in-game knowledge described in SPEC; no hidden player state or raw sound source. This is a fictional game simulation, not a real-world decision system.
- Keep one logical Commander per game and reset tactical state per floor. Use fresh session/floor identifiers on lifecycle transitions.
- Keep deterministic algorithms and externally supplied decisions separate. Validate all external inputs; never execute model-generated code. One valid task per Enemy, no task queue.
- Keep secret keys server-side, never commit keys, never put them into browser bundles, fixtures, logs or exported session data. Use ignored local env files with placeholders in examples.
- Never introduce an unbounded autorun/retry loop. Rate-limit, timeout and invalidate late responses.
- Actual file layout, build/test harness, coordinates, timing, room loading and available APIs are unknown until M0. The contracts in INTERFACES are language-agnostic despite TypeScript-style examples.

## Supervisor execution policy (merged from AGENTS-policy.md)
When running under Codex Supervisor, the agent must never stage, commit, push, merge, or alter Git metadata. The host Supervisor exclusively owns staging and local checkpoint commits. Complete up to the configured number of small tasks, run relevant tests for each, update TASKS.md and PROGRESS.md, and leave changes unstaged. Return `continue` only after at least one tested task and both checkpoint files are updated; `finished` only when all tasks are complete; `blocked` for unresolved decisions or approval requirements. Preserve interrupted work and validate it before continuing. All other project requirements remain unchanged. Manual development outside Supervisor may use normal local commits.

This policy overrides conflicting instructions to self-commit or change Git metadata in this file and the feature documents, including TASKS.md and PROGRESS.md. Under Supervisor, a checkpoint prepared by the agent consists of tested changes and updated tracking files awaiting the host's commit.

## Commit/checkpoint convention
For host Supervisor commits, or manual commits outside Supervisor, prefer messages such as `feat(commander): implement room graph (M1)` and `test(commander): cover stale decision rejection (M6)`. Include the task ID in commit messages. Keep one coherent checkpoint per increment; under Supervisor, prepare it without staging or committing. In PROGRESS record tests run (exact command/results), incomplete work, current blocker, and next action. The Git commit itself saves the implementation; the progress file explains how to resume. Record the latest *prior* commit if useful; do not attempt to embed a commit's own hash inside that commit.

## Definition of done
A task is done only if its acceptance criteria are satisfied, tests pass (or an explicitly documented blocker prevents verification), the diff is reviewed, and progress is checkpointed. A blocked/unverified task is not done. Do not claim integration, cost or production readiness without evidence. For v1, real provider integration and deployment may remain approval-gated; offline mock execution must still work.
