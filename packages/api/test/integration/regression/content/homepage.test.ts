/**
 * Anonymous `homepage.highlights`: only published content, read fresh from its own row on every
 * request, every active language returned, and stale highlight ids skipped.
 * Highlights are stored as the admin dashboard stores them (`{ type, id, item }`).
 * Events keep the factory date (2030), clearly in the future.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { PublishStatus } from "../../../support/factories";
import { contentSetting } from "../../content/helpers";

const HIGHLIGHTS = "query { homepage { highlights } }";

type Highlight = {
  id: number;
  type: string;
  title: Record<string, string | null>;
};

const highlight = (type: string, id: number, title = "stored title") => ({
  type,
  id,
  item: { id, title: { de: title, en: title } },
});

interface HomepageData {
  homepage: { highlights: Highlight[] };
}

const keysOf = (h: Highlight[] | undefined) =>
  (h ?? []).map((x) => `${x.type}_${x.id}`);

describe("homepage highlights (anonymous)", () => {
  it("a highlighted event that is set to DRAFT is left out of anonymous homepage.highlights", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const kept = await f.event({
      title: "Bleibt",
      status: PublishStatus.PUBLISHED,
    });
    const drafted = await f.event({
      title: "Wird Entwurf",
      status: PublishStatus.PUBLISHED,
    });
    await contentSetting("homepage", "highlights", [
      highlight("event", kept.id),
      highlight("event", drafted.id),
    ]);

    const before = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(keysOf(before.data?.homepage?.highlights)).toEqual([
      `event_${kept.id}`,
      `event_${drafted.id}`,
    ]);

    await testDb().event.update({
      where: { id: drafted.id },
      data: { status: PublishStatus.DRAFT },
    });
    const res = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(res.errors).toBeUndefined();
    expect(keysOf(res.data?.homepage?.highlights)).toEqual([
      `event_${kept.id}`,
    ]);
  });

  it("a highlight whose id no longer exists is skipped and the other highlights are returned in order", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const loc = await f.location({ title: "Galerie" });
    const ev = await f.event({ title: "Konzert" });
    const gone = await f.event({ title: "Gelöscht" });
    await testDb().event.delete({ where: { id: gone.id } });
    await contentSetting("homepage", "highlights", [
      highlight("location", loc.id),
      highlight("event", gone.id),
      highlight("event", ev.id),
    ]);

    const res = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(res.errors).toBeUndefined();
    expect(keysOf(res.data?.homepage?.highlights)).toEqual([
      `location_${loc.id}`,
      `event_${ev.id}`,
    ]);
  });

  it("a highlight whose English title is empty returns title.en empty or null and title.de unchanged", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const ev = await f.event({ title: { de: "Nur Deutsch", en: "" } });
    const loc = await f.location({ title: "Nur Deutsch Ort" });
    await testDb().location.update({
      where: { id: loc.id },
      data: { title_en: "" },
    });
    await contentSetting("homepage", "highlights", [
      highlight("event", ev.id),
      highlight("location", loc.id),
    ]);

    const res = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(res.errors).toBeUndefined();
    const hs: Highlight[] = res.data?.homepage?.highlights ?? [];
    expect(hs.map((h) => h.title.de)).toEqual([
      "Nur Deutsch",
      "Nur Deutsch Ort",
    ]);
    for (const h of hs) expect(["", null]).toContain(h.title.en);
  });

  it("renaming a highlighted location changes its highlight title", async () => {
    const api = await startTestApi();
    const loc = await getFactories().location({ title: "Alter Name" });
    await contentSetting("homepage", "highlights", [
      highlight("location", loc.id, "Alter Name"),
    ]);

    const before = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(before.data?.homepage?.highlights?.[0]?.title).toEqual({
      de: "Alter Name",
      en: "Alter Name",
    });

    await testDb().location.update({
      where: { id: loc.id },
      data: { title_de: "Neuer Name", title_en: "New name" },
    });
    const res = await api.gql<HomepageData>(HIGHLIGHTS);
    expect(res.errors).toBeUndefined();
    expect(res.data?.homepage?.highlights?.[0]).toMatchObject({
      id: loc.id,
      type: "location",
      title: { de: "Neuer Name", en: "New name" },
    });
  });
});
