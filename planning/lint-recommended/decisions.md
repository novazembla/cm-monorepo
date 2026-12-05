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

### D7 `noThenProperty` off for the Yup schemas
- **What:** `noThenProperty` is off for `apps/backend/src/modules/*/forms/**` and `apps/backend/src/validation/**`.
- **Alternatives:** an ignore comment on each `when(…, { then })` call.
- **Why:** Yup's `when(keys, { is, then, otherwise })` API needs a `then` property; the rule guards against thenables, which these objects are not. It was listed among the defaults by analogy, which the owner approved with the plan (2026-12-05).
- **Who:** owner (defaults block)
- **Undo:** remove the override in `biome.json`.
- **Kind:** rule (`docs/architecture.md` lint bullet)

### D8 Four test-domain rules off for the admin tests
- **What:** `noDocumentCookie`, `noComponentHookFactories` and `useDomNodeTextContent` are off for `apps/backend/test/**`, as is `useComponentExportOnlyModules`, which was already off. `useButtonType` stays on.
- **Alternatives:** an ignore comment on each hit.
- **Why:** every hit was checked and is deliberate test code. The tests set and clear the session cookie, define throwaway harness components, and read the rendered text with `innerText`. It was listed among the defaults by analogy, which the owner approved with the plan (2026-12-05).
- **Who:** owner (defaults block)
- **Undo:** remove the override in `biome.json`.
- **Kind:** rule (`docs/architecture.md` lint bullet)

### D9 The unused `additionalFormData` prop of `FieldFileUpload` goes
- **What:** the prop, and the loop that appended its entries to the upload form data, are removed.
- **Alternatives:** fix the check to `d.value !== undefined` with a red-first test.
- **Why:** no caller anywhere passes the prop, so the wrong `typeof … !== undefined` check that `useValidTypeof` found has no effect a test could show. Removing dead code changes no behaviour. The planned found-and-fixed bug therefore does not happen.
- **Who:** orchestrator (round scope; the plan's bug handling has no case for dead code)
- **Undo:** restore the prop from git.
- **Kind:** round

### D10 Sanitise the settings HTML in the admin app (DOMPurify)
- **What:** the admin app sanitises HTML from settings before it renders, in `Footer` (contact info), `MultiLangHtml`, and the disabled branch of `FieldTextEditor`. It uses DOMPurify, a new dependency of `apps/backend`. The bug is found and fixed in WP1: a red-first test, no bug ID, and the commit message describes it.
- **Alternatives:** record it as an open security bug and put a reasoned `biome-ignore` on the four lines.
- **Why:** the owner chose (a) on Q4 (2026-12-05). Only an administrator can store the HTML, but a stored script would run for every user of the admin app, the login page included.
- **Who:** owner
- **Undo:** revert the sanitising and remove the dependency.
- **Kind:** round (dependency and bug fix)

### D11 The test-helper `any` defaults go in a second step (WP2)
- **What:** WP1 commits with the nine reasoned `noExplicitAny` ignores on shared test-helper defaults. WP2 then makes those defaults `unknown`, and every test read gets its own type, mostly through `expectData<T>`. After WP2, the only `noExplicitAny` ignores left are for third-party type gaps.
- **Alternatives:** keep the defaults as a rule; or do the work inside WP1.
- **Why:** the owner chose (a) on Q5 (2026-12-05).
- **Who:** owner
- **Undo:** none needed.
- **Kind:** round
