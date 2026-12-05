/**
 * What the GraphQL endpoint accepts and answers at the HTTP level: POST only with a JSON body, no
 * Playground/GraphiQL/landing page, no batching, a body limit, GET only for queries, validation errors
 * answered with HTTP 400 whatever the Accept header says, introspection in development.
 *
 * Targets (file › function):
 * - packages/api/src/middlewares/requireJsonPost.ts › requireJsonPost
 * - packages/api/src/server.ts › createGraphQLServer, mountGraphQL
 */
import { describe, expect, it } from "vitest";
import { getBaseline, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";

const EVIL = "https://evil.example";
const QUERY = "{ events { totalCount } }";

interface TransportBody {
  data?: {
    events?: { totalCount?: number };
    __schema?: { queryType?: { name?: string } };
  };
  errors?: { message?: string; extensions?: { code?: string } }[];
}

const post = async (body: string, headers: Record<string, string>) => {
  const api = await startTestApi();
  const res = await fetch(`${api.url}/graphql`, {
    method: "POST",
    headers,
    body,
  });
  const text = await res.text();
  let json: TransportBody | undefined;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: res.status, text, json };
};

const json = (body: unknown, headers: Record<string, string> = {}) =>
  post(JSON.stringify(body), {
    "content-type": "application/json",
    ...headers,
  });

describe("POST accepts only application/json", () => {
  it("a cross-site form post (urlencoded) from a foreign origin is refused with 415 and runs nothing", async () => {
    const res = await post(`query=${encodeURIComponent(QUERY)}`, {
      "content-type": "application/x-www-form-urlencoded",
      origin: EVIL,
    });
    expect(res.status).toBe(415);
    expect(res.json?.data).toBeUndefined();
    expect(res.json?.errors?.[0]?.extensions?.code).toBe("BAD_REQUEST");
  });

  it.each([
    ["text/plain"],
    ["multipart/form-data; boundary=x"],
    ["application/graphql"],
  ])("%s is refused with 415", async (type) => {
    const res = await post(JSON.stringify({ query: QUERY }), {
      "content-type": type,
    });
    expect(res.status).toBe(415);
    expect(res.json?.data).toBeUndefined();
  });

  it("a POST without a content type is refused with 415", async () => {
    const res = await post(JSON.stringify({ query: QUERY }), {});
    expect(res.status).toBe(415);
  });

  it("a multipart post with an operations field runs nothing", async () => {
    const form =
      '--x\r\ncontent-disposition: form-data; name="operations"\r\n\r\n' +
      JSON.stringify({ query: QUERY }) +
      "\r\n--x--\r\n";
    const res = await post(form, {
      "content-type": "multipart/form-data; boundary=x",
    });
    expect(res.status).toBe(415);
    expect(res.json?.data).toBeUndefined();
  });

  it("application/json with a charset is accepted", async () => {
    const res = await post(JSON.stringify({ query: QUERY }), {
      "content-type": "application/json; charset=utf-8",
    });
    expect(res.status).toBe(200);
    expect(res.json?.data?.events?.totalCount).toBeTypeOf("number");
  });
});

describe("no browser UI, no batching, limits", () => {
  it("GET /graphql asking for HTML serves neither Playground, GraphiQL nor a landing page", async () => {
    const api = await startTestApi();
    const res = await fetch(`${api.url}/graphql`, {
      headers: { accept: "text/html" },
    });
    const text = await res.text();
    expect(res.status).not.toBe(200);
    expect(text).not.toContain("<html");
  });

  it("a batched array body is refused with 400", async () => {
    const res = await json([{ query: QUERY }, { query: QUERY }]);
    expect(res.status).toBe(400);
    expect(res.json?.data).toBeUndefined();
    expect(res.json?.errors?.[0]?.message).toBe("Batching is not supported.");
  });

  it("a body over 100 KiB is refused with 413", async () => {
    const res = await json({
      query: QUERY,
      variables: { filler: "a".repeat(150 * 1024) },
    });
    expect(res.status).toBe(413);
  });

  it("a mutation sent with GET is refused with 405 and writes nothing", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const before = await testDb().token.count({ where: { userId: editor.id } });
    const res = await fetch(
      `${api.url}/graphql?query=${encodeURIComponent(`mutation { authPasswordRequest(scope: "backend", email: "${editor.email}") { result } }`)}`
    );
    expect(res.status).toBe(405);
    expect(await testDb().token.count({ where: { userId: editor.id } })).toBe(
      before
    );
  });

  it("a query sent with GET is answered", async () => {
    const api = await startTestApi();
    const res = await fetch(
      `${api.url}/graphql?query=${encodeURIComponent(QUERY)}`
    );
    expect(res.status).toBe(200);
  });

  it("introspection answers outside production", async () => {
    const res = await json({ query: "{ __schema { queryType { name } } }" });
    expect(res.status).toBe(200);
    expect(res.json?.data?.__schema?.queryType?.name).toBe("Query");
  });
});

describe("a validation error is answered with HTTP 400 for every Accept header", () => {
  it.each([
    ["*/*"],
    ["application/graphql-response+json"],
    ["application/json"],
  ])("Accept: %s", async (accept) => {
    const res = await json({ query: "{ noSuchField }" }, { accept });
    expect(res.status).toBe(400);
    expect(res.json?.errors?.[0]?.extensions?.code).toBe(
      "GRAPHQL_VALIDATION_FAILED"
    );
    expect(res.json?.data).toBeUndefined();
  });
});
