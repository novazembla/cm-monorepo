# Known bugs – module `images-files` (entries whose **Module:** bullet names only `images-files`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Other API areas

### KB-21720 Converted image sizes get a double slash in their URL
- **Severity:** low
- **Class:** FILES
- **Module:** images-files
- **What the code does:** builds the URL of every generated size as base URL + `/` + `uploadFolder` + `/` + file name. Uploads store `uploadFolder` with a leading slash, so every size URL reads `https://<api>//img/…`. The jpg size path on disk gets the same double slash; the webp path removes it. Express serves both forms, so images still load.
- **What it should do:** build size URLs like the original's URL (base URL + `uploadFolder` + `/` + file name), with one slash, so caches, proxies and URL comparisons see the same path for the same file.
- **Where:** `packages/api/src/scripts/dbConvertImages.ts › createImageSizeWebP`, `packages/api/src/scripts/dbConvertImages.ts › createImageSizeJpg`
- **Proven by:** `packages/api/test/integration/images/convert-urls.test.ts › [BUG] KB-21720 the URL of every generated size has a single slash between the base URL and the upload folder, like the original's URL`

