# Handover: round `<round>`

Range: `<first commit>` to `<last commit>`, branch `<branch>`.
Kind: test | upgrade. Plan and decisions: `planning/<round>/`. Runbook: `docs/runbook.md` §4 step 10.
This file is self-contained: it cites nothing in `work/`. After the round closes it is read from the tag `round/<round>`.

## 1. Result in one table
| | Baseline (before the round) | Now (`<commit>`) |
|---|---|---|
| Normal tests passed | | |
| `[BUG]` tests failing by assertion | | |
| Regressions | – | |
| Visual screenshots | | |
| `check-bugs --final` | – | |
| `verify`, `verify:build` | | |
| `fallow:dead-code` | | |

Count check:
- `[BUG]`: baseline − `[BUG]` tests turned normal + new `[BUG]` tests = now;
- passed: baseline passed + turned normal + new tests − deleted = now.

Commits after the last full run, and what was re-run for them: <…>

## 2. Security
### Closed
- <SEC-n (bug ID): what an attacker can no longer do>
### Open
Unchanged by the round, unless listed here; see `docs/known-security-issues.md` (generated).

## 3. Closed IDs and patterns
| ID | Step | How |
|---|---|---|

Pattern rows removed or shrunk: <slugs>

## 4. Bugs found and fixed in steps
<each with its red-first test> | None.

## 5. New IDs
<IDs with one line each; all open ones are red by assertion>

## 6. Commits
| Step | Commit | Content |
|---|---|---|

## 7. Dependency versions
| Package | Before | After |
|---|---|---|
| removed | | <list> |

Config coupling to re-check on the next bumps (tsconfig `paths`, build config): <…>

## 8. Rule decisions
<what changed for users or clients, and the product rule (`docs/rules/`) added or changed> | None.

## 9. Review list of test changes (runbook §10)
<n files (n new), n tests deleted, n skips, n snapshot or baseline updates>
- `[BUG] ID` removed on closure: <files>
- harness, support or config: <files>
- selector or setup changes with unchanged assertions: <files>
- rewritten at behaviour level: <files>
- owner-decided behaviour changes: <files, decision>
- new tests: <files>

To confirm by the owner: <items>

## 10. Deploy notes for the owner
- `npm ci` (lockfile changed?), migrations, environment variables, scripts: <…>

## 11. Flakes and noise
<…>

## 12. Open points for the owner
Copied from the question file (runbook §5); each point with its context, options and recommendation as bullets.
### Q<n> <short title>
- **Context:** <…>
- **Options:** <(a) …, (b) …>
- **Recommendation:** <…>

## 13. Leads for the next round
- <…>

## 14. Not verified for this handover
- <checks not re-run after the last commit, manual checks not done>
