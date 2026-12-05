/**
 * Page helpers and seed scenarios for the Locations journeys (not a spec file).
 * Selectors: role + accessible name, then label, then visible text.
 *
 * Navigation rule (as in the Events journeys): after login the journeys navigate inside the
 * SPA. "After reload" = leave the screen and open it again; every Locations screen re-queries
 * the API. A full page load right after login sometimes loses the session.
 */
import { expect, type Page, type Route } from "@playwright/test";
import type { Baseline } from "../../../packages/api/test/support/baseline";
import { berlin } from "../../../packages/api/test/support/berlin-time";
import {
  PublishStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";
import { sidebarLink, totalCount } from "../events/helpers";
import { e2eDb } from "../../support/db";

export {
  checkFilter,
  chooseInSelect,
  downloadExportTitles,
  enterSpaUrl,
  filterApply,
  filterReset,
  filterToggle,
  savedToast,
  sidebarLink,
  totalCount,
} from "../events/helpers";

/** A full address: the location form requires street 1, house number, post code and city. */
export const ADDRESS = {
  street1: "Unter den Linden",
  houseNumber: "1",
  postCode: "10117",
  city: "Berlin",
};

/**
 * A location as the admin app stores it: full address and `agency` "" (the Create and Update
 * forms send the empty Agency field as ""; the factory leaves the column NULL, as the public
 * suggestion does). Use it for every location a journey saves through the update form.
 */
export async function adminLocation(
  f: Factories,
  o: Parameters<Factories["location"]>[0] = {}
) {
  const loc = await f.location({ address: ADDRESS, ...o });
  await e2eDb().location.update({
    where: { id: loc.id },
    data: { agency: "" },
  });
  return loc;
}

/** Data rows of the Locations list (every data row has an "Edit location" action). */
export const locationRows = (page: Page) =>
  page
    .getByRole("row")
    .filter({ has: page.getByRole("link", { name: "Edit location" }) });

export const locationRow = (page: Page, title: string) =>
  locationRows(page).filter({ hasText: title });

export const locationRowById = (page: Page, id: number) =>
  locationRows(page).filter({
    has: page.getByRole("cell", { name: String(id), exact: true }),
  });

/** Title cells of the list, in table order, matching the given pattern. */
export const titleCells = (page: Page, pattern: RegExp) =>
  page.getByRole("cell", { name: pattern });

export const titleDe = (page: Page) =>
  page.getByRole("textbox", { name: "Title (de)", exact: true });
export const updateButton = (page: Page) =>
  page.getByRole("button", { name: "Update", exact: true });

export async function openLocationsList(page: Page, expectedTotal?: number) {
  await sidebarLink(page, "Locations").click();
  await expect(page).toHaveURL(/\/locations$/);
  if (expectedTotal !== undefined)
    await expect(totalCount(page, expectedTotal)).toBeVisible();
  else await expect(page.getByText(/^Total count: \d+$/)).toBeVisible();
}

/** Locations list → row (by Id cell) → "Edit location"; waits for the update form. */
export async function openLocationFromList(
  page: Page,
  title: string,
  id: number
) {
  await locationRowById(page, id)
    .getByRole("link", { name: "Edit location" })
    .click();
  await expect(page).toHaveURL(new RegExp(`/locations/update/${id}$`));
  await expect(titleDe(page)).toHaveValue(title);
}

/** Sidebar → Locations → row → update form. */
export async function openLocationForEdit(
  page: Page,
  title: string,
  id: number
) {
  await openLocationsList(page);
  await openLocationFromList(page, title, id);
}

/**
 * Pin the order of the two `locations` responses that a change back to the unfiltered list
 * triggers ("Reset" in the filter panel, emptying the keyword): the list sends the unfiltered
 * query and a second one that still carries the old filter; the last response wins (the
 * shared list race). "stale-first" holds the unfiltered response until the stale one has been
 * delivered (the order under which the list is right). A held response is released after 3 s.
 */
export async function withUnfilterResponseOrder(
  page: Page,
  run: () => Promise<void>
) {
  let markStale!: () => void;
  const staleDelivered = new Promise<void>((r) => (markStale = r));
  const released = (p: Promise<void>) =>
    Promise.race([p, new Promise<void>((r) => setTimeout(r, 3_000))]);

  const handler = async (route: Route) => {
    let body:
      | { operationName?: string; variables?: { where?: unknown } }
      | undefined;
    try {
      body = route.request().postDataJSON();
    } catch {
      body = undefined;
    }
    if (body?.operationName !== "locations") return route.fallback();
    const fresh = body.variables?.where == null;
    if (fresh) await released(staleDelivered);
    const response = await route.fetch();
    await route.fulfill({ response });
    if (!fresh) markStale();
  };
  await page.route("**/graphql", handler);
  try {
    await run();
  } finally {
    await page.unroute("**/graphql", handler);
  }
}

const HOUR = 3_600_000;
/** All seeded updatedAt values lie in June 2025, so rows saved during a test sort above them. */
const SEED_UPDATED_AT = berlin("2025-06-01 08:00").getTime();
export const seededAt = (h: number) => new Date(SEED_UPDATED_AT + h * HOUR);
const pad = (n: number) => String(n).padStart(2, "0");

/**
 * A location taxonomy "Einrichtungsart" / "Type of institution" with the terms
 * Museum/Museum, Galerie/Gallery, Bühne/Stage (English names are shown in the English UI).
 */
export async function locationTypeTaxonomy(
  f: Factories,
  o: { isRequired?: boolean } = {}
) {
  const tax = await f.taxonomy({
    name: "Einrichtungsart",
    nameEn: "Type of institution",
    modules: ["location"],
    isRequired: o.isRequired ?? false,
    terms: [
      { name: "Museum", nameEn: "Museum" },
      { name: "Galerie", nameEn: "Gallery" },
      { name: "Bühne", nameEn: "Stage" },
    ],
  });
  const [museum, galerie, buehne] = tax.terms;
  return { id: tax.id, museum, galerie, buehne };
}

/**
 * The location keys of the `taxMapping` setting as a configured install has them (the location
 * import and export read their term taxonomies from it): type of institution, target audience
 * and type of organisation, next to the baseline's event type. Pass the journey's type taxonomy
 * if it has one; otherwise an empty one is created. The audience and agency taxonomies have no
 * terms. The taxonomies show up in the Locations screens, so a journey that does not need them
 * on screen calls this right before the job runs.
 */
export async function mapLocationTaxonomies(
  f: Factories,
  base: Baseline,
  o: { typeId?: number } = {}
) {
  const typeId =
    o.typeId ??
    (
      await f.taxonomy({
        name: "Einrichtungsart",
        nameEn: "Type of institution",
        modules: ["location"],
        terms: [],
      })
    ).id;
  const audience = await f.taxonomy({
    name: "Angebote für",
    nameEn: "Offers for",
    modules: ["location"],
    terms: [],
  });
  const agency = await f.taxonomy({
    name: "Trägerart",
    nameEn: "Type of agency",
    modules: ["location"],
    terms: [],
  });
  await f.setting({
    key: "taxMapping",
    json: {
      eventType: String(base.eventType.taxonomyId),
      typeOfInstitution: String(typeId),
      targetAudience: String(audience.id),
      typeOfOrganisation: String(agency.id),
    },
  });
}

export interface ListLocation {
  id: number;
  n: number;
  title: string;
  status: number;
  termName: "Museum" | "Galerie" | "Bühne";
  updatedAt: Date;
}

/**
 * 35 locations owned by the editor. Location n (1..35):
 * - title "Kunsthaus nn" for n <= 3, otherwise "Listort nn";
 * - status SUGGESTION if n % 6 === 0 (5), else DRAFT if n % 5 === 0 (6), else PUBLISHED (24);
 * - one "Einrichtungsart" term: Museum if n % 3 === 0, Galerie if n % 3 === 1, Bühne if n % 3 === 2;
 * - a full address; updatedAt = 2025-06-01 08:00 Berlin + n hours (newest: n = 35).
 */
export async function locationsList35(f: Factories) {
  const tax = await locationTypeTaxonomy(f);
  const locations: ListLocation[] = [];
  for (let n = 1; n <= 35; n++) {
    const title = n <= 3 ? `Kunsthaus ${pad(n)}` : `Listort ${pad(n)}`;
    const status =
      n % 6 === 0
        ? PublishStatus.SUGGESTION
        : n % 5 === 0
          ? PublishStatus.DRAFT
          : PublishStatus.PUBLISHED;
    const term =
      n % 3 === 0 ? tax.museum : n % 3 === 1 ? tax.galerie : tax.buehne;
    const updatedAt = seededAt(n);
    const { id } = await f.location({
      title,
      slug: { de: `listort-${pad(n)}`, en: `listort-${pad(n)}-en` },
      status,
      address: ADDRESS,
      terms: [term.id],
      updatedAt,
    });
    locations.push({
      id,
      n,
      title,
      status,
      termName: term.name_de as ListLocation["termName"],
      updatedAt,
    });
  }
  const newestFirst = [...locations]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map((l) => l.title);
  return {
    tax,
    locations,
    newestFirst,
    titles: (pred: (l: ListLocation) => boolean) =>
      locations.filter(pred).map((l) => l.title),
    byTitle: (title: string) => {
      const l = locations.find((x) => x.title === title);
      if (!l) throw new Error(`locationsList35: no location "${title}"`);
      return l;
    },
  };
}

/**
 * Locations of three owners (L-P7, L-P14):
 * - editor: "Editor Museum" (PUBLISHED), "Editor Entwurf" (DRAFT)
 * - contributor: "Beitrag Ort Eins" (DRAFT), "Beitrag Ort Zwei" (FORREVIEW)
 * - administrator: "Admin Galerie" (PUBLISHED)
 */
export async function locationsMixedOwners(f: Factories, base: Baseline) {
  const { editor, contributor, administrator } = base.users;
  const mk = (title: string, ownerId: number, status: number, h: number) =>
    adminLocation(f, { title, ownerId, status, updatedAt: seededAt(h) });
  const editorLocs = [
    await mk("Editor Museum", editor.id, PublishStatus.PUBLISHED, 1),
    await mk("Editor Entwurf", editor.id, PublishStatus.DRAFT, 2),
  ];
  const contributorLocs = [
    await mk("Beitrag Ort Eins", contributor.id, PublishStatus.DRAFT, 3),
    await mk("Beitrag Ort Zwei", contributor.id, PublishStatus.FORREVIEW, 4),
  ];
  const adminLocs = [
    await mk("Admin Galerie", administrator.id, PublishStatus.PUBLISHED, 5),
  ];
  return {
    editor: {
      ids: editorLocs.map((l) => l.id),
      titles: ["Editor Museum", "Editor Entwurf"],
    },
    contributor: {
      ids: contributorLocs.map((l) => l.id),
      titles: ["Beitrag Ort Eins", "Beitrag Ort Zwei"],
    },
    administrator: {
      ids: adminLocs.map((l) => l.id),
      titles: ["Admin Galerie"],
    },
  };
}
