# Known bugs – module `users` (entries whose **Module:** bullet names only `users`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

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

### D11 User delete changes nine owners without a transaction
- **Severity:** low
- **What the code does:** deleting a user moves content to another owner in nine sequential calls. A failure in between leaves content split between owners.
- **What it should do:** run the owner changes and the delete in one transaction.
- **Class:** ASYNC
- **Module:** users
- **Where:** `packages/api/src/services/serviceUser.ts › userDelete`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D11 a failing owner change during userDelete changes nothing (all owners or none)`

## Round users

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

### KB-13801 The unique index on `User.email` is case-sensitive
- **Severity:** low
- **Class:** QUERY
- **Module:** users
- **What the code does:** `User.email` has a plain unique index, so `a@x.local` and `A@x.local` can both be stored. The case-insensitive check in `daoUserCheckIsEmailTaken` is a read before the write: two concurrent signups that differ only in letter case both pass it and both rows exist. Rows that were stored before that check existed can differ in case, too; the login and reset lookups take the first of them.
- **What it should do:** the database refuses a second address that differs from a stored one only in letter case (unique index on `lower(email)`); the migration needs a check of the stored data for existing case variants first.
- **Where:** `packages/api/prisma/schema.prisma › User` (`email`); `packages/api/src/dao/user.ts › daoUserCheckIsEmailTaken`
- **Proven by:** `packages/api/test/integration/users-crud/email-case.test.ts › e-mail addresses that differ only in case [BUG] KB-13801 the database refuses a second user whose address differs from a stored one only in letter case`

### KB-10803 `adminUsers` stops at 500 users
- **Severity:** low
- **Class:** QUERY
- **Module:** users
- **What the code does:** `adminUsers` asks `daoUserQuery` for 10000 rows, but `daoUserQuery` takes `Math.min(pageSize, maxPageSize)` and `maxPageSize` is 500. With 504 staff users the list holds 500, in first-name order; the rest are missing from every owner choice in the admin app, without a message.
- **What it should do:** list every user with the given roles.
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesUser.ts › UserQueries` (`adminUsers`); `packages/api/src/dao/user.ts › daoUserQuery`
- **Proven by:** `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10803 with 501 staff users the list holds all of them plus the baseline users (U-B7)`

### KB-12901 A refused logout by a logged-in caller gets the not-logged-in code
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **What the code does:** `authLogout` refuses a call whose `userId` is not the caller's own with "Logout Failed (1)" and code `UNAUTHENTICATED`, also when the caller is logged in with a valid access token. The admin app treats `UNAUTHENTICATED` as "refresh the token", so a plain refusal starts a token refresh.
- **What it should do:** a logged-in caller who is refused gets "Access Denied" with code `FORBIDDEN`; `UNAUTHENTICATED` is only for callers without a valid login (owner answer 2.2, decision U-D7). A caller without a valid login keeps "Logout Failed (1)".
- **Where:** `packages/api/src/nexus-graphql/types/nexusTypesAuth.ts › AuthMutations` (`authLogout`)
- **Proven by:** `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-12901 a refused logout of a foreign user id by a logged-in caller answers Access Denied / FORBIDDEN (U-A17)`

### KB-12902 An unexpected server error reaches the client with its own text
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Security:** SEC-12902 – low – a caller who can make a resolver fail (for example while the database is unreachable) reads the internal error's class and message, which can name hosts, tables or library internals.
- **What the code does:** the last branch of `formatClientError` answers any error it does not recognise as `<error name> <error message>`, in every environment. A failing database call whose message does not contain "prisma" reaches the client word for word.
- **What it should do:** an error that is not an API, authentication, validation or Prisma error is answered with a generic message and code `INTERNAL_SERVER_ERROR`; the text goes to the log only. (A query that does not parse keeps its syntax message.)
- **Where:** `packages/api/src/errors/index.ts › formatClientError` (final fallback branch)
- **Proven by:** `packages/api/test/integration/auth/error-leaks.test.ts › internal failures [BUG] KB-12902 a failing resolver answers a generic message, not the text of the internal error`

### KB-12903 An error inside an `authorize` callback is answered as UNAUTHENTICATED with its raw text
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-12903 – low – the raw text of a failing authorization check (for example a database failure) reaches the client; the code `UNAUTHENTICATED` also makes the admin app start a token refresh for a server fault.
- **What the code does:** `authorizeRefusal` turns every error thrown inside an `authorize` callback that is not one of the known refusals into `UNAUTHENTICATED` with the error's own message. A failing `daoUserQueryFirst` in the `userProfileImageDelete` callback of a contributor (it looks up the user of the profile image) is answered as `UNAUTHENTICATED` with the database error's text.
- **What it should do:** only the known refusals (refresh hint, rejected, `false`) are answered as authentication errors; any other error is answered as an internal error with a generic message and no authentication code.
- **Where:** `packages/api/src/errors/index.ts › authorizeRefusal` (last return)
- **Proven by:** `packages/api/test/integration/auth/error-leaks.test.ts › internal failures [BUG] KB-12903 a failing authorize callback answers a generic internal error, not UNAUTHENTICATED with the text of the failure`
