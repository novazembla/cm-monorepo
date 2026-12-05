# Decisions: round `lint-recommended`

### D1 One step, several workers
- **What:** WP1 is one step and one commit. Inside it, several Sonnet workers work on disjoint owned paths, at most three at a time: one config worker, two hub workers, then the fan-out in waves, then a sweep. There is one reviewer and one full gate for the step.
- **Alternatives:** the backlog's order of several steps (zero-hit rules and safe fixes, then the bug-class rules, then `noExplicitAny` package by package), each with its own gate.
- **Why:** the owner asked for one step using Sonnet subagents (2026-12-05).
- **Who:** owner
- **Undo:** split WP1 into the backlog's steps before it starts.
- **Kind:** round

### D2 `test` domain at recommended
- **What:** Biome's `test` domain runs at recommended for test files, in this repo and in the frontend repo.
- **Alternatives:** keep it at `none`, as today.
- **Why:** the owner's words (2026-12-05): "okay turn it on. I want the project to be aligned with a standard 2026 biome setup the eslint past can be simply forgotten."
- **Who:** owner
- **Undo:** set the domain back to `none` in `biome.json`.
- **Kind:** rule (it goes into the lint bullet of `docs/architecture.md` at the WP1 commit)

### D3 Standard setup, tests included
- **What:** the recommended set applies to test files as it does to source, `noExplicitAny` included. Exceptions per rule only where a rule clashes with a library API or with deliberate test code, each one recorded as a decision.
- **Alternatives:** `noExplicitAny` at `info` level in tests, or off in tests.
- **Why:** the same owner statement as D2 (2026-12-05).
- **Who:** owner
- **Undo:** an override for test files in `biome.json`.
- **Kind:** rule (`docs/architecture.md` lint bullet)

### D4 Every ESLint carry-over rule stays; only the ones beyond recommended are listed
- **What:** every rule enforced today stays enforced. `biome.json` lists only what recommended does not already give:
  - the rules that are not in recommended (24 today, `work/lint-recommended/handlist-delta.txt`);
  - entries that carry options (for example the `noUnusedVariables` ignore list, `useImportExtensions` with `.js` extensions, `useNamingConvention`, `noRestrictedGlobals`);
  - entries that raise a rule whose recommended default is `info` (infos do not fail `--error-on-warnings`).

  Entries that only repeat a recommended rule at warn or error level go. The react-domain rules (`useExhaustiveDependencies`, `useHookAtTopLevel`) are covered by the react domain for `apps/backend` and are not listed again. Where a listed rule and recommended differ in level, the stricter one wins.
- **Alternatives:** keep the full hand lists as they are; or keep only the rules the build, the architecture and the untyped scripts need, plus four bug guards.
- **Why:** the owner (2026-12-05): "please do take all eslint rules. don't list the old eslint rules that are already covered in the recommended list explicitly just the additional ones."
- **Who:** owner
- **Undo:** restore the hand lists from git.
- **Kind:** rule (`docs/architecture.md` lint bullet)

### D5 `packages/api/test` is linted
- **What:** the lint scope and `npm run lint` include `packages/api/test`, with the same rules as everywhere else and no exceptions. A typed GraphQL-result helper in `packages/api/test/support` replaces the `result.data!.x` pattern.
- **Alternatives:** lint it with `noNonNullAssertion` off for tests; leave it out.
- **Why:** the owner chose (a) (2026-12-05).
- **Who:** owner
- **Undo:** remove the path from the lint includes and scripts.
- **Kind:** rule (`docs/architecture.md` lint bullet)

### D6 Workers in waves of at most three
- **What:** at most three working agents run at a time in this session, across all of WP1 (config, hubs, fan-out waves, sweep). The limit is per session: the frontend session has its own three.
- **Alternatives:** all fan-out workers at once.
- **Why:** the owner chose (a) and added (2026-12-05): "Three workers per session max (frontend/monorepo)".
- **Who:** owner
- **Undo:** none needed.
- **Kind:** round
