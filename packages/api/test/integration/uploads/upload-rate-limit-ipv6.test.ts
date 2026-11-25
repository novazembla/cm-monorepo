/**
 * The upload rate limit counts an IPv6 visitor per /56 network: addresses in the same /56
 * share one limit, an address in another /56 has its own. The visitor's address comes in
 * `X-Forwarded-For` from the reverse proxy on the same host (`trust proxy = loopback`).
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

// 2001:db8:1:100::/56 holds both addresses of the first network; the third is in 2001:db8:1:200::/56
const SAME_NETWORK = ["2001:db8:1:100::1", "2001:db8:1:1ff::2"];
const OTHER_NETWORK = "2001:db8:1:200::1";

describe("upload rate limit for IPv6 visitors", () => {
  it("two addresses in the same /56 share one limit; an address in another /56 is not blocked", async () => {
    const api = await startTestApi();

    // six uploads from each address: twelve in all, above the limit of ten per minute,
    // while each address alone stays within it
    const shared: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      for (const address of SAME_NETWORK) {
        const res = await suggestionUpload(api.url, address);
        await res.arrayBuffer();
        shared.push(res.status);
      }
    }
    const other = await suggestionUpload(api.url, OTHER_NETWORK);
    await other.arrayBuffer();

    expect({
      sameNetworkLimited: shared.includes(429),
      otherNetworkLimited: other.status === 429,
    }).toEqual({ sameNetworkLimited: true, otherNetworkLimited: false });
  }, 30_000);
});
