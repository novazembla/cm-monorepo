/**
 * Round-two WP0 smoke: upload helper, real HTTP base URL, clock helper.
 * Uploads are done with a logged-in editor only; anonymous uploads are tested by the uploads work package.
 */
import { describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { listStoredFiles, storedUploads, upload } from "../../support/uploads";
import { fixtureImages } from "../../support/images";
import { ago, days, minutes, useClock } from "../../support/time";

describe("R2 WP0 smoke: uploads", () => {
  it("POST /image with a real JPEG as editor stores the file in the sandbox and an Image row", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = await storedUploads();
    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });
    expect(res.status).toBe(200);
    const after = await storedUploads();
    expect(after.images.length).toBe(before.images.length + 1);
    const added = after.files.filter((f) => !before.files.includes(f));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatch(/^public\/img\/.+\.jpg$/);
  });

  it("POST /file as editor stores a File row; listStoredFiles sees it", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const res = await upload(api, "/file", {
      file: {
        content: "%PDF-1.4 smoke",
        filename: "smoke.pdf",
        type: "application/pdf",
      },
      fields: { ownerId: editor.user.id },
      as: editor,
    });
    expect(res.status).toBe(200);
    expect((await storedUploads()).fileRows).toHaveLength(1);
    expect(listStoredFiles().some((f) => f.endsWith(".pdf"))).toBe(true);
  });

  it("startTestApi exposes a real HTTP base URL (CORS / Origin requests)", async () => {
    const api = await startTestApi();
    const res = await fetch(`${api.url}/graphql`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://127.0.0.1:1",
        "Access-Control-Request-Method": "POST",
      },
    });
    expect(res.status).toBeLessThan(500);
    expect(api.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });
});

describe("R2 WP0 smoke: clock", () => {
  it("fakes JS Date in the API process: the access token's iat/exp follow the faked now", async () => {
    const api = await startTestApi();
    const clock = useClock(new Date("2031-06-01T10:00:00Z"));
    const session = await api.loginAs("editor");
    const payload = JSON.parse(
      Buffer.from(session.accessToken.split(".")[1], "base64url").toString(
        "utf8"
      )
    );
    // JWT_ACCESS_EXPIRATION_MINUTES = 10 from the faked now (jsonwebtoken reads Date.now())
    expect(payload.iat * 1000).toBeGreaterThanOrEqual(
      clock.now().getTime() - minutes(1)
    );
    expect(payload.iat * 1000).toBeLessThanOrEqual(
      clock.now().getTime() + minutes(1)
    );
    expect(
      Math.abs(payload.exp * 1000 - (clock.now().getTime() + minutes(10)))
    ).toBeLessThan(minutes(1));
    clock.advance(days(1));
    expect(clock.now().toISOString()).toBe("2031-06-02T10:00:00.000Z");
  });

  it("@updatedAt follows the faked clock (set by the Prisma client), an explicit updatedAt is stored as given", async () => {
    useClock(new Date("2031-06-01T10:00:00Z"));
    const auto = await getFactories().event();
    const explicit = await getFactories().event({
      updatedAt: ago(days(8)),
    } as any);
    const rows = await testDb().event.findMany({
      where: { id: { in: [auto.id, explicit.id] } },
      orderBy: { id: "asc" },
    });
    expect(rows[0].updatedAt.toISOString()).toBe("2031-06-01T10:00:00.000Z"); // the faked now
    expect(rows[1].updatedAt.toISOString()).toBe("2031-05-24T10:00:00.000Z");
  });
});
