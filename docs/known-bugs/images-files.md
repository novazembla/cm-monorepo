# Known bugs – module `images-files` (entries whose **Module:** bullet names only `images-files`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-ZX9NPC The public image list serves every image row, whatever its status and whoever uses it
- **Severity:** high
- **Class:** ACCESS
- **Module:** images-files
- **What the code does:** the `images` query has no scope and the read rule for `Image` is "everybody reads", so an anonymous caller is answered with image rows in any status (ERROR, TRASHED, DELETED too), including images that only a draft or a record in review uses, with `ownerId`, alt texts, credits and `meta` (the file paths). The client filters of the image list (`status`, `ownerId`, text columns) let the caller narrow and enumerate them. For a TRASHED or DELETED row the files named in `meta` stay served statically until the housekeeping removes them. `imageStatus(id)` answers any id the same way (status and public meta); the upload polling of an anonymous suggestion needs that one.
- **What it should do:** an anonymous caller (and any reader of published records only) is served only images that a published record uses and that are not ERROR, TRASHED or DELETED, as the public reads of records are; the images of drafts and failed images stay with the editors and the owner.
- **Where:** `packages/api/src/schema/image.ts › images`; `packages/api/src/dao/image.ts › daoImage`; `packages/core/src/ability/index.ts › defineAbilityFor` (read rule of `Image`)
- **Proven by:** `packages/api/test/integration/images/public-image-list.test.ts › the image list for an anonymous caller [BUG] KB-ZX9NPC lists no image that only a draft uses and no failed, trashed or deleted image`
- **Security:** SEC-S2KCWV – high – an anonymous attacker lists and downloads the pictures of unpublished drafts, and the files of trashed or deleted images, and learns the owner ids and credits behind them. Verified by the `[BUG]` test (tested). Fix idea: restrict the read rule of `Image` for visitors to images a published record uses, left out by status as in the public reads of records, and decide separately what `imageStatus` may answer for an upload in progress. The owner decides on the fix.
