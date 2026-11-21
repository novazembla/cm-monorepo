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
- **What it should do:** only an access token authorises a request. A refresh token sent as Bearer is always rejected. A preview token sent as Bearer is accepted only on operations whose root fields all belong to the frontend's preview documents (the `preview` documents in `packages/api/test/fixtures/frontend/documents.json`: `homepage`, `frontendSettings`, `event`, `location`, `page`, `tour`). There it only lifts the published-only filter; an expired preview token there runs the operation anonymously. Everywhere else it is rejected (owner decisions API-D6, API-D16).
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
- **Pattern:** `unmounted-rate-limiter`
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

### KB-10701 The server enforces no password rules
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** users
- **Security:** SEC-10701 – low – an attacker who gets an account created or reset (an open signup, an administrator-created account, a stolen reset mail) sets a trivially guessable password such as an empty string or one character, which the admin app's form rules (minimum ten characters) never reach because the API accepts the call directly.
- **What the code does:** `authPasswordReset`, `userSignup`, `userCreate` and `userProfilePasswordUpdate` take `password` as a plain `String!` and hash whatever arrives. A password of nine characters, or an empty one, is stored and works for login. Only the admin app's Yup schemas check the length.
- **What it should do:** the four operations refuse a password shorter than the admin app's minimum of ten characters, with the same answer for each (the rule lives next to the hashing, not only in the form).
- **Where:** `packages/api/src/services/serviceAuth.ts › authResetPassword`; `packages/api/src/services/serviceUser.ts › userRegister`, `userCreate`, `userProfilePasswordUpdate`; `packages/api/src/dao/user.ts › daoUserCreate`, `daoUserUpdate`
- **Proven by:**
  - `packages/api/test/integration/users-auth/reset-verify-tokens.test.ts › [BUG] KB-10701 a reset with a password shorter than ten characters is refused (U-A32)`
  - `packages/api/test/integration/users-auth/signup.test.ts › [BUG] KB-10701 a signup with a password shorter than ten characters is refused (U-A44)`
  - `packages/api/test/integration/users-crud/profile.test.ts › [BUG] KB-10701 a password of 9 characters is refused (U-B20)`
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10701 userCreate with a password of 9 characters is refused (U-B22)`

### KB-10702 The operations that send mail have no rate limit
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Pattern:** `unmounted-rate-limiter`
- **Security:** SEC-10702 – low – flood any address with reset or verification mails (the mails carry the site's name and sender address), or create accounts without limit when signup is open; the cost falls on the mail account and on the victim's inbox.
- **What the code does:** `authPasswordRequest`, `authRequestEmailVerificationEmail` and `userSignup` send a mail on every call and no limiter is mounted: eleven requests for one address within a second are all answered with success. Same missing limiter as S9 (`authLimiter` is never mounted).
- **What it should do:** same rule as S9: after ten requests per address (for signup: per client, as the address is new each time) within a minute the eleventh is refused.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations` (`authPasswordRequest`, `authRequestEmailVerificationEmail`); `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserMutations` (`userSignup`); `packages/api/src/middlewares/rateLimiter.js › authLimiter` (never mounted)
- **Proven by:**
  - `packages/api/test/integration/users-auth/mail-rate-limit.test.ts › [BUG] KB-10702 after ten password requests for one address the eleventh within a minute is refused (U-A46)`
  - `packages/api/test/integration/users-auth/mail-rate-limit.test.ts › [BUG] KB-10702 after ten verification requests for one user the eleventh within a minute is refused (U-A46)`
  - `packages/api/test/integration/users-auth/mail-rate-limit.test.ts › [BUG] KB-10702 after ten signups from one client the eleventh within a minute is refused (U-A46)`

