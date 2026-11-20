/**
 * Tour and tour stop URLs in the sitemaps (`generateSitemaps` run in-process through
 * `runScript`, written to `<sandbox>/public/sitemap/`). Tours are in `sitemap_tours_N.xml`
 * (`/tour/<slug_de>`, alternate `/en/tour/<slug_en>`), tour intros in
 * `sitemap_tours_intro_N.xml` (`…/0`), stops in `sitemap_tours_stops_N.xml` (`…/<number>`).
 *
 * Intended rule: the sitemap follows the app's visibility rules, so stop URLs use the public
 * numbering of `tour` (1..n after stops at unpublished locations are left out).
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tourStopDeleteMutationGQL } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";

const sitemapDir = () => sandboxPath("public/sitemap");

/** Paths of every `<loc>` and alternate `href` in the sitemap files whose name matches `file`. */
function sitemapPaths(file: RegExp): Set<string> {
  const dir = sitemapDir();
  const paths = new Set<string>();
  if (!existsSync(dir)) return paths;
  for (const name of readdirSync(dir).filter((n) => file.test(n))) {
    const xml = readFileSync(join(dir, name), "utf8");
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>|href="([^"]+)"/g)) paths.add(new URL(m[1] ?? m[2]).pathname);
  }
  return paths;
}

const TOURS = /^sitemap_tours_\d+\.xml$/;
const INTROS = /^sitemap_tours_intro_\d+\.xml$/;
const STOPS = /^sitemap_tours_stops_\d+\.xml$/;

/** Stop paths of one tour (German and English) in the stop sitemaps. */
const stopPaths = (slug: { de: string; en: string }) =>
  new Set([...sitemapPaths(STOPS)].filter((p) => p.startsWith(`/tour/${slug.de}/`) || p.startsWith(`/en/tour/${slug.en}/`)));

const expectedStopPaths = (slug: { de: string; en: string }, numbers: number[]) =>
  new Set(numbers.flatMap((n) => [`/tour/${slug.de}/${n}`, `/en/tour/${slug.en}/${n}`]));

/** A tour with stops numbered 1..n, one location per stop with the given status. */
async function tourWithStops(locationStatus: number[], status: number = PublishStatus.PUBLISHED) {
  const f = getFactories();
  const tour = await f.tour({ status });
  const stops: number[] = [];
  for (const [k, s] of locationStatus.entries()) {
    const loc = await f.location({ status: s });
    stops.push((await f.tourStop({ tourId: tour.id, locationId: loc.id, ownerFromTour: true, number: k + 1 })).id);
  }
  return { tour, stops };
}

describe("sitemap: tours", () => {
  it("a published tour is listed with its German and English URL and its intro page; a draft tour is absent (T-H10)", async () => {
    const f = getFactories();
    const published = await f.tour({ title: "Rundgang" });
    const draft = await f.tour({ title: "Entwurf", status: PublishStatus.DRAFT });

    await runScript("generateSitemaps");

    const tours = sitemapPaths(TOURS);
    const intros = sitemapPaths(INTROS);
    expect(tours).toEqual(new Set([`/tour/${published.slug.de}`, `/en/tour/${published.slug.en}`]));
    expect(intros).toEqual(new Set([`/tour/${published.slug.de}/0`, `/en/tour/${published.slug.en}/0`]));
    const all = [...tours, ...intros, ...sitemapPaths(STOPS)];
    expect(all.filter((p) => p.includes(draft.slug.de) || p.includes(draft.slug.en))).toEqual([]);
  });

  it("the stops of a published tour are listed as /tour/<slug>/1..n; stops of a draft tour are absent (T-H11)", async () => {
    const { tour } = await tourWithStops([PublishStatus.PUBLISHED, PublishStatus.PUBLISHED, PublishStatus.PUBLISHED]);
    const draft = await tourWithStops([PublishStatus.PUBLISHED], PublishStatus.DRAFT);

    await runScript("generateSitemaps");

    expect(stopPaths(tour.slug)).toEqual(expectedStopPaths(tour.slug, [1, 2, 3]));
    expect(stopPaths(draft.tour.slug)).toEqual(new Set());
  });
});

describe("sitemap: tour stop numbering", () => {
  it("[BUG] KB-10304 a stop whose location is unpublished is not listed and the other stop URLs use the public numbering 1..n (T-H12)", async () => {
    const { tour } = await tourWithStops([PublishStatus.PUBLISHED, PublishStatus.DRAFT, PublishStatus.PUBLISHED]);

    await runScript("generateSitemaps");

    expect(stopPaths(tour.slug)).toEqual(expectedStopPaths(tour.slug, [1, 2]));
  });

  it("[BUG] KB-812 after stop 2 of 3 is deleted the sitemap lists the tour's stops as /1 and /2 (T-H13)", async () => {
    const api = await startTestApi();
    const { tour, stops } = await tourWithStops([PublishStatus.PUBLISHED, PublishStatus.PUBLISHED, PublishStatus.PUBLISHED]);
    const editor = await api.loginAs("editor");
    const res = await api.gql(tourStopDeleteMutationGQL, { id: stops[1], scope: "backend" }, { as: editor });
    expect(res.errors).toBeUndefined();
    if (await testDb().tourStop.findUnique({ where: { id: stops[1] } })) throw new Error("setup: the stop was not deleted");

    await runScript("generateSitemaps");

    expect(stopPaths(tour.slug)).toEqual(expectedStopPaths(tour.slug, [1, 2]));
  });
});
