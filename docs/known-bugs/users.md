# Known bugs – module `users` (entries whose **Module:** bullet names only `users`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Contract / core

### F42 Role permission dedupe uses `in` on arrays
- **Severity:** low
- **What the code does:** the dedupe in `extend` and `addPermissions` tests array indexes, not values, so a repeated call stores the role or permission again. The permission lookups hide this because they go through a `Set`; `getExtendedRoles` has no `Set` and lists a role extended twice twice (measured on a fresh registry).
- **What it should do:** each extended role and permission is stored once (use `includes`); `getExtendedRoles` lists each role once.
- **Class:** ACCESS
- **Module:** users
- **Where:** `packages/core/src/roles/index.ts › roles.extend`, `› roles.addPermissions`
- **Proven by:** `packages/core/test/unit/utils/roles-dedupe.test.ts › [BUG] F42 extending a role twice with the same role lists it once`

### S18 Output blacklist does not recurse into nested arrays
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Pattern:** `filtered-output-array-recursion`
- **Security:** SEC-22 – low – nothing today (latent): a future `include` that puts users in an array inside an object would leak `password`.
  - **Verified:** tested (2026-11-19, unit): `{ users: [{ password }] }` and `{ event: { owners: [{ password }] } }` keep `password` after the blacklist. The whitelist has the same gap (KB-102). README S18.
- **What the code does:** an array that sits inside an object is not a plain object, so it is copied unchanged; blacklisted keys of the objects in it stay. Top-level arrays and nested objects are filtered.
- **What it should do:** remove blacklisted keys at any depth, including objects inside arrays nested in objects (plan §4.1).
- **Where:** `packages/core/src/utils/filteredOutput.ts › filteredOutputByBlacklist`
- **Proven by:**
  - `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] S18 removes a blacklisted key inside an array nested in an object`
  - `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] S18 removes a blacklisted key inside an array nested two objects deep`

## Other API areas

### KB-1 Login deletes old tokens without `await`, so about 1 in 10 logins loses its session
- **Severity:** medium
- **What the code does:** `authLoginUserWithEmailAndPassword` calls `daoTokenDeleteMany({ userId, type in [REFRESH, ACCESS] })` without `await`, then `tokenGenerateAuthTokens` writes the new refresh token. If the delete runs after the insert, the new refresh-token row is gone. After such a login, every reload, every new tab and the silent refresh at access-token expiry log the user out. `authLogout` has the same un-awaited delete.
- **Measured:**
  - WP0: in the e2e smoke a full page load right after login once ended on `/login` (1 of 2 runs).
  - WP7: a probe of 20 e2e logins (2026-11-18) found no refresh-token row right after login in 2 of 20 runs. In exactly those runs `page.reload()` got `authRefresh` → "Please authenticate (2)" and ended on `/login`.
- **What it should do:** await the delete before writing the new tokens, so a successful login always leaves a valid refresh token; logout answers only after the tokens are deleted.
- **Security:** judged not a security issue: the lost refresh token logs the user out (availability), but grants no access.
- **Class:** ASYNC
- **Module:** users
- **Pattern:** `auth-token-delete-await`
- **Where:** `packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword`, `packages/api/src/services/serviceAuth.ts › authLogout`
- **Note:** the tests are deterministic: the interleaving helper holds `daoTokenDeleteMany`. The e2e journeys still avoid full reloads after login because of this bug.
- **Proven by:**
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 login leaves a usable session even when its old-token delete runs after the new token is written`
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 two logins in a row: the second login's session survives the first login's delayed token delete`
  - `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-1 logout has deleted the refresh token by the time it answers`

### KB-103 Password reset answers before the old sessions are ended
- **Severity:** low
- **Class:** ASYNC
- **Module:** users
- **Pattern:** `auth-token-delete-await`
- **Security:** SEC-103 – low – for a short window after a password reset answers, a refresh token stolen before the reset still issues new access tokens (and the reset token itself still verifies), because the delete of the user's tokens runs after the answer.
- **What the code does:** `authResetPassword` updates the password, then calls `daoTokenDeleteMany` for the user's reset, access and refresh tokens without `await` and answers `true`. Same pattern as KB-1 (login, logout) and F39 (verify).
- **What it should do:** await the delete, so that when the reset answers, the old refresh tokens and the reset token no longer work.
- **Where:** `packages/api/src/services/serviceAuth.ts › authResetPassword`
- **Proven by:** `packages/api/test/integration/auth/sessions.test.ts › [BUG] KB-103 password reset has ended the old sessions by the time it answers`

