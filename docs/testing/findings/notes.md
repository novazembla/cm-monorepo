## Non-bug notes

Things that are not bugs: `data-testid` uses, questions for the owner, tests that could not be written. One `####` heading or bullet per note, prefixed with the WP (e.g. `WP6:`).

#### WP0: Baseline dependency changes from WP0 install (accepted by owner)

Installing the pinned test devDependencies (test plan §2.1) moved 14 existing packages in `package-lock.json` to newer in-range versions. npm replaced the top-level copies instead of nesting a second copy. The owner accepted this on 2026-11-18. No other existing package changed.

| Package | Before → after | Forced by (new package) |
|---|---|---|
| `tinyglobby` | 0.2.15 → 0.2.17 | `vitest` |
| `picomatch` (nested under `tinyglobby`) | 4.0.3 → 4.0.7 | `vitest` |
| `@jridgewell/sourcemap-codec` | 1.5.5 → 1.6.0 | `vitest` (via `magic-string`) |
| `@babel/parser` | 7.28.4 → 7.29.14 | `@vitest/coverage-v8` (via `magicast`) |
| `@babel/types` | 7.28.4 → 7.29.14 | `@vitest/coverage-v8` (via `magicast`) |
| `@babel/helper-string-parser` | 7.27.1 → 7.29.14 | `@vitest/coverage-v8` (via `magicast`) |
| `@babel/helper-validator-identifier` | 7.27.1 → 7.29.7 | `@vitest/coverage-v8` (via `magicast`) |
| `ws` | 8.18.3 → 8.23.0 | `@vitest/browser` |
| `flatted` | 3.3.3 → 3.4.4 | `@vitest/browser` (via `@vitest/ui`) |
| `tmp` | 0.2.5 → 0.2.7 | `testcontainers` |
| `@protobufjs/codegen` | 2.0.4 → 2.0.5 | `testcontainers` (via `dockerode` → `protobufjs`) |
| `@protobufjs/eventemitter` | 1.1.0 → 1.1.1 | `testcontainers` (via `dockerode` → `protobufjs`) |
| `@protobufjs/fetch` | 1.1.0 → 1.1.1 | `testcontainers` (via `dockerode` → `protobufjs`) |
| `@protobufjs/utf8` | 1.1.0 → 1.1.2 | `testcontainers` (via `dockerode` → `protobufjs`) |

Watch points during the upgrade work:
- `tmp` is a direct root dependency (`^0.2.5`), used by `exceljs` and `packages/api`.
- `@protobufjs/*` are used by `@apollo/protobufjs` (Apollo Server runtime).
- `@babel/parser` / `@babel/types` belong to the Babel toolchain that builds `dist`.
- `@jridgewell/sourcemap-codec` is used by `nano-css` (SPA runtime via `react-use`).

#### WP0: Location autocomplete has no accessible name (seam U3 incomplete)

Seam U3 (`inputId: id` in `FieldSingleSelectAutocomplete`) links `<label for="locationId">` to the input. But downshift 6 also sets `aria-labelledby="downshift-<n>-label"`, and that id does not exist. As a result the location input's accessible name is empty: `getByRole("textbox", { name: "Location" })` and `getByLabel("Location")` both fail. The proposed fix is a one-line addition to the same `useCombobox` options: ``labelId: `${id}-label` ``, which is the id Chakra gives the `FormLabel`. **Resolved:** applied by the orchestrator's decision (`docs/testing/decisions-log.md` D6); the browser and e2e smokes now assert the name "Location".

#### WP0: `privateJSONDataKeys` in `apps/api/culturemap.js` has no effect (output timestamps exposed)

