# Known bugs – module `suggestions` (entries whose **Module:** bullet names only `suggestions`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-13301 A public suggestion can take over the pending suggestion image of another visitor
- **Severity:** low
- **Class:** ACCESS
- **Module:** suggestions
- **Security:** SEC-13301 – low – without logging in, call `eventSuggestion` or the location `suggestion` with `heroImage.connect.id` of an image that another visitor has just uploaded through `/suggestionImage` and not yet used (ids are sequential and guessable). The image becomes the hero image of the attacker's suggestion and its alt text, credits and crop are overwritten; the other visitor's suggestion is then refused, because the image is no longer a suggestion image. No other image can be reached: any image that is not a pending suggestion image is refused.
  - **Verified:** tested (2026-11-22) for both mutations: an image of type "suggestion" owned by the suggestions owner is taken over by a second anonymous suggestion that knows only its id.
- **What the code does:** the services accept any image of type "suggestion" by id. Visitors are anonymous and every suggestion image has the same owner, so nothing ties the image to the visitor who uploaded it.
- **What it should do:** a suggestion can take over only the suggestion image that its own visitor uploaded; knowing the numeric id is not enough. How the upload is proven (for example the `nanoid` the upload route returns) is for the owner to decide.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`; `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; `packages/api/src/dao/image.ts › daoImageAssertSuggestionImage`
- **Proven by:**
  - `packages/api/test/integration/images/event-suggestion-image.test.ts › eventSuggestion hero image: what a suggestion may name [BUG] KB-13301 an anonymous eventSuggestion cannot take over the pending suggestion image of another visitor that it only knows by id`
  - `packages/api/test/integration/images/location-suggestion-image.test.ts › location suggestion hero image: what a suggestion may name [BUG] KB-13301 an anonymous location suggestion cannot take over the pending suggestion image of another visitor that it only knows by id`

### KB-819 Event suggestions accept dates that end before they start
- **Severity:** low
- **Class:** DATETIME, RAW-INPUT
- **Module:** suggestions
- **What the code does:** `eventSuggestionCreate` stores the submitted dates without checking that the end is not before the begin. The admin form's check (UI-5) does not protect the public API.
- **What it should do:** the API rejects an event suggestion with a date whose end is before its begin (owner, 2026-11-19, round-two owner question Q32).
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`
- **Proven by:** `packages/api/test/integration/images/event-suggestion-image.test.ts › [BUG] KB-819 an anonymous eventSuggestion with a date that ends before it begins is rejected, no event stored`
- **Security:** judged not a security issue: an anonymous caller can store an inconsistent suggestion, which an editor reviews before publishing.
