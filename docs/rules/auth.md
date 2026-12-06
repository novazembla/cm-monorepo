# Authentication, sessions and tokens (API)

The admin app's side of the session is in `docs/rules/admin-app.md`.

**Token types**
Only an access token (or the share access token of an edit link, see below) authorises a request. A refresh token sent as a Bearer token is always refused. A preview token is accepted only on the frontend's preview reads (`event`, `location`, `tour`, `page`, `homepage`, `frontendSettings`). There it only lifts the published-only filter. On those reads, a preview token that is not accepted (expired, revoked, wrongly signed) and a Bearer that cannot be read at all run them anonymously, because the public website has no session to refresh; a token that claims to be an access token is refused there as everywhere.

**Bad tokens answer before execution**
Apart from the preview reads above, an expired, malformed, wrongly signed, revoked or wrong-type token gets `UNAUTHENTICATED` "Authentication failed (maybe refresh)" before any resolver runs, also on public operations. The same answer goes to a caller with only a refresh cookie, or with an expired access token and a valid refresh cookie. `authRefresh` is exempt from this check. Refresh-only callers may run `authLogout`. Auth helpers throw this error; they never return it.

**Sessions**
A user may have several sessions. A login, a refresh or a logout touches only its own session, and refresh tokens rotate. A password reset, a password change, a ban or a deletion ends all of the user's sessions. An access token is refused as soon as its session ends: revocation is per session plus a per-user token version. A refused logout leaves the cookie alone.

**Passwords**
The server requires at least ten characters. A password change does not ask for the current password, for now. A password request gets the same answer for a known and an unknown address, in neutral words ("If this email address is registered, …"). The answer is sent before the token and the mail are made. The mail goes to the address as typed. A banned user may reset the password but still cannot log in.

**E-mail addresses**
An e-mail address is unique whatever its letter case: the database refuses a second address that differs from a stored one only in case, and a write that loses that race is answered "Email already taken", like the check before it. The migration that built the index stops, and lists the addresses, when stored addresses differ only in case; they are cleaned up by hand before the deploy, and accounts are never renamed automatically.

**Rate limits on auth**
After 10 wrong logins for one e-mail within a minute, the next attempt is refused, even with the right password. Password and verification mails are limited per address and per user, and signups per client IP. A limited request answers HTTP 429, `TOO_MANY_REQUESTS`, with a numeric `Retry-After`. Limits live in the site config (`graphqlRateLimit`) and are read at start-up. Anyone can use up a victim's per-e-mail limit; this is accepted. Mail scopes are `frontend`, `backend` and `api`; an unknown scope is refused.

**Public registration is a site-config choice**
`enablePublicRegistration` decides whether visitors can sign up. The code default is `true`. The live site sets it to `false` in its own `culturemap.js`.

**Preview tickets**
The admin app holds no preview secret. `previewTicket(path)` answers a ticket that only the website server can open, valid for 120 seconds. It carries a new preview token of the caller (read permissions only, the same lifetime as the preview token of a login) and the site path. Only a contributor, editor or administrator with a valid access token gets one. Role `user` and anonymous callers get `FORBIDDEN` "Access Denied", and a caller who must refresh gets the refresh answer. A preview or refresh token sent as Bearer is refused before execution. A path starts with a single `/` (not `//` or `/\`), has printable ASCII characters only (no control characters, no DEL, nothing above `~`) and is at most 512 characters long; any other path answers `BAD_USER_INPUT`. The API does not start without a well-formed `PREVIEW_KEY`.

**Edit links and share sessions**
A link is a random token. Only its SHA-256 hash is stored, and the token is shown once, in the URL `<admin app>/share#<token>`. `authShareLogin(token)` exchanges a link for a share session: a short share access token and the `httpOnly` cookie `shareRefreshToken`, with the same `SameSite` and `secure` settings as the admin cookie. An unknown, malformed, expired or revoked link, and a link whose record is trashed or deleted, get one answer, `UNAUTHENTICATED` "Invalid share link". The exchange is rate-limited per client address (`authShareLogin` in `graphqlRateLimit`). `authShareRefresh` renews the access token from the share cookie, which is not rotated, so several tabs of one share session work; a refresh without a live session answers `UNAUTHENTICATED` "Share session ended" and clears the cookie. `authShareLogout` ends that session and always answers true. These three read only the link token or the share cookie, so a request that carries an expired or broken Bearer token still runs them.
A share session belongs to its link, and every request that carries its token asks the database again. Revoking the link, its expiry, trash or delete of the record, a ban of the link's creator, or a creator who is no longer an editor or administrator refuses the token at the next request (the refresh answer) and ends the session at its refresh. A session and its tokens never outlive the link. The share operations never read or clear the admin cookie, and the admin operations never touch the share cookie. A share token has no user behind it and is refused on every operation outside the share list. A share preview token is accepted only on the preview reads.
In a share session `previewTicket` answers a ticket whose preview token shows the shared record in any status except trashed or deleted, plus published content, and nothing else. When the link ends, that token falls back to a visitor's reads.
