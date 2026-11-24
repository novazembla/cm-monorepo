/**
 * REST upload routes with the credential variants a REST route sees: no refresh on REST, so a
 * preview token, a refresh cookie alone, a revoked, an expired and a malformed access token are
 * all refused with 401 before the body is read, and nothing is stored.
 *
 * Own file: five requests per route stay far below the per-route rate limit.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import type { RequestOptions, TestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { makeToken } from "../../support/tokens";
import { listStoredFiles, upload } from "../../support/uploads";
import type { UploadRoute } from "../../support/uploads";

const AUTH_LOGOUT = `mutation authLogout($userId: Int!) { authLogout(userId: $userId) { result } }`;

type Variant = [string, (api: TestApi) => Promise<RequestOptions>];

const VARIANTS: Variant[] = [
  [
    "a preview token",
    async () => ({
      token: await makeToken({
        userId: getBaseline().users.editor.id,
        type: "preview",
      }),
    }),
  ],
  [
    "a refresh cookie alone",
    async (api) => {
      const session = await api.loginAs("editor");
      return { cookie: session.refreshCookie };
    },
  ],
  [
    "a revoked access token",
    async (api) => {
      const session = await api.loginAs("editor");
      await api.gql(
        AUTH_LOGOUT,
        { userId: session.user.id },
        { token: session.accessToken }
      );
      return { token: session.accessToken };
    },
  ],
  [
    "an expired access token",
    async () => ({
      token: await makeToken({
        userId: getBaseline().users.editor.id,
        expired: true,
      }),
    }),
  ],
  ["a malformed access token", async () => ({ token: "not.a.token" })],
];

const ROUTES: UploadRoute[] = ["/image", "/profileImage", "/file", "/import"];

describe("upload routes refuse every credential that is not a valid access token", () => {
  for (const route of ROUTES) {
    for (const [label, credential] of VARIANTS) {
      it(`POST ${route} with ${label} answers 401 and stores nothing`, async () => {
        const api = await startTestApi();
        const { editor } = getBaseline().users;
        const img = await fixtureImages();
        const imp = await getFactories().dataImport({
          status: DataImportStatus.CREATED,
          ownerId: editor.id,
          lang: "en",
        });
        const options = await credential(api);
        const before = listStoredFiles();

        const isImage = route === "/image" || route === "/profileImage";
        const res = await upload(api, route, {
          file: isImage
            ? { path: img.jpeg, type: "image/jpeg" }
            : route === "/file"
              ? {
                  content: "%PDF-1.4 x",
                  filename: "a.pdf",
                  type: "application/pdf",
                }
              : { content: "a;b\n1;2\n", filename: "a.csv", type: "text/csv" },
          fields: {
            ownerId: editor.id,
            ...(route === "/import"
              ? { connectWith: { dataImports: { connect: { id: imp.id } } } }
              : {}),
          },
          order: "file-first",
          ...options,
        });

        expect(res.status).toBe(401);
        expect(listStoredFiles().filter((f) => !before.includes(f))).toEqual(
          []
        );
        expect(await testDb().image.count()).toBe(0);
        expect(await testDb().file.count()).toBe(0);
      });
    }
  }
});
