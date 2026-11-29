/**
 * The answer of an image upload: the new image's id, and no stored image meta with server paths
 * (the admin uploader reads `id` only).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { fixtureImages } from "../../support/images";
import { upload } from "../../support/uploads";

const INTERNAL = ["originalFilePath", "uploadFolder"];

describe("image upload answers", () => {
  it.each(["/image", "/profileImage", "/suggestionImage"] as const)(
    "%s answers the image without server paths",
    async (route) => {
      const api = await startTestApi();
      await getFactories().user({
        role: "editor",
        ownsSubmittedSuggestions: true,
      });
      const editor = await api.loginAs("editor");
      const img = await fixtureImages();

      const res = await upload(api, route, {
        file: { path: img.jpeg, type: "image/jpeg" },
        ...(route === "/suggestionImage"
          ? {}
          : {
              as: editor,
              fields:
                route === "/profileImage" ? { ownerId: editor.user.id } : {},
            }),
      });

      expect(res.status).toBe(200);
      const body = res.text();
      expect(res.json<{ id?: number }>().id).toBeTypeOf("number");
      expect(INTERNAL.filter((k) => body.includes(k))).toEqual([]);
      expect(body).not.toContain(img.jpeg);
    }
  );
});

describe("the claim key of a suggestion image", () => {
  it("/suggestionImage answers a claimKey, and /image and /profileImage answer none", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const file = { path: img.jpeg, type: "image/jpeg" };

    const suggestion = await upload(api, "/suggestionImage", { file });
    const image = await upload(api, "/image", { file, as: editor });
    const profile = await upload(api, "/profileImage", {
      file,
      as: editor,
      fields: { ownerId: editor.user.id },
    });

    expect(suggestion.json<{ claimKey?: unknown }>().claimKey).toEqual(
      expect.any(String)
    );
    expect(image.json()).not.toHaveProperty("claimKey");
    expect(profile.json()).not.toHaveProperty("claimKey");
  });

  it("the key is not the nanoid and appears nowhere in the stored image row", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const img = await fixtureImages();

    const res = await upload(api, "/suggestionImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
    });

    const { id, claimKey } = res.json<{ id: number; claimKey: string }>();
    const stored = await testDb().image.findUniqueOrThrow({ where: { id } });
    expect(claimKey).not.toBe(stored.nanoid);
    expect(JSON.stringify(stored)).not.toContain(claimKey);
  });
});
