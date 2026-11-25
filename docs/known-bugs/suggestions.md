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
- **Agreed design (owner, round `fast-track`, D10; left open until a round with the public frontend):**
  - The suggestion sends a proof of the upload together with the image id in `heroImage.connect`, and the API claims the image in one conditional update: the row changes from type "suggestion" to a normal image only where the id and the proof match and the type is still "suggestion". Two suggestions that name the same image cannot both claim it.
  - The claim runs **before** the suggestion is stored, or in the same transaction as the insert, so a suggestion that loses the claim stores no event (today the event is created with the image connected and the image is updated afterwards).
  - The frontend ships first: it must send the proof. The API requires it only after that.
- **Open choice for the frontend round (D25):** the `nanoid` of an image is **not** a secret, so it cannot be the proof alone.
  - Why: everybody may read images, and anonymous `imageStatus(id)` answers `meta.availableSizes` (`schema/image.ts › imageStatus`, `utils/imageMeta.ts › toPublicImageMeta`) and `Image.nanoid`; the converted file names carry the `nanoid` (`scripts/dbConvertImages.ts`, the original is stored as `<nanoid>.<ext>`). Once the conversion job has processed an uploaded suggestion image, an attacker who walks the sequential ids reads the `nanoid` and claims the image with id and `nanoid`.
  - Option A: a separate random claim secret that only the `/suggestionImage` answer returns and that no query, meta or file name shows.
  - Option B: `imageStatus` and `Image` answer no meta and no `nanoid` for an image of type "suggestion", and the file names of suggestion images stop carrying the `nanoid`.
- **Where:** `packages/api/src/services/serviceEvent.ts › eventSuggestionCreate`; `packages/api/src/services/serviceLocation.ts › locationSuggestionCreate`; `packages/api/src/dao/image.ts › daoImageAssertSuggestionImage`
- **Proven by:**
  - `packages/api/test/integration/images/event-suggestion-image.test.ts › eventSuggestion hero image: what a suggestion may name [BUG] KB-13301 an anonymous eventSuggestion cannot take over the pending suggestion image of another visitor that it only knows by id`
  - `packages/api/test/integration/images/location-suggestion-image.test.ts › location suggestion hero image: what a suggestion may name [BUG] KB-13301 an anonymous location suggestion cannot take over the pending suggestion image of another visitor that it only knows by id`