### S4 Any token type works as an access token
- **Severity:** high
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-9 – high – use a preview token (placed in preview URLs sent to the public frontend) or a refresh token as Bearer access token; a preview token carries the role's `*Read` permissions for 40 minutes. `tokenVerify` checks only signature and expiry.
  - **Verified:** tested (2026-11-19): an administrator's preview token sent as Bearer reads `users` (emails of all users); a refresh token sent as Bearer is accepted by `authLogout`. README S4.
- **What it should do:** only an access token authorises a request; a preview or refresh token sent as Bearer is rejected (plan §4.1).
- **Where:** `packages/api/src/services/serviceToken.ts › tokenVerify`; `packages/api/src/services/serviceAuth.ts › authAuthenticateUserByToken`; `packages/api/src/nexus-graphql/context.ts › context`
- **Proven by:**
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S4 a preview token used as Bearer access token does not read the user list`
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S4 a refresh token used as Bearer access token cannot call authLogout`

### S5 CORS reflects any origin with credentials
- **Severity:** high
- **Class:** ACCESS, CONFIG
- **Module:** users
- **Security:** SEC-10 – high – (inferred) host a page that calls `authRefresh` with the victim's refresh cookie (`SameSite=None`) and reads the new access token, if the browser sends third-party cookies: CORS uses `origin: true` with `credentials: true`.
  - **Verified:** tested (2026-11-19) over real HTTP: a POST and an OPTIONS preflight with `Origin: https://evil.example` get `Access-Control-Allow-Origin: https://evil.example` with `Access-Control-Allow-Credentials: true`. Browser exploitability (third-party cookies) is still inferred, untested; it would be critical if browsers let it through. README S5.
- **What it should do:** a request with a foreign `Origin` does not get that origin back in `Access-Control-Allow-Origin` together with `Allow-Credentials: true`; only configured origins are reflected (plan §4.1).
- **Where:** `packages/api/src/config/index.ts › corsOptions`; `packages/api/src/services/serviceToken.ts › tokenProcessRefreshToken`, `tokenClearRefreshToken` (cookie)
- **Proven by:**
  - `packages/api/test/integration/auth/cors.test.ts › [BUG] S5 a POST from a foreign origin does not get that origin back together with Allow-Credentials`
  - `packages/api/test/integration/auth/cors.test.ts › [BUG] S5 a preflight from a foreign origin does not get that origin back together with Allow-Credentials`

### S9 No brute-force protection on login
- **Severity:** medium
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-14 – medium – try passwords on `authLogin` without limit: `authLimiter` is defined but never mounted (no use anywhere in `packages/api/src`).
  - **Verified:** tested (2026-11-19): after 10 wrong passwords in a row for one account, the 11th attempt with the correct password (same second) still gets an access token. README S9.
- **What it should do:** after 10 wrong passwords for one account, the 11th attempt within the same minute is refused, even with the correct password (plan §4.1).
- **Where:** `packages/api/src/middlewares/rateLimiter.js › authLimiter` (never mounted); `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations.authLogin`
- **Proven by:** `packages/api/test/integration/auth/login-rate.test.ts › [BUG] S9 after 10 wrong passwords the 11th login attempt is refused even with the correct password`

### S16 Password reset reveals registered emails
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Security:** SEC-20 – low – learn whether an email has an account: unknown addresses get an error (`data: null` with a GraphQL error), registered ones `{ result: true }` (HTTP 200 both).
  - **Verified:** tested (2026-11-19). The mail goes only to the registered address (Mailpit; pinned by a normal test). README S16.
- **What it should do:** identical response for a registered and an unregistered email; the mail goes only to the registered address (plan §4.1; the mail part holds today and is pinned by a normal test).
- **Where:** `packages/api/src/services/serviceAuth.ts › authRequestPasswordResetEmail`; `packages/api/src/services/serviceToken.ts › tokenGenerateResetPasswordToken`
- **Proven by:** `packages/api/test/integration/auth/password-reset-mail.test.ts › [BUG] S16 a reset request gets the identical response for a registered and an unregistered email`

