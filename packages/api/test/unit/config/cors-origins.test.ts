/**
 * CORS_ALLOWED_ORIGINS: parsed once when the config module loads; an invalid entry stops start-up.
 * Tests 1, 3-6 call the pure parser; the fallback and the import failure go through a fresh config module.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const freshConfig = async () => import("../../../src/config");

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("CORS_ALLOWED_ORIGINS", () => {
  it("lists exact origins (spaces trimmed, duplicates dropped)", async () => {
    const { parseCorsAllowedOrigins } = await freshConfig();
    expect(
      parseCorsAllowedOrigins(
        " https://a.example , http://b.example:8080,https://a.example,, ",
        []
      )
    ).toEqual(["https://a.example", "http://b.example:8080"]);
  });

  it("an unset or empty CORS_ALLOWED_ORIGINS falls back to the origins of BASE_URL_FRONTEND and BASE_URL_BACKEND", async () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "");
    vi.stubEnv("BASE_URL_FRONTEND", "https://www.example.test/app");
    vi.stubEnv("BASE_URL_BACKEND", "https://admin.example.test/x");
    vi.resetModules();
    const { getCorsAllowedOrigins } = await freshConfig();
    expect(getCorsAllowedOrigins()).toEqual([
      "https://www.example.test",
      "https://admin.example.test",
    ]);

    vi.stubEnv("CORS_ALLOWED_ORIGINS", undefined);
    vi.resetModules();
    const unset = await freshConfig();
    expect(unset.getCorsAllowedOrigins()).toEqual([
      "https://www.example.test",
      "https://admin.example.test",
    ]);
  });

  it("an entry with a trailing slash stops start-up with a message naming the entry", async () => {
    const { parseCorsAllowedOrigins } = await freshConfig();
    expect(() => parseCorsAllowedOrigins("https://a.example/", [])).toThrow(
      /CORS_ALLOWED_ORIGINS.*"https:\/\/a\.example\/".*trailing slash/
    );
  });

  it("an entry with a path stops start-up", async () => {
    const { parseCorsAllowedOrigins } = await freshConfig();
    expect(() => parseCorsAllowedOrigins("https://a.example/app", [])).toThrow(
      /path/
    );
  });

  it("an entry with a wildcard stops start-up", async () => {
    const { parseCorsAllowedOrigins } = await freshConfig();
    expect(() => parseCorsAllowedOrigins("*", [])).toThrow(/wildcard/);
    expect(() => parseCorsAllowedOrigins("https://*.example.org", [])).toThrow(
      /wildcard/
    );
  });

  it("an entry that is not an http(s) origin stops start-up", async () => {
    const { parseCorsAllowedOrigins } = await freshConfig();
    for (const bad of ["not-a-url", "ftp://x.example", "null"]) {
      expect(() => parseCorsAllowedOrigins(bad, [])).toThrow(
        /not an http\(s\) origin/
      );
    }
    for (const bad of [
      "https://X.example",
      "https://x.example:443",
      "https://u@x.example",
      "https://x.example?",
      "https://X.example/",
    ]) {
      expect(() => parseCorsAllowedOrigins(bad, [])).toThrow(/canonical form/);
    }
  });

  it("loading the API config fails when CORS_ALLOWED_ORIGINS has an invalid entry", async () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://a.example/");
    vi.resetModules();
    await expect(import("../../../src/config")).rejects.toThrow(
      /CORS_ALLOWED_ORIGINS/
    );
  });
});
