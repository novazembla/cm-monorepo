/**
 * The refetch indicator of the list screens (events, locations, tours): a column click starts a refetch, the table
 * is dimmed and does not take clicks while the answer is awaited (the old rows stay), and it is live again once the
 * answer arrived with the new rows after a success. After a GraphQL error the screen replaces the table with the read
 * error, so whether the indicator was cleared cannot be seen; those cases pin the error screen only.
 *
 * Targets:
 * - apps/backend/src/modules/Events/Index.tsx, Locations/Index.tsx, Tours/Index.tsx (isRefetching, set on a refetch,
 *   cleared when the list query completes or fails)
 * - apps/backend/src/components/ui/AdminTable.tsx (the "loading" state of the table)
 *
 * The state is read from what a user gets: the table ignores the pointer while it loads (computed style), and the rows.
 * The lists keep module-level caches between mounts, so each case uses its own total count.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";
import { Index as EventsIndex } from "~/modules/Events/Index";
import { Index as LocationsIndex } from "~/modules/Locations/Index";
import { Index as ToursIndex } from "~/modules/Tours/Index";
import { renderWithProviders } from "../../support/render";
import type { GqlHandlerResult } from "../../support/apollo";
import {
  LOCATION_INDEX_ROUTE,
  TOUR_INDEX_ROUTE,
  locationHandlers,
  locationListItem,
  tourHandlers,
  tourListItem,
} from "../../support/data";
import { eventTypeTaxonomy } from "../events/fixtures";

const eventRow = (id: number, title: string) => ({
  id,
  ownerId: 2,
  title: { de: `${title} (de)`, en: title },
  slug: { de: `slug-${id}`, en: `slug-${id}-en` },
  status: PublishStatus.DRAFT,
  description: { de: "", en: "" },
  isFree: false,
  isImported: false,
  meta: {},
  updatedAt: "2030-01-01T10:00:00.000Z",
  dates: [],
});

interface Variant {
  name: string;
  /** The accessible name of the screen's add button, still shown after the error. */
  addLink: string;
  /** The operation name of the list query. */
  operation: string;
  first: RegExp;
  second: RegExp;
  render(
    totalCount: number,
    listHandler: (variables: Record<string, any>) => Promise<GqlHandlerResult>
  ): void;
  answer(
    firstOrSecond: "first" | "second",
    totalCount: number
  ): GqlHandlerResult;
}

const VARIANTS: Variant[] = [
  {
    name: "events",
    addLink: "Add new event",
    operation: "events",
    first: /Jazz night/,
    second: /Opera evening/,
    answer: (which, totalCount) => ({
      data: {
        events: {
          events: [
            eventRow(
              which === "first" ? 1 : 2,
              which === "first" ? "Jazz night" : "Opera evening"
            ),
          ],
          totalCount,
        },
        moduleTaxonomies: [eventTypeTaxonomy()],
      },
    }),
    render: (_total, events) => {
      renderWithProviders(<EventsIndex />, {
        route: "/events",
        path: "/events",
        user: "editor",
        handlers: { events },
      });
    },
  },
  {
    name: "locations",
    addLink: "Add new location",
    operation: "locations",
    first: /House by the lake/,
    second: /North gallery/,
    answer: (which, totalCount) => ({
      data: {
        locations: {
          locations: [
            which === "first"
              ? locationListItem({
                  id: 21,
                  title: { de: "Haus am See", en: "House by the lake" },
                })
              : locationListItem({
                  id: 22,
                  title: { de: "Galerie Nord", en: "North gallery" },
                }),
          ],
          totalCount,
        },
        moduleTaxonomies: [],
      },
    }),
    render: (total, locations) => {
      renderWithProviders(<LocationsIndex />, {
        ...LOCATION_INDEX_ROUTE,
        user: "editor",
        handlers: { ...locationHandlers({ totalCount: total }), locations },
      });
    },
  },
  {
    name: "tours",
    addLink: "Add new tour",
    operation: "tours",
    first: /Walk Mitte/,
    second: /Review tour/,
    answer: (which, totalCount) => ({
      data: {
        tours: {
          tours: [
            which === "first"
              ? tourListItem({
                  id: 31,
                  title: { de: "Rundgang Mitte", en: "Walk Mitte" },
                })
              : tourListItem({
                  id: 33,
                  title: { de: "Prüftour", en: "Review tour" },
                }),
          ],
          totalCount,
        },
      },
    }),
    render: (total, tours) => {
      renderWithProviders(<ToursIndex />, {
        ...TOUR_INDEX_ROUTE,
        user: "editor",
        handlers: { ...tourHandlers({ totalCount: total }), tours },
      });
    },
  },
];

/** The table ignores the pointer (and is dimmed) while the list loads. */
const tableIsLoading = () =>
  getComputedStyle(page.getByRole("table").first().element()).pointerEvents ===
  "none";

/** The first answer comes at once, the second is held until `release()`, and `second` decides what it says. */
const heldSecondAnswer = (
  variant: Variant,
  totalCount: number,
  second: () => GqlHandlerResult
) => {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((ok) => {
    release = ok;
  });
  const handler = async () => {
    calls += 1;
    if (calls === 1) return variant.answer("first", totalCount);
    await gate;
    return second();
  };
  return { handler, release: () => release(), calls: () => calls };
};

describe("List refetch indicator (AD-R)", () => {
  beforeEach(() => {
    window.scrollTo(0, 0);
    document.body.style.paddingTop = "80px";
    return () => {
      document.body.style.paddingTop = "";
    };
  });

  VARIANTS.forEach((variant, index) => {
    it(`the ${variant.name} list is dimmed while a refetch is awaited and live again with the new rows after it (AD-R${index * 2 + 1})`, async () => {
      const totalCount = 7010 + index;
      const held = heldSecondAnswer(variant, totalCount, () =>
        variant.answer("second", totalCount)
      );
      variant.render(totalCount, held.handler);
      await expect
        .element(page.getByRole("row", { name: variant.first }))
        .toBeVisible();
      await expect.poll(tableIsLoading).toBe(false);

      await page.getByRole("columnheader", { name: "Title" }).click();

      await expect.poll(tableIsLoading).toBe(true);
      expect(
        page.getByRole("row", { name: variant.first }).elements()
      ).toHaveLength(1);
      held.release();
      await expect
        .element(page.getByRole("row", { name: variant.second }))
        .toBeVisible();
      await expect.poll(tableIsLoading).toBe(false);
      expect(
        page.getByRole("row", { name: variant.first }).elements()
      ).toHaveLength(0);
    });

    it(`the ${variant.name} list shows its read error and no dimmed table after a refetch answered with a GraphQL error (AD-R${index * 2 + 2})`, async () => {
      const totalCount = 7020 + index;
      const held = heldSecondAnswer(variant, totalCount, () => ({
        errors: [{ message: "Something broke on the server" }],
        data: null,
      }));
      variant.render(totalCount, held.handler);
      await expect
        .element(page.getByRole("row", { name: variant.first }))
        .toBeVisible();
      await expect.poll(tableIsLoading).toBe(false);

      await page.getByRole("columnheader", { name: "Title" }).click();

      await expect.poll(tableIsLoading).toBe(true);
      held.release();
      // the list screen replaces the table with its read error; the rest of the screen stays
      await expect
        .element(
          page.getByText(
            "Something went wrong and the needed information could not be loaded.",
            { exact: false }
          )
        )
        .toBeVisible();
      expect(page.getByRole("table").elements()).toHaveLength(0);
      await expect
        .element(page.getByRole("link", { name: variant.addLink }))
        .toBeVisible();
    });
  });
});
