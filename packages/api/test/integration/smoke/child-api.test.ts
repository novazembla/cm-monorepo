/**
 * Round-two WP0 smoke: the API in a child process (hang / event-loop tests) and the
 * deadline helpers. The stalled request goes to a loopback socket that never answers
 * (test-side only); nothing in the API is changed.
 */
import { describe, expect, it } from "vitest";
import { createServer, type Socket } from "node:net";
import type { AddressInfo } from "node:net";
import {
  fetchWithDeadline,
  startChildApi,
  withDeadline,
} from "../../support/child-api";
import { getFactories } from "../../support/db";
import { expectFound } from "../../support/graphql-result";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("R2 WP0 smoke: child-process API", () => {
  it("starts on an ephemeral loopback port, answers GraphQL from the test DB, and stops without an orphan", async () => {
    await getFactories().event({ title: "Child Event" });
    const child = await startChildApi();
    expect(child.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const res = await fetchWithDeadline(
      `${child.url}/graphql`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "{ events { totalCount } }" }),
      },
      10_000
    );
    expect(res.timedOut).toBe(false);
    expect(
      JSON.parse(expectFound(res.body, "res.body")).data.events.totalCount
    ).toBe(1);
    const pid = child.pid;
    const exit = await child.stop();
    expect(exit.code !== null || exit.signal !== null).toBe(true);
    expect(child.alive()).toBe(false);
    expect(alive(pid)).toBe(false);
  }, 90_000);

  it("deadline helpers resolve 'timed out' instead of hanging on a request that never answers", async () => {
    const sockets: Socket[] = [];
    const stall = createServer((s) => sockets.push(s)); // accepts, never answers
    await new Promise<void>((ok) => stall.listen(0, "127.0.0.1", () => ok()));
    const url = `http://127.0.0.1:${(stall.address() as AddressInfo).port}/`;
    try {
      const t0 = performance.now();
      const r = await fetchWithDeadline(url, {}, 300);
      expect(r.timedOut).toBe(true);
      expect(performance.now() - t0).toBeLessThan(5_000);
      expect(await withDeadline(new Promise(() => undefined), 100)).toEqual({
        timedOut: true,
      });
      expect(await withDeadline(Promise.resolve(7), 100)).toEqual({
        timedOut: false,
        value: 7,
      });
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise<void>((ok) => stall.close(() => ok()));
    }
  });
});
