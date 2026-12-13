/**
 * Characterisation of the image API (`images`, `imageRead`, `imageStatus`, `imageUpdate`, `imageDelete`) and of
 * the `File` type (read through `dataImportRead` and `dataExportRead`) through GraphQL: the whole answer with
 * every output field selected, who is refused and with what, and that a refused caller changes nothing (join
 * tables included). Written against the Nexus schema and kept unchanged across the move to Pothos: the answers
 * must not change.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { expectData } from "../../support/graphql-result";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  FileStatus,
  ImageStatus,
  PublishStatus,
} from "../../support/factories";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const IMAGE_FIELDS =
  "id ownerId nanoid status cropPosition meta orderNumber alt credits createdAt updatedAt";
const IMAGES = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON, $taxonomyId: Int) {
  images(taxonomyId: $taxonomyId, pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { __typename totalCount images { __typename ${IMAGE_FIELDS} } }
}`;
const IMAGE_READ = `query ($id: Int!) { imageRead(id: $id) { __typename ${IMAGE_FIELDS} } }`;
const IMAGE_STATUS = `query ($id: Int!) { imageStatus(id: $id) { __typename id status meta } }`;
const IMAGE_UPDATE = `mutation ($id: Int!, $data: ImageUpdateInput!) { imageUpdate(id: $id, data: $data) { __typename ${IMAGE_FIELDS} } }`;
const IMAGE_DELETE = "mutation ($id: Int!) { imageDelete(id: $id) { result } }";

/** Every row of the module's tables and of all implicit join tables (names start with an underscore). */
const snapshot = async () => {
  const db = testDb();
  const joins = await db.$queryRaw<{ table_name: string }[]>`
    select table_name from information_schema.tables where table_schema = current_schema() and table_name like '\\_%' escape '\\' order by table_name`;
  const out: Record<string, unknown> = {
    images: await db.image.findMany({ orderBy: { id: "asc" } }),
    files: await db.file.findMany({ orderBy: { id: "asc" } }),
  };
  for (const { table_name } of joins)
    out[table_name] = await db.$queryRawUnsafe(
      `select to_jsonb(t) as r from "${table_name}" t order by 1`
    );
  return out;
};

const iso = (d: Date) => d.toISOString();

/** A stored image with real files and every field set. */
async function storedImage(ownerId?: number) {
  const made = await getFactories().image({
    ownerId,
    withFiles: true,
    alt: { de: "Alt de", en: "Alt en" },
    credits: { de: "Foto de", en: "Photo en" },
    cropPosition: 2,
    orderNumber: 5,
  });
  return testDb().image.findUniqueOrThrow({ where: { id: made.id } });
}

/** A stored image that a published location uses as its hero image, so a visitor is served it. */
async function publishedImage() {
  const row = await storedImage();
  const location = await getFactories().location({
    status: PublishStatus.PUBLISHED,
  });
  await testDb().location.update({
    where: { id: location.id },
    data: { heroImage: { connect: { id: row.id } } },
  });
  return row;
}

/** The public part of the stored meta. */
const publicMeta = (meta: {
  availableSizes: unknown;
  imageType: unknown;
  mimeType: unknown;
  size: unknown;
}) => ({
  availableSizes: meta.availableSizes,
  imageType: meta.imageType,
  mimeType: meta.mimeType,
  size: meta.size,
});

/** The answer of every `Image` field for a stored row. */
const imageAnswer = (row: Awaited<ReturnType<typeof storedImage>>) => ({
  __typename: "Image",
  id: row.id,
  ownerId: row.ownerId,
  nanoid: row.nanoid,
  status: row.status,
  cropPosition: row.cropPosition,
  meta: publicMeta(row.meta as Parameters<typeof publicMeta>[0]),
  orderNumber: row.orderNumber,
  alt: { de: row.alt_de, en: row.alt_en },
  credits: { de: row.credits_de, en: row.credits_en },
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});

