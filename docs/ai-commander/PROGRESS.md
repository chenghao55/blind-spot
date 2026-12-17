# BLIND SPOT AI Commander — Resume checkpoint
**Last updated:** 2026-12-18 (spec package creation).
**Status:** Specification drafted from confirmed design discussion; implementation not started.

## Resume instructions
1. Read AGENTS.md and all feature docs. Reconcile any existing repository instructions first.
2. Inspect current repository and Git status; preserve existing user work. Select/create feature/ai-commander only if safe.
3. Begin M0.1 in TASKS.md. Do not assume filenames, current floor layout, framework, or functionality exist.
4. After each small testable increment, checkpoint and commit locally per AGENTS. If interrupted, next session starts here and verifies actual Git/worktree.

## Snapshot
| Field | Value |
|---|---|
| Repository | Historical reference: https://github.com/chenghao55/blind-spot (not accessed/audited) |
| Current source revision | Unknown; determine in M0 |
| Branch | Proposed feature/ai-commander; not created by this package |
| Milestone | M0 — ready to begin |
| Last completed implementation task | None |
| Baseline build/tests | Not run |
| Actual game architecture | Unknown until audit |
| Live API / deployed endpoint | None established or verified |
| Paid/API activity | None authorized or performed for this package |
| Next action | Read repository instructions, inspect Git status and audit sources |

## Milestone status
| M | Status |
|---|---|
| M0 audit | READY |
| M1 room graph/navigation | NOT_STARTED |
| M2 task controller | NOT_STARTED |
| M3 local autonomous behavior | NOT_STARTED |
| M4 perception/report | NOT_STARTED |
| M5 memory | NOT_STARTED |
| M6 order processing | NOT_STARTED |
| M7 mock pipeline | NOT_STARTED |
| M8 scheduler | NOT_STARTED |
| M9 local server | NOT_STARTED |
| M10 live LLM | APPROVAL_GATED |
| M11 log/UI | NOT_STARTED |
| M12 integration/balance | NOT_STARTED |
| M13 cloud deployment | APPROVAL_GATED |

Statuses: READY, IN_PROGRESS, DONE, BLOCKED, NOT_STARTED, APPROVAL_GATED. Keep TASKS checkbox state and this summary consistent. Approval-gated live/deployment work must not stop unrelated mock/testing tasks.

## Current blockers / unknowns
- No repository worktree or source code has been supplied/inspected in this packaging task. Existing AGENTS.md contents are unknown.
- Build/test commands, current navigation/sensing, room lifecycle, coordinate conventions and settlement UI need M0 evidence.
- Real LLM model/provider, actual credentials/costs and deployment require explicit user choice/authorization.
- Unattended usage-limit resume is not configured or verified. It is a separate follow-up; consult current official CLI documentation and confirm behavior before designing a supervisor.

## Audit record (fill during M0)
- Existing instructions and relevant file paths:
- Git branch/HEAD/status:
- Existing build/run/test commands and results:
- Current floor/map generation/door representation:
- Room-local/world coordinates:
- NPC lifecycle and simulation across rooms:
- Existing movement, vision/combat/sound:
- Existing settlement and logging:
- Timing/pause conventions:
- Reusable code and integration points:
- Defaults chosen, rationale and units:
- Confirmed requirements conflicting with actual code, if any:
- Independent tasks that can proceed:
- Approval questions/blockers:

## Activity log (append per increment)
| Date/time | Task ID | Summary | Tests/evidence | Status | Next |
|---|---|---|---|---|---|
| 2026-12-18 | — | Consolidated planned engineering documents from the design discussion | No repository tests run | SPEC_READY | M0.1 |

## Latest checkpoint detail (replace each increment, preserve activity log)
- Current task and branch:
- Starting/previous verified commit:
- Files changed:
- Implementation notes / decisions:
- Commands tested and exit results:
- Remaining issues / failed or skipped tests:
- Uncommitted work (if any) and reason:
- Next exact action and dependencies:
- Stop reason (if applicable):
- External API use/approval status:
- Follow-up after spec ready: discuss Codex unattended continuation on Windows; do not configure automatically.