### KB-10703 A refused foreign `authLogout` clears the caller's cookie
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **What the code does:** the `authLogout` resolver calls `tokenClearRefreshToken(res)` before it checks that the caller is the user to be logged out. A call with another user's id (or without a login) is refused with "Logout Failed (1)", but the response still carries `Set-Cookie: refreshToken=; Max-Age=0`, so the caller's own browser loses its refresh cookie.
- **What it should do:** a refused logout changes nothing: no cookie-clearing `Set-Cookie`, and the other user's session stays (the session part holds today and is pinned by a normal test).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations` (`authLogout`)
- **Proven by:** `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-10703 a refused logout of a foreign user id sends no cookie-clearing Set-Cookie (U-A18)`

### KB-10704 An unknown `scope` gives mail links that start with `undefined`
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** users
- **What the code does:** `scope` is a plain string. The mail builders read `apiConfig.baseUrl[scope]`; for a value that is not a configured scope the link becomes `undefined/reset-password/?token=…` or `undefined/email-confirmation/?token=…`, and the call answers success. The same happens through `authPasswordRequest`, `authRequestEmailVerificationEmail` and `userSignup`.
- **What it should do:** an unknown scope is refused and no token row and no mail are created.
- **Where:** `packages/api/src/services/serviceEmail.ts › sendResetPasswordEmail`, `sendEmailConfirmationEmail`; `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations` (`authPasswordRequest`, `authRequestEmailVerificationEmail`); `packages/api/src/services/serviceUser.ts › userRegister`
- **Proven by:**
  - `packages/api/test/integration/users-auth/auth-mails.test.ts › [BUG] KB-10704 a password request with an unknown scope is refused and sends no mail with an undefined link (U-A45)`
  - `packages/api/test/integration/users-auth/auth-mails.test.ts › [BUG] KB-10704 a verification request with an unknown scope is refused and sends no mail with an undefined link (U-A45)`
  - `packages/api/test/integration/users-auth/auth-mails.test.ts › [BUG] KB-10704 a signup with an unknown scope is refused and sends no mail with an undefined link (U-A45)`

### KB-10705 A login, a refresh or a logout ends the user's other sessions
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **What the code does:** `authLoginUserWithEmailAndPassword` and `authLogout` delete every refresh and access token row of the user, and `authRefresh` deletes every refresh token row of the user. A second browser or device that logs in, refreshes or logs out therefore ends the session of the first one at its next refresh; the first one ends up on the login screen.
- **What it should do:** several sessions per user are intended (owner decisions U-D3, U-D7): a login, refresh or logout touches only the session it belongs to (the refresh token that was presented), and the other sessions' refresh cookies keep working. A logout without a refresh cookie ends only the presented access token. A password reset, a password change, a ban and a deletion still end all of the user's sessions.
- **Where:** `packages/api/src/services/serviceAuth.ts › authLoginUserWithEmailAndPassword`, `authRefresh`, `authLogout`
- **Proven by:**
  - `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-10705 after a second login of the same user the first login's refresh cookie still refreshes (U-A6)`
  - `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-10705 when one session of a user refreshes, the user's other session still refreshes (U-A6)`
  - `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-10705 when one session of a user logs out, the user's other session still refreshes (U-A6)`