describe("images", () => {
  it("answers the page with every Image field and the total, to an anonymous caller", async () => {
    const api = await startApi();
    const row = await publishedImage();

    const res = await api.gql(IMAGES, { where: { id: row.id } });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      images: {
        __typename: "ImageQueryResult",
        totalCount: 1,
        images: [imageAnswer(row)],
      },
    });
  });

  it("answers only what is selected: the total alone, the images alone", async () => {
    const api = await startApi();
    const row = await publishedImage();

    const total = await api.gql(
      "query ($where: JSON) { images(where: $where) { totalCount } }",
      { where: { id: row.id } }
    );
    const list = await api.gql(
      "query ($where: JSON) { images(where: $where) { images { id } } }",
      { where: { id: row.id } }
    );

    expect(total.data).toEqual({ images: { totalCount: 1 } });
    expect(list.data).toEqual({ images: { images: [{ id: row.id }] } });
  });

  it("uses the configured page size, pages, answers an empty page for no match and accepts taxonomyId", async () => {
    const api = await startApi();
    const a = await publishedImage();
    const b = await publishedImage();
    const c = await publishedImage();
    const all = [a, b, c].map((r) => r.id);

    const page = await api.gql(
      'query { images(orderBy: { id: "asc" }) { totalCount images { id } } }'
    );
    const second = await api.gql(
      'query { images(pageIndex: 1, orderBy: { id: "asc" }) { images { id } } }'
    );
    const none = await api.gql(IMAGES, { where: { id: 999999 } });
    const withTaxonomy = await api.gql(
      'query { images(taxonomyId: 1, orderBy: { id: "asc" }) { totalCount } }'
    );

    expect(page.data).toEqual({
      images: { totalCount: 3, images: all.slice(0, 2).map((id) => ({ id })) },
    });
    expect(second.data).toEqual({
      images: { images: all.slice(2).map((id) => ({ id })) },
    });
    expect(none.data).toEqual({
      images: { __typename: "ImageQueryResult", totalCount: 0, images: [] },
    });
    expect(withTaxonomy.errors).toBeUndefined();
    expect(withTaxonomy.data).toEqual({ images: { totalCount: 3 } });
  });

  it("is open to a caller with only a refresh cookie", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const row = await publishedImage();

    const res = await api.gql(
      IMAGES,
      { where: { id: row.id } },
      { cookie: editor.refreshCookie }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      images: {
        __typename: "ImageQueryResult",
        totalCount: 1,
        images: [imageAnswer(row)],
      },
    });
  });
});

describe("imageRead and imageStatus", () => {
  it("imageRead answers an editor every Image field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const row = await storedImage();

    const res = await api.gql(IMAGE_READ, { id: row.id }, { as: editor });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ imageRead: imageAnswer(row) });
  });

  it("imageRead is forbidden to anonymous callers and to the role user, and asks a refresh-only caller to refresh", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const user = await api.loginAs("user");
    const row = await storedImage();

    const anonymous = await api.gql(IMAGE_READ, { id: row.id });
    const asUser = await api.gql(IMAGE_READ, { id: row.id }, { as: user });
    const refreshOnly = await api.gql(
      IMAGE_READ,
      { id: row.id },
      { cookie: editor.refreshCookie }
    );

    expect(anonymous.errors).toEqual(FORBIDDEN);
    expect(anonymous.data).toBeNull();
    expect(asUser.errors).toEqual(FORBIDDEN);
    expect(asUser.data).toBeNull();
    expect(refreshOnly.errors).toEqual(REFRESH);
    expect(refreshOnly.data).toBeNull();
  });

  it("imageRead of an unknown id answers an error and no data", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql(IMAGE_READ, { id: 999999 }, { as: editor });

    expect(
      res.errors?.map((e) => ({ message: e.message, code: e.extensions?.code }))
    ).toEqual([{ message: "Not found", code: "NOT_FOUND" }]);
    expect(res.data).toBeNull();
  });

  it("imageStatus answers id, status and the public meta to anyone", async () => {
    const api = await startApi();
    const row = await publishedImage();

    const res = await api.gql(IMAGE_STATUS, { id: row.id });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      imageStatus: {
        __typename: "ImageStatus",
        id: row.id,
        status: row.status,
        meta: imageAnswer(row).meta,
      },
    });
  });

  it("imageStatus of an unknown id answers an error and no data", async () => {
    const api = await startApi();

    const res = await api.gql(IMAGE_STATUS, { id: 999999 });

    expect(
      res.errors?.map((e) => ({ message: e.message, code: e.extensions?.code }))
    ).toEqual([{ message: "Not found", code: "NOT_FOUND" }]);
    expect(res.data).toBeNull();
  });
});

