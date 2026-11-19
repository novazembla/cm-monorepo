/**
 * The output filters of @culturemap/core that the DAOs apply before data leaves the API
 * (`privateJSONDataKeys`, e.g. `password`). A blacklisted key must disappear at any depth,
 * including objects inside arrays nested in objects; a whitelist must apply at any depth too.
 */
import { describe, expect, it } from "vitest";
import { filteredOutputByBlacklist, filteredOutputByWhitelist } from "@culturemap/core";

const user = (id: number) => ({ id, email: `u${id}@test.local`, password: `$2b$04$hash-${id}` });

describe("filteredOutputByBlacklist", () => {
  it("removes a blacklisted key at the top level, in arrays and in nested objects", () => {
    expect(filteredOutputByBlacklist(user(1), ["password"])).toEqual({ id: 1, email: "u1@test.local" });
    expect(filteredOutputByBlacklist([user(1), user(2)], ["password"])).toEqual([
      { id: 1, email: "u1@test.local" },
      { id: 2, email: "u2@test.local" },
    ]);
    expect(filteredOutputByBlacklist({ owner: user(1) }, ["password"])).toEqual({ owner: { id: 1, email: "u1@test.local" } });
  });

  it("[BUG] S18 removes a blacklisted key inside an array nested in an object", () => {
    const out = filteredOutputByBlacklist({ id: 9, users: [user(1), user(2)] }, ["password"]);
    expect(out).toEqual({
      id: 9,
      users: [
        { id: 1, email: "u1@test.local" },
        { id: 2, email: "u2@test.local" },
      ],
    });
  });

  it("[BUG] S18 removes a blacklisted key inside an array nested two objects deep", () => {
    const out = filteredOutputByBlacklist({ event: { owners: [user(3)] } }, ["password"]);
    expect(JSON.stringify(out)).not.toContain("password");
  });

  it("keeps arrays of plain values and the keys named in skipKeys unchanged", () => {
    expect(filteredOutputByBlacklist({ tags: ["a", "b"], value: { password: "kept" } }, ["password"], "value")).toEqual({
      tags: ["a", "b"],
      value: { password: "kept" },
    });
  });
});

describe("filteredOutputByWhitelist", () => {
  it("keeps only whitelisted keys at the top level, in arrays and in nested objects", () => {
    expect(filteredOutputByWhitelist(user(1), ["id"])).toEqual({ id: 1 });
    expect(filteredOutputByWhitelist([user(1)], ["id"])).toEqual([{ id: 1 }]);
    expect(filteredOutputByWhitelist({ id: 5, owner: user(1) }, ["id", "owner"])).toEqual({ id: 5, owner: { id: 1 } });
  });

  it("[BUG] KB-102 keeps only whitelisted keys inside an array nested in an object", () => {
    const out = filteredOutputByWhitelist({ id: 9, users: [user(1), user(2)] }, ["id", "users"]);
    expect(out).toEqual({ id: 9, users: [{ id: 1 }, { id: 2 }] });
  });
});
