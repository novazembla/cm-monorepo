/**
 * CORS over real HTTP: a foreign Origin must never be reflected together with
 * `Access-Control-Allow-Credentials: true`; a configured origin (the admin app's base URL) is.
 *
 * Requests go through node:http rather than fetch, so the Origin header is sent exactly as
 * written; the configured-origin test is the positive control that the header reaches the API.
 */
import { request } from "node:http";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { TEST_ENV } from "../../support/env";

const EVIL = "https://evil.example";
const CONFIGURED = TEST_ENV.BASE_URL_BACKEND;
const CONFIGURED_ORIGINS = TEST_ENV.CORS_ALLOWED_ORIGINS.split(",");

const httpRequest = (
  url: string,
  method: string,
  headers: Record<string, string>,
  body?: string
) =>
  new Promise<{
    status: number;
    headers: Record<string, string | string[] | undefined>;
  }>((ok, fail) => {
    const req = request(url, { method, headers }, (res) => {
      res.resume();
      res.on("end", () =>
        ok({ status: res.statusCode ?? 0, headers: res.headers })
      );
    });
    req.on("error", fail);
    if (body) req.write(body);
    req.end();
  });

const graphqlPost = async (origin: string) => {
  const api = await startTestApi();
  const body = JSON.stringify({ query: "query { events { totalCount } }" });
  return httpRequest(
    `${api.url}/graphql`,
    "POST",
    {
      origin,
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
    },
    body
  );
};

const graphqlPreflight = async (origin: string) => {
  const api = await startTestApi();
  return httpRequest(`${api.url}/graphql`, "OPTIONS", {
    origin,
    "access-control-request-method": "POST",
    "access-control-request-headers": "content-type,authorization",
  });
};

const reflectsWithCredentials = (
  h: Record<string, string | string[] | undefined>,
  origin: string
) =>
  h["access-control-allow-origin"] === origin &&
  h["access-control-allow-credentials"] === "true";

describe("CORS", () => {
  it("a request from the configured admin origin gets that origin back with credentials", async () => {
    const res = await graphqlPost(CONFIGURED);
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(CONFIGURED);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("a POST from the configured admin origin lets the browser read the Retry-After header", async () => {
    const res = await graphqlPost(CONFIGURED);
    const exposed = String(res.headers["access-control-expose-headers"] ?? "")
      .split(",")
      .map((name) => name.trim().toLowerCase());
    expect(exposed).toContain("retry-after");
  });

  it("a POST from a foreign origin still gets no Access-Control-Allow-Origin header, so the browser reads nothing of the answer", async () => {
    const res = await graphqlPost(EVIL);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("a POST from a foreign origin does not get that origin back together with Allow-Credentials", async () => {
    const res = await graphqlPost(EVIL);
    expect({
      allowOrigin: res.headers["access-control-allow-origin"],
      reflectedWithCredentials: reflectsWithCredentials(res.headers, EVIL),
    }).toMatchObject({
      reflectedWithCredentials: false,
    });
  });

  it("a preflight from a foreign origin does not get that origin back together with Allow-Credentials", async () => {
    const res = await graphqlPreflight(EVIL);
    expect({
      allowOrigin: res.headers["access-control-allow-origin"],
      reflectedWithCredentials: reflectsWithCredentials(res.headers, EVIL),
    }).toMatchObject({
      reflectedWithCredentials: false,
    });
  });

  it("a POST and a preflight to /graphql from a foreign origin get no Access-Control-Allow-Origin header at all", async () => {
    const post = await graphqlPost(EVIL);
    expect(post.headers["access-control-allow-origin"]).toBeUndefined();
    const preflight = await graphqlPreflight(EVIL);
    expect(preflight.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("a POST to /graphql from each configured origin gets that origin back with credentials", async () => {
    for (const origin of CONFIGURED_ORIGINS) {
      const res = await graphqlPost(origin);
      expect(res.status).toBe(200);
      expect(reflectsWithCredentials(res.headers, origin)).toBe(true);
    }
  });

  it("a preflight to /graphql from each configured origin gets that origin back with credentials", async () => {
    for (const origin of CONFIGURED_ORIGINS) {
      const res = await graphqlPreflight(origin);
      expect(res.status).toBeLessThan(300);
      expect(reflectsWithCredentials(res.headers, origin)).toBe(true);
    }
  });

  it("POST /suggestionImage reflects a configured origin with credentials and not a foreign one", async () => {
    const api = await startTestApi();
    const post = (origin: string) => {
      const body = "--x--\r\n";
      return httpRequest(
        `${api.url}/suggestionImage`,
        "POST",
        {
          origin,
          "content-type": "multipart/form-data; boundary=x",
          "content-length": String(Buffer.byteLength(body)),
        },
        body
      );
    };
    const ok = await post(CONFIGURED);
    expect(reflectsWithCredentials(ok.headers, CONFIGURED)).toBe(true);
    const foreign = await post(EVIL);
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
    expect(reflectsWithCredentials(foreign.headers, EVIL)).toBe(false);
  });

  it("GET /geojson reflects a configured origin with credentials and not a foreign one", async () => {
    const api = await startTestApi();
    const ok = await httpRequest(`${api.url}/geojson`, "GET", {
      origin: CONFIGURED,
    });
    expect(reflectsWithCredentials(ok.headers, CONFIGURED)).toBe(true);
    const foreign = await httpRequest(`${api.url}/geojson`, "GET", {
      origin: EVIL,
    });
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
    expect(reflectsWithCredentials(foreign.headers, EVIL)).toBe(false);
  });
});
