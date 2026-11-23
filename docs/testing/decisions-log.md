# Decisions log (index)

Decisions taken during the test rounds: what was decided, why, alternatives, how to undo. The log was split by round on the owner's request (2026-11-19, locations round), like the bug list; entries were moved unchanged and keep their IDs. References elsewhere that name `docs/testing/decisions-log.md` with an ID find the entry through this index.

| Round | IDs | File |
|---|---|---|
| Round one | `D1`…`D19` (plus "decisions taken with the owner" and handover notes) | `docs/testing/decisions/round-one.md` |
| Round two | `R2-D1`…`R2-D20` | `docs/testing/decisions/round-two.md` |
| Round three | `R3-D1`… | `docs/testing/decisions/round-three.md` |
| Locations round | `L-D1`… | `docs/testing/decisions/locations.md` |
| Tours round | `T-D1`… | `docs/testing/decisions/tours.md` |
| Round `users` | `U-D1`… | `docs/testing/decisions/users.md` |
| Round `admin` | `AG-D1`… | `docs/testing/decisions/admin.md` |
| Coverage programme | `CV-D1`… | `docs/testing/decisions/coverage-programme.md` |
| Upgrade runbook (rules for every upgrade round) | `UG-D1`… | `docs/upgrade/decisions/runbook.md` |
| API upgrade round | `API-D1`… | `docs/upgrade/decisions/api.md` |
| Chakra UI 3 round | `CK-D1`… | `docs/upgrade/decisions/chakra.md` |
| Admin dependencies round | `AD-D1`… | `docs/upgrade/decisions/admin-deps.md` |

Rules:
- A new decision is appended to the file of the round it belongs to, with the next ID of that round (`D…` round one, `R2-D…`, `R3-D…`, `L-D…`, `T-D…`, `U-D…`, `AG-D…`, `CV-D…`, `UG-D…`, `API-D…`, `CK-D…`, `AD-D…`). A new round gets a new file and a row here; upgrade rounds keep theirs in `docs/upgrade/decisions/`.
- `D4` etc. in `[BUG]` titles are README bug IDs, not decisions.
- Only the orchestrator (or the owner) edits these files; agents report decisions.
