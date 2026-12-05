import { describe, expect, it } from "vitest";
import {
  mapKeyToHeader,
  rowValue,
} from "../../../src/scripts/lib/importRun.js";

// A retired column (keyed ignore-<n>) is never read, even when a mapping sent with "Schedule" assigns it to a field.
describe("import run: a retired column is never read", () => {
  const state = {
    headers: ["title-de", "ignore-1", "bluesky"],
  } as unknown as Parameters<typeof mapKeyToHeader>[0];

  it("a mapping that assigns the retired column to a field gives no column and no value", () => {
    const mapping = [{ headerKey: "ignore-1", match: "bluesky" }];
    expect(mapKeyToHeader(state, mapping, "bluesky")).toBeUndefined();
    expect(
      rowValue(
        state,
        mapping,
        { "ignore-1": "https://twitter.com/x" },
        "bluesky"
      )
    ).toBe("");
  });

  it("a known column is still read", () => {
    const mapping = [{ headerKey: "bluesky", match: "bluesky" }];
    expect(
      rowValue(
        state,
        mapping,
        { bluesky: " https://bsky.app/profile/x " },
        "bluesky"
      )
    ).toBe("https://bsky.app/profile/x");
  });
});
