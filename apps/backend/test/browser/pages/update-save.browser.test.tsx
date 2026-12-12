/**
 * Pages Update screen – the save payload, cache warming after a save and the hero image's alt text
 * rule (modules/Pages/Update.tsx, forms/PageForm.tsx, forms/ValidationSchemas.ts).
 *
 * Already pinned by `apps/backend/test/browser/smoke/admin-content.browser.test.tsx › admin smoke: Pages
 * the Update form loads the page with its hero image and a save resolves` (unchanged save: id, owner,
 * hero image connect and the English meta) and by `form-messages-other/pages.browser.test.tsx` (slug
 * and title messages); not repeated here.
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import type { Locator } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { PagesUpdate } from "~/modules/Pages/Update";
import type { GqlVariables } from "../../support/apollo";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { pageFixture, pageHandlers, pageUpdateRoute } from "../../support/data";
import {
  BUG_ASSERT,
  REQUIRED,
  button,
  chooseStatus,
  heroGroup,
  pageCacheWarmingUrls,
  savedToasts,
  savedToastsAddedSince,
  textbox,
} from "./helpers";
import { present } from "../../support/narrow";

const renderUpdate = (pageData: Record<string, unknown> = pageFixture()) => {
  const fetchSpy = mockWindowFetch();
  const r = renderWithProviders(<PagesUpdate />, {
    ...pageUpdateRoute(),
    user: "editor",
    handlers: pageHandlers({ page: pageData }),
  });
  return Object.assign(r, { fetchSpy });
};

const titleDe = () => textbox("Title (de)");
const lastUpdate = (r: ReturnType<typeof renderUpdate>) =>
  r.apollo.lastCall("pageUpdate")?.variables;
/** The cache-warming requests among the window.fetch calls. */
const warmingCalls = (r: ReturnType<typeof renderUpdate>, urls: string[]) =>
  r.fetchSpy.mock.calls
    .map((c) => String(c[0]))
    .filter((url) => urls.includes(url));

const replaceText = async (
  name: string,
  text: string,
  scope: Pick<Locator, "getByRole"> = page
) => {
  const box = scope.getByRole("textbox", { name, exact: true });
  await userEvent.clear(box);
  await userEvent.type(box, text);
};