- **Where:** `apps/api/culturemap.js:4-10` sets `privateJSONDataKeys` at the **top level** of the site config. The code reads only `apiConfig.db.privateJSONDataKeys` (defaults in `packages/api/src/config/index.ts:150-161`; used e.g. in `packages/api/src/dao/event.ts`, `dao/location.ts`, `dao/tour.ts` via `filteredOutputByBlacklist…(…, apiConfig.db.privateJSONDataKeys.<scope>)`). `updateApiConfig` merges the block into an unused top-level key.
- **Second barrier:** the DAOs capture `const apiConfig = getApiConfig()` at import, and `updateApiConfig` replaces the object afterwards (01 §2.2). So even under `db` the override would not reach them.
- **Meant to hide:** `createdAt`, `updatedAt` for location, event and tour; `password` for all and user; placeholders `test1`–`test5`.
- **Consequence:** `createdAt`/`updatedAt` of events, locations and tours are returned by the API, also to anonymous callers on public queries. WP0 checked this over HTTP on 2026-11-18 for `event(id)`. `password` and `fullText` stay hidden because the built-in `db.privateJSONDataKeys` defaults already cover them. The `test*` keys match no column.
- **Already listed?** Not in `docs/known-security-issues.md`. `docs/project/README.md` defect **F36** covers the same config mechanism (`updateApiConfig`; top-level `defaultPageSize` has no effect), but not this key. Its claim that `privateJSONDataKeys.all` gets duplicate entries does not apply, because the block never reaches `db`.
- **Severity:** low (metadata exposure, intended to be hidden by the site config). No test written (owner decision pending). WP1 tests must not assert that timestamps are absent.

#### WP0: e2e – full page load right after login sometimes lands on /login

In the e2e smoke, `page.goto("/events/update/<id>")` right after logging in sometimes ended on `/login` (once in two runs). The session restore via `authRefresh` failed. Navigating inside the SPA (sidebar → "Edit event") is stable. Possible cause, not verified: `authLogin` deletes the user's old token rows without awaiting (01 §4.4), which can race with the new refresh-token row. WP7: navigate inside the SPA after login, or wait for the session to settle before a reload. If P-journeys need reloads (P3, P13), consider pinning this as a finding.

#### Verification (2026-11-19)

- **Clean state:** removed `test-results/`, `e2e/.cwd/`, `node_modules/.vite`, `.vite-temp`, `.vitest-cache` (no `playwright-report/`, no `e2e/.state.json`, no leftover Testcontainers containers). Cleaned again before run 2.
- **`npm run test:all`, run 1 and run 2 (identical):** 509 tests (Vitest 487, Playwright e2e 22). Passed 430, failed `[BUG]` 79 (all by assertion), other failures 0, skipped/todo 0, check-bugs ok, RESULT OK, exit 0. The set of failing tests is the same in both runs; Playwright reports 0 flaky (retries 0).
- **`npm run verify`:** exit 0. Both `tsc` checks clean; gate Vitest 414 passed / 73 skipped (the `[BUG]` tests), e2e 16 passed; `verify:typegen` clean.
- **Findings:** `node scripts/test/assemble-findings.mjs` + `node scripts/test/check-bugs.mjs --report <run 2 vitest.json> --report <run 2 playwright.json>`: 79 `[BUG]` tests, 60 entries, 0 errors, 0 warnings. Every entry has all fields, a `file:line` and existing test titles. Per WP: WP1 8, WP2 9, WP3 13, WP4 8, WP5 6, WP6 11, WP7 6 IDs (UI-1 shared WP6/WP7).
- **Coverage:** every case ID of Appendices A–F is in a test title or covered by the `[BUG]` test of its ID (E45 → EV-7). Visual V1–V6 exist in source but are not part of `test:all`.
- **Diff/lockfile:** changes within the allowed set (test files/config, §2.7 seams, D7 edits, `package.json`/lock additions, `.gitignore`, README paragraph). `package-lock.json`: 209 added entries, 0 removed, exactly the 14 accepted bumps above. The test runs wrote nothing tracked or untracked-unignored into the repo (only `work/findings.md`, gitignored `packages/core/dist`, `test-results/`, `e2e/.cwd/`).
- **Timings (run 2):** Vitest step 19.2 s (unit+contract, integration and browser run concurrently: integration window 14.9 s, browser 12.5 s, unit 3.3 s), core build 1.9 s, e2e 65.3 s; total 86.6 s. `verify` 58.5 s.
- **Open issues:** (1) ~~U3 note stale~~ – corrected by the orchestrator. (2) `apps/backend/package.json` also has three existing entries re-sorted by npm (no version change). (3) `check-bugs.mjs` without `--report` and without reports in `test-results/<run-id>/` exits 0 with warnings only; use it with reports or through `test:all`/`test:bugs`. (4) `work/` is gitignored (D5), so the findings are not committed.
