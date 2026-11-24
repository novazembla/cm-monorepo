/**
 * Sitemap generation (`runScript("generateSitemaps")`, writes `<sandbox>/public/sitemap/`) and
 * the end dates of events. Intended rule (owner answer): the sitemap follows the app's
 * visibility rules, so an event leaves it once its last day is over in Berlin. The events
 * here ended 3 days ago or end in 5 days; the last day itself is never pinned.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { addDays, toBerlinDay } from "../../support/time";

/** German event slugs listed in the event sitemaps (`…/veranstaltung/<slug>`; each URL appears once per entry and in its alternate links). */
function listedEventSlugs(): string[] {
  const dir = sandboxPath("public/sitemap");
  const slugs = readdirSync(dir)
    .filter((name) => /^sitemap_events_\d+\.xml$/.test(name))
    .flatMap((name) =>
      [
        ...readFileSync(join(dir, name), "utf8").matchAll(
          /\/veranstaltung\/([^<"\s]+)/g
        ),
      ].map((m) => m[1])
    );
  return [...new Set(slugs)].sort();
}

describe("sitemap: events and their end dates", () => {
  it("[BUG] KB-9701 a published event whose last day is over is not in the sitemap; one ending in 5 days is listed (L-H18)", async () => {
    const f = getFactories();
    const today = toBerlinDay(new Date());
    await f.event({
      title: "Ended",
      slug: { de: "sitemap-ended", en: "sitemap-ended-en" },
      status: PublishStatus.PUBLISHED,
      dates: [{ day: addDays(today, -3) }],
    });
    await f.event({
      title: "Running",
      slug: { de: "sitemap-running", en: "sitemap-running-en" },
      status: PublishStatus.PUBLISHED,
      dates: [{ day: addDays(today, 5) }],
    });

    await runScript("generateSitemaps");

    expect(listedEventSlugs()).toEqual(["sitemap-running"]);
  });
});
