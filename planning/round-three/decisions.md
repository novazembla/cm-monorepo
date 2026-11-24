# Decisions log – round three (R3-D…)

Round three is paused; this is its open record (`docs/runbook.md` §2). The decisions keep their `R3-D` IDs. Decision files of other rounds cited here are under the `round/*` tags (`docs/rounds.md`).

### R3-D1 Round three, step "regression tests for the correct cells" (orchestrator, 2026-11-19)
The owner asked the orchestrator to run the round-three work itself instead of editing the round-two handover. This step wrote the regression tests the cross-cutting sweep proposed for its "correct" cells.
- Work list taken from the sweep file, not the register: 25 cells with a proposal; the 8 TOOLING cells were already pinned by the contract tests (the sweep's 33). The register's 39 also counts 6 cells pinned by round-two tests; no new test for those.
- Three agents in parallel, each with its own directories (`regression/content`, `regression/users-mail` + `unit/regression`, `regression/async` + `apps/backend/test/unit/regression`) and its own ID block for a test that fails: `KB-821…829`, `KB-831…839`, `KB-841…849` (outside a round the policy takes the next free number; blocks keep parallel agents apart).
- Tests are normal tests in the gate; they must not pin a known bug (KB-817 last-day hiding, KB-818 files left behind, raw relation inputs beyond the admin form's own shape).
- Result: 33 tests, 32 pass; ASYNC → events found KB-841 (low), so that cell is now a bug. The same cell raised owner question Q33, answered the same day: KB-842 (see R3-D3). Results recorded in the sweep file (section "Round three: regression tests") and the register.
Undo: delete the five new test directories and the KB-841 entry.

### R3-D2 Location items move from round three to a separate locations round (orchestrator, 2026-11-19)
The owner asked for a handover to another session that writes the Locations module tests (API, import/export, SPA, e2e) and the missing event housekeeping tests. That session takes over KB-806…811, KB-814, the location `suggestion` variant of KB-801 and the location side of Q31; round three keeps KB-812, KB-813, KB-815, KB-817…819, the KB-805 highlight variants, the register's incomplete ID lists and the Module-bullet extensions. Round three is paused while the locations round runs; the two never run in parallel. The handover (`work/handover-prompt-locations.md`) was tested on a fresh agent over two question rounds. Undo: drop the note in the sweep file's round-three order and give the items back to round three.

### R3-D3 Owner answer Q33: overlapping event saves keep only the second save's dates (owner, 2026-11-19)
Two overlapping `eventUpdate` calls that each replace the event's dates left the event with the dates of both. The owner decided: "use the second requests date only". Recorded as KB-842 (low, ASYNC, events) with a `[BUG]` test in `packages/api/test/integration/regression/async/event-update-overlap.test.ts`: the first save is held before its write, the second runs to the end, then the first resumes; only the second save's date may remain. Whether the waiting save is rejected or applied without its dates is left to the fix. Undo: delete the test and the entry.

### R3-D4 KB-812 and KB-813 move to the tours round (owner, 2026-11-20)
The tours round takes over KB-812 (deleting a stop does not renumber the rest) and KB-813 (stops in `tours` and tour highlights are not ordered); see the tours round's decisions (tag `round/tours`). The tour part of KB-818 gets a new tour entry in the tours round; KB-818 itself stays with round three. Undo: give the two entries back and remove their `[BUG]` tests from the tours round's scope.

### R3-D5 Remaining round-three items move to the coverage-programme rounds (owner, 2026-11-20)
Coverage-programme decision CV-D4 (tag `round/users`, `docs/testing/decisions/coverage-programme.md`): the page part of KB-818 → round `pages` (new page entry; KB-818 untouched); KB-815 → round `taxonomies`; KB-817, the KB-805 highlight variants and KB-819 → round `site`; the events part of KB-818, the register clean-up and the Module-bullet extensions → round `components`, which closes round three. Until each taking round starts, the items stay as they are (`pending – round three`). Undo: give the items back.
