/**
 * Pins the sitemap files `scripts/generateSitemaps.ts` writes today, byte for byte, for a
 * fixed fixture (`runScript("generateSitemaps")`, writes `<sandbox>/public/sitemap/`).
 * Expected files: `test/fixtures/sitemaps/`. The only date in the output is the index
 * `lastmod` (the run's "now"), so `Date` is frozen; the event dates lie far in the future.
 * The fixture keeps out the inputs of known bugs that have their own tests: no ended
 * events, no tour stops, and the index of several files (its entries are joined with
 * commas) is not compared; `single/` pins the index for one file.
 * The URLs come from the test config (`TEST_ENV`).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { FIXTURES } from "../../support/paths";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { FIXED_NOW, freezeDate } from "../../support/time";

const generated = (name: string) =>
  readFileSync(join(sandboxPath("public/sitemap"), name), "utf8");
const expected = (set: string, name: string) =>
  readFileSync(join(FIXTURES, "sitemaps", set, name), "utf8");
const expectedNames = (set: string) =>
  readdirSync(join(FIXTURES, "sitemaps", set)).sort();

describe("sitemap files", () => {
  it("writes today's files for pages, locations, events and tours (drafts left out)", async () => {
    const f = getFactories();
    const P = PublishStatus.PUBLISHED;
    const D = PublishStatus.DRAFT;
    await f.page({ slug: { de: "impressum", en: "imprint" }, status: P });
    await f.page({ slug: { de: "ueber-uns", en: "about-us" }, status: P });
    await f.page({ slug: { de: "entwurf", en: "draft" }, status: D });
    await f.location({
      slug: { de: "kunsthalle-süd", en: "kunsthalle-south" },
      status: P,
    });
    await f.location({
      slug: { de: "stadtmuseum", en: "city-museum" },
      status: P,
    });
    await f.location({
      slug: { de: "ort-entwurf", en: "location-draft" },
      status: D,
    });
    await f.event({
      slug: { de: "konzert", en: "concert" },
      status: P,
      dates: [{ day: "2099-06-01" }],
    });
    await f.event({
      slug: { de: "lesung", en: "reading" },
      status: P,
      dates: [{ day: "2099-06-02" }],
    });
    await f.event({
      slug: { de: "event-entwurf", en: "event-draft" },
      status: D,
      dates: [{ day: "2099-06-03" }],
    });
    await f.tour({ slug: { de: "altstadt", en: "old-town" }, status: P });
    await f.tour({ slug: { de: "tour-entwurf", en: "tour-draft" }, status: D });
    freezeDate(FIXED_NOW);

    await runScript("generateSitemaps");

    const names = expectedNames("full");
    expect(readdirSync(sandboxPath("public/sitemap")).sort()).toEqual(
      [...names, "sitemap_index.xml"].sort()
    );
    for (const name of names)
      expect(generated(name), name).toBe(expected("full", name));
  });

  it("writes today's index and page file for a single published page", async () => {
    const f = getFactories();
    await f.page({
      slug: { de: "impressum", en: "imprint" },
      status: PublishStatus.PUBLISHED,
    });
    freezeDate(FIXED_NOW);

    await runScript("generateSitemaps");

    const names = expectedNames("single");
    expect(readdirSync(sandboxPath("public/sitemap")).sort()).toEqual(names);
    for (const name of names)
      expect(generated(name), name).toBe(expected("single", name));
  });
});
