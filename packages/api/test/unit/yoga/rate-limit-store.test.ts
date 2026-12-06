/**
 * The store of the GraphQL rate limits: it keeps the call times per key, drops a key whose list is empty and sweeps
 * the keys whose window has passed once it holds too many.
 *
 * Targets:
 * - packages/api/src/yoga/rateLimits.ts › WindowStore
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WindowStore,
  fieldRateLimitsPlugin,
} from "../../../src/yoga/rateLimits";

const id = (n: number | string) => ({
  contextIdentity: "graphql",
  fieldIdentity: `authLogin:${n}`,
});

afterEach(() => vi.useRealTimers());

describe("WindowStore", () => {
  it("returns what was set, and an empty list for an unknown key", () => {
    const store = new WindowStore();
    expect(store.getForIdentity(id("a"))).toEqual([]);
    store.setForIdentity(id("a"), [1, 2, 3], 60_000);
    expect(store.getForIdentity(id("a"))).toEqual([1, 2, 3]);
    expect(store.getForIdentity(id("b"))).toEqual([]);
  });

  it("keeps the context and the field apart", () => {
    const store = new WindowStore();
    store.setForIdentity(
      { contextIdentity: "x", fieldIdentity: "f" },
      [1],
      1000
    );
    expect(
      store.getForIdentity({ contextIdentity: "y", fieldIdentity: "f" })
    ).toEqual([]);
    expect(
      store.getForIdentity({ contextIdentity: "x", fieldIdentity: "g" })
    ).toEqual([]);
  });

  it("deletes a key when its list becomes empty", () => {
    const store = new WindowStore();
    store.setForIdentity(id("a"), [1], 1000);
    store.setForIdentity(id("a"), [], 1000);
    expect(store.size).toBe(0);
  });

  it("sweeps the keys whose newest call left the window once it holds more than 10 000 keys", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const store = new WindowStore();
    const old = Date.now();
    for (let i = 0; i < 10_000; i += 1)
      store.setForIdentity(id(i), [old], 60_000);
    expect(store.size).toBe(10_000);

    vi.setSystemTime(new Date(old + 61_000));
    store.setForIdentity(id("fresh"), [Date.now()], 60_000);

    expect(store.size).toBe(1);
    expect(store.getForIdentity(id("fresh"))).toHaveLength(1);
  });

  it("keeps the live keys when it sweeps, up to the cap, and drops the oldest ones beyond it", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const store = new WindowStore();
    const now = Date.now();
    for (let i = 0; i < 10_001; i += 1)
      store.setForIdentity(id(i), [now], 60_000);
    expect(store.size).toBe(10_000);
    expect(store.getForIdentity(id(0))).toEqual([]);
    expect(store.getForIdentity(id(10_000))).toHaveLength(1);
  });

  it("above the cap sweeps at most once per window and never holds more than the cap", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const store = new (
      WindowStore as unknown as new (
        cap: number
      ) => WindowStore & { sweeps: number }
    )(5);
    const now = Date.now();
    for (let i = 0; i < 6; i += 1) store.setForIdentity(id(i), [now], 60_000);
    for (let i = 6; i < 50; i += 1) store.setForIdentity(id(i), [now], 60_000);

    expect(store.sweeps).toBe(1);
    expect(store.size).toBeLessThanOrEqual(5);
    // the oldest keys went first
    expect(store.getForIdentity(id(0))).toEqual([]);
    expect(store.getForIdentity(id(49))).toHaveLength(1);
  });
});

describe("fieldRateLimitsPlugin", () => {
  const good = {
    windowSeconds: 60,
    authLogin: 10,
    authPasswordRequest: 10,
    authRequestEmailVerificationEmail: 10,
    userSignup: 10,
    authShareLogin: 10,
  };

  it("accepts the known limits", () => {
    expect(() => fieldRateLimitsPlugin(good)).not.toThrow();
  });

  it("refuses an unknown key (a typo would leave a limit unset)", () => {
    expect(() =>
      fieldRateLimitsPlugin({ ...good, authlogin: 5 } as unknown as Parameters<
        typeof fieldRateLimitsPlugin
      >[0])
    ).toThrow(/authlogin is not a known limit/);
  });

  it("refuses a limit that is not a whole number of at least 1", () => {
    expect(() => fieldRateLimitsPlugin({ ...good, authLogin: 0 })).toThrow(
      /authLogin/
    );
  });

  it("knows the limit of the edit link exchange and checks it like the others", () => {
    expect(() => fieldRateLimitsPlugin({ ...good, authShareLogin: 0 })).toThrow(
      /authShareLogin/
    );
  });
});
