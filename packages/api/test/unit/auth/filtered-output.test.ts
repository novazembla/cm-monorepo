/**
 * The output filters of @culturemap/core that the DAOs apply before data leaves the API
 * (`privateJSONDataKeys`, e.g. `password`). A blacklisted key must disappear at any depth,
 * including objects inside arrays nested in objects; a whitelist must apply at any depth too.
 */
import { describe, expect, it } from "vitest";
import {
  filteredOutputByBlacklist,
  filteredOutputByWhitelist,
} from "@culturemap/core";

const user = (id: number) => ({
  id,
  email: `u${id}@test.local`,
  password: `$2b$04$hash-${id}`,
});

describe("filteredOutputByBlacklist", () => {
  it("removes a blacklisted key at the top level, in arrays and in nested objects", () => {
    expect(filteredOutputByBlacklist(user(1), ["password"])).toEqual({
      id: 1,
      email: "u1@test.local",
    });
    expect(filteredOutputByBlacklist([user(1), user(2)], ["password"])).toEqual(
      [
        { id: 1, email: "u1@test.local" },
        { id: 2, email: "u2@test.local" },
      ]
    );
    expect(filteredOutputByBlacklist({ owner: user(1) }, ["password"])).toEqual(
      { owner: { id: 1, email: "u1@test.local" } }
    );
  });

  it("removes a blacklisted key inside an array nested in an object", () => {
    const out = filteredOutputByBlacklist(
      { id: 9, users: [user(1), user(2)] },
      ["password"]
    );
    expect(out).toEqual({
      id: 9,
      users: [
        { id: 1, email: "u1@test.local" },
        { id: 2, email: "u2@test.local" },
      ],
    });
  });

  it("removes a blacklisted key inside an array nested two objects deep", () => {
    const out = filteredOutputByBlacklist({ event: { owners: [user(3)] } }, [
      "password",
    ]);
    expect(JSON.stringify(out)).not.toContain("password");
  });

  it("keeps arrays of plain values and the keys named in skipKeys unchanged", () => {
    expect(
      filteredOutputByBlacklist(
        { tags: ["a", "b"], value: { password: "kept" } },
        ["password"],
        "value"
      )
    ).toEqual({
      tags: ["a", "b"],
      value: { password: "kept" },
    });
  });
});

describe("filteredOutputByWhitelist", () => {
  it("keeps only whitelisted keys at the top level, in arrays and in nested objects", () => {
    expect(filteredOutputByWhitelist(user(1), ["id"])).toEqual({ id: 1 });
    expect(filteredOutputByWhitelist([user(1)], ["id"])).toEqual([{ id: 1 }]);
    expect(
      filteredOutputByWhitelist({ id: 5, owner: user(1) }, ["id", "owner"])
    ).toEqual({ id: 5, owner: { id: 1 } });
  });

  it("keeps only whitelisted keys inside an array nested in an object", () => {
    const out = filteredOutputByWhitelist(
      { id: 9, users: [user(1), user(2)] },
      ["id", "users"]
    );
    expect(out).toEqual({ id: 9, users: [{ id: 1 }, { id: 2 }] });
  });
});

describe("filteredOutputByBlacklist and filteredOutputByWhitelist: arrays at any depth", () => {
  it("blacklist: an array in an array and an array inside an object inside an array are filtered", () => {
    const out = filteredOutputByBlacklist(
      { groups: [[user(1)], [user(2)]], rows: [{ owners: [user(3)] }] },
      ["password"]
    );
    expect(JSON.stringify(out)).not.toContain("password");
    expect(out.groups[0][0]).toEqual({ id: 1, email: "u1@test.local" });
    expect(out.rows[0].owners[0]).toEqual({ id: 3, email: "u3@test.local" });
  });

  it("blacklist: a skipped key keeps its array unchanged and the caller's object is not changed", () => {
    const input = { value: [user(1)], users: [user(2)] };
    const copy = structuredClone(input);
    const out = filteredOutputByBlacklist(input, ["password"], "value");
    expect(out.value[0]).toHaveProperty("password");
    expect(out.users[0]).not.toHaveProperty("password");
    expect(input).toEqual(copy);
  });

  it("whitelist: an array nested two objects deep keeps only the whitelisted keys", () => {
    const out = filteredOutputByWhitelist(
      { id: 1, event: { id: 2, owners: [user(3)] } },
      ["id", "event", "owners"]
    );
    expect(out).toEqual({ id: 1, event: { id: 2, owners: [{ id: 3 }] } });
  });

  it("whitelist: a skipped key keeps its array unchanged", () => {
    const out = filteredOutputByWhitelist(
      { id: 1, value: [user(1)], other: 5 },
      ["id"],
      "value"
    );
    expect(out).toEqual({ id: 1, value: [user(1)] });
  });

  it("dates and plain values inside arrays stay as they are", () => {
    const day = new Date("2030-01-01T00:00:00Z");
    const out = filteredOutputByBlacklist(
      { days: [day], tags: ["a"], list: [{ at: day, password: "x" }] },
      ["password"]
    );
    expect(out.days[0]).toBe(day);
    expect(out.tags).toEqual(["a"]);
    expect(out.list[0].at).toBe(day);
    expect(out.list[0]).not.toHaveProperty("password");
  });
});
