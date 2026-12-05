/**
 * Targets:
 * - packages/api/src/schema/user.ts › Mutation (`userDelete`, `userProfileImageDelete`)
 * - packages/api/src/services/serviceUser.ts › userDelete
 * - packages/api/src/dao/user.ts › daoUserProfileImageDelete, daoUserQueryFirst
 * - packages/api/src/dao/location.ts › daoLocationChangeOwner
 * - packages/api/src/dao/event.ts › daoEventChangeOwner
 * - packages/api/src/dao/tour.ts › daoTourChangeOwner
 * - packages/api/src/dao/tourStop.ts › daoTourStopChangeOwner
 * - packages/api/src/dao/page.ts › daoPageChangeOwner
 * - packages/api/src/dao/image.ts › daoImageChangeOwner
 * - packages/api/src/dao/dataImport.ts › daoDataImportChangeOwner
 * - packages/api/src/dao/dataExport.ts › daoDataExportChangeOwner
 * - packages/api/src/dao/file.ts › daoFileChangeOwner
 * - packages/api/src/schema/helpers/isNotCurrentApiUser.ts › isNotCurrentApiUser
 *
 * Deleting a user: which user the content goes to (all nine owner tables), what happens to the
 * deleted user's tokens and profile image, and the refusals. Profile image delete: who may call it.
 * The handover of locations, events, tours and pages to the deleting administrator and the
 * failure inside it are already pinned in `content/users.test.ts` and `users-delete/`; the cases
 * here add the flagged takeover user and the five tables those tests do not look at.
 */
import type { OneData } from "./types";
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  DataExportStatus,
  DataImportStatus,
  ImageStatus,
} from "../../support/factories";
import { makeToken } from "../../support/tokens";
import { refreshWithCookie } from "../auth/documents";
import {
  USER_DELETE,
  USER_PROFILE_IMAGE_DELETE,
  isDenied,
  isRefused,
  refreshCookieFor,
} from "./documents";
import { expectFound } from "../../support/graphql-result";

const SCOPE = "backend";

/** One row in each of the nine owner tables, all owned by `ownerId`. */
async function nineRows(ownerId: number) {
  const f = getFactories();
  const location = await f.location({ ownerId });
  const event = await f.event({ ownerId });
  const tour = await f.tour({ ownerId });
  const tourStop = await f.tourStop({
    tourId: tour.id,
    locationId: location.id,
    ownerId,
  });
  const page = await f.page({ ownerId });
  const image = await f.image({ ownerId });
  const file = await f.file({ path: "/tmp/handover.csv", ownerId });
  const dataImport = await f.dataImport({
    status: DataImportStatus.PROCESSED,
    ownerId,
    fileId: file.id,
  });
  const dataExport = await f.dataExport({
    status: DataExportStatus.PROCESSED,
    ownerId,
  });
  return {
    location,
    event,
    tour,
    tourStop,
    page,
    image,
    file,
    dataImport,
    dataExport,
  };
}

/** The owner id of every one of the nine rows. */
async function ownersOf(rows: Awaited<ReturnType<typeof nineRows>>) {
  const db = testDb();
  const pick = async (p: Promise<{ ownerId: number | null } | null>) =>
    (await p)?.ownerId;
  return {
    location: await pick(
      db.location.findUnique({ where: { id: rows.location.id } })
    ),
    event: await pick(db.event.findUnique({ where: { id: rows.event.id } })),
    tour: await pick(db.tour.findUnique({ where: { id: rows.tour.id } })),
    tourStop: await pick(
      db.tourStop.findUnique({ where: { id: rows.tourStop.id } })
    ),
    page: await pick(db.page.findUnique({ where: { id: rows.page.id } })),
    image: await pick(db.image.findUnique({ where: { id: rows.image.id } })),
    file: await pick(db.file.findUnique({ where: { id: rows.file.id } })),
    dataImport: await pick(
      db.dataImport.findUnique({ where: { id: rows.dataImport.id } })
    ),
    dataExport: await pick(
      db.dataExport.findUnique({ where: { id: rows.dataExport.id } })
    ),
  };
}