describe("Pages Update: save payload", () => {
  it("the save sends the status, both languages of the fields, the owner and the hero image with crop position, alt text and credits AG-PG1", async () => {
    const r = renderUpdate(pageFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Impressum");
    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    await chooseStatus("For review");
    await replaceText("Title (en)", "Legal notice");
    await replaceText("Slug (en)", "legal-notice");
    await replaceText("Meta Description (en)", "About this site");
    await replaceText("Alternative text (de)", "Neuer Alt-Text", heroGroup());
    await replaceText("Copyright information (en)", "New credits", heroGroup());

    const before = savedToasts();
    await button("Update").click();

    await expect.poll(() => r.apollo.callsOf("pageUpdate").length).toBe(1);
    const { id, data } = present(lastUpdate(r), "the pageUpdate call");
    expect(id).toBe(8);
    expect(Object.keys(data).sort()).toEqual([
      "content",
      "heroImage",
      "intro",
      "metaDesc",
      "owner",
      "slug",
      "status",
      "title",
    ]);
    expect(data.status).toBe(PublishStatus.FORREVIEW);
    expect(data.title).toEqual({ de: "Impressum", en: "Legal notice" });
    expect(data.slug).toEqual({ de: "impressum", en: "legal-notice" });
    expect(data.metaDesc).toEqual({ de: "Meta", en: "About this site" });
    expect(Object.keys(data.intro).sort()).toEqual(["de", "en"]);
    expect(Object.keys(data.content).sort()).toEqual(["de", "en"]);
    expect(data.owner).toEqual({ connect: { id: 2 } });
    expect(data.heroImage).toEqual({
      connect: { id: 801 },
      update: {
        cropPosition: 1,
        alt_de: "Neuer Alt-Text",
        alt_en: "Image 801",
        credits_de: "Fotograf 801",
        credits_en: "New credits",
      },
    });
    await expect.poll(savedToastsAddedSince(before)).toBeGreaterThan(0);
    // a page that is not published (before or after) requests no frontend URL
    expect(
      warmingCalls(r, pageCacheWarmingUrls("impressum", "legal-notice"))
    ).toEqual([]);
  });
});

describe("Pages Update: cache warming after saving", () => {
  const urls = pageCacheWarmingUrls("impressum", "imprint");

  it("setting Published and saving requests the 4 frontend URLs of the page AG-PG2c", async () => {
    const r = renderUpdate(pageFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Impressum");

    await chooseStatus("Published");
    await button("Update").click();

    await expect
      .poll(() => lastUpdate(r)?.data.status)
      .toBe(PublishStatus.PUBLISHED);
    await expect.poll(() => warmingCalls(r, urls).length).toBe(4);
    expect(warmingCalls(r, urls)).toEqual(urls);
  });

  it("changing a published page to Draft and saving also requests the frontend URLs AG-PG2", async () => {
    const r = renderUpdate(pageFixture({ status: PublishStatus.PUBLISHED }));
    await expect.element(titleDe()).toHaveValue("Impressum");

    await chooseStatus("Draft");
    await button("Update").click();
    await expect
      .poll(() => lastUpdate(r)?.data.status)
      .toBe(PublishStatus.DRAFT);

    await expect.poll(() => warmingCalls(r, urls).length, BUG_ASSERT).toBe(4);
  });
});

describe("Pages Update: hero image alt text", () => {
  it("a hero image without default-language alt text shows the required message and the page is not saved AG-PG5", async () => {
    const r = renderUpdate(pageFixture({ status: PublishStatus.DRAFT }));
    await expect.element(titleDe()).toHaveValue("Impressum");
    await expect
      .element(page.getByRole("img", { name: "Featured image" }))
      .toBeVisible();

    // both languages are emptied, so the test does not depend on which language the rule treats as default
    await userEvent.clear(
      heroGroup().getByRole("textbox", {
        name: "Alternative text (de)",
        exact: true,
      })
    );
    await userEvent.clear(
      heroGroup().getByRole("textbox", {
        name: "Alternative text (en)",
        exact: true,
      })
    );
    await button("Update").click();

    await expect
      .poll(() => (heroGroup().element().textContent ?? "").includes(REQUIRED))
      .toBe(true);
    expect(r.apollo.callsOf("pageUpdate")).toHaveLength(0);
  });
});

describe("Pages Update: the form after a save", () => {
  const SAVED_TITLE = { de: "Impressum neu", en: "Imprint new" };

  // The save answer carries every field the mutation selects, with __typename: without them Apollo
  // drops the answer and the cached page is never emitted again.
  const renderWithSaveAnswer = () => {
    mockWindowFetch();
    const stored = pageFixture({ __typename: "Page" });
    return renderWithProviders(<PagesUpdate />, {
      ...pageUpdateRoute(),
      user: "editor",
      handlers: {
        ...pageHandlers({ page: stored }),
        pageUpdate: (vars: GqlVariables) => ({
          data: {
            pageUpdate: {
              __typename: "Page",
              id: vars.id,
              title: SAVED_TITLE,
              intro: stored.intro,
              slug: stored.slug,
              content: stored.content,
              status: stored.status,
            },
          },
        }),
      },
    });
  };

  it("a meta description saved together with the title stays when the save answer re-emits the cached page and the next save sends it", async () => {
    const r = renderWithSaveAnswer();
    await expect.element(titleDe()).toHaveValue("Impressum");

    await userEvent.fill(titleDe(), "Impressum neu");
    await userEvent.fill(textbox("Meta Description (en)"), "About this site");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("pageUpdate")).toHaveLength(1);
    await expect
      .poll(() => JSON.stringify(r.apollo.client.cache.extract()))
      .toContain("Imprint new");

    await expect
      .element(textbox("Meta Description (en)"))
      .toHaveValue("About this site");

    await userEvent.fill(titleDe(), "Impressum neu 2");
    await button("Update").click();
    await expect.poll(() => r.apollo.callsOf("pageUpdate")).toHaveLength(2);
    expect(r.apollo.lastCall("pageUpdate")?.variables.data.metaDesc).toEqual({
      de: "Meta",
      en: "About this site",
    });
  });
});