### KB-10801 E-mail addresses that differ only in letter case are separate accounts
- **Severity:** medium
- **Class:** QUERY, RAW-INPUT
- **Module:** users
- **Security:** SEC-10801 – low – an attacker registers a case variant of a known address (when signup is open, or as a user the administrator creates) and can lock its owner out of login and password reset, because both look the address up without regard to case and take the first match.
- **What the code does:** `daoUserCheckIsEmailTaken` counts users with `where: { email }`, an exact, case-sensitive match, and the `email` column is unique case-sensitively. `Editor@test.local` is therefore accepted next to `editor@test.local` by `userSignup`, `userCreate`, `userProfileUpdate` and `userUpdate`. `daoUserGetByLogin` and `daoUserGetByEmail` (login, password reset, verification) look the address up with `mode: "insensitive"` and `findFirst`, so with two such accounts the lookup is ambiguous. Only the case-only change of the user's own address is handled (`userUpdate` compares lower-cased).
- **What it should do:** an address is taken when any user has it in any letter case; the four operations answer "Email already taken".
- **Where:** `packages/api/src/dao/user.ts › daoUserCheckIsEmailTaken`, `daoUserCreate`; `packages/api/src/services/serviceUser.ts › userRegister`, `userCreate`, `userUpdate`
- **Proven by:**
  - `packages/api/test/integration/users-crud/email-case.test.ts › [BUG] KB-10801 a signup with the upper-case variant of a taken address is refused as taken (U-B1)`
  - `packages/api/test/integration/users-crud/email-case.test.ts › [BUG] KB-10801 userCreate with the upper-case variant of a taken address is refused as taken (U-B1)`
  - `packages/api/test/integration/users-crud/email-case.test.ts › [BUG] KB-10801 changing an address to the upper-case variant of another user's address is refused, in the profile and in userUpdate (U-B1)`

### KB-10802 `adminUsers` lists the names of all staff to every signed-in account
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-10802 – low – a self-registered account (role `user`) lists the id, first name and last name of every administrator, editor and contributor.
- **What the code does:** `adminUsers` authorises with `accessAsAuthenticatedUser`, a permission every role holds, including the plain role `user`. The list serves the author selects of the content forms, which a plain user cannot open.
- **What it should do:** refuse the role `user`; contributors and above keep it (they need it for author selects).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries` (`adminUsers` authorize)
- **Proven by:** `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10802 a user with the plain role user is refused (U-B6)`

### KB-10803 `adminUsers` stops at 500 users
- **Severity:** low
- **Class:** QUERY
- **Module:** users
- **What the code does:** `adminUsers` asks `daoUserQuery` for 10000 rows, but `daoUserQuery` takes `Math.min(pageSize, maxPageSize)` and `maxPageSize` is 500. With 504 staff users the list holds 500, in first-name order; the rest are missing from every owner choice in the admin app, without a message.
- **What it should do:** list every user with the given roles.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries` (`adminUsers`); `packages/api/src/dao/user.ts › daoUserQuery`
- **Proven by:** `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10803 with 501 staff users the list holds all of them plus the baseline users (U-B7)`

### KB-10804 `userCreate` and `userUpdate` take any role string and any e-mail text
- **Severity:** low
- **Class:** RAW-INPUT
- **Module:** users
- **What the code does:** `UserCreateInput` and `UserUpdateInput` declare `role` and `email` as plain strings. `userCreate` stores role `bogus`, `refresh` or `api` (names that exist only as token roles) and the e-mail `not-an-email`; `userUpdate` accepts the same. `UserProfileUpdateInput` and `UserSignupInput` use the `EmailAddress` scalar and do not have the problem.
- **What it should do:** only `administrator`, `editor`, `contributor` and `user` are accepted as role, and the e-mail must be a valid address (the type the profile and signup inputs already use).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserCreateInput`, `UserUpdateInput`; `packages/api/src/services/serviceUser.ts › userCreate`, `userUpdate`
- **Proven by:**
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10804 a role that is not one of the user roles is refused (U-B31)`
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10804 an e-mail address that is not an address is refused (U-B31)`
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10804 userUpdate refuses a role that is not one of the user roles and an e-mail that is not an address (U-B31)`

