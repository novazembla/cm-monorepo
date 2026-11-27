/**
 * Location CSV import header definitions (test plan locations round, Appendix B L-IO18).
 * The contract snapshot of the import headers covers only the event headers. Location CSVs
 * written by editors, the initial parse of `POST /import`, the import script and the location
 * export all depend on these exact keys and labels, so the full lists are pinned literally.
 */
import { describe, expect, it } from "vitest";
import {
  dataImportHeadersLocation,
  dataImportRequiredHeadersLocation,
} from "@culturemap/core";

const LOCATION_HEADERS = {
  "title-de": { en: "Title (DE)", de: "Name der Einrichtung (DE)" },
  "title-en": { en: "Title (EN)", de: "Name der Einrichtung (EN)" },
  agency: { en: "Name of Agency", de: "Name des Trägers" },
  "tax-agency-type-1": { en: "Type of Agency (1)", de: "Trägerart (1)" },
  "tax-agency-type-2": { en: "Type of Agency (2)", de: "Trägerart (2)" },
  "tax-type-1": { en: "Type (primary)", de: "Einrichtungsart (primär)" },
  "tax-type-2": { en: "Type (2)", de: "Einrichtungsart (2)" },
  "tax-type-3": { en: "Type (3)", de: "Einrichtungsart (3)" },
  "tax-type-4": { en: "Type (4)", de: "Einrichtungsart (4)" },
  "tax-type-5": { en: "Type (5)", de: "Einrichtungsart (5)" },
  "tax-audience-1": { en: "Audience (1)", de: "Angebote für (1)" },
  "tax-audience-2": { en: "Audience (2)", de: "Angebote für (2)" },
  "tax-audience-3": { en: "Audience (3)", de: "Angebote für (3)" },
  "tax-audience-4": { en: "Audience (4)", de: "Angebote für (4)" },
  "tax-audience-5": { en: "Audience (5)", de: "Angebote für (5)" },
  "tax-audience-6": { en: "Audience (6)", de: "Angebote für (6)" },
  "tax-audience-7": { en: "Audience (7)", de: "Angebote für (7)" },
  "tax-audience-8": { en: "Audience (8)", de: "Angebote für (8)" },
  co: { en: "C/O", de: "C/O" },
  street1: { en: "Street (1)", de: "Straße (1)" },
  street2: { en: "Street (2)", de: "Straße (2)" },
  houseNumber: { en: "House number", de: "Hausnummer" },
  postCode: { en: "Post code", de: "PLZ" },
  city: { en: "City", de: "Ort" },
  phone1: { en: "Telefone number (1)", de: "Telefonnummer (1)" },
  phone2: { en: "Telefone number (2)", de: "Telefonnummer (2)" },
  email1: { en: "E-Mail (1)", de: "E-Mailadresse (1)" },
  email2: { en: "E-Mail (2)", de: "E-Mailadresse (2)" },
  "description-de": { en: "Description (DE)", de: "Kurzbeschreibung (DE)" },
  "description-en": { en: "Description (EN)", de: "Kurzbeschreibung (EN)" },
  "offers-de": { en: "Offers (DE)", de: "Angebotsbeschreibung (DE)" },
  "offers-en": { en: "Offers (EN)", de: "Angebotsbeschreibung (EN)" },
  "accessibility-de": {
    en: "Accessibility Info (DE)",
    de: "Barrierefreiheit (DE)",
  },
  "accessibility-en": {
    en: "Accessibility Info (EN)",
    de: "Barrierefreiheit (EN)",
  },
  website: { en: "Website", de: "Webseite" },
  facebook: { en: "Facebook", de: "Facebook" },
  instagram: { en: "Instagram", de: "Instagram" },
  bluesky: { en: "Bluesky", de: "Bluesky" },
  youtube: { en: "Youtube", de: "Youtube" },
  eventLocationId: {
    en: "Berlin.de Event Location Nummer",
    de: "Berlin.de Veranstaltungsort Nummer",
  },
};

const LOCATION_REQUIRED_HEADERS = {
  title: ["title-de", "title-en"],
  description: ["description-de", "description-en"],
  "tax-type-1": ["tax-type-1"],
  street1: ["street1"],
  houseNumber: ["houseNumber"],
  postCode: ["postCode"],
  city: ["city"],
};

describe("location import header definitions", () => {
  it("dataImportHeadersLocation and dataImportRequiredHeadersLocation hold the exact keys and labels, in order (L-IO18)", () => {
    expect(Object.keys(dataImportHeadersLocation)).toEqual(
      Object.keys(LOCATION_HEADERS)
    );
    expect(dataImportHeadersLocation).toEqual(LOCATION_HEADERS);
    expect(dataImportRequiredHeadersLocation).toEqual(
      LOCATION_REQUIRED_HEADERS
    );
  });

  it("every required location header key is a defined header with an English and a German label (L-IO18)", () => {
    const keys = Object.values(dataImportRequiredHeadersLocation).flat();
    expect(keys.filter((k) => !(k in dataImportHeadersLocation))).toEqual([]);
    const unlabelled = Object.entries(dataImportHeadersLocation).filter(
      ([, l]) => !l.en || !l.de
    );
    expect(unlabelled).toEqual([]);
  });
});
