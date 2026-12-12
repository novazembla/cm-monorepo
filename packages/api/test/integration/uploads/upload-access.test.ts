/**
 * REST upload routes `/image`, `/profileImage`, `/file`: login and ownership.
 *
 * Intended behaviour (owner decisions, plan round two §4.1):
 * - anonymous uploads to `/image`, `/profileImage` and `/file` are rejected with 401/403 and
 *   nothing is stored, neither on disk nor in the database;
 * - with a session, the owner comes from the token: a form `ownerId` is ignored or rejected,
 *   and `connectWith` cannot attach the upload to another user's records.
 *
 * The anonymous requests send a valid `ownerId` (the editor's), so the route gets past its own
 * form checks and only a missing login check lets them through. The ownership tests run with a
 * real session, so they keep failing for their own reason once login is required.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  DataImportStatus,
  FileStatus,
  ImageStatus,
} from "../../support/factories";
import { fixtureImages } from "../../support/images";
import { listStoredFiles, upload } from "../../support/uploads";
import { hashPassword } from "../../support/passwords";

const newFiles = (before: string[]) =>
  listStoredFiles().filter((f) => !before.includes(f));

describe("anonymous uploads are rejected and store nothing", () => {
  it("anonymous POST /image is rejected with 401/403; no file on disk, no Image row", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.id },
    });

    expect([401, 403]).toContain(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("anonymous POST /profileImage is rejected with 401/403; no file, no Image row, the editor's profile image is unchanged", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/profileImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.id },
    });

    expect([401, 403]).toContain(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
    expect(
      (await testDb().user.findUnique({ where: { id: editor.id } }))
        ?.profileImageId
    ).toBeNull();
  });

  it("anonymous POST /file is rejected with 401/403; no file on disk, no File row", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const before = listStoredFiles();

    const res = await upload(api, "/file", {
      file: {
        content: "%PDF-1.4 anonymous",
        filename: "anon.pdf",
        type: "application/pdf",
      },
      fields: { ownerId: editor.id },
    });

    expect([401, 403]).toContain(res.status);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().file.count()).toBe(0);
  });
});

describe("with a session the owner comes from the token and connectWith stays within own records", () => {
  it("POST /image by an editor with the administrator's ownerId does not create an image owned by the administrator", async () => {
    const api = await startTestApi();
    const { administrator } = getBaseline().users;
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: administrator.id },
      as: editor,
    });

    expect(
      await testDb().image.count({ where: { ownerId: administrator.id } })
    ).toBe(0);
  });

  it("POST /profileImage by an editor with a contributor's ownerId does not change the contributor's profile image", async () => {
    const api = await startTestApi();
    const { contributor } = getBaseline().users;
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    await upload(api, "/profileImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: contributor.id },
      as: editor,
    });

    expect(
      (await testDb().user.findUnique({ where: { id: contributor.id } }))
        ?.profileImageId
    ).toBeNull();
    expect(
      await testDb().image.count({ where: { ownerId: contributor.id } })
    ).toBe(0);
  });

  it("POST /image by a contributor cannot attach the image as hero image of an editor's event via connectWith", async () => {
    const api = await startTestApi();
    const { contributor, editor } = getBaseline().users;
    const ev = await getFactories().event({ ownerId: editor.id });
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: contributor.id,
        connectWith: { heroImageEvents: { connect: [{ id: ev.id }] } },
      },
      as: session,
    });

    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.heroImageId
    ).toBeNull();
  });

  it("POST /image by a contributor cannot set the image owner to the administrator via connectWith.owner", async () => {
    const api = await startTestApi();
    const { contributor, administrator } = getBaseline().users;
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: contributor.id,
        connectWith: { owner: { connect: { id: administrator.id } } },
      },
      as: session,
    });

    expect(
      await testDb().image.count({ where: { ownerId: administrator.id } })
    ).toBe(0);
  });

  it("POST /image by a contributor cannot create a new administrator account through connectWith.owner.create", async () => {
    const api = await startTestApi();
    const { contributor } = getBaseline().users;
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();
    const email = "upload-made-admin@test.local";

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: contributor.id,
        connectWith: {
          owner: {
            create: {
              email,
              firstName: "Up",
              lastName: "Load",
              role: "administrator",
              emailVerified: true,
              acceptedTerms: true,
              password: await hashPassword("pw-upload-admin"),
            },
          },
        },
      },
      as: session,
    });

    expect(await testDb().user.findUnique({ where: { email } })).toBeNull();
  });

  it("an anonymous POST /image with connectWith.owner.create of an administrator creates no user", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const img = await fixtureImages();
    const email = "anonymous-made-admin@test.local";
    const usersBefore = await testDb().user.count();

    await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.id,
        connectWith: {
          owner: {
            create: {
              email,
              firstName: "Anon",
              lastName: "Admin",
              role: "administrator",
              emailVerified: true,
              acceptedTerms: true,
              password: await hashPassword("pw-anonymous-admin"),
            },
          },
        },
      },
    });

    expect(
      await testDb().user.findFirst({ where: { email, role: "administrator" } })
    ).toBeNull();
    expect(await testDb().user.count()).toBe(usersBefore);
  });

  it("POST /file by a contributor cannot attach the file to an editor's import via connectWith", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const { contributor, editor } = getBaseline().users;
    const editorsFile = await f.file({
      path: "/tmp/editors-import.csv",
      ownerId: editor.id,
      status: FileStatus.UPLOADED,
    });
    const imp = await f.dataImport({
      status: DataImportStatus.ASSIGN,
      ownerId: editor.id,
      fileId: editorsFile.id,
      lang: "en",
    });
    const session = await api.loginAs("contributor");

    await upload(api, "/file", {
      file: {
        content: "%PDF-1.4 foreign attach",
        filename: "attach.pdf",
        type: "application/pdf",
      },
      fields: {
        ownerId: contributor.id,
        connectWith: { dataImports: { connect: { id: imp.id } } },
      },
      as: session,
    });

    expect(
      (await testDb().dataImport.findUnique({ where: { id: imp.id } }))?.fileId
    ).toBe(editorsFile.id);
  });
});

describe("own uploads with a session (correct today)", () => {
  it("POST /image by an editor with the own ownerId creates an UPLOADED image owned by the editor", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.user.id },
      as: editor,
    });

    expect(res.status).toBe(200);
    const rows = await testDb().image.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ownerId: editor.user.id,
      type: "image",
      status: 0,
    });
  });

  it("POST /profileImage by a contributor with the own ownerId sets the contributor's profile image", async () => {
    const api = await startTestApi();
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();

    const res = await upload(api, "/profileImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: session.user.id },
      as: session,
    });

    expect(res.status).toBe(200);
    const imageId = res.json<{ id: number }>().id;
    expect(
      (await testDb().user.findUnique({ where: { id: session.user.id } }))
        ?.profileImageId
    ).toBe(imageId);
  });
});

describe("connectWith cannot overwrite what the server sets", () => {
  it("POST /image by an editor with connectWith status, type and meta is refused and stores nothing", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.user.id,
        connectWith: {
          status: ImageStatus.DELETED,
          type: "suggestion",
          meta: { originalFilePath: "/etc/hosts" },
        },
      },
      as: editor,
    });

    expect(res.status).toBe(400);
    expect(await testDb().image.count()).toBe(0);
    expect(newFiles(before)).toEqual([]);
  });
});

describe("the admin app's part order (file first, then the fields)", () => {
  const order = "file-first" as const;

  it("anonymous POST /image and /file are refused with 401 and store nothing", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const img = await fixtureImages();
    const before = listStoredFiles();

    const image = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.id },
      order,
    });
    const file = await upload(api, "/file", {
      file: {
        content: "%PDF-1.4 x",
        filename: "a.pdf",
        type: "application/pdf",
      },
      fields: { ownerId: editor.id },
      order,
    });

    expect([image.status, file.status]).toEqual([401, 401]);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
    expect(await testDb().file.count()).toBe(0);
  });

  it("an editor's own upload with the own ownerId and a hero image connectWith creates the image and links it", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const ev = await getFactories().event({ ownerId: editor.user.id });
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.user.id,
        connectWith: { heroImageEvents: { connect: { id: ev.id } } },
      },
      as: editor,
      order,
    });

    expect(res.status).toBe(200);
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.heroImageId
    ).toBe(res.json<{ id: number }>().id);
    expect(
      (
        await testDb().image.findUnique({
          where: { id: res.json<{ id: number }>().id },
        })
      )?.ownerId
    ).toBe(editor.user.id);
  });

  it("a contributor's hero image link to an editor's event is refused with 403; the file is removed and no row stays", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const ev = await getFactories().event({ ownerId: editor.id });
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: session.user.id,
        connectWith: { heroImageEvents: { connect: [{ id: ev.id }] } },
      },
      as: session,
      order,
    });

    expect(res.status).toBe(403);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("the owner is the session's user whatever ownerId the form carries", async () => {
    const api = await startTestApi();
    const { administrator } = getBaseline().users;
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: administrator.id },
      as: editor,
      order,
    });

    expect(res.status).toBe(200);
    expect(
      (
        await testDb().image.findUnique({
          where: { id: res.json<{ id: number }>().id },
        })
      )?.ownerId
    ).toBe(editor.user.id);
  });

  it('the profile form\'s literal "undefined" connectWith is accepted on /profileImage', async () => {
    const api = await startTestApi();
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();

    const res = await upload(api, "/profileImage", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: session.user.id, connectWith: "undefined" },
      as: session,
      order,
    });

    expect(res.status).toBe(200);
    expect(
      (await testDb().user.findUnique({ where: { id: session.user.id } }))
        ?.profileImageId
    ).toBe(res.json<{ id: number }>().id);
  });
});

describe("an upload into the gallery of an event", () => {
  const order = "file-first" as const;

  it("an editor's upload with connectWith events joins the gallery of the event", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const ev = await getFactories().event({ images: 1 });
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.user.id,
        connectWith: { events: { connect: { id: ev.id } } },
      },
      as: editor,
      order,
    });

    expect(res.status).toBe(200);
    const gallery = await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
      include: { images: { orderBy: { id: "asc" } } },
    });
    expect(gallery.images.map((i) => i.id)).toEqual([
      ev.images[0].id,
      res.json<{ id: number }>().id,
    ]);
  });

  it("a contributor's upload into the gallery of an own event is accepted", async () => {
    const api = await startTestApi();
    const session = await api.loginAs("contributor");
    const ev = await getFactories().event({ ownerId: session.user.id });
    const img = await fixtureImages();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: session.user.id,
        connectWith: { events: { connect: { id: ev.id } } },
      },
      as: session,
      order,
    });

    expect(res.status).toBe(200);
    expect(
      await testDb().event.count({
        where: {
          id: ev.id,
          images: { some: { id: res.json<{ id: number }>().id } },
        },
      })
    ).toBe(1);
  });

  it("a contributor's upload into the gallery of an editor's event is refused with 403; the file is removed and no row stays", async () => {
    const api = await startTestApi();
    const { editor } = getBaseline().users;
    const ev = await getFactories().event({ ownerId: editor.id });
    const session = await api.loginAs("contributor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: session.user.id,
        connectWith: { events: { connect: [{ id: ev.id }] } },
      },
      as: session,
      order,
    });

    expect(res.status).toBe(403);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });

  it("an upload into the gallery of an event that does not exist is refused and stores nothing", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: { path: img.jpeg, type: "image/jpeg" },
      fields: {
        ownerId: editor.user.id,
        connectWith: { events: { connect: { id: 999999 } } },
      },
      as: editor,
      order,
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(newFiles(before)).toEqual([]);
    expect(await testDb().image.count()).toBe(0);
  });
});

describe("connectWith is checked as a whole before anything is kept", () => {
  const send = async (
    route: "/image" | "/profileImage" | "/file",
    connectWith: unknown,
    order: "file-first" | "fields-first" = "file-first"
  ) => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const img = await fixtureImages();
    const before = listStoredFiles();
    const res = await upload(api, route, {
      file:
        route === "/file"
          ? {
              content: "%PDF-1.4 x",
              filename: "a.pdf",
              type: "application/pdf",
            }
          : { path: img.jpeg, type: "image/jpeg" },
      fields: { ownerId: editor.user.id, connectWith },
      as: editor,
      order,
    });
    return {
      res,
      stored: newFiles(before),
      images: await testDb().image.count(),
      files: await testDb().file.count(),
    };
  };

  it("POST /image with connectWith.owner or profileImageUsers answers 400 and stores nothing", async () => {
    const { administrator } = getBaseline().users;
    for (const connectWith of [
      { owner: { connect: { id: administrator.id } } },
      { profileImageUsers: { connect: { id: administrator.id } } },
    ]) {
      const out = await send("/image", connectWith);
      expect(out.res.status).toBe(400);
      expect({ stored: out.stored, images: out.images }).toEqual({
        stored: [],
        images: 0,
      });
    }
  });

  it("POST /image with unparsable connectWith, an array or a bad shape answers 400 and stores nothing", async () => {
    for (const connectWith of [
      "{not json",
      [1],
      { heroImageEvents: { connect: { id: "x" } } },
      { heroImageEvents: { create: {} } },
    ]) {
      const out = await send(
        "/image",
        typeof connectWith === "string" ? connectWith : connectWith
      );
      expect(out.res.status).toBe(400);
      expect({ stored: out.stored, images: out.images }).toEqual({
        stored: [],
        images: 0,
      });
    }
  });

  it("POST /file with connectWith.dataImports answers 400 (an import is linked through /import only)", async () => {
    const imp = async () => {
      const { editor } = getBaseline().users;
      return getFactories().dataImport({
        status: DataImportStatus.CREATED,
        ownerId: editor.id,
        lang: "en",
      });
    };
    await startTestApi();
    const target = await imp();
    const out = await send("/file", {
      dataImports: { connect: { id: target.id } },
    });
    expect(out.res.status).toBe(400);
    expect({ stored: out.stored, files: out.files }).toEqual({
      stored: [],
      files: 0,
    });
  });

  it("POST /profileImage with any connectWith except nothing answers 400 and stores nothing", async () => {
    const out = await send("/profileImage", {
      heroImageEvents: { connect: { id: 1 } },
    });
    expect(out.res.status).toBe(400);
    expect({ stored: out.stored, images: out.images }).toEqual({
      stored: [],
      images: 0,
    });
  });

  it("POST /image with nothing-shaped connectWith values (empty, {}, null) is accepted", async () => {
    for (const connectWith of ["", "{}", "null"]) {
      const out = await send("/image", connectWith);
      expect(out.res.status).toBe(200);
    }
  });
});

describe("a large anonymous upload gets a clean answer", () => {
  it("a 1 MiB anonymous POST /image is answered 401 without a socket error", async () => {
    const api = await startTestApi();
    const before = listStoredFiles();

    const res = await upload(api, "/image", {
      file: {
        content: Buffer.alloc(1024 * 1024),
        filename: "big.jpg",
        type: "image/jpeg",
      },
      order: "file-first",
    });

    expect(res.status).toBe(401);
    expect(newFiles(before)).toEqual([]);
  });
});
