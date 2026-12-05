/**
 * `tourCreate` with the Create.tsx payload (documents.ts › createPayload): stored fields, owner
 * and status rules per role, slug checks.
 */
import type { ToursData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { TOURS_IDS_QUERY, TOUR_CREATE, createPayload } from "./documents";
import { idsOf } from "../events/helpers";

const { DRAFT, PUBLISHED } = PublishStatus;

describe("tourCreate", () => {
  it("an editor creates with the Create.tsx payload: DRAFT, owner, path {}; a word only in the teaser finds it via fullText (T-A13)", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");

    const data = createPayload({
      ownerId: editor.user.id,
      orderNumber: 4,
      title: { de: "Rundgang", en: "Walk" },
      slug: { de: "rundgang", en: "walk" },
      duration: { de: "2 Stunden", en: "2 hours" },
      distance: { de: "3 km" },
      teaser: { de: "Hinterhofgalerien", en: "Courtyards" },
      description: { de: "<p>Lang</p>", en: "<p>Long</p>" },
    });
    const res = await api.gql<ToursData>(TOUR_CREATE, { data }, { as: editor });
    expect(res.errors).toBeUndefined();
    const id = res.data?.tourCreate?.id;
    expect(res.data?.tourCreate).toMatchObject({
      title: { de: "Rundgang", en: "Walk" },
      slug: { de: "rundgang", en: "walk" },
    });

    const row = await testDb().tour.findUnique({ where: { id } });
    expect(row).toMatchObject({
      status: DRAFT,
      ownerId: editor.user.id,
      orderNumber: 4,
      path: {},
      title_de: "Rundgang",
      title_en: "Walk",
      duration_en: "2 hours",
      distance_de: "3 km",
      distance_en: "",
      teaser_de: "Hinterhofgalerien",
      description_en: "<p>Long</p>",
    });

    const search = await api.gql<ToursData>(
      TOURS_IDS_QUERY,
      {
        where: {
          fullText: { contains: "hinterhofgalerie", mode: "insensitive" },
        },
      },
      { as: editor }
    );
    expect(search.errors).toBeUndefined();
    expect(idsOf(search.data?.tours?.tours)).toEqual([id]);
  });

  it("a contributor creates a tour owned by themselves (T-A14)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: contributor.user.id,
      title: { de: "Spaziergang", en: "Stroll" },
      slug: { de: "spaziergang", en: "stroll" },
    });
    const res = await api.gql<ToursData>(
      TOUR_CREATE,
      { data },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().tour.findUnique({
      where: { id: res.data?.tourCreate?.id },
    });
    expect(row).toMatchObject({
      ownerId: contributor.user.id,
      status: DRAFT,
      title_de: "Spaziergang",
    });
  });

  it.each(["user", "anonymous"] as const)(
    "tourCreate as %s is rejected and nothing is written (T-A14)",
    async (who) => {
      const api = await startTestApi();
      const session = who === "user" ? await api.loginAs("user") : undefined;

      const data = createPayload({
        ownerId: getBaseline().users.user.id,
        title: { de: "Verboten", en: "Forbidden" },
        slug: { de: "verboten", en: "forbidden" },
      });
      const res = await api.gql<ToursData>(
        TOUR_CREATE,
        { data },
        { as: session }
      );
      expect(res.errors?.length ?? 0).toBeGreaterThan(0);
      expect(res.data ?? null).toBeNull();
      expect(await testDb().tour.count()).toBe(0);
    }
  );

  it.each([
    ["the same slug_de as another tour", { de: "rundgang", en: "other-walk" }],
    [
      "the same slug_en as another tour",
      { de: "anderer-rundgang", en: "walk" },
    ],
    ["slug.de equal to slug.en", { de: "gleich", en: "gleich" }],
  ] as const)(
    "a slug collision (%s) is rejected with `Slug is not unique` and nothing is written (T-A15)",
    async (_name, slug) => {
      const api = await startTestApi();
      await getFactories().tour({ slug: { de: "rundgang", en: "walk" } });
      const editor = await api.loginAs("editor");

      const data = createPayload({
        ownerId: editor.user.id,
        title: { de: "Neu", en: "New" },
        slug,
      });
      const res = await api.gql<ToursData>(
        TOUR_CREATE,
        { data },
        { as: editor }
      );
      expect(res.data ?? null).toBeNull();
      expect(res.errors?.[0]?.message).toContain("Slug is not unique");
      expect(await testDb().tour.count()).toBe(1);
    }
  );

  it("KB-10101 a contributor's tourCreate with owner.connect of another user creates no tour owned by that user (T-A16)", async () => {
    const api = await startTestApi();
    const other = getBaseline().users.editor.id;
    const contributor = await api.loginAs("contributor");

    const data = createPayload({
      ownerId: other,
      title: { de: "Geschenk", en: "Gift" },
      slug: { de: "geschenk", en: "gift" },
    });
    await api.gql<ToursData>(TOUR_CREATE, { data }, { as: contributor });
    expect(await testDb().tour.count({ where: { ownerId: other } })).toBe(0);
  });

  it("KB-10102 a contributor's tourCreate with status PUBLISHED creates no PUBLISHED tour (T-A17)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const data = {
      ...createPayload({
        ownerId: contributor.user.id,
        title: { de: "Sofort", en: "Instant" },
        slug: { de: "sofort", en: "instant" },
      }),
      status: PUBLISHED,
    };
    await api.gql<ToursData>(TOUR_CREATE, { data }, { as: contributor });
    expect(await testDb().tour.count({ where: { status: PUBLISHED } })).toBe(0);
  });
});
