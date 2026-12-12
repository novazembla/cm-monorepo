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

### SEC-S2KCWV The public image list serves every image row, whatever its status and whoever uses it
- **Bug entry:** KB-ZX9NPC
- **Attacker can:** an anonymous attacker lists and downloads the pictures of unpublished drafts, and the files of trashed or deleted images, and learns the owner ids and credits behind them. Verified by the `[BUG]` test (tested). Fix idea: restrict the read rule of `Image` for visitors to images a published record uses, left out by status as in the public reads of records, and decide separately what `imageStatus` may answer for an upload in progress. The owner decides on the fix.
- **Test:** 1 failing `[BUG] KB-ZX9NPC` test in `packages/api/test/integration/images/public-image-list.test.ts` (1)
- **Fix:** intended behaviour: an anonymous caller (and any reader of published records only) is served only images that a published record uses and that are not ERROR, TRASHED or DELETED, as the public reads of records are; the images of drafts and failed images stay with the editors and the owner.

---

## Medium

None.

---

## Low

None.

---

## Reviewed, not security issues

Checked for security impact and judged harmless; they stay plain bugs in `docs/known-bugs/`.

None.
