import dotenv from "dotenv";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import type * as Prisma from "../generated/prisma/client.js";
import isEmail from "is-email";
import isUrl from "is-url";
import minimist from "minimist";

import { getApiConfig } from "../config/index.js";
import { createPrismaClient } from "../db/client.js";
import {
  dataImportHeadersLocation,
  dataImportRetiredHeadersLocation,
  dataImportTaxonomyKeys,
  dataImportRequiredHeadersLocation,
  PublishStatus,
  caslSubject,
} from "@culturemap/core";

import logger from "../services/serviceLogging.js";
import { slugify, convertToHtml, awaitTimeout } from "../utils/index.js";
import {
  claimImportRun,
  importSlugs,
  importStatus,
  importStatusOnUpdate,
  importTermsOnUpdate,
  mapKeyToHeader,
  rowHasValue,
  rowValue,
  runImportJob,
  termLookupByName,
} from "./lib/importRun.js";
import type { ImportRow, ImportRowContext } from "./lib/importRun.js";
import { loadMappedTaxonomies, runJobCli } from "./lib/jobRun.js";

import {
  geocodingGetAddressCandidates,
  geocodingGetBestMatchingLocation,
} from "../utils/geocoding/index.js";

import { daoSharedGenerateFullText } from "../dao/shared.js";

dotenv.config({ quiet: true });

/** What the rows of one run share; built once, before the first row. */
interface LocationImportSetup {
  termsType: Record<string, Prisma.Term>;
  termsTargetAudience: Record<string, Prisma.Term>;
  termsInstitutionType: Record<string, Prisma.Term>;
}

const getTranslatedHeader = (key: string, language: string) => {
  return dataImportHeadersLocation?.[key]?.[language]
    ? `${dataImportHeadersLocation[key][language]}`
    : key;
};

/**
 * The terms the row names in the taxonomy columns. A value that names no term is dropped
 * and counted in `unknown`; with `logWarnings` it is also reported.
 */
const getTermsOfRow = (
  c: ImportRowContext<LocationImportSetup>,
  row: ImportRow,
  rowIndex: number,
  logWarnings: boolean,
  primaryTermKey?: string
) => {
  const { state, mapping, setup } = c;
  let unknown = 0;

  const terms = dataImportTaxonomyKeys.reduce(
    (acc, key) => {
      if (primaryTermKey && primaryTermKey !== key) return acc;

      const headerKey = mapKeyToHeader(state, mapping, key);

      if (!headerKey) return acc;

      const value =
        row[headerKey] && row[headerKey].trim() !== ""
          ? slugify(row[headerKey].trim().toLowerCase())
          : undefined;

      if (value) {
        let term: { id: number; taxonomyId: number } | undefined;

        if (key.indexOf("tax-type") > -1) term = setup.termsType[value];

        if (key.indexOf("tax-audience") > -1)
          term = setup.termsTargetAudience[value];

        if (key.indexOf("tax-agency") > -1)
          term = setup.termsInstitutionType[value];

        if (term?.id) {
          acc.push({
            id: term.id,
            taxonomyId: term.taxonomyId,
          });
        } else {
          unknown += 1;
          if (logWarnings)
            state.warnings.push(
              state.t(
                `Unbekannter Begriff: "${row[headerKey]}" in Zeile #${
                  row["###"] ?? rowIndex
                } Spalte "${getTranslatedHeader(key, state.lang)}"`,
                `Unknown term: "${row[headerKey]}" in row #${
                  row["###"] ?? rowIndex
                } column "${getTranslatedHeader(key, state.lang)}"`
              )
            );
        }
      }

      return acc;
    },
    [] as { id: number; taxonomyId: number }[]
  );

  return { terms, unknown };
};