### S17 Access tokens cannot be revoked
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-21 – low – keep using a stolen or banned user's access token until it expires (10 minutes): access tokens are stateless JWTs.
  - **Verified:** tested (2026-11-19): after `authLogout` the access token issued before still reads the user's profile; after the user is banned, the administrator's access token still reads `users`. README S17.
- **What it should do:** after logout (and after a ban) the access token issued before is rejected immediately, by a server-side check (plan §4.1).
- **Where:** `packages/api/src/services/serviceAuth.ts › authAuthenticateUserByToken`; `packages/api/src/services/serviceToken.ts › tokenVerify`; `packages/api/src/nexus-graphql/context.ts › context`
- **Proven by:**
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S17 the access token issued before logout is rejected after logout`
  - `packages/api/test/integration/auth/tokens.test.ts › [BUG] S17 the access token of a user who has since been banned is rejected`

### F39 `authVerifyEmail` deletes the verification tokens of all users
- **Severity:** medium
- **Class:** ASYNC, QUERY
- **Module:** users
- **Pattern:** `auth-token-delete-await`
- **What the code does:** the delete uses `userId: tokenPayload.id`, but the payload carries the id in `tokenPayload.user.id`. `userId` is `undefined`, so Prisma drops the condition and every user's `verifyEmail` tokens are deleted. Other pending verifications become invalid. The call is also not awaited, so the used token still verifies until the delete has run.
- **What it should do:** delete only the verifying user's tokens, and await the delete.
- **Where:** `packages/api/src/services/serviceAuth.ts › authVerifyEmail`
- **Proven by:**
  - `packages/api/test/integration/auth/verify-email-mail.test.ts › [BUG] F39 when one user verifies, another user's pending verification token still works`
  - `packages/api/test/integration/auth/verify-email-mail.test.ts › [BUG] F39 the verification token is deleted by the time the verification answers (it cannot be used twice)`

### D11 User delete changes nine owners without a transaction
- **Severity:** low
- **What the code does:** deleting a user moves content to another owner in nine sequential calls. A failure in between leaves content split between owners.
- **What it should do:** run the owner changes and the delete in one transaction.
- **Class:** ASYNC
- **Module:** users
- **Where:** `packages/api/src/services/serviceUser.ts › userDelete`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D11 a failing owner change during userDelete changes nothing (all owners or none)`

### KB-10408 Deleting the content-takeover user deletes all content it holds
- **Severity:** critical (silent mass data loss, README scale; a normal administrator action triggers it)
- **Class:** QUERY
- **Module:** users
- **Security:** judged not a security issue: only an administrator (`userDelete`) can trigger it and nobody gains access; the impact is data loss, rated in **Severity**.
- **What the code does:** `userDelete` looks up the content-takeover user with `daoUserQueryFirst({ ownsContentOnDelete: true })` without excluding the user being deleted. When an administrator deletes the user flagged `ownsContentOnDelete`, the nine owner changes move that user's content to the same user, then `daoUserDelete` runs and every owner foreign key cascades (`ON DELETE CASCADE` in `packages/api/prisma/schema.prisma` and the migrations), so all of that user's locations, events, tours, stops, pages, images, data imports, data exports and files are deleted without a warning. Distinct from D11 (same function, missing transaction).
- **What it should do:** the takeover user is never the user being deleted; when the flagged user is deleted, the content goes to the deleting administrator (the code's own fallback), or the delete is refused – the fix chooses.
- **Where:** `packages/api/src/services/serviceUser.ts › userDelete`
- **Proven by:** `packages/api/test/integration/users-delete/user-delete-takeover.test.ts › [BUG] KB-10408 deleting the user flagged ownsContentOnDelete keeps that user's location, event and page, each with an existing owner`

### D13 Partial user update blanks the user's `fullText` (rest)
- **Severity:** low
- **What the code does:** user updates rebuild `fullText` only from the keys in the update. A password or `emailVerified` update blanks the user's `fullText`, so the user is no longer found in the admin search.
- **What it should do:** rebuild `fullText` from the stored record.
- **Class:** DERIVED-DATA
- **Module:** users
- **Pattern:** `fulltext-partial-update`
- **Where:** `packages/api/src/dao/user.ts › daoUserUpdate`; `packages/api/src/dao/shared.ts › daoSharedGenerateFullText`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D13 a user who changes their password is still found in the admin search by email and name`
- **Note:** the event part is EV-4; the same pattern in locations, tours and pages is KB-315, KB-316 and KB-317.

## Round users
