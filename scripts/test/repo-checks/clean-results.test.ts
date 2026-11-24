/**
 * Repo check: which test-results folders the round cleaner (scripts/test/clean-results.mjs)
 * picks. Pure function only: deletes nothing.
 */
import { describe, expect, it } from "vitest";
// @ts-expect-error – plain .mjs module without types
import { roundFolders } from "../clean-results.mjs";

const NAMES = [
  "admin",
  "admin-wp1",
  "admin-deps-wp1",
  "admin-deps",
  "administration-x",
  "api-wp17",
  "e2e",
  "local",
];

describe("clean-results › roundFolders", () => {
  it("picks the round's own folder and its `<round>-…` runs, nothing that only starts with the same letters", () => {
    expect(roundFolders(NAMES, ["admin-deps"])).toEqual([
      "admin-deps-wp1",
      "admin-deps",
    ]);
    expect(roundFolders(NAMES, ["api"])).toEqual(["api-wp17"]);
  });

  it("a shorter round name also matches a longer round; --except leaves that round alone", () => {
    expect(roundFolders(NAMES, ["admin"])).toEqual([
      "admin",
      "admin-wp1",
      "admin-deps-wp1",
      "admin-deps",
    ]);
    expect(roundFolders(NAMES, ["admin"], ["admin-deps"])).toEqual([
      "admin",
      "admin-wp1",
    ]);
  });

  it("several rounds at once; unknown rounds pick nothing", () => {
    expect(roundFolders(NAMES, ["api", "admin-deps"])).toEqual([
      "admin-deps-wp1",
      "admin-deps",
      "api-wp17",
    ]);
    expect(roundFolders(NAMES, ["nope"])).toEqual([]);
  });
});