const allOwnedBy = (id: number) => ({
  location: id,
  event: id,
  tour: id,
  tourStop: id,
  page: id,
  image: id,
  file: id,
  dataImport: id,
  dataExport: id,
});

describe("userDelete: where the content goes", () => {
  it("the content of all nine owner tables goes to the user flagged to take over, not to the deleting administrator (U-B28)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const f = getFactories();
    const takeover = await f.user({
      role: "editor",
      ownsContentOnDelete: true,
    });
    const victim = await f.user({ role: "contributor" });
    const rows = await nineRows(victim.id);
    expect(await ownersOf(rows)).toEqual(allOwnedBy(victim.id));

    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: victim.id },
      { as: admin }
    );
    const resData = expectData<OneData<"userDelete">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userDelete).toEqual({ result: true });
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).toBeNull();
    expect(await ownersOf(rows)).toEqual(allOwnedBy(takeover.id));
  });

  it("without a flagged user the tour stops, images, files, imports and exports go to the deleting administrator (U-B28)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const victim = await getFactories().user({ role: "contributor" });
    const rows = await nineRows(victim.id);

    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: victim.id },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    const owners = await ownersOf(rows);
    expect({
      tourStop: owners.tourStop,
      image: owners.image,
      file: owners.file,
      dataImport: owners.dataImport,
      dataExport: owners.dataExport,
    }).toEqual({
      tourStop: getBaseline().users.administrator.id,
      image: getBaseline().users.administrator.id,
      file: getBaseline().users.administrator.id,
      dataImport: getBaseline().users.administrator.id,
      dataExport: getBaseline().users.administrator.id,
    });
  });
});

describe("userDelete: the deleted user and the refusals", () => {
  it("the user's tokens are gone, their refresh cookie no longer refreshes, and their profile image moves to the new owner (U-B29)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const f = getFactories();
    const victim = await f.user({ role: "contributor" });
    const image = await f.image({ ownerId: victim.id, type: "profile" });
    await testDb().user.update({
      where: { id: victim.id },
      data: { profileImageId: image.id },
    });
    const cookie = await refreshCookieFor(victim.id);
    await f.token({ userId: victim.id, type: "access" });
    expect(
      await testDb().token.count({ where: { userId: victim.id } })
    ).toBeGreaterThan(0);

    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: victim.id },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    expect(await testDb().token.count({ where: { userId: victim.id } })).toBe(
      0
    );
    expect(await refreshWithCookie(api, cookie)).toBeUndefined();
    expect(
      await testDb().image.findUnique({ where: { id: image.id } })
    ).toMatchObject({ ownerId: getBaseline().users.administrator.id });
  });

  it("an administrator cannot delete themselves (U-B29)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const me = getBaseline().users.administrator;
    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: me.id },
      { as: admin }
    );
    expect(isDenied(res, "userDelete")).toBe(true);
    expect(
      await testDb().user.findUnique({ where: { id: me.id } })
    ).not.toBeNull();
  });

  it("editor, contributor, user and anonymous callers are refused and the user stays (U-B27)", async () => {
    const api = await startTestApi();
    const victim = await getFactories().user({ role: "user" });
    for (const role of ["editor", "contributor", "user"] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        USER_DELETE,
        { scope: SCOPE, id: victim.id },
        { as: s }
      );
      expect(isDenied(res, "userDelete")).toBe(true);
    }
    const anon = await api.gql(USER_DELETE, { scope: SCOPE, id: victim.id });
    expect(isRefused(anon, "userDelete")).toBe(true);
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).not.toBeNull();
  });

  it("an unknown id is answered with an error and deletes nothing (U-B27)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const before = await testDb().user.count();
    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: 99999 },
      { as: admin }
    );
    expect(res.errors).toHaveLength(1);
    expect(res.data ?? null).toBeNull();
    expect(await testDb().user.count()).toBe(before);
  });

  it("an unknown id is answered with code NOT_FOUND, not Bad request without a code (U-B27)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: 99999 },
      { as: admin }
    );
    expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
  });
});

