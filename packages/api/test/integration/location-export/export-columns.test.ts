/**
 * Location XLSX export: column contents (plan Appendix D: L-XLS8–L-XLS14).
 * Term columns read the location taxonomies mapped in the `taxMapping` setting.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import {
  COL,
  COLUMN_COUNT,
  cell,
  clearExportsDir,
  exportRows,
  locationTaxonomies,
  text,
  texts,
} from "./helpers";

// a configured install: `taxMapping` names the location taxonomies the export reads
let tax: Awaited<ReturnType<typeof locationTaxonomies>>;
beforeEach(async () => {
  tax = await locationTaxonomies();
});

const imageUrl = async (id: number) =>
  (
    (await testDb().image.findUnique({ where: { id } }))?.meta as
      | { originalFileUrl?: string }
      | undefined
  )?.originalFileUrl;

describe("location XLSX export: publish state labels", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  const CASES = [
    { status: PublishStatus.DRAFT, name: "DRAFT", en: "Draft", de: "Entwurf" },
    {
      status: PublishStatus.FORREVIEW,
      name: "FORREVIEW",
      en: "For review",
      de: "Zur Kontrolle",
    },
    {
      status: PublishStatus.PUBLISHED,
      name: "PUBLISHED",
      en: "Published",
      de: "Publiziert",
    },
    {
      status: PublishStatus.REJECTED,
      name: "REJECTED",
      en: "Rejected",
      de: "Zurückgewiesen",
    },
    {
      status: PublishStatus.TRASHED,
      name: "TRASHED",
      en: "Trashed",
      de: "Gelöscht",
    },
  ];

  it.each(["en", "de"] as const)(
    "labels DRAFT, FORREVIEW, PUBLISHED, REJECTED and TRASHED in the export language (%s) (L-XLS8)",
    async (lang) => {
      const f = getFactories();
      const created = [];
      for (const c of CASES)
        created.push({ ...c, id: (await f.location({ status: c.status })).id });

      const { byId } = await exportRows(lang);

      expect(
        Object.fromEntries(
          created.map((c) => [c.name, text(byId.get(c.id), COL.status)])
        )
      ).toEqual(Object.fromEntries(CASES.map((c) => [c.name, c[lang]])));
    }
  );

  it('[BUG] KB-808 IMPORTED and IMPORTEDWARNINGS are labelled "Imported" / "Imported with warnings" (DE "Importiert" / "Importiert mit Warnung(en)") (L-XLS9)', async () => {
    const f = getFactories();
    const imported = await f.location({ status: PublishStatus.IMPORTED });
    const warnings = await f.location({
      status: PublishStatus.IMPORTEDWARNINGS,
    });

    const en = await exportRows("en");
    const de = await exportRows("de");

    expect({
      en: [
        text(en.byId.get(imported.id), COL.status),
        text(en.byId.get(warnings.id), COL.status),
      ],
      de: [
        text(de.byId.get(imported.id), COL.status),
        text(de.byId.get(warnings.id), COL.status),
      ],
    }).toEqual({
      en: ["Imported", "Imported with warnings"],
      de: ["Importiert", "Importiert mit Warnung(en)"],
    });
  });

  it('[BUG] KB-809 DELETED and SUGGESTION locations get their own publish-state labels, not "Unknown" (EN and DE) (L-XLS10)', async () => {
    const f = getFactories();
    const deleted = await f.location({ status: PublishStatus.DELETED });
    const suggestion = await f.location({ status: PublishStatus.SUGGESTION });
    const published = await f.location({ status: PublishStatus.PUBLISHED });

    for (const lang of ["en", "de"] as const) {
      const { byId } = await exportRows(lang);
      const labels = {
        deleted: text(byId.get(deleted.id), COL.status),
        suggestion: text(byId.get(suggestion.id), COL.status),
        published: text(byId.get(published.id), COL.status),
      };
      expect(labels.deleted, `${lang} DELETED`).not.toMatch(
        /^(Unknown|Unbekannt|)$/
      );
      expect(labels.suggestion, `${lang} SUGGESTION`).not.toMatch(
        /^(Unknown|Unbekannt|)$/
      );
      expect(
        new Set(Object.values(labels)).size,
        `${lang} labels distinct`
      ).toBe(3);
    }
  });
});

describe("location XLSX export: content columns", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it("[BUG] KB-810 description, offers and accessibility cells have no trailing newlines (L-XLS11)", async () => {
    const loc = await getFactories().location({
      description: {
        de: "<p>Erster Absatz</p><p>Zweiter Absatz</p>",
        en: "<p>Only paragraph</p>",
      },
    });
    await testDb().location.update({
      where: { id: loc.id },
      data: {
        offers_de: "<p>Führungen<br/>Workshops</p>",
        offers_en: "<p>Guided tours</p>",
        accessibilityInformation_de: "<p>Rampe am Eingang</p>",
        accessibilityInformation_en: "<p>Ramp at the entrance</p><p>Lift</p>",
      },
    });

    const row = (await exportRows("en")).byId.get(loc.id);

    expect({
      descriptionDe: text(row, COL.descriptionDe),
      descriptionEn: text(row, COL.descriptionEn),
      offersDe: text(row, COL.offersDe),
      offersEn: text(row, COL.offersEn),
      accessibilityDe: text(row, COL.accessibilityDe),
      accessibilityEn: text(row, COL.accessibilityEn),
    }).toEqual({
      descriptionDe: "Erster Absatz\n\nZweiter Absatz",
      descriptionEn: "Only paragraph",
      offersDe: "Führungen\nWorkshops",
      offersEn: "Guided tours",
      accessibilityDe: "Rampe am Eingang",
      accessibilityEn: "Ramp at the entrance\n\nLift",
    });
  });

  it("Type 1 is the primary term, Types 2–5 the other type terms; agency and audience columns hold their taxonomies' terms (L-XLS12)", async () => {
    const f = getFactories();
    const { type, audience, agency } = tax;
    const t = type.terms.map((x) => x.id);
    const loc = await f.location({
      // primary term "Bühne" (second type term), stored in terms and primaryTerms as the admin form does
      terms: [
        ...t,
        ...audience.terms.map((x) => x.id),
        ...agency.terms.map((x) => x.id),
      ],
      primaryTerms: [t[1]],
    });
    await testDb().location.update({
      where: { id: loc.id },
      data: { agency: "Bezirksamt Mitte" },
    });
    const bare = await f.location();

    const en = await exportRows("en");
    const de = await exportRows("de");
    const rowEn = en.byId.get(loc.id);
    const rowDe = de.byId.get(loc.id);

    expect(text(rowEn, COL.agency)).toBe("Bezirksamt Mitte");
    expect(texts(rowEn, COL.agencyType1, 2)).toEqual(["Public", "Non-profit"]);
    expect(texts(rowDe, COL.agencyType1, 2)).toEqual([
      "Öffentlich",
      "Gemeinnützig",
    ]);
    // five type columns: primary first, then the first four other type terms (the sixth is not exported)
    expect(texts(rowEn, COL.type1, 5)).toEqual([
      "Stage",
      "Museum",
      "Library",
      "Gallery",
      "Cinema",
    ]);
    expect(texts(rowDe, COL.type1, 5)).toEqual([
      "Bühne",
      "Museum",
      "Bibliothek",
      "Galerie",
      "Kino",
    ]);
    expect(texts(rowEn, COL.audience1, 4)).toEqual([
      "Children",
      "Teenagers",
      "Families",
      "Seniors",
    ]);
    expect(texts(rowDe, COL.audience1, 4)).toEqual([
      "Kinder",
      "Jugendliche",
      "Familien mit Kindern",
      "Senioren und Seniorinnen",
    ]);

    const bareRow = en.byId.get(bare.id);
    expect(texts(bareRow, COL.agency, 12)).toEqual(Array(12).fill(""));
  });

  it("address, contact, social media, berlin.de location number, longitude and latitude columns (L-XLS13)", async () => {
    const loc = await getFactories().location({
      lat: 52.5163,
      lng: 13.3777,
      eventLocationId: 36866,
      address: {
        co: "Kulturverein e.V.",
        street1: "Unter den Linden",
        street2: "Hinterhaus",
        houseNumber: "4a",
        postCode: "10117",
        city: "Berlin",
      },
      contactInfo: {
        phone1: "+49 30 1234",
        phone2: "+49 30 5678",
        email1: "info@example.org",
        email2: "presse@example.org",
      },
      socialMedia: {
        website: "https://example.org",
        facebook: "https://facebook.com/example",
        instagram: "https://instagram.com/example",
        twitter: "https://twitter.com/example",
        youtube: "https://youtube.com/example",
      },
    });

    const { byId } = await exportRows("en");
    const row = byId.get(loc.id);

    expect([cell(row, COL.lng), cell(row, COL.lat)]).toEqual([
      13.3777, 52.5163,
    ]);
    expect(texts(row, COL.co, 6)).toEqual([
      "Kulturverein e.V.",
      "Unter den Linden",
      "Hinterhaus",
      "4a",
      "10117",
      "Berlin",
    ]);
    expect(texts(row, COL.phone1, 4)).toEqual([
      "+49 30 1234",
      "+49 30 5678",
      "info@example.org",
      "presse@example.org",
    ]);
    expect(texts(row, COL.website, 5)).toEqual([
      "https://example.org",
      "https://facebook.com/example",
      "https://instagram.com/example",
      "https://twitter.com/example",
      "https://youtube.com/example",
    ]);
    expect(text(row, COL.eventLocationId)).toBe("36866");
  });

  it("Featured image is the hero image URL and Further images 1–10 the gallery image URLs; the eleventh is not exported (L-XLS14)", async () => {
    const f = getFactories();
    const loc = await f.location({ heroImage: true, images: 11 });
    const without = await f.location();
    const heroUrl = await imageUrl(loc.heroImage!.id);
    const galleryUrls = [];
    for (const img of loc.images) galleryUrls.push(await imageUrl(img.id));
    expect(heroUrl).toMatch(/^http/);

    const { byId } = await exportRows("en");
    const row = byId.get(loc.id);

    expect(text(row, COL.featuredImage)).toBe(heroUrl);
    expect(texts(row, COL.furtherImage1, 10)).toEqual(galleryUrls.slice(0, 10));
    expect(row?.length ?? 0).toBeLessThanOrEqual(COLUMN_COUNT);
    expect(texts(byId.get(without.id), COL.featuredImage, 11)).toEqual(
      Array(11).fill("")
    );
  });
});