### KB-10805 An administrator can ban or demote themselves
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **What the code does:** `userUpdate` authorises with `userUpdate` only, with no check on the target. An administrator can set `userBanned: true` or a lower role on their own account; the ban also deletes their tokens. If they are the last administrator, nobody can manage users any more. `userDelete` has the guard (`isNotCurrentApiUser`); `userUpdate` has not.
- **What it should do:** a self-ban and a self-demotion are refused and nothing changes (owner decision U-D3).
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserMutations` (`userUpdate` authorize); `packages/api/src/services/serviceUser.ts › userUpdate`
- **Proven by:**
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10805 an administrator cannot ban themselves (U-B32)`
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-10805 an administrator cannot demote themselves (U-B32)`
  - `apps/backend/test/browser/users/update.browser.test.tsx › [BUG] KB-10805 the Update screen of the own user offers no ban switch and no role change (U-UI46)`

### KB-10806 An administrator can read stored tokens through `users(where)`
- **Severity:** low
- **Class:** ACCESS, QUERY
- **Module:** users
- **Security:** SEC-10806 – low – an administrator recovers another user's stored tokens (refresh, reset and verification tokens) character by character with `startsWith` filters, and can then act as that user.
- **What the code does:** `users` passes the client's `where` JSON unchanged to Prisma, so the relation `tokens: { some: { token: { startsWith } } }` is allowed; the total count tells whether the prefix matches. The same holds for the `password` column (bcrypt hash prefix). Same oracle as S6 for the public lists, here for the stored token text and the password hash.
- **What it should do:** same rule as S6: the filter is refused or ignored, so a matching and a non-matching prefix give the same answer.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries` (`users`); `packages/api/src/dao/user.ts › daoUserQuery`, `daoUserQueryCount`
- **Proven by:**
  - `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10806 an administrator's filter on the stored token text gives the same answer for a matching and a non-matching prefix (U-B8)`
  - `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10806 an administrator's filter on the stored password hash gives the same answer for a matching and a non-matching prefix (U-B8)`

### KB-10807 `userProfilePasswordUpdate` answers before the old sessions end
- **Severity:** low
- **Class:** ASYNC
- **Module:** users
- **Pattern:** `auth-token-delete-await`
- **Security:** SEC-10807 – low – a stolen refresh cookie still works for a moment after the user has changed the password because of a theft; the user is not safe when the answer arrives.
- **What the code does:** `userProfilePasswordUpdate` calls `daoTokenDeleteMany` for the access, refresh and reset tokens without `await`. The answer (and the cleared cookie) can leave before the delete has run.
- **What it should do:** same rule as KB-103: the old refresh cookie no longer refreshes by the time the password change answers; await the delete.
- **Where:** `packages/api/src/services/serviceUser.ts › userProfilePasswordUpdate`
- **Proven by:** `packages/api/test/integration/users-crud/profile.test.ts › [BUG] KB-10807 the old refresh cookie no longer refreshes by the time the password change answers (U-B19)`

### KB-11301 API errors with a 404 or 422 status reach the client as `INTERNAL_SERVER_ERROR`
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **What the code does:** `formatError` gives an `ApiError` a code only for the statuses 400, 401 and 403; every other status (404 "Not found", 422 "Please accept our terms and conditions") becomes `INTERNAL_SERVER_ERROR`. A Prisma "record not found" (`userDelete` with an unknown id) takes the Prisma branch and comes back as "Bad request" without any code. The same mapping answers every module's resolvers (events, locations, tours, pages and the others throw the same `ApiError(404, "Not found")`); only the users operations are proven here.
- **What it should do:** an `ApiError` status reaches the client as its own code (owner answer 2.1, decision U-D7): 404 → `NOT_FOUND`, 422 → `BAD_USER_INPUT`; an unknown id in a delete is `NOT_FOUND` too.
- **Where:** `packages/api/src/server.ts › server` (`formatError`: the `ApiError` status map and the Prisma branch)
- **Proven by:**
  - `packages/api/test/integration/users-crud/users-read.test.ts › [BUG] KB-11301 an unknown id is answered with code NOT_FOUND, not INTERNAL_SERVER_ERROR (U-B10)`
  - `packages/api/test/integration/users-crud/users-admin.test.ts › [BUG] KB-11301 an unknown id is answered with code NOT_FOUND, not INTERNAL_SERVER_ERROR (U-B27)`
  - `packages/api/test/integration/users-crud/users-delete.test.ts › [BUG] KB-11301 an unknown id is answered with code NOT_FOUND, not Bad request without a code (U-B27)`
  - `packages/api/test/integration/users-auth/signup.test.ts › [BUG] KB-11301 refused terms are answered with code BAD_USER_INPUT, not INTERNAL_SERVER_ERROR (U-A40)`

