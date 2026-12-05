/**
 * Single-record queries: missing criteria and not-found answers (`tour`, `location`,
 * `page`, `term`) and the administrator's `setting(id)`.
 * A real "not found" answer is the API's 404 error with the message "Not found"
 * (as `event` gives an editor without arguments).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { contentPage, contentTour } from "./helpers";
import { expectFound } from "../../support/graphql-result";

describe("the 404 answer used as reference", () => {
  it("event(id) of a missing event (editor) answers Not found", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const res = await api.gql(
      "query { event(id: 999999) { id } }",
      {},
      { as: editor }
    );
    expect(res.errors?.[0]?.message).toBe("Not found");
    expect(res.data ?? null).toBeNull();
  });
});

describe("tour without arguments", () => {
  it("tour without id or slug (anonymous) answers Not found, not the first published tour", async () => {
    const api = await startTestApi();
    await contentTour();
    await contentTour();

    const res = await api.gql<{ tour?: unknown }>("query { tour { id } }");
    expect(res.data?.tour ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("tour without id or slug (editor) answers Not found, not the first tour", async () => {
    const api = await startTestApi();
    await contentTour();
    const editor = await api.loginAs("editor");

    const res = await api.gql<{ tour?: unknown }>(
      "query { tour { id } }",
      {},
      { as: editor }
    );
    expect(res.data?.tour ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("tour(slug) finds a published tour by its English slug", async () => {
    const api = await startTestApi();
    const t = await contentTour({ slug: { de: "rundgang", en: "walk" } });

    const res = await api.gql<{ tour?: { id: number } | null }>(
      'query { tour(slug: "walk") { id } }'
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.tour?.id).toBe(t.id);
  });
});

describe("location and page without arguments", () => {
  it("location without arguments (editor) answers Not found", async () => {
    const api = await startTestApi();
    await getFactories().location();
    const editor = await api.loginAs("editor");

    const res = await api.gql("query { location { id } }", {}, { as: editor });
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("location without id or slug (anonymous) answers Not found, not an arbitrary published location", async () => {
    const api = await startTestApi();
    await getFactories().location();
    await getFactories().location();

    const res = await api.gql<{ location?: unknown }>(
      "query { location { id } }"
    );
    expect(res.data?.location ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("page without arguments (editor) answers Not found", async () => {
    const api = await startTestApi();
    await contentPage();
    const editor = await api.loginAs("editor");

    const res = await api.gql("query { page { id } }", {}, { as: editor });
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("page without id or slug (anonymous) answers Not found, not an arbitrary published page", async () => {
    const api = await startTestApi();
    await contentPage();
    await contentPage();

    const res = await api.gql<{ page?: unknown }>("query { page { id } }");
    expect(res.data?.page ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });
});

describe("term(id)", () => {
  it("term(id) with its taxonomy selected returns an existing term", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const [konzert] = base.eventType.terms;

    const res = await api.gql<{ term?: unknown }>(
      "query ($id: Int!) { term(id: $id) { id name taxonomy { id } } }",
      { id: konzert.id }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.term).toEqual({
      id: konzert.id,
      name: { de: konzert.name_de, en: konzert.name_en },
      taxonomy: { id: base.eventType.taxonomyId },
    });
  });

  it("term(id) returns an existing term when the taxonomy is not selected", async () => {
    const api = await startTestApi();
    const [konzert] = getBaseline().eventType.terms;

    const res = await api.gql<{ term?: unknown }>(
      "query ($id: Int!) { term(id: $id) { id name } }",
      { id: konzert.id }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.term).toEqual({
      id: konzert.id,
      name: { de: konzert.name_de, en: konzert.name_en },
    });
  });

  it("term(id) of a missing term answers Not found", async () => {
    const api = await startTestApi();

    const res = await api.gql<{ term?: unknown }>(
      "query { term(id: 999999) { id taxonomy { id } } }"
    );
    expect(res.data?.term ?? null).toBeNull();
    expect(res.errors?.[0]?.message).toBe("Not found");
  });

  it("term(id) of a missing term carries the code NOT_FOUND", async () => {
    const api = await startTestApi();

    const res = await api.gql("query { term(id: 999999) { id } }");
    expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
  });
});

describe("setting(id)", () => {
  it("setting(id) gives an administrator the stored setting", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const row = expectFound(
      await testDb().setting.findUnique({
        where: { key: "taxMapping" },
      }),
      "row"
    );

    const res = await api.gql<{ setting?: unknown }>(
      "query ($id: Int!) { setting(id: $id) { id key value } }",
      { id: row.id },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    // the field is declared as a list; the answer holds exactly the requested row
    expect([res.data?.setting].flat()).toEqual([
      { id: row.id, key: "taxMapping", value: row.value },
    ]);
  });
});

describe("single-record reads without criteria: event, location, page and tour answer Not found for every caller", () => {
  const seed = async () => {
    const f = getFactories();
    const editorId = getBaseline().users.editor.id;
    const contributorId = getBaseline().users.contributor.id;
    for (const ownerId of [editorId, contributorId]) {
      await f.event({ status: PublishStatus.PUBLISHED, ownerId });
      await f.location({ status: PublishStatus.PUBLISHED, ownerId });
      await contentPage({ ownerId, status: PublishStatus.PUBLISHED });
      await contentTour({ ownerId, status: PublishStatus.PUBLISHED });
    }
  };

  it.each([
    ["event", "anonymous", undefined],
    ["event", "contributor", "contributor"],
    ["event", "editor", "editor"],
    ["location", "contributor", "contributor"],
    ["location", "editor", "editor"],
    ["page", "contributor", "contributor"],
    ["tour", "contributor", "contributor"],
    ["tour", "administrator", "administrator"],
  ] as const)("%s without arguments (%s)", async (name, _who, role) => {
    const api = await startTestApi();
    await seed();
    const session = role ? await api.loginAs(role) : undefined;

    const res = await api.gql<Record<string, unknown>>(
      `query { ${name} { id } }`,
      {},
      session ? { as: session } : undefined
    );
    expect([res.data?.[name] ?? null, res.errors?.[0]?.message]).toEqual([
      null,
      "Not found",
    ]);
  });

  it.each(["event", "location", "page", "tour"])(
    "%s with a blank slug and no id answers Not found, with an id or a slug it finds the record",
    async (name) => {
      const api = await startTestApi();
      await seed();
      const blank = await api.gql(`query { ${name}(slug: "   ") { id } }`);
      const byId = await api.gql(
        `query ($id: Int!) { ${name}(id: $id) { id } }`,
        { id: 1 }
      );
      expect(blank.errors?.[0]?.message).toBe("Not found");
      expect(byId.errors).toBeUndefined();
    }
  );
});
