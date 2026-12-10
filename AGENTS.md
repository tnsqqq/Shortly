# Agent rules

## Start

1. Read only: AGENTS.md, PROGRESS.md, and the CURRENT phase section of IMPLEMENTATION_PLAN.md (plus sections 2, 4 as needed).
2. Do not read node_modules, package-lock.json, DESIGN.md, public/styles.css or unrelated files.
3. Planning is done. Do not re-audit. Output a plan of at most 8 lines (files, risks, commands), then start. Do not wait for approval unless an approval gate below applies.

## Approval gates (stop and ask ONE question)

- Running any migration on a non-disposable database.
- Deleting or changing production/deployment config, or removing files marked "remove at cutover".
- Adding a dependency not listed in plan section 5, or changing a decision in section 2 or the API contract in section 4.

## Working

- Work on the requested phase only. Do not build future phases early. No unrelated refactors or UI redesigns.
- grep first, then view only needed line ranges. Edit with small diffs. Never re-print whole files.
- Chat replies: about 10 lines max. No tutorials. Do not repeat the plan.
- Ambiguity: choose the simplest option, log it under Decisions in PROGRESS.md, continue.
- Never read out, print or commit .env or secrets. Parameterized SQL only. Validate all input. Enforce ownership server-side.
- Tests: add or update tests for every behavior changed; run relevant tests after each task and the full suite at the end.
- Never claim tests, builds, benchmarks, deployments or manual checks passed unless actually run. Report exact commands and results. Never invent numbers.
- One commit per task: `phaseN: message`.

## Interview notes

Do not explain concepts in chat. Append to docs/interview-notes.md, max 6 bullets per feature: what, why this approach, trade-off, failure mode, how tested, one measured number if any.

## End of phase

Run full tests and lint, update PROGRESS.md, commit, then STOP and print the handoff block below. Never start the next phase.

## Handoff block

PHASE COMPLETED:
CHANGES:
FILES CHANGED:
DEPENDENCIES ADDED/REMOVED:
DATABASE MIGRATIONS (and where they were run):
TESTS/COMMANDS RUN + EXACT RESULTS:
KNOWN ISSUES / DECISIONS:
NEXT PHASE + NEXT CHAT PROMPT:
