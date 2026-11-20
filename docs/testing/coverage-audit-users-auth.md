# Coverage audit – users / authentication vertical

Read-only audit, 2026-11-20, branch `chore/upgrade` at `1456cfa`. No tests were run. Basis: code reading plus a grep of `packages/api/test`, `packages/core/test`, `apps/backend/test` and `e2e/tests`.

Under the bug policy's section "Listed exceptions to 'test right away'" ("Read-only agents … do not write tests or list entries; they report each finding"), the leads in §4 have **no `[BUG]` test and no list entry**. They are numbered `L1…` and get real IDs under §3.3 when a round plans them.

Terms used below:
- **covered**: at least one *normal* (non-`[BUG]`) test pins the behaviour.
- **partly covered**: at least one normal pin exists, but the role matrix, error paths or side effects are missing.
- **not covered**: no normal pin. An assertion that appears only inside a `[BUG]` test (for example as its precondition) does not count, because that test fails today and pins nothing.
- **contract mention**: the operation appears in `packages/api/test/contract/*` (schema snapshot C1, core documents C2, inline documents C3, SPA operations C7). That shows the document is valid against the schema. It is **not** behavioural coverage and is not counted.

## 0. Summary

- **API operations** (18 operations plus the `ProfileUser.profileImage` resolver = 19 items):
  - **0** fully covered.
  - **10** partly covered: authLogin, authRefresh, authLogout, authPasswordRequest, authRequestEmailVerificationEmail, authVerifyEmail, users, adminUsers, userDelete, userProfileImageDelete.
  - **9** not covered: authPasswordReset, userSignup, userRead, userProfileRead, userProfileUpdate, userProfilePasswordUpdate, userCreate, userUpdate, the profileImage resolver.
- **Admin screens:** only the Login page has any test, and only its e2e happy path, through the `loginAs` helper (about 35 uses). These have **no test at all**:
  - Signup, PasswordRequest, PasswordReset, PasswordHasBeenReset, EmailConfirmation, NotFound.
  - Users Index, Create, Update and UserForm.
  - Profile Index, Update and Password.
  - Header logout and AlertEmailVerification.
  - Every validation schema, `services/authentication.ts`, `services/user.ts`, `services/apollo.ts` (refresh link), the `user` slice, `useAuthentication`, `useAuthTabWideLogInOutReload` and every auth mutation hook.
  - `RoutePrivate`'s `userCan` branch runs only inside `[BUG]` e2e tests (UI-8, KB-9501).
- **Existing bug entries:** 15 entries have the module `users` (12 in `users.md`; IO-9, F33 and KB-102 in `cross-cutting.md`). Further related entries are in events, images-files and suggestions (§3).
- **Leads:** 18 (§4). Likely bugs:
  - **High** data loss: L1 (deleting the content-takeover user).
  - **Medium:** L2 (profile password page reports success on failure), L4 (parallel refresh logs the user out), L5 (any "Access Denied" logs the user out), L9 (duplicate accounts by e-mail case).
  - **Low:** L3 (un-awaited token delete after a password change), L6 (signup never logs in).

---

## 1. API operations

Test files cited (all exist):
- `packages/api/test/integration/auth/`: `cors.test.ts`, `login-rate.test.ts`, `password-reset-mail.test.ts`, `public-access.test.ts`, `public-filters.test.ts`, `public-output.test.ts`, `sessions.test.ts`, `tokens.test.ts`, `verify-email-mail.test.ts`, plus `documents.ts` (GraphQL documents).
- `packages/api/test/integration/content/users.test.ts`
- `packages/api/test/integration/regression/users-mail/profile-image-delete.test.ts`
- `packages/api/test/integration/smoke/mail.test.ts`
- `packages/api/test/integration/events/event-misc.test.ts`, `events/event-read.test.ts`, `locations/location-read.test.ts`, `tours-api/tour-read.test.ts` (incidental `adminUsers`)
- `packages/api/test/integration/housekeeping/housekeeping-run.test.ts` (expired tokens)
- `packages/api/test/unit/regression/token-expiry.test.ts`, `unit/regression/password-reset-mail-language.test.ts`, `unit/auth/filtered-output.test.ts`
- `packages/core/test/unit/roles.test.ts`, `core/test/unit/utils/roles-dedupe.test.ts`
- `e2e/tests/smoke/login.spec.ts`, `e2e/support/auth.ts` (used by every e2e spec)

Roles in the baseline: administrator, editor, contributor, user (`packages/api/test/support/baseline.ts`). "Own/foreign" means the caller's own user id versus another user's.

### 1.1 authLogin — partly covered

Covered:
- `sessions.test.ts › login token delete › a login whose token delete finishes first leaves a usable session` (the refresh cookie refreshes).
- `tokens.test.ts › access token after the session ended › a banned user cannot log in`.
- `tokens.test.ts › token types › the access token of an administrator reads the user list`.
- Every `api.login`/`api.loginAs` call (helper `support/api.ts`) asserts that an access token and a `refreshToken` cookie come back, for all four baseline roles.
- e2e: `e2e/tests/smoke/login.spec.ts › admin logs in and opens Events from the sidebar`, and `loginAs` in every e2e spec.
- `[BUG]` only: KB-1 (2 tests), S9.

Gaps (suggested cases):
- A wrong password returns an error ("Login Failed"), no token and no `Set-Cookie`.
- An unknown e-mail returns the same error as a wrong password (no account enumeration on login).
- An e-mail typed in different case logs in (`mode: insensitive`).
- The `refreshToken` cookie is `HttpOnly`, `SameSite=Lax` (API URL contains `localhost`), has a `Max-Age` of about `JWT_REFRESH_EXPIRATION_DAYS`, and the body shows `tokens.refresh.token` = "content is hidden ;-P".
- For each role, the access-token payload holds `role`, `roles = getExtendedRoles(role)`, `permissions = getExtendedPermissions(role)` and `scope`. The preview token holds only the `*Read` permissions and `roles: ["preview"]`.
- A second login invalidates the first login's refresh cookie (one session per user). Pin today's behaviour; owner question O1 in §4.
- A user with `emailVerified: false` can log in (pin).
- `scope` is taken as given and echoed into the token (pin with `"backend"`; see L18).

### 1.2 authRefresh — partly covered

Covered:
- `tokens.test.ts`, `sessions.test.ts` through `refreshWithCookie` (refresh with a valid cookie returns an access token).
- `sessions.test.ts › after logout the refresh cookie no longer refreshes (delete finished)`.
- `public-access.test.ts` uses an expired access token plus a refresh cookie, but only inside `[BUG] F34`.

Gaps:
- Rotation: after one refresh the old cookie no longer refreshes, and the new `Set-Cookie` does.
- Without a cookie: refused with "Access Denied" (FORBIDDEN, because `authorizeApiUser` is called with `doingRefresh`).
- A garbage or expired refresh JWT in the cookie is refused.
- A refresh JWT that is validly signed but whose DB row was deleted (after logout) is refused. This is already implied; pin it explicitly with a factory-deleted row.
- A banned user's refresh is refused (`authRefresh` checks `userBanned`).
- A deleted user's refresh is refused.
- After a role change in the DB, the next refresh issues an access token with the new role and permissions.
- An access token sent as Bearer, with no cookie, cannot refresh.

### 1.3 authLogout — partly covered

Covered:
- `sessions.test.ts › after logout the refresh cookie no longer refreshes (delete finished)`.
- `tokens.test.ts › without any token authLogout is refused`.
- `[BUG]` only: KB-1 (logout part), S4 (refresh token as Bearer), S17 (access token after logout).

Gaps:
- The response carries `Set-Cookie: refreshToken=; Max-Age=0` (cookie cleared).
- Logout with a *foreign* `userId` is refused, and that other user's session still refreshes (see L15 for the side effect on the caller).
- Logout by each role ends only the caller's own refresh tokens; another user's tokens stay.
- A second logout with the same access token answers `true` (idempotent; pin today's behaviour).

### 1.4 authPasswordRequest — partly covered

Covered:
- `password-reset-mail.test.ts › password reset request › the reset mail goes to the registered address only`.
- `smoke/mail.test.ts › R2 WP0 smoke: mail capture › a password reset mail sent by the API arrives in Mailpit, readable per recipient` (subject prefix and link shape).
- `unit/regression/password-reset-mail-language.test.ts › with defaultLanguage "de" …` (German text).
- `sessions.test.ts` (inside `[BUG] KB-103`) shows that a `resetPassword` token row is written.
- `[BUG]` only: S16.

Gaps:
- A `resetPassword` token row with `expires` ≈ now + `JWT_RESET_PASSWORD_EXPIRATION_MINUTES` is created. Pin it in a normal test, not only inside KB-103.
- The mail link is `<baseUrl.backend>/reset-password/?token=<the stored token>`, and the token in the mail equals the DB row.
- An e-mail in different case finds the user (insensitive lookup). Note that the mail goes to the address *as typed*, not the stored one (pin or owner question).
- Two requests leave two valid reset tokens, and both work (pin, or owner question about single-use).
- The English default text (subject "Password reset requested").
- A failing mail transport still answers `true`, because `sendEmail` swallows the error. Sibling of the suggestion-mail-failure regression.

### 1.5 authPasswordReset — not covered

Only `[BUG] KB-103` calls it.

Suggested cases:
- A valid reset token sets the new password. Login with the new password works; login with the old one fails.
- Reset clears the refresh cookie (`Set-Cookie` with Max-Age 0).
- After the (awaited) reset, the reset token cannot be used a second time.
- After the reset, old refresh cookies no longer refresh (the normal-order twin of KB-103).
- An expired reset token is refused (factory token plus faked time, or a JWT signed with `exp` in the past) and the password is unchanged.
- A `verifyEmail` token, an access token, or a refresh token used as a reset token is refused. The DB lookup checks `type`.
- A garbage token is refused with "Password reset failed" (BAD_REQUEST) and nothing changes.
- An empty or one-character new password: see L10 (bug or owner question).
- Reset for a banned user: pin (today it succeeds; the user still cannot log in).

### 1.6 authRequestEmailVerificationEmail — partly covered

Covered:
- `verify-email-mail.test.ts` helper `pendingVerification` asserts `result: true` and a mail with `token=` for the own user (role `user`). It runs in the normal test `a user verifies their address with the token from the mail`.

Gaps:
- A foreign `userId` is refused, for each role including administrator (`isCurrentApiUser`).
- An anonymous call is refused.
- With an expired access token and a valid refresh cookie: "Authentication failed (maybe refresh)" (UNAUTHENTICATED). That is the error the SPA's refresh link reacts to.
- The mail link is `<baseUrl.backend>/email-confirmation/?token=…` and a `verifyEmail` row exists.
- An already verified user still gets a mail (pin) – or owner question.
- Each role (editor, contributor, administrator) can request for themselves.

### 1.7 authVerifyEmail — partly covered

Covered:
- `verify-email-mail.test.ts › email verification › a user verifies their address with the token from the mail` (`emailVerified` becomes true).
- `[BUG]` only: F39 (2 tests).

Gaps:
- A garbage token is refused ("Email verification failed", UNAUTHORIZED) and nothing changes.
- An expired verify token is refused.
- A `resetPassword` token used for verification is refused (type check in the DB).
- Verification works anonymously (no login needed; pin).
- Verification sets only the token owner's `emailVerified`. Other unverified users stay false; that part holds today.

### 1.8 userSignup — not covered

No test in any project.

Suggested cases (one file per config value, because `startTestApi({ config })` applies once per file):
- With `enablePublicRegistration: true` (today's value in `apps/api/culturemap.js`):
  - Signup creates a user with role `user`, `emailVerified: false`, `acceptedTerms: true` and a bcrypt-hashed password.
  - It returns access and preview tokens and sets a `refreshToken` cookie.
  - It sends a verification mail with a working token.
- `acceptedTerms: false` is refused ("Please accept our terms and conditions") and creates no user.
- An already used e-mail is refused ("Email already taken"). Upper-case variant: see L9.
- The created user can log in with the password.
- Fields not in `UserSignupInput` (for example `role`) are rejected by GraphQL validation (pin).
- With `enablePublicRegistration: false`: refused, no user created, no mail.
- An empty or short password: L10.

### 1.9 users (list) — partly covered

Covered:
- `tokens.test.ts › the access token of an administrator reads the user list`.
- `public-filters.test.ts › anonymous users list is refused whatever the filter`.
- `[BUG]` only: D13 (admin search after a password change); F33 (cross-cutting, `pageSize > 500`).

Gaps:
- Editor, contributor and user are refused (`userRead` is administrator-only).
- `totalCount` plus paging (`pageIndex`, `pageSize`) and `orderBy` work.
- `where` on `fullText` (admin search) finds a user by first name, last name and e-mail.
- Neither `password` nor `fullText` is in the output. They are not schema fields; still, pin that the raw rows are blacklisted, because a future field would leak.
- An expired access token with a refresh cookie gives the refresh error, not FORBIDDEN.
- Raw `where` on relations: see L16.

### 1.10 adminUsers — partly covered (incidental)

Covered:
- `events/event-misc.test.ts › E39 adminUsers(roles: [administrator, editor, contributor]) lists the three baseline users with id/firstName/lastName only` (also: `email` is not selectable).
- `events/event-read.test.ts › E12 editor loads … adminUsers …`.
- `locations/location-read.test.ts` and `tours-api/tour-read.test.ts › … adminUsers (T-A9)`: ids only, for an editor.

Gaps:
- An anonymous call is refused.
- Role `user` and contributor *can* call it today. Pin, or `[BUG]` after an owner decision (L8).
- `roles: ["user"]` lists every self-registered account (L8).
- Ordering is by firstName, then lastName.
- Banned users are listed (pin or owner question).
- More than 500 matching users: only 500 come back (L8; `maxPageSize` caps `take` at 500 although the resolver asks for 10000).

### 1.11 userRead — not covered

Suggested cases:
- An administrator reads any user, including `role`, `userBanned`, the `owns*` flags and timestamps, but no `password`.
- Editor, contributor and user are refused, for a foreign id *and* for their own id (they must use `userProfileRead`).
- Unknown id: pin the error (404 → GraphQL error).
- Anonymous: refused.

### 1.12 userProfileRead — not covered

Only inside `[BUG] S17` as a precondition.

Suggested cases:
- Each role reads its own profile (`id`, `firstName`, `lastName`, `email`, `emailVerified`, `profileImageId`).
- A foreign id is refused for every role, including administrator.
- Anonymous: refused.
- The `profileImage` resolver returns the Image for a user with `profileImageId`, and `null` without one (§1.19).
- With an expired access token and a valid refresh cookie: the refresh error. `AlertEmailVerification` depends on this.

### 1.13 userProfileUpdate — not covered

Suggested cases:
- The own user updates `firstName`/`lastName`. `fullText` is rebuilt (the admin search finds the new name).
- Changing the own e-mail sets `emailVerified: false` and sends a verification mail to the new address.
- The same e-mail in different case keeps `emailVerified` and sends no mail.
- An e-mail taken by another user is refused ("Email already taken") and nothing changes.
- A foreign id is refused for every role, including administrator.
- Anonymous: refused.
- Extra fields (`role`, `userBanned`) are not in `UserProfileUpdateInput` and are refused by validation (pin; this guards against self-escalation).

### 1.14 userProfilePasswordUpdate — not covered

Only `[BUG] D13` calls it.

Suggested cases:
- The own password changes: login with the new password works, the old one fails.
- The refresh cookie is cleared, and old refresh tokens no longer refresh after an awaited delete (L3 for the race).
- A foreign id is refused for every role, including administrator.
- Anonymous: refused.
- No current password is required. Pin today's behaviour plus owner question O2.
- Empty password: L10.

### 1.15 userCreate — not covered

The mention in `integration/import-export-r2/access.test.ts` is a comment only.

Suggested cases:
- An administrator creates a user for each role. The password is hashed, `emailVerified` is false, a verification mail goes out, and the user can log in.
- `acceptedTerms: false` is refused.
- A duplicate e-mail is refused.
- Editor, contributor, user and anonymous are refused.
- Role `"refresh"`, `"api"` or an unknown string, and an invalid e-mail: L11.
- `ownsContentOnDelete`/`ownsEventImports`/`ownsSubmittedSuggestions` are stored as given.

### 1.16 userUpdate — not covered

Every test that bans a user writes the DB directly.

Suggested cases:
- An administrator changes name, role and flags of another user. The change is stored, and `fullText` is rebuilt.
- Ban through `userUpdate`: all the user's tokens are deleted, and the user's refresh cookie no longer refreshes. Their access token: S17.
- Unban: the user can log in again.
- An e-mail change sets `emailVerified: false` and sends a mail to the new address. A case-only change does not.
- An e-mail taken by another user is refused.
- Role change: the user's next refresh carries the new role.
- Editor, contributor, user and anonymous are refused.
- Unknown id: pin the error.
- An administrator updating, banning or demoting themselves: L14.

### 1.17 userDelete — partly covered

Covered:
- `content/users.test.ts › userDelete: content handed over to another owner › an administrator deletes a user; their content moves to the administrator`.
- `[BUG]` only: D11.

Gaps:
- With a user flagged `ownsContentOnDelete`, content moves to *that* user, not to the deleting administrator.
- Deleting the flagged user themselves: L1, likely a `[BUG]`.
- The deleted user's tokens are gone, and their refresh cookie no longer refreshes.
- Self-delete is refused (`isNotCurrentApiUser`).
- Editor, contributor, user and anonymous are refused.
- Unknown id: pin the error. Note that the owner changes run before the failing delete; they are no-ops for an unknown id.
- All nine owner tables move. The existing test should be checked for whether it covers all of them: locations, events, tours, tour stops, pages, images, data imports, data exports, files.
- The profile image of the deleted user moves to the new owner and is not deleted (see D2 for the cascade).

### 1.18 userProfileImageDelete — partly covered

Covered:
- `regression/users-mail/profile-image-delete.test.ts › a user cannot delete another user's profile image: rejected, the image stays READY and connected`.
- `… › after a user deletes their own profile image, the image is DELETED and the user's profileImageId is null`.

Gaps:
- Anonymous: refused.
- An image id that is no user's profile image (for example an event hero image) is refused, and the image is unchanged.
- An administrator deleting another user's profile image is refused today (own only; pin).
- An expired access token with a refresh cookie gives the refresh error.

### 1.19 Field resolvers and shared auth code

- **`ProfileUser.profileImage`:** not covered. Cases: it returns the image with `status`/`meta`; it returns null without one.
- **`UserBaseNode.resolveType`:** not covered. A pin through `userRead` (User) and `userProfileRead` (ProfileUser) is enough.
- **`nexus-graphql/context.ts › context`:** covered indirectly (every authenticated test). The fallback "no valid access token, so the refresh token's user is used" is used by F34 and the S4 tests. Gaps:
  - "Bearer:" with a colon is accepted (the regex strips it).
  - A header without "Bearer" (raw token) is accepted.
  - An invalid Bearer plus a valid refresh cookie gives the refresh error, not FORBIDDEN.
- **`nexus-graphql/helpers/authorizeApiUser.ts`, `isCurrentApiUser.ts`, `isNotCurrentApiUser.ts`, `apiUserCan.ts`:** no unit test. Each branch can be unit-tested with a fake `ctx` (no DB):
  - pass-through for anonymous callers;
  - "GQL authorization rejected" without a user or without the permission;
  - "Authentication failed (maybe refresh)" with a refresh token only;
  - the `doingRefresh` branch.
- **`services/serviceToken.ts`:** expiry is covered (`unit/regression/token-expiry.test.ts`, 2 tests). Gaps:
  - `generateToken` payload per type (access, refresh, preview, resetPassword, verifyEmail);
  - `tokenVerifyInDB` rejects a JWT without a DB row, and a JWT with a row of another type;
  - a token signed with another secret is rejected;
  - a token with `alg: none` is rejected. This is a cheap pin across the `jsonwebtoken` upgrade (today 9.0.2).
- **`services/serviceAuth.ts › authAuthenticateUserByToken`:** a payload without `roles`/`permissions`/`scope` (reset or verify token) returns null (unit).
- **`services/serviceEmail.ts`:** reset mail in de (unit) and en (smoke) are covered. Gaps: the verification mail text and link in en/de; a failing transport does not throw (`sendEmail` catches).
- **`dao/user.ts`, `dao/token.ts`:** only indirectly. `daoTokenDeleteExpired`, `daoTokenFindByUserId`, `daoTokenGetUserIdByToken` and `daoTokenDeleteByUserId` are unused in `src` (housekeeping deletes expired tokens with its own query; covered by `housekeeping-run.test.ts › an expired token is deleted, a valid one is kept (L-H10)`). No tests needed for the unused functions; candidates for removal (owner).
- **`utils/apiUser.ts › createApiUserFromUser`:** used only by the export scripts; covered indirectly by the export tests. Unit cases: null user returns null; a user's role gives the extended permissions.
- **`packages/core/src/roles`:** the permission matrix is snapshotted (`roles.test.ts › C5 …`); dedupe is covered (F42). Covered well enough.
- **`packages/core/src/apiuser`:** `is`/`has`/`can` and `createAuthenticatedAppUser` have no direct unit test. Cases: `can` with an array is OR (any); `has` with an array is OR; `is` compares only `role`.
- **`middlewares/rateLimiter.js`:** never mounted (S9). Nothing else to test until it is wired.
- **`app.ts`/`server.ts` (auth parts):**
  - `cookieParser` and CORS: covered by `cors.test.ts` (one normal test plus S5).
  - The `formatError` mapping is used everywhere but not pinned. Cases:
    - "Not authorized" with "GQL authorization rejected" becomes `FORBIDDEN "Access Denied"`.
    - Any other authorize message becomes UNAUTHENTICATED with that message.
    - `ApiError` with 400/401/403 gets the codes `BAD_REQUEST`/`UNAUTHORIZED`/`FORBIDDEN`.
    - Prisma errors become "Bad request".

  The SPA's refresh link depends on the exact strings "Access Denied"/FORBIDDEN and "Authentication failed (maybe refresh)"/UNAUTHENTICATED. These pins matter most for the Apollo upgrade.

---

## 2. Admin app (`apps/backend/src`)

Existing harness: `apps/backend/test/support/render.tsx` (`renderWithProviders`), `apollo.ts` (`createTestApollo`, with its **own** recording link; the app's `services/apollo.ts` link chain is not used), and `data.ts` (`appUser(role)`, `BASELINE_USERS`, no user fixtures). No browser or unit test imports any file listed below. e2e touches only the Login form, through `e2e/support/auth.ts`.

### 2.1 Pages

**`pages/Login/Login.tsx`** — e2e happy path only (`loginAs`, about 35 uses; `login.spec.ts`). Gaps:
- Browser:
  - An empty submit shows "Please enter your email address" / "Please enter your password" and sends no `authLogin`.
  - A malformed e-mail shows the yup e-mail error.
  - A `authLogin` error answer shows `page.login.error` ("The login failed. Please try again.").
  - A successful answer with a decodable access and preview token logs in (the Login form leaves / redirects to `/`).
  - The "Forgot your password?" link goes to `/forgot-password`.
  - The register link is hidden while `enableOpenRegistration` is false.
- e2e:
  - A wrong password shows the error and stays on `/login`.
  - A banned user sees the error.
  - Role `user` logs in and lands on the Access-denied page (O3).

**`pages/Signup/Signup.tsx`** — no test. The route exists only if `enableOpenRegistration` (false in `config/tmpappconfig.ts`), so render it directly. Browser cases:
- Required-field errors.
- Password shorter than 10 characters (`passwordMinimumLength`).
- Password confirmation mismatch.
- Terms not accepted.
- An "Email already taken" error shows the e-mail error.
- Success sends `userSignup` with the `scope` and the fields.
- Success logs in and navigates to `/`. Expected `[BUG]` per L6.

**`pages/ChangePassword/PasswordRequest.tsx`** — no test. Browser cases:
- An empty or invalid e-mail shows an error and sends nothing.
- Success shows the "submitted" state.
- An error answer shows the form error.

e2e: request a reset, take the token from `e2eDb().token` (the e2e stack has no Mailpit), open `/reset-password?token=…`, set a password, log in with it.

**`pages/ChangePassword/PasswordReset.tsx`** — no test. Browser cases:
- Without `?token` it redirects to `/login`.
- Password shorter than 10 characters, or a mismatch, shows an error.
- Success sends `authPasswordReset({ password, token })` and shows the success state with "Goto login".
- An error answer shows the form error.

**`pages/ChangePassword/PasswordHasBeenReset.tsx`** — no test. Browser case: text plus "Goto login" link (low value; could be folded into the profile-password journey).

**`pages/EmailConfirmation/EmailConfirmation.tsx`** — no test. Browser cases:
- A decodable token sends `authVerifyEmail` and shows the confirmed state.
- A non-JWT token shows the error without a request.
- An error answer shows the error state.
- When logged in, "request another" sends `authRequestEmailVerificationEmail` with the own id.
- When logged out, the "please login" text and a "Goto login" button.

e2e: a factory user with a `verifyEmail` token row opens the link, and `emailVerified` is true in the DB.

**`pages/NotFound/NotFound.tsx`** — no test. Browser or e2e case: an unknown path shows NotFound.

### 2.2 Users module (`modules/Users/*`)

No test at all.

**Index:**
- The list renders the `users` rows (e-mail, "Verified"/"Not verified" badge, banned marker).
- Paging and search send `users` with the expected variables.
- "Add user" is visible for an administrator.
- The delete button is hidden on the admin's own row (`appUser.id !== row.id`).
- Delete needs textual confirmation and sends `userDelete({ id })`; the list refetches.
- The route is denied for an editor (`userCan: "userRead"`; Access-denied heading).

**Create (UserForm, `ModuleUsersCreateSchema`):**
- Required fields.
- Password shorter than 10 characters, or a confirmation mismatch.
- Submit sends `userCreate` with `userBanned: false`, `acceptedTerms: true` and without `confirmPassword`, then navigates to `/users` with a toast.
- An error answer shows the form error.

**Update:**
- Loads `userRead` into the form; the role select shows the 4 roles.
- The ban switch shows the danger-zone text.
- Submit sends `userUpdate(id, data)` with only the whitelisted fields.
- Editing the own user dispatches `userProfileUpdate` (header name changes).
- An error answer shows the form error.

**Hooks** `useUserCreateMutation`, `useUserUpdateMutation`: covered through the screens above.

**e2e:**
- An administrator creates a user; that user can log in.
- An administrator bans a user; that user's next login fails.

### 2.3 Profile module (`modules/Profile/*`)

No test at all.

**Index:**
- Shows the name, e-mail and verification state from `userProfileRead`.
- "Update password" links to `/profile/password`.

**Update (`UserProfileUpdateValidationSchema`):**
- Required fields and e-mail format.
- Submit sends `userProfileUpdate` with only firstName/lastName/email.
- An e-mail change dispatches `emailVerified: "no"` (alert appears).
- An error answer shows the form error.
- `enableProfilePicture` is false in `tmpappconfig.ts`; check whether the uploader is shown at all before planning image cases.

**Password (`PasswordResetValidationSchema` reused):**
- Password shorter than 10 characters, or a mismatch.
- Success sends `userProfilePasswordUpdate(id, password)`, logs out and lands on `/password-has-been-reset`.
- An error answer stays on the page with an error. Expected `[BUG]` per L2.

**Hooks** `useUserProfileUpdateMutation`, `useUserProfilePasswordUpdateMutation`: through the screens.

**e2e:** change the password on the Profile page, then log in with the new password; the old one fails.

### 2.4 Validation schemas (unit, no DOM)

No test for any of these:
- `validation/UserLoginValidationSchema.ts`
- `validation/UserSignupValidationSchema.ts`
- `validation/PasswordRequestValidationSchema.ts`
- `validation/PasswordResetValidationSchema.ts`
- `validation/yupIsFieldRequired.ts`
- `modules/Profile/forms/ValidationSchema.ts`
- `modules/Users/forms/ValidationSchemas.ts`

Suggested cases, about 15 in total:
- Valid input passes; each required field fails with its i18n key.
- The minimum password length is 10.
- `confirmPassword` must match.
- `acceptedTerms` must be true.
- `ModuleUsersCreateSchema` = update schema plus password.
- `yupIsFieldRequired` is true or false per field.

Pattern: `apps/backend/test/unit/tours/validation-schemas.test.ts`.

### 2.5 Services, hooks, slice, routing

**`services/authentication.ts` (unit):**
- `getTokenPayload`: returns null for an expired `expires`, for an expired `exp`, without `user.roles`/`permissions`, and for a non-JWT string; otherwise returns the payload.
- `setRefreshCookie`/`getRefreshCookie`/`removeRefreshCookie` round-trip the `authRefresh` cookie.
- `removeAuthToken` clears the access and preview tokens.

**`services/user.ts`:**
- `isLocalSessionValid` (unit): false without the cookie, false for a past date, true for a future date.
- `login`/`logout`/`refreshToken` (browser; they use the singleton store and client, so assert through the UI or `localStorage`):
  - `login` writes `loginStatus=logged-in`; `logout` writes `logged-out` and clears the tokens.
  - `refreshToken` without a cookie calls `logout`.

**`services/apollo.ts`:** `authLink`, `retryWithRefreshTokenLink` and `errorLink` are module-private. The test Apollo does not use them. Cases:
- The Bearer header is set from the in-memory token.
- On UNAUTHENTICATED "Authentication failed (maybe refresh)" one `authRefresh` runs and the operation is retried with the new token.
- A failed refresh logs out.
- FORBIDDEN "Access Denied" logs out (L5).
- Two parallel failing operations: L4.

How to reach them: possibly without a seam, through the exported `initializeClient(settings)` plus a `window.fetch` stub in the browser project (not measured; `client` is a module singleton). Otherwise through an owner-approved export, or only in e2e (expired access token → reload). **Planning constraint: decide in WP0.**

**`hooks/useAuthentication.ts`:**
- `isLoggedIn` is true while refreshing.
- `getPreviewUrl` contains the preview token and slug.
- `logoutAndRedirect` pushes the path.

Covered through the route components and Header in the browser project.

**`hooks/useAuthTabWideLogInOutReload.ts`:**
- A `storage` event with `logged-out` reloads; with `logged-in` it pushes `/locations`.
- The module-level `eventAttached` makes tests order-dependent; one test file only.

**`components/app/AuthenticationSessionActiveGate.tsx`:**
- Without a valid local session on a private path: logout and redirect to `/login`.
- On a public path: no redirect.
- With a valid session: `user.refreshToken()` runs (one `authRefresh`).

e2e: a reload while logged in keeps the session. This is blocked by KB-1 flakiness: hold-free only after the fix, or mark it as a KB-1 proof.

**`RoutePrivate`/`RoutePublic`/`RouteHome`:** browser cases.
- Logged out on a private route: redirect to `/login`.
- Logged in without `userCan`: the Access-denied page. A normal pin is needed; today this only runs in `[BUG]` e2e tests.
- Logged in on `/login`: redirect to `/` and then `/locations`.

**`components/app/Header.tsx` (logout):**
- Click logout: sends `authLogout({ userId })` and lands on `/login`.
- A failing `authLogout` still logs out locally.

**`components/housekeeping/AlertEmailVerification.tsx`:**
- With `emailVerified` unknown: `userProfileRead`; `false` shows the alert, `true` hides it.
- "Request another" sends `authRequestEmailVerificationEmail`.
- Note: `renderWithProviders` preloads `emailVerified: "yes"`, which hides the alert. Tests must pass a store state or a user override.

**`redux/slices/user.ts` (unit):** each reducer.
- `userLogin` sets `authenticated` and `allowRefresh`.
- `userLogout` resets.
- `userProfileUpdate` merges names and leaves `emailVerified` unless given.
- `authRefreshing`, `authAllowRefresh`.

**`hooks/mutations/*Auth*`, `useUserSignupMutation`:**
- `useAuthLoginMutation` calls `logout` first, then the mutation with `config.scope`.
- `onCompleted` stores the tokens only if access, preview and refresh are all present (the reason for L6).

Covered through the pages.

---

## 3. Existing bug entries touching this vertical

So planners do not duplicate them. Proofs are given as `file › title`.

### `docs/known-bugs/users.md` (12)

- **F42** – role dedupe uses `in` on arrays. Proven by `packages/core/test/unit/utils/roles-dedupe.test.ts › [BUG] F42 …`.
- **S18** (SEC-22) – the blacklist does not recurse into nested arrays. Proven by `packages/api/test/unit/auth/filtered-output.test.ts › [BUG] S18 …` (2 tests).
- **KB-1** – login and logout delete tokens without `await`. Proven by `integration/auth/sessions.test.ts › [BUG] KB-1 …` (3 tests).
- **KB-103** (SEC-103) – password reset answers before the sessions are ended. Proven by `sessions.test.ts › [BUG] KB-103 …`.
- **S4** (SEC-9) – any token type works as an access token. Proven by `integration/auth/tokens.test.ts › [BUG] S4 …` (preview reads users; refresh calls logout).
- **S5** (SEC-10) – CORS reflects any origin with credentials. Proven by `integration/auth/cors.test.ts › [BUG] S5 …` (2 tests).
- **S9** (SEC-14) – no brute-force protection on login. Proven by `integration/auth/login-rate.test.ts › [BUG] S9 …`.
- **S16** (SEC-20) – password reset reveals registered e-mails. Proven by `integration/auth/password-reset-mail.test.ts › [BUG] S16 …`.
- **S17** (SEC-21) – access tokens cannot be revoked (logout, ban). Proven by `tokens.test.ts › [BUG] S17 …` (2 tests).
- **F39** – `authVerifyEmail` deletes every user's verify tokens and is not awaited. Proven by `integration/auth/verify-email-mail.test.ts › [BUG] F39 …` (2 tests).
- **D11** – `userDelete` changes the owners without a transaction. Proven by `integration/content/users.test.ts › [BUG] D11 …`.
- **D13** – a partial user update blanks `fullText`. Proven by `content/users.test.ts › [BUG] D13 …`.

### `docs/known-bugs/cross-cutting.md` (Module includes `users`)

- **IO-9** – stale core documents, incl. `userProfileImageUpdateMutationGQL`. Proven by `packages/api/test/contract/core-documents.test.ts › [BUG] IO-9 …`.
- **KB-102** (SEC-102) – the whitelist does not recurse into nested arrays. Proven by `unit/auth/filtered-output.test.ts › [BUG] KB-102 …`.
- **F33** – `pageSize > 500` gives different `skip`/`take` (also `users`).

### Other modules, related

- **EV-7** (`events.md`, SEC-6, critical) – nested writes in `owner` make a contributor administrator. Notes that public signup gives role `user`.
- **KB-801** (`suggestions.md`, SEC-801, critical) – anonymous suggestions create an administrator or change the suggestions owner's password and role.
- **S1** / **S2** (`images-files.md`) – anonymous `/profileImage` upload; `ownerId` from the form sets another user's profile image.
- **D2** (`images-files.md`) – deleting a connected Image row cascades to the User (profile image).
- **F37** (`cross-cutting.md`) – `/profileImage` without a file answers 500.
- **F34** (`cross-cutting.md`) – public queries fail for some logged-in callers. Its tests are in `integration/auth/public-access.test.ts`.
- **S6** (`cross-cutting.md`, SEC-11) – raw `where` oracle on `owner.email`/`owner.password` (public lists; `users` itself is not affected).
- **A10** (`admin-app.md`) – the chosen UI language is not persisted. Tested on the login page.

### Pattern row to extend

`auth-token-delete-await` in `docs/known-bugs/README.md` lists four call sites in `serviceAuth.ts`. `serviceUser.ts › userProfilePasswordUpdate` has the same un-awaited `daoTokenDeleteMany` (L3). Report it to the orchestrator as "extend row".

---

## 4. Leads (review)

Each lead is "(review, not tested)": a reading of the code, with no test run. Ratings are guesses for planning.

**L1 – Deleting the content-takeover user deletes all content it holds.** High: silent mass data loss in normal admin use.
- Where: `packages/api/src/services/serviceUser.ts › userDelete`.
- Why: `daoUserQueryFirst({ ownsContentOnDelete: true })` does not exclude `userId`. If the administrator deletes the flagged user, the nine owner changes move the content from that user to *the same user*. `daoUserDelete` then runs, and every owner FK is `ON DELETE CASCADE` (`prisma/migrations/20211018082608_initial_db_setup/migration.sql`). So all of the user's locations, events, tours, pages, images and files are deleted, including everything earlier handed over from deleted users.
- Also: with several flagged users, `findFirst` without `orderBy` picks one arbitrarily.
- Suggested `[BUG]` case: deleting the user flagged `ownsContentOnDelete` keeps their content, moved to the deleting administrator.

**L2 – Profile "Update password" reports success when the update failed.** Medium.
- Where: `apps/backend/src/modules/Profile/Password.tsx › onSubmit`.
- Why: the result of `firstMutation` is not checked. With `errorPolicy: "all"` an error does not throw, so the page always logs out and shows "Your password has been changed".
- Suggested `[BUG]` browser case: a `userProfilePasswordUpdate` error answer keeps the user on the page with an error and does not log out.

**L3 – A password change does not end old sessions before it answers.** Low; security low, sibling of KB-103 (SEC-103): a stolen refresh token still works for a moment after the password change.
- Where: `packages/api/src/services/serviceUser.ts › userProfilePasswordUpdate`.
- Why: `daoTokenDeleteMany` is not awaited (pattern `auth-token-delete-await`, not yet listed in the row).
- Suggested `[BUG]` case with `holdCall`: after `userProfilePasswordUpdate` answers, the old refresh cookie no longer refreshes.

**L4 – Parallel requests at access-token expiry log the user out.** Medium.
- Where: `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink`.
- Why: each UNAUTHENTICATED "Authentication failed (maybe refresh)" error starts its own `authRefresh`. `canRefresh()`/`isRefreshing()` are set but never checked here. The server's `authRefresh` deletes all of the user's refresh tokens and rotates the cookie, so a second refresh started with the old cookie fails, and the `catch` calls `user.logout()`.
- When it happens: when the timer-based refresh in `services/user.ts` was late (sleeping laptop, throttled tab) and a screen fires two queries.
- Testable in e2e: expire the access token, then trigger a screen with two queries. Or in a browser test, if the link chain becomes reachable (§2.5).

**L5 – Any "Access Denied" answer logs the admin user out.** Medium UX; owner question.
- Where: `apps/backend/src/services/apollo.ts › retryWithRefreshTokenLink`, together with `packages/api/src/server.ts › formatError`.
- Why: every `authorize` rejection ("GQL authorization rejected") becomes `ForbiddenError("Access Denied")`, and the link calls `user.logout()` on it. A contributor whose screen asks for a field or operation it may not use is logged out instead of seeing an error.
- Suggested e2e or browser case: a permission error on one query shows an error and keeps the session.

**L6 – Signup never logs the new user in.** Low today, because the route is off in `config/tmpappconfig.ts` (`enableOpenRegistration: false`).
- Where: `apps/backend/src/hooks/mutations/useUserSignupMutation.ts › onCompleted`, together with `packages/core/src/graphql/mutations/userMutationsGQL.ts › userSignupMutationGQL`.
- Why: `onCompleted` stores the tokens only if `tokens.preview` is present, but `userSignupMutationGQL` does not select `preview`. After a successful signup `Signup.tsx` pushes `/`, `RouteHome` sees no session, and the user lands on `/login`.
- Suggested `[BUG]` browser case on the directly rendered `Signup`.

**L7 – API public registration is open while the SPA hides it.** Owner question; security low (EV-7 already notes this as the entry path for role `user`).
- Where: `apps/api/culturemap.js` (`enablePublicRegistration: true`), `packages/api/src/config/index.ts` (default true); SPA `enableOpenRegistration: false`.
- Effect: anyone can create a `user` account through the API and then reach the authenticated-only API surface (L8, F34, profile operations).

**L8 – `adminUsers` is open to every authenticated role and caps at 500.** Low security plus low functional.
- Where: `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries.adminUsers`; `packages/api/src/dao/user.ts › daoUserQuery`.
- Why: the `authorize` is `accessAsAuthenticatedUser`, which role `user` has. With `roles: ["administrator","editor","contributor","user"]` a self-registered account (L7) lists id, first name and last name of every account.
- Separately, the resolver asks for 10000 rows but `take` is capped by `maxPageSize` (500), so the admin owner selects silently miss users beyond 500.
- Suggested cases: a role-`user` caller is refused (after an owner decision); with 501 staff users all 501 are listed.

**L9 – Accounts whose e-mails differ only in case.** Medium; security low (lock-out of a known account, given L7).
- Where: `packages/api/src/dao/user.ts › daoUserCheckIsEmailTaken`, `daoUserCreate`; the `User.email @unique` column (case-sensitive); versus `daoUserGetByLogin`/`daoUserGetByEmail` (`mode: "insensitive"`, `findFirst` without `orderBy`).
- Why: signup or `userCreate` with `Editor@test.local` succeeds next to `editor@test.local`. Login and password reset then pick an arbitrary one of the two rows, so the real owner may be unable to log in or reset.
- Suggested `[BUG]` case: signup with the upper-case variant of an existing e-mail is refused ("Email already taken").

**L10 – No server-side password rules.** Low; security low.
- Where: `packages/api/src/services/serviceUser.ts › userRegister`, `userCreate`, `userProfilePasswordUpdate`; `packages/api/src/services/serviceAuth.ts › authResetPassword`.
- Why: none checks a minimum length. The 10-character minimum exists only in the SPA (`apps/backend/src/config/validation.ts`). An empty password is hashed and accepted through the API.
- Owner decision first, then a case such as: `authPasswordReset` with `""` is refused.

**L11 – `userCreate`/`userUpdate` accept any role string and an unvalidated e-mail.** Low; administrator only.
- Where: `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserCreateInput`, `UserUpdateInput` (`email` and `role` are `String`).
- Why: role `"refresh"`, `"api"` or `"bogus"` is stored. Such a user logs in with the matching (empty or odd) permissions.
- Suggested case: an unknown role is refused.

**L12 – No rate limit on mail-sending operations.** Low; security low (mail flooding of any address, through signup to arbitrary addresses).
- Where: `authPasswordRequest`, `authRequestEmailVerificationEmail`, `userSignup`. Sibling of S9; `authLimiter` is not mounted anywhere.

**L13 – Demotion keeps the old rights until the access token expires.** Low; same cause as S17.
- Where: `packages/api/src/services/serviceUser.ts › userUpdate`, which deletes tokens only when banned.
- Covered by S17's fix if it checks state server-side. Do not open a separate bug unless the owner wants role changes to end sessions.

**L14 – An administrator can ban or demote themselves.** Low.
- Where: `nexusTypesUser.ts › userUpdate`, whose authorize has no `isNotCurrentApiUser` (unlike `userDelete`); `apps/backend/src/modules/Users/Index.tsx` `canEdit` allows the own row.
- Effect: banning yourself deletes all your tokens. Demoting the last administrator leaves no administrator.
- Owner question.

**L15 – `authLogout` with a foreign `userId` still clears the caller's cookie.** Low.
- Where: `nexusTypesAuth.ts › authLogout`.
- Why: `tokenClearRefreshToken(res)` runs before the id check. The call errors, but the caller's browser cookie is gone while the caller's refresh row stays in the DB.
- Pin or owner question. Harmless for security.

**L16 – An administrator can probe other users' refresh tokens through `users(where)`.** Low; administrator only.
- Where: `nexusTypesUser.ts › users` passes the raw `where` to Prisma (`dao/user.ts › daoUserQuery`).
- Why: `where: { tokens: { some: { token: { startsWith: "…" } } } }` is an oracle on stored refresh, reset and verify tokens. An administrator could recover another administrator's refresh token and act as them (non-repudiation). Same root cause as S6, but only for administrators.
- Low.

**L17 – A case-only e-mail change marks the e-mail unverified in the SPA, though the API keeps it verified.** Cosmetic.
- Where: `apps/backend/src/modules/Profile/Update.tsx › onSubmit`, `modules/Users/Update.tsx › onSubmit`.
- Why: the SPA compares case-sensitively; the API (`serviceUser.ts › userUpdate`) lower-cases.

**L18 – `scope` is never validated.** Footnote.
- Where: `nexusTypesAuth.ts` and `nexusTypesUser.ts`. The client's `scope` goes into tokens and into mail links (`serviceEmail.ts`, `apiConfig.baseUrl[scope]`). An unknown scope gives a link `undefined/reset-password/…`; `scope: "api"` points the link at the API.
- No authorisation depends on `scope` today (grep found no check), so this is not a security issue.

### Owner questions (behaviour, not bugs)

- **O1:** login and refresh delete all of the user's refresh tokens, so there is one session per user (a second browser logs the first out at its next refresh). Intended?
- **O2:** password and e-mail changes in the profile do not ask for the current password. Intended?
- **O3:** after login every user goes to `/locations`. Role `user` lacks `locationReadOwn` and sees "Access denied". Intended?

---

## 5. Helpers: available and missing

### Available

- **API (`packages/api/test/support/`):**
  - `api.ts`: `startTestApi({ config })`, `api.login`/`loginAs(role)` → `{ accessToken, refreshCookie, user }`, `api.gql(doc, vars, { as | token | cookie })` with `setCookie`, and `api.url` for raw `fetch`.
  - `integration/auth/documents.ts`: documents for all seven auth mutations, `USERS_EMAILS`, `PROFILE_READ`, `refreshWithCookie`, `jwtOfCookie`, `settlesWithin`.
  - `factories.ts`: `f.user({ role, emailVerified, userBanned, ownsContentOnDelete, … })` → `{ id, email, password }`, and `f.token({ userId, type, expires, token })`.
  - `baseline.ts`: four role users with known passwords.
  - `mail.ts`: `startMailCapture()` (Mailpit, per-file tag; it must be the file's **first** `startTestApi`).
  - `interleave.ts`: `holdCall(apiModule("dao/token"), "daoTokenDeleteMany")` (measured for KB-1), `failCall`, `apiModule("config")`.
  - `time.ts`: faked time; jsonwebtoken reads `Date.now()`.
  - `passwords.ts`: `hashPassword`.
- **Browser (`apps/backend/test/support/`):**
  - `renderWithProviders(ui, { user: Role | data | null, handlers, route, path })`.
  - `createTestApollo` (records calls; its own link chain).
  - `appUser(role)` and `BASELINE_USERS` in `data.ts`.
- **e2e (`e2e/support/`):**
  - `auth.ts`: `login(page, email, password)`, `loginAs(page, role)` through the real form.
  - `db.ts`: `resetAndSeed()` → factories, `e2eDb()`.

### Missing (WP0 candidates)

1. **Fake-JWT builder for browser tests.** `getTokenPayload` decodes without verifying, so a `authLogin`/`authRefresh`/`userSignup` handler needs a decodable JWT with `user.id`, `roles`, `permissions`, `firstName`, `lastName` and a future `exp` and `expires`. Example: `fakeAuthTokens(role)` → `{ access, preview, refresh }`.
2. **User fixtures and handlers in `data.ts`:**
   - `userListItem`, `userReadFixture`, `userProfileFixture` (with or without `profileImage`);
   - `userHandlers({ list, user, profile })` for `users`, `userRead`, `userProfileRead`, `userCreate`, `userUpdate`, `userDelete`, `userProfileUpdate`, `userProfilePasswordUpdate`, `authLogout`, `authRequestEmailVerificationEmail`, `authVerifyEmail`, `authPasswordRequest`, `authPasswordReset`.
3. **A per-test toggle for `enablePublicRegistration`.** `authorize` and `userRegister` read `getApiConfig()` at call time, so `(await apiModule("config")).updateApiConfig({ enablePublicRegistration: false })` with a restore should work (not measured). The alternative is one file per value through `startTestApi({ config })`.
4. **A token-from-DB helper for the e2e reset and verify journeys.** The e2e stack has no Mailpit (`e2e/stack.ts` has no SMTP setup), so read `e2eDb().token.findFirst({ where: { userId, type } })`. It can be a small function in the WP's own helpers file.
5. **An e2e logout helper** (Header → logout → `/login`), and an e2e way to expire the access token (wait out a short `JWT_ACCESS_EXPIRATION_MINUTES`, or a stack config). The latter is needed for L4/L5 and the session-restore journey.
6. **Seam decision for `services/apollo.ts`** (§2.5). Without one, the refresh link is testable only in e2e.
7. **Browser caveats to put in the brief:**
   - `services/user.ts` dispatches to the app's singleton store, so assert through the UI, `localStorage` (`loginStatus`) or the `authRefresh` cookie, not through `r.store`.
   - `useAuthTabWideLogInOutReload` attaches its listener once per module (`eventAttached`), so keep its cases in one file.
   - `renderWithProviders` preloads `emailVerified: "yes"`.
8. **A unit fake `ctx`** for `authorizeApiUser` and friends: a plain object `{ apiUser, tokenInfo }`. No helper is needed, only a pattern.

---

## 6. Estimate and suggested work packages

Rough case counts. Normal pins and `[BUG]` cases are mixed; leads become `[BUG]` cases only after the owner decides.

- **API integration:** about 60. Auth and sessions about 28 (§1.1–1.7, formatError pins). User CRUD and profile with the role × own/foreign matrix about 32 (§1.8–1.18).
- **API/core unit:** about 15 (authorize helpers, `generateToken` payloads, `alg: none`, `authAuthenticateUserByToken`, apiuser `is`/`has`/`can`, `createApiUserFromUser`, verification mail text).
- **Admin unit:** about 22 (7 schemas, about 15 cases; `authentication.ts` about 5; the slice about 5; `isLocalSessionValid` 3).
- **Admin browser:** about 40. Login 6, Signup 6, PasswordRequest 3, PasswordReset 4, EmailConfirmation 5, routes and gate 5, Header 2, AlertEmailVerification 3, Users Index, Create and Update about 10, Profile Index, Update and Password about 7. Some overlap is possible.
- **e2e:** about 10 journeys:
  - wrong password;
  - logout;
  - reset by token;
  - verify by token;
  - profile name change;
  - password change and re-login;
  - an administrator creates a user who then logs in;
  - ban, then the login fails;
  - role `user` landing (O3);
  - session restore on reload (KB-1-sensitive).

Total: **about 145 cases**.

Suggested split (Owns = new directories only):

- **WP0** – infrastructure (§5 items 1–6), the seam decision for `services/apollo.ts`, owner questions O1–O3 and the lead decisions (L1–L18), smokes.
- **WP1** – API auth, sessions, tokens and mails: `packages/api/test/integration/users-auth/` (new) plus unit `packages/api/test/unit/users-auth/`. Covers §1.1–1.7 and §1.19 (formatError, helpers, `generateToken`). Leads L3, L12, L15, L18.
- **WP2** – API user CRUD and profile matrix: `packages/api/test/integration/users-crud/`. Covers §1.8–1.18, plus apiuser/core unit cases in `packages/core/test/unit/`. Leads L1, L7, L8, L9, L10, L11, L14, L16.
- **WP3** – admin public pages, session and routing: `apps/backend/test/unit/auth/`, `apps/backend/test/browser/auth/`. Covers §2.1, §2.4, §2.5. Leads L5 and L6 (L4 only if the seam or `initializeClient` route works).
- **WP4** – admin Users and Profile modules: `apps/backend/test/browser/users/`, `apps/backend/test/browser/profile/`. Covers §2.2, §2.3. Leads L2, L17.
- **WP5** – e2e journeys: `e2e/tests/users-auth/`. Runs alone. Leads L4 and L5 if they are not covered in the browser project.

Order: WP0 → WP1, WP2 and WP3 in parallel (three at most) → WP4 → WP5 (alone). WP1 and WP2 share the Mailpit pattern (first `startTestApi` per file) and must use separate files for different API configs.
