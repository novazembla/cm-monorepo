# Known security issues

Generated from `docs/known-bugs/` by `node scripts/test/security-view.mjs` – do not edit.

Each issue lives in its main bug entry in `docs/known-bugs/` (the module file or `cross-cutting.md`; `**Security:** SEC-n – <rating> – <what an attacker can do>`, policy `docs/testing/bug-policy.md` §3.1 and §3.7). To change an issue, edit that entry and run the script again; `node scripts/test/check-bugs.mjs --final` reports this file when it is out of date. Counts: `node scripts/test/check-bugs.mjs --summary`.

Rating (README scale): **Critical** = exploitable anonymously with serious impact, or an account that gains full administrator rights. **High** = needs an account or a precondition, or anonymous with limited impact. **Medium** = limited impact. **Low** = edge case or latent. The rating can differ from the severity of the bug entry.
Verification: **tested** = confirmed by failing `[BUG]` tests (listed under Test); **inferred** = follows from the code but not confirmed; **read** = confirmed by reading the code.

---

## Critical

None.

---

## High

None.

---

## Medium

None.

---

## Low

### SEC-13301 A public suggestion can take over the pending suggestion image of another visitor
- **Bug entry:** KB-13301
- **Attacker can:** without logging in, call `eventSuggestion` or the location `suggestion` with `heroImage.connect.id` of an image that another visitor has just uploaded through `/suggestionImage` and not yet used (ids are sequential and guessable). The image becomes the hero image of the attacker's suggestion and its alt text, credits and crop are overwritten; the other visitor's suggestion is then refused, because the image is no longer a suggestion image. No other image can be reached: any image that is not a pending suggestion image is refused.
- **Verified:** tested (2026-11-22) for both mutations: an image of type "suggestion" owned by the suggestions owner is taken over by a second anonymous suggestion that knows only its id.
- **Test:** 2 failing `[BUG] KB-13301` tests in `packages/api/test/integration/images/event-suggestion-image.test.ts` (1), `packages/api/test/integration/images/location-suggestion-image.test.ts` (1)
- **Fix:** intended behaviour: a suggestion can take over only the suggestion image that its own visitor uploaded; knowing the numeric id is not enough. How the upload is proven (for example the `nanoid` the upload route returns) is for the owner to decide.

### SEC-20301 The error handler of the Express app answers the raw text of a route error, in every environment
- **Bug entry:** KB-20301
- **Attacker can:** a caller who makes a REST route fail with an error of the server's own reads that error's class name and text in the HTTP answer, in production too. The paths that reach it today: the export download (`/exports/:fileName`) answers every file-system error except "file not found" with Node's own text (which can carry the server path of the exports folder), and the static file middleware does the same for its file-system errors. The export path needs a valid signed link, and both need a fault of the file system that the caller cannot cause at will; the text shows server paths and library wording, not stored data. The upload routes and `/geojson` already replace their internal errors with fixed texts, and body-parser texts only describe the caller's own request. Rated low for those reasons, not because production masks the text: it does not.
- **Test:** 1 failing `[BUG] KB-20301` test in `packages/api/test/integration/uploads/route-error-answer.test.ts` (1)
- **Fix:** intended behaviour: an error that is not an `ApiError` is answered with the generic status text (`Internal Server Error`, status 500) in every environment; the text goes to the log only. Errors of the API keep their message and status. Best done by letting the route errors reach the terminating handlers of `middlewares/error.ts` and dropping the inline handler.

---

## Reviewed, not security issues

Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.

None.
