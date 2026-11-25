/**
 * Pins the values `object-hash` returns for the call form of the CSV import
 * (`hash({ eventId })` in `scripts/processEventDataImportFile.ts`) and of the berlin.de
 * import (`hash({ id })`). The hashes are stored as `importedEventHash`, so a different
 * value after a library upgrade would make every later import create duplicates.
 * Values made with object-hash 2.2.0.
 */
import hash from "object-hash";
import { describe, expect, it } from "vitest";

describe("object-hash golden values", () => {
  it("hashes a numeric id to the stored value", () => {
    expect(hash({ id: 9000901 })).toBe(
      "6a7a18db784f622d444f89ca2baddd4213690471"
    );
  });

  it("hashes a string id to a different stored value", () => {
    expect(hash({ id: "9000901" })).toBe(
      "3980a673606bc67acb0f13f8befb881ec099ad48"
    );
  });

  it("hashes a string eventId as the CSV import does", () => {
    expect(hash({ eventId: "abc" })).toBe(
      "044246f5ba9ca45636069ebe7bfaa8619a6722e7"
    );
    expect(hash({ eventId: "1" })).toBe(
      "2aaa4fc1eaefd75a5c663b5be9574216908b1318"
    );
  });
});
