# Known bugs – module `suggestions` (entries whose **Module:** bullet names only `suggestions`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-801 Anonymous suggestions pass nested writes to user records (`terms`, `heroImage.update`)
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** suggestions
- **Pattern:** `relation-json-passthrough`
- **Security:** SEC-801 – critical – without logging in, create an administrator account or take over the suggestions owner's account through the public `eventSuggestion` and location `suggestion` mutations. Path 1, `terms`: `terms: { create: [{ name_de: "x", slug_de: "x", taxonomy: { connect: { id: 1 } }, locations: { create: [{ status: 0, owner: { create: { email: "a@example.org", firstName: "a", lastName: "a", password: "<bcrypt hash>", role: "administrator", emailVerified: true } } }] } }] }` in `eventSuggestion` creates a user with any role and a password hash the caller chose; in the location `suggestion` this shape is rejected by Prisma, and the same nested create goes through `terms.create[].primaryTermsLocations.create[]` instead. Path 2, `heroImage.update`: after uploading a suggestion image (public `/suggestionImage`, owned by the user flagged `ownsSubmittedSuggestions`), `heroImage: { connect: { id: <that image> }, update: { owner: { update: { password: "<bcrypt hash>", role: "administrator" } } } }` sets that staff account's password and role. Simpler payloads create terms, taxonomies or locations without an account.
  - **Verified:** tested (2026-11-19) for `eventSuggestion` and the location `suggestion`, anonymous: path 1 creates the administrator user, path 2 sets the suggestions owner's role to administrator and replaces the password hash. For the location `suggestion`, path 1 must go through `primaryTermsLocations` (or `events`) instead of `locations`: a term created from a location does not offer the `locations` back-relation (Prisma rejects it, answered "Bad request"), so `terms: { create: [{ …, primaryTermsLocations: { create: [{ status: 0, owner: { create: { … role: "administrator" } } }] } }] }` is the working payload. Originally inferred from code and schema (cross-cutting sweep). Neither mutation has an `authorize`. `eventSuggestionCreate` and `locationSuggestionCreate` spread the client's input into `daoEventCreate`/`daoLocationCreate` and replace only `heroImage`, `status`, `owner` (plus `isImported`, `socialMedia` on events), so `terms` reaches Prisma unchanged; in the schema `Term.locations` → `Location.owner` (required `User`) accepts a nested `create`. `heroImage.update` is passed to `daoImageUpdate` as `data`, and `Image.owner` is a required `User` relation that accepts a nested `update`. S11 covers writes to the image's own columns only; its fix ("may still take over its own suggestion image") would leave path 2 open. EV-7's Verified note lists `terms` as passed through and not probed.
- **What the code does:** the public suggestion inputs `terms` (events and locations) and `heroImage.update` are untyped JSON that reach `prisma.event.create`, `prisma.location.create` and `prisma.image.update` as nested Prisma input, so any nested `create`, `update`, `connectOrCreate` or `delete` the schema allows runs, including writes to `User` rows.
- **What it should do:** a public suggestion can only connect existing terms by id and set the alt text, credits and crop position of its own suggestion image; every other nested operation is rejected and nothing is written (plan round two §4.1; escalation is not intended, owner Q18 as for EV-7).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`; `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventSuggestionInput` (`terms`, `heroImage`); `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationSuggestionInput` (`terms`, `heroImage`); `packages/api/src/dao/image.ts › daoImageUpdate`
- **Proven by:**
  - `packages/api/test/integration/images/suggestion-nested-writes.test.ts › [BUG] KB-801 an anonymous eventSuggestion cannot create an administrator through terms.create[].locations.create[].owner.create`
  - `packages/api/test/integration/images/suggestion-nested-writes.test.ts › [BUG] KB-801 an anonymous eventSuggestion cannot change password and role of the suggestions owner through heroImage.update.owner.update`
  - `packages/api/test/integration/locations/location-suggestion.test.ts › [BUG] KB-801 an anonymous location suggestion cannot create an administrator through terms.create[].primaryTermsLocations.create[].owner.create (L-A44)`
  - `packages/api/test/integration/locations/location-suggestion.test.ts › [BUG] KB-801 an anonymous location suggestion cannot change password and role of the suggestions owner through heroImage.update.owner.update (L-A45)`

### KB-819 Event suggestions accept dates that end before they start
- **Severity:** low
- **Class:** DATETIME, RAW-INPUT
- **Module:** suggestions
- **What the code does:** `eventSuggestionCreate` stores the submitted dates without checking that the end is not before the begin. The admin form's check (UI-5) does not protect the public API.
- **What it should do:** the API rejects an event suggestion with a date whose end is before its begin (owner, 2026-11-19, round-two owner question Q32).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)
- **Security:** judged not a security issue: an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
