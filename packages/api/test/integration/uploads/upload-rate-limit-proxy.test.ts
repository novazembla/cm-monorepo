/**
 * The API runs behind a reverse proxy on the same host (owner, open point 9 of the api round):
 * requests reach it from the loopback address and carry the visitor's address in
 * `X-Forwarded-For`. The rate limit must count each visitor on their own, not all visitors as one.
 *
 * Alone in its file: the limiter store is per API instance, i.e. per test file.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";

const suggestionUpload = (url: string, forwardedFor: string) => {
  const body = new FormData();
  body.append("image", new Blob(["x"], { type: "image/png" }), "a.png");
  return fetch(`${url}/suggestionImage`, {
    method: "POST",
    body,
    headers: { "X-Forwarded-For": forwardedFor },
  });
};

describe("upload rate limit behind a reverse proxy on the same host", () => {
  it("a visitor whose limit is used up does not block another visitor forwarded by the same proxy", async () => {
    const api = await startTestApi();

    const first: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      const res = await suggestionUpload(api.url, "203.0.113.10");
      await res.arrayBuffer();
      first.push(res.status);
    }
    const other = await suggestionUpload(api.url, "203.0.113.20");
    await other.arrayBuffer();

    expect({
      firstVisitorLimited: first.includes(429),
      otherVisitorLimited: other.status === 429,
    }).toEqual({ firstVisitorLimited: true, otherVisitorLimited: false });
  }, 30_000);
});