### KB-11302 A logged-in caller refused by an `authorize` that returns `false` gets the not-logged-in code
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Pattern:** `authorize-false-unauthenticated`
- **What the code does:** `userProfileImageDelete` refuses an image that is nobody's profile image (an event's hero image) by returning `false` from `authorize`. nexus turns that into "Not authorized", and `formatError` maps it to `AuthenticationError`: a logged-in editor gets "Not authorized" with code `UNAUTHENTICATED`. The admin app treats `UNAUTHENTICATED` as "refresh the token", so a plain refusal starts a token refresh.
- **What it should do:** a logged-in caller who is refused gets "Access Denied" with code `FORBIDDEN` (owner answer 2.2, decision U-D7); `UNAUTHENTICATED` is only for callers without a valid login.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserMutations` (`userProfileImageDelete`, `authorize`); `packages/api/src/server.ts › server` (`formatError`, "Not authorized" branch)
- **Proven by:** `packages/api/test/integration/users-crud/users-delete.test.ts › [BUG] KB-11302 a logged-in editor is refused with Access Denied / FORBIDDEN, not the not-logged-in code UNAUTHENTICATED (U-B30)`

### KB-11304 `isCurrentApiUser` and `isNotCurrentApiUser` return an `Error` instead of throwing it
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-11304 – low – no attack today: every caller hands the result straight to nexus, which throws a returned `Error`; a future caller that tests the result for truth (`if (isCurrentApiUser(…))`, or `isCurrentApiUser(…) && other`) would let a request with only a valid refresh token through.
- **What the code does:** when only the refresh token is valid, both helpers `return Error("Authentication failed (maybe refresh)")`. An `Error` object is truthy, so the result reads as "allowed" to any code that does not check its type; every other refusal in the helpers throws.
- **What it should do:** both helpers throw "Authentication failed (maybe refresh)" in that case, like `authorizeApiUser` does (owner answer 3.1, decision U-D7).
- **Where:** `packages/api/src/nexus-graphql/helpers/isCurrentApiUser.ts › isCurrentApiUser`; `packages/api/src/nexus-graphql/helpers/isNotCurrentApiUser.ts › isNotCurrentApiUser`
- **Proven by:**
  - `packages/api/test/unit/users/authorize-helpers.test.ts › [BUG] KB-11304 isCurrentApiUser throws Authentication failed (maybe refresh) when only the refresh token is valid, instead of returning an Error (U-UN2)`
  - `packages/api/test/unit/users/authorize-helpers.test.ts › [BUG] KB-11304 isNotCurrentApiUser throws Authentication failed (maybe refresh) when only the refresh token is valid, instead of returning an Error (U-UN2)`

### KB-11305 A contributor gets the whole staff list from `adminUsers`
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-11305 – low – a contributor reads the names of all administrators, editors and contributors (id, first and last name).
- **What the code does:** `adminUsers` returns every user of the asked roles to any signed-in account with `accessAsAuthenticatedUser`. The admin app needs it only to show the author in the Author field of the Update screens; a contributor may edit only their own content and may not change its author (pattern `owner-select-condition`, T-D7).
- **What it should do:** for a contributor, `adminUsers` returns only the contributor's own row, whatever roles are asked for (owner answer 2.3 B, decisions U-D7, U-D8). The Author field then shows only the contributor; the forms keep their publish-status field because the list still loads. Editors and administrators keep the full list. (Role `user`: KB-10802.)
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries` (`adminUsers`, `resolve`)
- **Proven by:** `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-11305 a contributor gets only their own row (id and names), whatever roles are asked for (U-B5)`