describe("userProfileImageDelete", () => {
  const giveProfileImage = async (userId: number) => {
    const { id } = await getFactories().image({
      ownerId: userId,
      type: "profile",
    });
    await testDb().user.update({
      where: { id: userId },
      data: { profileImageId: id },
    });
    return id;
  };

  it("an anonymous caller is refused and the image stays (U-B30)", async () => {
    const api = await startTestApi();
    const imageId = await giveProfileImage(getBaseline().users.editor.id);
    const res = await api.gql(USER_PROFILE_IMAGE_DELETE, {
      scope: SCOPE,
      id: imageId,
    });
    expect(isRefused(res, "userProfileImageDelete")).toBe(true);
    expect(
      await testDb().image.findUnique({ where: { id: imageId } })
    ).toMatchObject({ status: ImageStatus.READY });
    expect(
      await testDb().user.findUnique({
        where: { id: getBaseline().users.editor.id },
      })
    ).toMatchObject({ profileImageId: imageId });
  });

  it("an image that is nobody's profile image (an event hero image) is refused and unchanged (U-B30)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const event = await getFactories().event({
      heroImage: true,
      ownerId: editor.user.id,
    });
    const hero = expectFound(
      (await testDb().event.findUnique({ where: { id: event.id } }))
        ?.heroImageId,
      "event hero image"
    );
    expect(hero).toBeTruthy();
    const res = await api.gql(
      USER_PROFILE_IMAGE_DELETE,
      { scope: SCOPE, id: hero },
      { as: editor }
    );
    expect(res.data ?? null).toBeNull();
    expect(res.errors).toHaveLength(1);
    expect(
      await testDb().image.findUnique({ where: { id: hero } })
    ).toMatchObject({ status: ImageStatus.READY });
    expect(
      await testDb().event.findUnique({ where: { id: event.id } })
    ).toMatchObject({ heroImageId: hero });
  });

  it("a logged-in editor is refused with Access Denied / FORBIDDEN, not the not-logged-in code UNAUTHENTICATED (U-B30)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const event = await getFactories().event({
      heroImage: true,
      ownerId: editor.user.id,
    });
    const hero = expectFound(
      (await testDb().event.findUnique({ where: { id: event.id } }))
        ?.heroImageId,
      "event hero image"
    );
    const res = await api.gql(
      USER_PROFILE_IMAGE_DELETE,
      { scope: SCOPE, id: hero },
      { as: editor }
    );
    expect(res.errors).toEqual([
      expect.objectContaining({
        message: "Access Denied",
        extensions: expect.objectContaining({ code: "FORBIDDEN" }),
      }),
    ]);
  });

  it("an administrator cannot delete another user's profile image (U-B30)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const contributor = getBaseline().users.contributor;
    const imageId = await giveProfileImage(contributor.id);
    const res = await api.gql(
      USER_PROFILE_IMAGE_DELETE,
      { scope: SCOPE, id: imageId },
      { as: admin }
    );
    expect(isDenied(res, "userProfileImageDelete")).toBe(true);
    expect(
      await testDb().image.findUnique({ where: { id: imageId } })
    ).toMatchObject({ status: ImageStatus.READY });
    expect(
      await testDb().user.findUnique({ where: { id: contributor.id } })
    ).toMatchObject({ profileImageId: imageId });
  });

  it("an expired access token with a refresh cookie gets the refresh error and the image stays (U-B30)", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const imageId = await giveProfileImage(editor.id);
    const expired = await makeToken({
      userId: editor.id,
      type: "access",
      expired: true,
    });
    const refresh = await makeToken({
      userId: editor.id,
      type: "refresh",
      row: true,
    });
    const res = await api.gql(
      USER_PROFILE_IMAGE_DELETE,
      { scope: SCOPE, id: imageId },
      { token: expired, cookie: `refreshToken=${refresh}` }
    );
    expect(res.errors?.[0]).toMatchObject({
      message: "Authentication failed (maybe refresh)",
      extensions: { code: "UNAUTHENTICATED" },
    });
    expect(
      await testDb().image.findUnique({ where: { id: imageId } })
    ).toMatchObject({ status: ImageStatus.READY });
    expect(
      await testDb().user.findUnique({ where: { id: editor.id } })
    ).toMatchObject({ profileImageId: imageId });
  });
});
