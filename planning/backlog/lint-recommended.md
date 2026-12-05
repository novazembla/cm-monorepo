# Backlog: Biome recommended rules and the promise rules

Status: open; agreed by the owner on 2026-12-05, to run as a round right away.

- **Goal:** lint with Biome's whole `recommended` set plus the nursery rules `noFloatingPromises` and `noMisusedPromises`, everywhere Biome lints today, and with `--error-on-warnings` as now. The project's own rules beyond recommended stay (`useNamingConvention`, `noVar`, `useImportExtensions`, `useThrowOnlyError` and the others); where a project rule sets a stricter level than recommended, the stricter one wins.
- **Why:** `biome.json` uses `"preset": "none"` and lists rules one by one, a 1:1 carry-over of the old ESLint rules (build-tools round, "no new lint rules beyond what ESLint enforces today"). That kept `any`, floating promises and several bug classes out of lint. The owner replaces that decision with this one.
- **Size today** (Biome 2.6.10, scratch comparison `work/biome-compare/report.md`; the numbers are only a guide and change with the code):
  - 40 recommended rules fire, about 1850 diagnostics. The big ones: `noExplicitAny` about 1160 (about 600 in `apps/backend/src`, 340 in `packages/api/src`, 140 in backend tests), `useImportType` about 110, `noAccumulatingSpread` about 95, `useOptionalChain` about 75, `noImplicitAnyLet` about 45, `useParseIntRadix` about 40, `noArrayIndexKey` 30, `noNonNullAssertion` about 25 (API and core packages; the other parts have it already).
  - About 190 further recommended rules have no hit today and cost nothing to switch on.
  - `noFloatingPromises` 22, `noMisusedPromises` 8.
- **Speed:** the two promise rules do not slow lint down measurably (a full lint with them takes about a second, as without), so they go into the normal lint scripts and the pre-commit hook, not into a separate round-end check. They are nursery rules: a Biome upgrade may change what they report, so a Biome upgrade step reruns lint and fixes or reports the new hits.
- **Owner questions for the plan:**
  1. Domains: `biome.json` sets every domain to `none`, which also drops recommended rules of the `react` and `test` domains. Proposal: `react` recommended for `apps/backend`, `test` recommended for test files, `next`, `solid`, `qwik`, `vue` stay off.
  2. `noExplicitAny`: replace each `any` with the real type, a narrower type or `unknown` plus a check. A `biome-ignore` only where a real type is not possible (for example a third-party type gap), with the reason in the comment; the round reports how many are left.
  3. Order: rule switch-on with zero hits and the safe auto-fixes first, then the bug-class rules, then `noExplicitAny` package by package, each a step with its own gate.
- **Touches:** `biome.json`; code in `packages/core/src`, `packages/api/src`, `apps/api/src`, `apps/backend`, `scripts/`, `e2e/`, and the tests under them that Biome lints. A fix that changes behaviour (a floating promise that is now awaited, a `parseInt` radix) follows the bug policy: a real bug found this way gets its `[BUG]` test and list entry, or is fixed in the same step as an upgrade-step bug (`docs/testing/bug-policy.md`).
- **Docs at close:** the lint bullet in `docs/architecture.md` (recommended plus the project rules, the two promise rules).
- **Check:** `npm run lint` clean with `--error-on-warnings`; type checks; `verify:step`; the visual run for steps that touch admin components.