const processDataImportedRow = async (
  c: ImportRowContext<LocationImportSetup>,
  row: ImportRow,
  rowIndex: number
) => {
  const { prisma, state, mapping, ownerId, ability } = c;

  try {
    const value = (key: string) => rowValue(state, mapping, row, key);
    const rowRef = row["###"];

    let titleDe = value("title-de");
    let titleEn = value("title-en");

    if (titleDe === "" && titleEn !== "") titleDe = titleEn;

    if (titleEn === "" && titleDe !== "") titleEn = titleDe;

    if (!titleDe) {
      state.warnings.push(
        state.t(
          `Üebrspringe leere Zeile ${rowRef ? `#${rowRef}` : rowIndex}`,
          `Skipping empty row ${rowRef ? `#${rowRef}` : rowIndex}`
        )
      );
      return;
    }

    const found = await prisma.location.findFirst({
      where: {
        title_de: titleDe,
        title_en: titleEn,
      },
      include: { terms: { select: { id: true, taxonomyId: true } } },
    });
    const { terms: storedTerms = [], ...locationFields } = found ?? {};
    let locationInDb = found ? (locationFields as Prisma.Location) : null;

    // the import owner's rights decide, not those of the script: a row changes
    // only the locations the owner may update, and creates only what they may create
    if (
      locationInDb &&
      !(
        ability.can("update", caslSubject("Location", locationInDb)) &&
        ability.can(
          "update",
          caslSubject("Location", {
            ...locationInDb,
            status: PublishStatus.IMPORTED,
          }),
          "status"
        )
      )
    )
      throw new Error("Access denied");

    if (
      !locationInDb &&
      !(
        ability.can(
          "create",
          caslSubject("Location", { ownerId, status: PublishStatus.IMPORTED })
        ) &&
        ability.can(
          "create",
          caslSubject("Location", { ownerId, status: PublishStatus.IMPORTED }),
          "status"
        )
      )
    )
      throw new Error("Access denied");

    const evntLocationId = value("eventLocationId");

    const primaryTerm = getTermsOfRow(
      c,
      row,
      rowIndex,
      false,
      "tax-type-1"
    ).terms;
    const termsOfRow = getTermsOfRow(c, row, rowIndex, true);
    let terms = termsOfRow.terms;

    const getShareDataValue = (
      key: string,
      valueInDb: string | null | undefined,
      asHtml?: boolean
    ): string => {
      if (rowHasValue(state, mapping, row, key)) {
        logger.info(`key exitst, ${key}`);
        if (asHtml) {
          logger.info(`html, ${convertToHtml(value(key))}`);
          return convertToHtml(value(key));
        } else {
          logger.info(`non ${value(key)}`);
          return value(key);
        }
      } else {
        logger.info(`fallback, ${valueInDb}, ${""}`);
        return valueInDb ?? "";
      }
    };

    // the JSON columns hold the strings the admin forms store
    const stored = locationInDb as {
      address?: Record<string, string | undefined> | null;
      contactInfo?: Record<string, string | undefined> | null;
      socialMedia?: Record<string, string | undefined> | null;
    } | null;

    const content = {
      title_de: titleDe,
      title_en: titleEn,
      agency: getShareDataValue("agency", locationInDb?.agency),
      eventLocationId: evntLocationId
        ? parseInt(evntLocationId, 10)
        : undefined,
      address: {
        co: getShareDataValue("co", stored?.address?.co),
        street1: getShareDataValue("street1", stored?.address?.street1),
        street2: getShareDataValue("street2", stored?.address?.street2),
        houseNumber: getShareDataValue(
          "houseNumber",
          stored?.address?.houseNumber
        ),
        city: getShareDataValue("city", stored?.address?.city),
        postCode: getShareDataValue("postCode", stored?.address?.postCode),
      },
      contactInfo: {
        email1: getShareDataValue("email1", stored?.contactInfo?.email1),
        email2: getShareDataValue("email2", stored?.contactInfo?.email2),
        phone1: getShareDataValue("phone1", stored?.contactInfo?.phone1),
        phone2: getShareDataValue("phone2", stored?.contactInfo?.phone2),
      },
      socialMedia: {
        // the column is replaced as a whole: keys without a field any more (a stored twitter link) stay
        ...stored?.socialMedia,
        facebook: getShareDataValue("facebook", stored?.socialMedia?.facebook),
        bluesky: getShareDataValue("bluesky", stored?.socialMedia?.bluesky),
        instagram: getShareDataValue(
          "instagram",
          stored?.socialMedia?.instagram
        ),
        youtube: getShareDataValue("youtube", stored?.socialMedia?.youtube),
        website: getShareDataValue("website", stored?.socialMedia?.website),
      },
      description_de: getShareDataValue(
        "description-de",
        locationInDb?.description_de,
        true
      ),
      description_en: getShareDataValue(
        "description-en",
        locationInDb?.description_en,
        true
      ),
      offers_de: getShareDataValue("offers-de", locationInDb?.offers_de, true),
      offers_en: getShareDataValue("offers-en", locationInDb?.offers_en, true),
      accessibilityInformation_de: getShareDataValue(
        "accessibility-de",
        locationInDb?.accessibilityInformation_de,
        true
      ),
      accessibilityInformation_en: getShareDataValue(
        "accessibility-en",
        locationInDb?.accessibilityInformation_en,
        true
      ),
      importedLocationHash: "",
    };

    const socialMediaKeys = [
      "facebook",
      "bluesky",
      "instagram",
      "youtube",
      "website",
    ];

    let hasWarnings = false;

    // a term the row names but the taxonomy does not know
    if (termsOfRow.unknown > 0) hasWarnings = true;

    if (
      content.contactInfo.email1 !== "" &&
      !isEmail(content.contactInfo.email1)
    )
      hasWarnings = true;

    if (
      content.contactInfo.email2 !== "" &&
      !isEmail(content.contactInfo.email2)
    )
      hasWarnings = true;

    socialMediaKeys.forEach((key) => {
      const socialLinks = content.socialMedia as Record<string, string>;

      if (socialLinks[key] !== "" && !isUrl(socialLinks[key]))
        hasWarnings = true;
    });

    if (Array.isArray(primaryTerm) && primaryTerm.length > 0) {
      terms = primaryTerm.reduce((acc, term) => {
        if (!acc.find((t) => t.id === term.id)) acc.push(term);
        return acc;
      }, terms);
    }

    const fullTextFields = [
      "title",
      "slug",
      "description",
      "offers",
      "accessibilityInformation",
    ];

    if (locationInDb?.id) {
      // the terms of the taxonomies the row names replace the stored ones; every other term stays
      const rowTerms = new Map<number, number[]>();
      for (const term of terms)
        rowTerms.set(term.taxonomyId, [
          ...new Set([...(rowTerms.get(term.taxonomyId) ?? []), term.id]),
        ]);

      let data: Prisma.Prisma.LocationUpdateInput = {
        ...content,
        terms: importTermsOnUpdate(storedTerms, rowTerms, "whenRowNamesOne"),
        ...(Array.isArray(primaryTerm) && primaryTerm.length > 0
          ? {
              primaryTerms: {
                set: {
                  id: primaryTerm[0].id,
                },
              },
            }
          : {}),
        fullText: daoSharedGenerateFullText(
          {
            ...content,
            slug_de: locationInDb.slug_de,
            slug_en: locationInDb.slug_en,
          },
          fullTextFields,
          fullTextFields
        ),
      };
      const testAddress = (locationInDb.address ?? {}) as Record<
        string,
        unknown
      >;
      const addressChanged = (
        ["street1", "street2", "houseNumber", "postCode", "city"] as const
      ).some((key) => testAddress[key] !== content.address[key]);
      if (addressChanged) {
        const geoCodeCandidates = await geocodingGetAddressCandidates(
          content.address,
          prisma
        );
        const point = geocodingGetBestMatchingLocation(
          geoCodeCandidates,
          content.address.postCode
        );
        data = {
          ...data,
          lat: point.lat,
          lng: point.lng,
          geoCodingInfo: geoCodeCandidates,
        };
        hasWarnings = true;
        state.warnings.push(
          state.t(
            `Geocoding: Kartenpunkt ID: (${locationInDb?.id}) - Zeile #${
              rowRef ?? rowIndex
            } die Addresse hat sich geändert bitte überprüfen Sie das Resultat`,
            `Geocoding: location ID: (${locationInDb?.id}) - row #${
              rowRef ?? rowIndex
            } address change please check geo coding result`
          )
        );
      }
      const updated = await prisma.location.update({
        data: {
          ...data,
          // an editor's status stays; a changed address still sends the location to review
          status: importStatusOnUpdate(
            locationInDb.status,
            hasWarnings,
            addressChanged
          ),
        },
        where: {
          id: locationInDb.id,
        },
      });
      locationInDb = updated;

      if (locationInDb?.id) {
        state.log.push(
          state.t(
            `Kartenpunkt Id ${locationInDb.id} aktualisiert`,
            `Updated location id ${locationInDb.id}`
          )
        );
      } else {
        state.errors.push(
          state.t(
            `Konnte neuen Kartenpunkt für "${content.title_de}" nicht erstellen`,
            `Failed to create new location ${content.title_de}`
          )
        );
      }
    } else {
      const geoCodeCandidates = await geocodingGetAddressCandidates(
        content.address,
        prisma
      );

      const point = geocodingGetBestMatchingLocation(
        geoCodeCandidates,
        content.address.postCode
      );

      const data = {
        owner: {
          connect: {
            id: ownerId,
          },
        },
        ...content,
        ...importSlugs(titleDe, titleEn),
        ...(terms.length > 0
          ? {
              terms: {
                connect: terms.map((t) => ({ id: t.id })),
              },
            }
          : {}),
        ...(Array.isArray(primaryTerm) && primaryTerm.length > 0
          ? {
              primaryTerms: {
                connect: {
                  id: primaryTerm[0].id,
                },
              },
            }
          : {}),
        lat: point.lat,
        lng: point.lng,
        geoCodingInfo: geoCodeCandidates,
      };

      if (!point?.lat || !point.lng) hasWarnings = true;

      locationInDb = await prisma.location.create({
        data: {
          ...data,
          status: importStatus(hasWarnings),
          fullText: daoSharedGenerateFullText(
            data,
            fullTextFields,
            fullTextFields
          ),
        },
      });

      if (locationInDb?.id) {
        state.log.push(
          state.t(
            `Neuer Kartenpunkt mit der ID ${locationInDb.id} erstellt`,
            `Created new location with id ${locationInDb.id}`
          )
        );
        if (!point?.lat || !point.lng) {
          state.warnings.push(
            state.t(
              `Geocoding: Kartenpunkt ID: (${locationInDb?.id}) - Zeile #${
                rowRef ?? rowIndex
              } konnte Adresse nicht auflösen`,
              `Geocoding: Location ID: (${locationInDb?.id}) - row #${
                rowRef ?? rowIndex
              } could not find location on map`
            )
          );
        }
      } else {
        state.errors.push(
          state.t(
            `Kartenpunkt für "${content.title_de}" konnte nicht erstellt werden`,
            `Failed to create new location ${content.title_de}`
          )
        );
      }
    }

    // test validity of certain rows ..,
    if (
      content.contactInfo.email1 !== "" &&
      !isEmail(content.contactInfo.email1)
    )
      state.warnings.push(
        state.t(
          `Falsche Email Addresse: Kartenpunkt ID: (${
            locationInDb?.id
          }) - Zeile #${
            rowRef ?? rowIndex
          } Email Addresse (1) ist nicht korrekt`,
          `Invalid email: location ID: (${locationInDb?.id}) - row #${
            rowRef ?? rowIndex
          } Email (1) is not valid email address`
        )
      );
    if (
      content.contactInfo.email2 !== "" &&
      !isEmail(content.contactInfo.email2)
    )
      state.warnings.push(
        state.t(
          `Falsche Email Addresse: Kartenpunkt ID: (${
            locationInDb?.id
          }) - Zeile #${
            rowRef ?? rowIndex
          } Email Addresse (2) ist nicht korrekt`,
          `Invalid email: location ID: (${locationInDb?.id}) - row #${
            rowRef ?? rowIndex
          } Email (2) is not valid email address`
        )
      );

    socialMediaKeys.forEach((key) => {
      const socialLinks = content.socialMedia as Record<string, string>;

      if (socialLinks[key] !== "" && !isUrl(socialLinks[key]))
        state.warnings.push(
          state.t(
            `Falsche URL: Kartenpunkt ID: (${locationInDb?.id}) - Zeile #${
              rowRef ?? rowIndex
            } "${key}" ist keine URL`,
            `Invalid URL: location ID: (${locationInDb?.id}) - row #${
              rowRef ?? rowIndex
            } "${key}" is not valid url`
          )
        );
    });
  } catch (err) {
    state.errors.push(`${(err as Error).name} ${(err as Error).message}`);
  }
};

