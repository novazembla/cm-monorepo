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

### SEC-18 Rows without Event ID are not rejected (they overwrite one shared event)
- **Bug entry:** CSV-1
- **Attacker can:** anyone allowed to import (editors and above; contributors can no longer import) changes and unpublishes an event of another owner: every row with an empty Event ID, from any file or user, hashes to the same value and rewrites the same event.
- **Verified:** tested (2026-11-19): an older PUBLISHED event of another owner carrying the empty-ID hash was overwritten (title, dates, status → IMPORTED); within one file, later empty-ID rows overwrote the earlier one without a warning. Rated high (was medium): another owner's published event is overwritten and unpublished, i.e. data loss in normal use. README D8.
- **Test:** 2 failing `[BUG] CSV-1` tests in `packages/api/test/integration/csv-import/identity-and-reimport.test.ts` (2)
- **Fix:** intended behaviour: reject such rows with a warning; no event is created or changed (owner, Q9).

---

## Medium

### SEC-14 No brute-force protection on login
- **Bug entry:** S9
- **Attacker can:** try passwords on `authLogin` without limit: `authLimiter` is defined but never mounted (no use anywhere in `packages/api/src`).
- **Verified:** tested (2026-11-19): after 10 wrong passwords in a row for one account, the 11th attempt with the correct password (same second) still gets an access token. README S9.
- **Test:** 1 failing `[BUG] S9` test in `packages/api/test/integration/auth/login-rate.test.ts` (1)
- **Fix:** intended behaviour: after 10 wrong passwords for one account, the 11th attempt within the same minute is refused, even with the correct password (plan §4.1).

---

## Low

### SEC-4 Re-import resets slugs and status of an existing event
- **Bug entry:** CSV-6
- **Attacker can:** an editor's CSV re-import of an existing Event ID regenerates the event's slugs (its public URLs change) and sets its status back to IMPORTED, which unpublishes an event that another editor had PUBLISHED. A contributor can no longer run an import: imports need the right to update every record of the type, and the import script runs under the rights of the import's owner, so it changes no record that owner may not update.
- **Verified:** read (2026-11-22): the update branch of `processDataImportedRow` writes the new slugs and the IMPORTED status; the access rule is checked in `doChores` and per row.
- **Test:** 2 failing `[BUG] CSV-6` tests in `packages/api/test/integration/csv-import/identity-and-reimport.test.ts` (1), `packages/api/test/integration/import-export-r2/csv-import.test.ts` (1)
- **Fix:** intended behaviour: keep slugs and status of existing events; only new events start as IMPORTED/IMPORTEDWARNINGS (Q8). Title and other content are updated. Terms an editor added by hand are kept (owner default Q9, plan round two §4.3); today `terms: { set: … }` replaces them with the row's event types.

### SEC-5 Status options marked disabled are selectable
- **Bug entry:** UI-11
- **Attacker can:** a contributor can choose Published or Rejected in the status select; the API refuses such a save, so the effect is a refused request and a misleading screen.
- **Test:** 3 failing `[BUG] UI-11` tests in `apps/backend/test/browser/events/update.browser.test.tsx` (1), `apps/backend/test/browser/locations/update.browser.test.tsx` (1), `apps/backend/test/browser/tours/update.browser.test.tsx` (1)
- **Fix:** intended behaviour: for a contributor, Published and Rejected are disabled (plan UI-c9, Q18).

### SEC-10702 The operations that send mail have no rate limit
- **Bug entry:** KB-10702
- **Attacker can:** flood any address with reset or verification mails (the mails carry the site's name and sender address), or create accounts without limit when signup is open; the cost falls on the mail account and on the victim's inbox.
- **Test:** 3 failing `[BUG] KB-10702` tests in `packages/api/test/integration/users-auth/mail-rate-limit.test.ts` (3)
- **Fix:** intended behaviour: same rule as S9: after ten requests per address (for signup: per client, as the address is new each time) within a minute the eleventh is refused.

### SEC-12902 An unexpected server error reaches the client with its own text
- **Bug entry:** KB-12902
- **Attacker can:** a caller who can make a resolver fail (for example while the database is unreachable) reads the internal error's class and message, which can name hosts, tables or library internals.
- **Test:** 1 failing `[BUG] KB-12902` test in `packages/api/test/integration/auth/error-leaks.test.ts` (1)
- **Fix:** intended behaviour: an error that is not an API, authentication, validation or Prisma error is answered with a generic message and code `INTERNAL_SERVER_ERROR`; the text goes to the log only. (A query that does not parse keeps its syntax message.)

### SEC-12903 An error inside an `authorize` callback is answered as UNAUTHENTICATED with its raw text
- **Bug entry:** KB-12903
- **Attacker can:** the raw text of a failing authorization check (for example a database failure) reaches the client; the code `UNAUTHENTICATED` also makes the admin app start a token refresh for a server fault.
- **Test:** 1 failing `[BUG] KB-12903` test in `packages/api/test/integration/auth/error-leaks.test.ts` (1)
- **Fix:** intended behaviour: only the known refusals (refresh hint, rejected, `false`) are answered as authentication errors; any other error is answered as an internal error with a generic message and no authentication code.

### SEC-13301 A public suggestion can take over the pending suggestion image of another visitor
- **Bug entry:** KB-13301
- **Attacker can:** without logging in, call `eventSuggestion` or the location `suggestion` with `heroImage.connect.id` of an image that another visitor has just uploaded through `/suggestionImage` and not yet used (ids are sequential and guessable). The image becomes the hero image of the attacker's suggestion and its alt text, credits and crop are overwritten; the other visitor's suggestion is then refused, because the image is no longer a suggestion image. No other image can be reached: any image that is not a pending suggestion image is refused.
- **Verified:** tested (2026-11-22) for both mutations: an image of type "suggestion" owned by the suggestions owner is taken over by a second anonymous suggestion that knows only its id.
- **Test:** 2 failing `[BUG] KB-13301` tests in `packages/api/test/integration/images/event-suggestion-image.test.ts` (1), `packages/api/test/integration/images/location-suggestion-image.test.ts` (1)
- **Fix:** intended behaviour: a suggestion can take over only the suggestion image that its own visitor uploaded; knowing the numeric id is not enough. How the upload is proven (for example the `nanoid` the upload route returns) is for the owner to decide.

---

## Reviewed, not security issues

Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.

- **KB-818 Deleting or purging an event, tour or page leaves its hero image and files for ever:** files in `public/` are reachable by URL from upload on, whatever the record's status, so deleting a record (e.g. as a takedown) does not take its image offline. Nobody gains new access, since the URL had to be known before; the other impact is disk use.
- **KB-815 `frontendSettings` term counts include unpublished events and locations:** only the number of unpublished records per term is revealed, no content.
- **KB-819 Event suggestions accept dates that end before they start:** an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
- **KB-10449 An email address already in use gets only the generic write error in Users and Profile:** the fix only moves where the API's existing "Email already taken" error is shown and discloses nothing new; the three screens need a login (Users: administrator).
