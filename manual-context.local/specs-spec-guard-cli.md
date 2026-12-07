# SPEC-SG — spec-guard CLI (npx spec-guard --diff)

- Version: 1.0
- Status: active
- Purpose: spec-guard-cli
- Updated: 2026-12-07

## Summary
A CLI that diffs a change against the Meko knowledge base and reports
spec-guard violations before they land: error-envelope violations,
unscoped endpoints, and reintroduced KB bugs. Every finding cites its
KB doc plus the DECISION/SPEC memory IDs behind it.

## Scope
- Includes: `npx spec-guard --diff` analysis of a working-tree diff;
  error-envelope rule checks; endpoint scope checks; KB regression
  checks; finding citations.
- Excludes: Auto-fixing violations; KB upload/publish (commander-gated);
  non-diff (full-repo) audit mode.

## Actors
| ID | Name |
|----|------|
| ACTOR-DEV | Developer running the CLI pre-commit |
| ACTOR-CI | CI job running the CLI as a gate |

## Requirements

### FR-SG-001 — The CLI flags diff hunks that violate the error-envelope standard.
- Kind: functional
- Status: active
- Priority: must
- Source: instruction
- Rationale: Inconsistent error shapes break clients; the guard must
  catch them at diff time, not in review.
- Supersedes: none
- Acceptance:
  - **AC-SG-001** — Given a diff that adds or changes an API error
    response outside the standard envelope, `npx spec-guard --diff`
    exits non-zero and reports the offending hunk with the violated rule.
- Notes: Envelope definition lives in the KB; CLI resolves it via KB lookup.

### FR-SG-002 — The CLI flags endpoints not covered by any spec scope.
- Kind: functional
- Status: active
- Priority: must
- Source: instruction
- Rationale: Unscoped endpoints ship untested and undocumented behavior.
- Supersedes: none
- Acceptance:
  - **AC-SG-002** — Given a diff that adds or changes an endpoint with
    no owning spec scope, `npx spec-guard --diff` exits non-zero and
    reports the endpoint plus the specs searched.

### FR-SG-003 — The CLI flags reintroduction of known KB bugs.
- Kind: functional
- Status: active
- Priority: must
- Source: instruction
- Rationale: Fixed bugs must stay fixed; the KB is the regression oracle.
- Supersedes: none
- Acceptance:
  - **AC-SG-003** — Given a diff matching a bug pattern recorded in the
    KB, `npx spec-guard --diff` exits non-zero and reports the matched
    bug with its KB reference.

### FR-SG-004 — Every finding cites its evidence.
- Kind: non-functional
- Status: active
- Priority: must
- Source: instruction
- Rationale: A finding without a citation is unactionable and untrusted.
- Supersedes: none
- Acceptance:
  - **AC-SG-004** — Every finding emitted by `npx spec-guard --diff`
    includes the KB doc reference and the DECISION/SPEC memory IDs
    supporting it; a finding missing any citation is a CLI defect.

## Interfaces
### API-SG-001 — npx spec-guard --diff
- Auth: none (local run; KB reads use the caller's Meko credentials)
- Request: flags `--diff` (required); optional `--base <ref>` (default: merge-base)
- Response: exit 0 + `OK` summary when clean; exit 1 + finding list otherwise

## Rules
- **RULE-SG-001** — Clean diff ⇒ exit 0. Any reported finding ⇒ exit 1.
- **RULE-SG-002** — No finding may ship without KB doc + DECISION/SPEC IDs.

## Errors
| Code | Condition |
|------|-----------|
| exit 2 | CLI usage error (missing diff, unreadable ref, KB unreachable) |
| exit 1 | One or more findings reported |

## Verification
| Test | Covers | File | Method | Check | Status |
|------|--------|------|--------|-------|--------|
| TC-SG-001 | AC-SG-001 | `tests/spec-guard/envelope.test.ts` | test | `npx spec-guard --diff` on envelope-violation fixture | missing |
| TC-SG-002 | AC-SG-002 | `tests/spec-guard/scope.test.ts` | test | `npx spec-guard --diff` on unscoped-endpoint fixture | missing |
| TC-SG-003 | AC-SG-003 | `tests/spec-guard/regression.test.ts` | test | `npx spec-guard --diff` on KB-bug-reintro fixture | missing |
| TC-SG-004 | AC-SG-004 | `tests/spec-guard/citations.test.ts` | test | `npx spec-guard --diff` output citation audit | missing |

## Open Questions
- **Q-SG-001** (`needs-evidence`) — Exact error-envelope shape: resolves
  once the KB envelope doc is indexed; until then AC-SG-001 fixtures are provisional.

## Changelog
- **1.0** (2026-12-07, created) — Initial spec: FR-SG-001..004 with
  AC-SG-001..004 drafted under commander-claude-1 claim.
