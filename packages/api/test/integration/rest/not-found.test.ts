/**
 * Unknown REST routes: every method is answered with the API's JSON 404
 * (`{ code: 404, message: "Not found" }`, built by the terminating error handlers in `app.ts`),
 * not with Express's default HTML error page and not with a 500.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";

const UNKNOWN = "/does-not-exist";

const request = async (method: string) => {
  const api = await startTestApi();
  const res = await fetch(`${api.url}${UNKNOWN}`, { method });
  const text = await res.text();
  let body: unknown = text.slice(0, 200);
  try {
    body = JSON.parse(text);
  } catch {
    // not JSON: keep the start of the text, so a failing assertion shows what came back
  }
  return {
    status: res.status,
    contentType: res.headers.get("content-type") ?? "",
    body,
  };
};

const JSON_404 = {
  status: 404,
  contentType: expect.stringContaining("application/json"),
  body: { code: 404, message: "Not found" },
};

describe("unknown REST routes", () => {
  it("GET on an unknown route answers 404 with the JSON error body", async () => {
    expect(await request("GET")).toEqual(JSON_404);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "%s on an unknown route answers 404 with the JSON error body",
    async (method) => {
      expect(await request(method)).toEqual(JSON_404);
    }
  );
});
