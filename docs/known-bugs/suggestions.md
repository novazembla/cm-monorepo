# Known bugs – module `suggestions` (entries whose **Module:** bullet names only `suggestions`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-801 Anonymous suggestions pass nested writes to user records (`terms`, `heroImage.update`)
- **Severity:** critical
- **Class:** ACCESS, RAW-INPUT
- **Module:** suggestions
- **Pattern:** `relation-json-passthrough`
- **Security:** SEC-801 – critical – without logging in, create an administrator account through the public `eventSuggestion` and location `suggestion` mutations, or change a staff account. Path 1, `terms`: `terms: { create: [{ name_de: "x", slug_de: "x", taxonomy: { connect: { id: 1 } }, locations: { create: [{ status: 0, owner: { create: { email: "a@example.org", firstName: "a", lastName: "a", password: "<bcrypt hash>", role: "administrator", emailVerified: true } } }] } }] }` in `eventSuggestion` creates a user with any role and a password hash the caller chose; in the location `suggestion` the same nested create goes through `terms.create[].primaryTermsLocations.create[]`. Path 2, `heroImage.update`: the direct `owner.update` is now rejected by the data layer, which checks only the `owner` relation of the image; the image's other relations still pass unchecked, e.g. `heroImage: { connect: { id: <suggestion image> }, update: { profileImageUsers: { update: { where: { id: <staff user> }, data: { password: "<bcrypt hash>", role: "administrator" } } } } }` (inferred from the code; not tested) sets a staff account's password and role if that account's profile image is the suggestion image, and nested creates through `heroImageEvents` and the like create records.
  - **Verified:** tested (2026-11-19) for `eventSuggestion` and the location `suggestion`, anonymous: path 1 creates the administrator user, path 2 sets the suggestions owner's role to administrator and replaces the password hash. For the location `suggestion`, path 1 must go through `primaryTermsLocations` (or `events`) instead of `locations`: a term created from a location does not offer the `locations` back-relation (Prisma rejects it, answered "Bad request"), so `terms: { create: [{ …, primaryTermsLocations: { create: [{ status: 0, owner: { create: { … role: "administrator" } } }] } }] }` is the working payload. Originally inferred from code and schema (cross-cutting sweep). Neither mutation has an `authorize`. `eventSuggestionCreate` and `locationSuggestionCreate` spread the client's input into `daoEvent.create`/`daoLocation.create` and replace only `heroImage`, `status`, `owner` (plus `isImported`, `socialMedia` on events), so `terms` reaches Prisma unchanged; in the schema `Term.locations` → `Location.owner` (required `User`) accepts a nested `create`. `heroImage.update` is passed to `daoImage.update` as `data`, and `Image.owner` is a required `User` relation that accepts a nested `update`. S11 covers writes to the image's own columns only; its fix ("may still take over its own suggestion image") would leave path 2 open.
- **What the code does (open part):** the public suggestion inputs `terms` (events and locations) and `heroImage.update` are untyped JSON that reach `daoEvent.create`, `daoLocation.create` and `daoImage.update` as nested Prisma input. The data layer rejects a nested write only through the `owner` relation; `terms` and every other relation of the image (`profileImageUsers`, `heroImageEvents`, …) still run any nested `create`, `update`, `connectOrCreate` or `delete` the schema allows, including writes to `User` rows. S11 covers writes to the image's own columns only.
- **What it should do:** a public suggestion can only connect existing terms by id and set the alt text, credits and crop position of its own suggestion image; every other nested operation is rejected and nothing is written (plan round two §4.1; escalation is not intended, owner Q18).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`; `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; `packages/api/src/nexus-graphql/types/nexusTypesEvent.ts › EventSuggestionInput` (`terms`, `heroImage`); `packages/api/src/nexus-graphql/types/nexusTypesLocation.ts › LocationSuggestionInput` (`terms`, `heroImage`); `packages/api/src/dao/image.ts › daoImage.update`
- **Proven by:**
  - `packages/api/test/integration/images/suggestion-nested-writes.test.ts › [BUG] KB-801 an anonymous eventSuggestion cannot create an administrator through terms.create[].locations.create[].owner.create`
  - `packages/api/test/integration/locations/location-suggestion.test.ts › [BUG] KB-801 an anonymous location suggestion cannot create an administrator through terms.create[].primaryTermsLocations.create[].owner.create (L-A44)`

### KB-819 Event suggestions accept dates that end before they start
- **Severity:** low
- **Class:** DATETIME, RAW-INPUT
- **Module:** suggestions
- **What the code does:** `eventSuggestionCreate` stores the submitted dates without checking that the end is not before the begin. The admin form's check (UI-5) does not protect the public API.
- **What it should do:** the API rejects an event suggestion with a date whose end is before its begin (owner, 2026-11-19, round-two owner question Q32).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`
- **Proven by:** pending – round three (cross-cutting sweep; rule set by the owner's answer)
- **Security:** judged not a security issue: an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