const doChores = async (argv: string[]) => {
  const args = minimist(argv, {
    //string: ['tokenURI', 'metadataURI', 'contentHash', 'metadataHash'],
  });

  if (!args.importId) throw new Error("please set an import id via --importId");

  const prisma = createPrismaClient({ connectionLimit: 1 });

  try {
    const importInDb = await claimImportRun(
      prisma,
      args.importId,
      !!args.claimed
    );

    await runImportJob<LocationImportSetup>({
      prisma,
      importInDb,
      kind: "location",
      headers: dataImportHeadersLocation,
      retiredHeaders: dataImportRetiredHeadersLocation,
      requiredHeaders: dataImportRequiredHeadersLocation,
      setup: async ({ prisma, state }) => {
        const { typeOfInstitution, targetAudience, typeOfOrganisation } =
          await loadMappedTaxonomies(
            prisma,
            ["typeOfInstitution", "targetAudience", "typeOfOrganisation"],
            state.lang
          );

        return {
          termsType: termLookupByName(typeOfInstitution.terms),
          termsTargetAudience: termLookupByName(targetAudience.terms),
          termsInstitutionType: termLookupByName(typeOfOrganisation.terms),
        };
      },
      // the row number in the messages starts at 1
      processRow: (c, row, index) => processDataImportedRow(c, row, index + 1),
      afterRow: async () => {
        await awaitTimeout(getApiConfig().geoCodingThrottle);
      },
    });
  } finally {
    await prisma.$disconnect();
    console.log("Prisma client disconnected");
  }
};

export const run = runJobCli(
  import.meta.url,
  "processLocationDataImportFile",
  doChores
);
