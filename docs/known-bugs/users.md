# Known bugs – module `users` (entries whose **Module:** bullet names only `users`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### D11 User delete changes nine owners without a transaction
- **Severity:** low
- **What the code does:** deleting a user moves content to another owner in nine sequential calls. A failure in between leaves content split between owners.
- **What it should do:** run the owner changes and the delete in one transaction.
- **Class:** ASYNC
- **Module:** users
- **Where:** `packages/api/src/services/serviceUser.ts › userDelete`
- **Proven by:** `packages/api/test/integration/content/users.test.ts › [BUG] D11 a failing owner change during userDelete changes nothing (all owners or none)`

## Round users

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
- **Where:** `packages/api/src/schema/user.ts › builder.queryFields` (`adminUsers`); `packages/api/src/dao/user.ts › daoUserQuery`
- **Proven by:** `packages/api/test/integration/users-crud/users-query.test.ts › [BUG] KB-10803 with 501 staff users the list holds all of them plus the baseline users (U-B7)`

### KB-12901 A refused logout by a logged-in caller gets the not-logged-in code
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **What the code does:** `authLogout` refuses a call whose `userId` is not the caller's own with "Logout Failed (1)" and code `UNAUTHENTICATED`, also when the caller is logged in with a valid access token. The admin app treats `UNAUTHENTICATED` as "refresh the token", so a plain refusal starts a token refresh.
- **What it should do:** a logged-in caller who is refused gets "Access Denied" with code `FORBIDDEN`; `UNAUTHENTICATED` is only for callers without a valid login (owner answer 2.2, decision U-D7). A caller without a valid login keeps "Logout Failed (1)".
- **Where:** `packages/api/src/schema/auth.ts › builder.mutationFields` (`authLogout`)
- **Proven by:** `packages/api/test/integration/users-auth/login-refresh-logout.test.ts › [BUG] KB-12901 a refused logout of a foreign user id by a logged-in caller answers Access Denied / FORBIDDEN (U-A17)`

### KB-12902 An unexpected server error reaches the client with its own text
- **Severity:** low
- **Class:** OUTPUT
- **Module:** users
- **Security:** SEC-12902 – low – a caller who can make a resolver fail (for example while the database is unreachable) reads the internal error's class and message, which can name hosts, tables or library internals.
- **What the code does:** the last branch of `formatClientError` answers any error it does not recognise as `<error name> <error message>`, in every environment. A failing database call whose message does not contain "prisma" reaches the client word for word. The same holds when the request context cannot be built (e.g. the authentication step cannot reach the database): `maskError` wraps the failure as "Context creation failed: <message>" and the client reads "GraphQLError Context creation failed: <message>" with HTTP 500 (the status is intended; the text is the bug).
- **What it should do:** an error that is not an API, authentication, validation or Prisma error is answered with a generic message and code `INTERNAL_SERVER_ERROR`; the text goes to the log only. (A query that does not parse keeps its syntax message.)
- **Where:** `packages/api/src/errors/index.ts › formatClientError` (final fallback branch); `packages/api/src/yoga/maskError.ts › maskError` (context failure message)
- **Proven by:**
  - `packages/api/test/integration/auth/error-leaks.test.ts › internal failures [BUG] KB-12902 a failing resolver answers a generic message, not the text of the internal error`
  - `packages/api/test/integration/auth/context-failure.test.ts › a failure while building the request context [BUG] KB-12902 does not show the text of the failure to the client`

### KB-12903 An error inside an `authorize` callback is answered as UNAUTHENTICATED with its raw text
- **Severity:** low
- **Class:** ACCESS
- **Module:** users
- **Security:** SEC-12903 – low – the raw text of a failing authorization check (for example a database failure) reaches the client; the code `UNAUTHENTICATED` also makes the admin app start a token refresh for a server fault.
- **What the code does:** `authorizeRefusal` turns every error thrown inside an `authorize` callback that is not one of the known refusals into `UNAUTHENTICATED` with the error's own message. A failing `daoUserQueryFirst` in the `userProfileImageDelete` callback of a contributor (it looks up the user of the profile image) is answered as `UNAUTHENTICATED` with the database error's text.
- **What it should do:** only the known refusals (refresh hint, rejected, `false`) are answered as authentication errors; any other error is answered as an internal error with a generic message and no authentication code.
- **Where:** `packages/api/src/errors/index.ts › authorizeRefusal` (last return)
- **Proven by:** `packages/api/test/integration/auth/error-leaks.test.ts › internal failures [BUG] KB-12903 a failing authorize callback answers a generic internal error, not UNAUTHENTICATED with the text of the failure`
