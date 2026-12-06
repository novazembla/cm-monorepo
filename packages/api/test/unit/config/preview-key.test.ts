/**
 * PREVIEW_KEY: parsing, and the refusal to start without a well-formed key.
 * Each test loads a fresh config module.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57";
const freshConfig = async () => import("../../../src/config");

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parsePreviewKey", () => {
  it("64 hex characters give 32 bytes", async () => {
    const { parsePreviewKey } = await freshConfig();
    const key = parsePreviewKey(KEY);
    expect(key).toHaveLength(32);
    expect(key.toString("hex")).toBe(KEY);
    expect(parsePreviewKey(KEY.toUpperCase())).toHaveLength(32);
  });

  it("a missing or empty value throws a message that says it is missing", async () => {
    const { parsePreviewKey } = await freshConfig();
    expect(() => parsePreviewKey(undefined)).toThrow(/PREVIEW_KEY is missing/);
    expect(() => parsePreviewKey("")).toThrow(/PREVIEW_KEY is missing/);
  });

  it("62 or 66 characters and a non-hex character throw a message that says it is malformed", async () => {
    const { parsePreviewKey } = await freshConfig();
    for (const bad of [
      KEY.slice(0, 62),
      `${KEY}ab`,
      `${KEY.slice(0, 63)}g`,
      ` ${KEY}`,
    ]) {
      expect(() => parsePreviewKey(bad)).toThrow(/PREVIEW_KEY is malformed/);
    }
  });

  it("the message never contains the value", async () => {
    const { parsePreviewKey } = await freshConfig();
    const bad = `${KEY.slice(0, 63)}g`;
    try {
      parsePreviewKey(bad);
      expect.unreachable();
    } catch (err) {
      expect((err as Error).message).not.toContain(bad);
      expect((err as Error).message).not.toContain(KEY.slice(0, 16));
    }
  });
});

describe("start-up", () => {
  it("loading the config without a key does not throw, reading the key does", async () => {
    vi.stubEnv("PREVIEW_KEY", "");
    const config = await freshConfig();
    expect(() => config.getPreviewKey()).toThrow(/PREVIEW_KEY is missing/);
  });

  it("initializeExpressApp stops without a key", async () => {
    vi.stubEnv("PREVIEW_KEY", "");
    const { initializeExpressApp } = await import("../../../src/app");
    expect(() => initializeExpressApp()).toThrow(/PREVIEW_KEY is missing/);
  }, 20_000);

  it("initializeExpressApp stops with a malformed key", async () => {
    vi.stubEnv("PREVIEW_KEY", "not-hex");
    const { initializeExpressApp } = await import("../../../src/app");
    expect(() => initializeExpressApp()).toThrow(/PREVIEW_KEY is malformed/);
  }, 20_000);
});