describe("imageUpdate and imageDelete", () => {
  it("imageUpdate answers the changed image with every field", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const row = await storedImage(getBaseline().users.contributor.id);

    const res = await api.gql(
      IMAGE_UPDATE,
      { id: row.id, data: { ownerId: editor.user.id, meta: row.meta } },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const after = await testDb().image.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(res.data).toEqual({ imageUpdate: imageAnswer(after) });
    expect(
      expectData<{ imageUpdate: { ownerId: number } }>(res).imageUpdate.ownerId
    ).toBe(editor.user.id);
  });

  it("imageDelete answers result true and marks the image DELETED", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const row = await storedImage(editor.user.id);

    const res = await api.gql(IMAGE_DELETE, { id: row.id }, { as: editor });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ imageDelete: { result: true } });
    expect(
      (await testDb().image.findUniqueOrThrow({ where: { id: row.id } })).status
    ).toBe(ImageStatus.DELETED);
  });

  it("anonymous, refresh-only and role user callers are refused on both writes and nothing is written", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const user = await api.loginAs("user");
    const row = await storedImage();
    const before = await snapshot();
    const update = {
      id: row.id,
      data: { ownerId: user.user.id, meta: row.meta },
    };

    for (const [who, opts, errors] of [
      ["anonymous", {}, FORBIDDEN],
      ["refresh-only", { cookie: editor.refreshCookie }, REFRESH],
      ["user", { as: user }, FORBIDDEN],
    ] as const) {
      const u = await api.gql(IMAGE_UPDATE, update, opts);
      const d = await api.gql(IMAGE_DELETE, { id: row.id }, opts);
      expect(u.errors, `${who} update`).toEqual(errors);
      expect(u.data, `${who} update`).toBeNull();
      expect(d.errors, `${who} delete`).toEqual(errors);
      expect(d.data, `${who} delete`).toBeNull();
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("File", () => {
  const FILE_FIELDS =
    "__typename id ownerId nanoid status meta orderNumber title credits createdAt updatedAt";

  it("dataImportRead and dataExportRead answer every File field with the pruned meta", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const file = await f.file({
      path: "/srv/culturemap/public/csv/char.csv",
      ownerId: editor.user.id,
      status: FileStatus.OK,
      mimeType: "text/csv",
    });
    const imp = await f.dataImport({
      status: 0,
      ownerId: editor.user.id,
      fileId: file.id,
    });
    const exp = await f.dataExport({ status: 3, ownerId: editor.user.id });
    await testDb().dataExport.update({
      where: { id: exp.id },
      data: { file: { connect: { id: file.id } } },
    });
    const row = await testDb().file.findUniqueOrThrow({
      where: { id: file.id },
    });
    const expected = {
      __typename: "File",
      id: row.id,
      ownerId: editor.user.id,
      nanoid: row.nanoid,
      status: FileStatus.OK,
      // only the public keys of the stored meta: no file path, no upload folder
      meta: {
        originalFileUrl: "http://localhost/char.csv",
        originalFileName: "char.csv",
        mimeType: "text/csv",
        size: 0,
      },
      orderNumber: null, // the file has no order number column
      title: { de: row.title_de, en: row.title_en },
      credits: { de: row.credits_de, en: row.credits_en },
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    };

    const viaImport = await api.gql(
      `query ($id: Int!) { dataImportRead(id: $id, type: "event") { file { ${FILE_FIELDS} } } }`,
      { id: imp.id },
      { as: editor }
    );
    const viaExport = await api.gql(
      `query ($id: Int!) { dataExportRead(id: $id, type: "event") { file { ${FILE_FIELDS} } } }`,
      { id: exp.id },
      { as: editor }
    );

    expect(viaImport.errors).toBeUndefined();
    expect(viaImport.data).toEqual({ dataImportRead: { file: expected } });
    expect(viaExport.errors).toBeUndefined();
    expect(viaExport.data).toEqual({ dataExportRead: { file: expected } });
  });

  it("an import without a file answers file null", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      status: 0,
      ownerId: editor.user.id,
    });

    const res = await api.gql(
      `query ($id: Int!) { dataImportRead(id: $id, type: "event") { id file { id } } }`,
      { id: imp.id },
      { as: editor }
    );

    expect(res.data).toEqual({ dataImportRead: { id: imp.id, file: null } });
  });
});
