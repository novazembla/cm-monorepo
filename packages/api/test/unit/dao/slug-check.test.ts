/**
 * The slug check of one record: empty slugs are no slugs. They collide with nothing,
 * neither inside the record nor with other records.
 *
 * Targets:
 * - packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique
 */
import { describe, expect, it, vi } from "vitest";
import { daoSharedCheckSlugUnique } from "../../../src/dao/shared";

describe("daoSharedCheckSlugUnique with empty slugs", () => {
  it("two empty slugs do not report that the slugs must be the same", async () => {
    const findMany = vi.fn().mockResolvedValue([]);

    const res = await daoSharedCheckSlugUnique(findMany, { de: "", en: "" });

    expect(res).toMatchObject({ ok: true, errors: {}, sameInRecord: false });
  });

  it("an empty slug is not looked up in the other records, a filled one is", async () => {
    const findMany = vi.fn().mockResolvedValue([{ slug_de: "", slug_en: "" }]);

    const res = await daoSharedCheckSlugUnique(findMany, {
      de: "haus",
      en: "",
    });

    expect(res.ok).toBe(true);
    expect(JSON.stringify(findMany.mock.calls[0][0].where)).toContain("haus");
    expect(JSON.stringify(findMany.mock.calls[0][0].where)).not.toContain('""');
  });

  it("nothing but empty slugs asks the table nothing", async () => {
    const findMany = vi.fn().mockResolvedValue([{ slug_de: "" }]);

    expect(
      await daoSharedCheckSlugUnique(findMany, { de: "", en: "" })
    ).toMatchObject({ ok: true });
    expect(findMany).not.toHaveBeenCalled();
  });
});
