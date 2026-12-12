# Known bugs – cross-cutting (entries whose **Module:** bullet names two or more modules)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

## Other API areas

### KB-CV53DD Reordering one gallery reorders every other gallery that shares an image
- **Severity:** medium
- **Class:** DERIVED-DATA
- **Module:** events, locations, images-files
- **What the code does:** the position of an image in a gallery is the column `Image.orderNumber` on the image row, not a field of the link between the image and the record. One image row can sit in several galleries: a location and an event (the dev seed does this), or two events after `eventDuplicate`, which links the same image rows. A save of one gallery sends `images: { set, update: [{ where: { id }, data: { orderNumber } }] }` and so writes `orderNumber` on the shared rows. The order of the other gallery, which nobody edited, changes with it.
- **What it should do:** reordering one gallery does not change the order of another gallery that shares an image.
- **Where:** `packages/api/src/dao/model.ts › defineModelDao` (`update`, nested `images.update`); `packages/api/prisma/schema.prisma › Image.orderNumber`
- **Proven by:** `packages/api/test/integration/content/gallery-shared-order.test.ts › a gallery that shares images with another record › [BUG] KB-CV53DD reordering one gallery leaves the order of another gallery that shares an image unchanged`

## Scripts and jobs

