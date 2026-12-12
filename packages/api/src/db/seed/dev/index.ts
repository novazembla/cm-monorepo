/**
 * Dev seed: a realistic data set for testing the admin by hand (packages/api/src/db/seed/dev/DESIGN.md,
 * logins and feature records: ./README.md).
 *
 *   npm run package:api:db:seed:dev:init        # = tsx packages/api/src/db/seed/dev/index.ts --reset
 *   npm run package:api:db:seed:staging:init -- --passwords <file>   # = … --reset --staging (README, "Staging seed")
 *
 * Empties the database (TRUNCATE … RESTART IDENTITY), then writes users, taxonomies, settings,
 * locations, events, tours, pages, homepage highlights, data imports/exports and images, and
 * converts the images with the app's own converter. Refuses to run against a non-local database,
 * with NODE_ENV=production, or without --reset.
 */
import { randomBytes } from "node:crypto";
import { copyFileSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcrypt";
import hash from "object-hash";
import { ImageStatus, PublishStatus } from "@culturemap/core";

import { getApiConfig } from "../../../config/index.js";
import { createPrismaClient } from "../../client.js";
import type { ApiPrismaClient } from "../../client.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  daoEventFullTextKeys,
  daoEventTranslatedColumns,
  daoLocationFullTextKeys,
  daoLocationTranslatedColumns,
  daoPageFullTextKeys,
  daoPageTranslatedColumns,
  daoTaxonomyFullTextKeys,
  daoTaxonomyTranslatedColumns,
  daoTermFullTextKeys,
  daoTermTranslatedColumns,
  daoTourFullTextKeys,
  daoTourStopFullTextKeys,
  daoTourStopTranslatedColumns,
  daoTourTranslatedColumns,
  daoUserFullTextKeys,
} from "../../../dao/index.js";
import { convertToHtml } from "../../../utils/index.js";
import { isMainModule } from "../../../utils/isMainModule.js";
import { convertImages } from "../../../scripts/dbConvertImages.js";

import {
  addDays,
  AREA,
  assertSafeToSeed,
  assetPath,
  berlin,
  CENTRE,
  createRng,
  UNUSED_END_MINUTES,
  dateRow,
  day,
  daysBetween,
  firstAndLast,
  fullText,
  inArea,
  offset,
  p,
  readJsonAsset,
  type BerlinEventData,
  type BerlinFeedPlace,
  slugify,
  TODAY,
  OTHER_EVENTS_SHIFT_DAYS,
} from "./lib.js";
import type { DateRow } from "./lib.js";
import { EVENT_PLACE_TERM_KEY, TAXONOMIES } from "./data/taxonomies.js";
import { USERS } from "./data/users.js";
import { addressKey, FEATURES, FILLERS, VENUES } from "./data/locations.js";
import type { FeatureKey, LocationGroups, Street } from "./data/locations.js";
import {
  ACCESSIBILITY_EXTRA,
  ACCESSIBILITY_TEXT,
  DESCRIPTIONS,
  fill,
  HTML_SAMPLE,
  LONG_TITLE_SUFFIX,
  META_DESC,
  OFFERS,
} from "./data/texts.js";
import { seedEventFeatures } from "./events.js";
import { seedShareLinks } from "./shareLinks.js";
import { seedTours } from "./tours.js";
import { seedPages } from "./pages.js";
import { seedImportsExports } from "./importsExports.js";
import { loadPasswordFile, passwordFileFrom } from "./passwords.js";

/* ---------------------------------------------------------------- context */

type Manifest = {
  file: string;
  title: string;
  author: string;
  license: string;
  licenseUrl: string | null;
  source: string;
  description: string;
  kind: string;
}[];

export type SeedContext = Awaited<ReturnType<typeof createContext>>;

/**
 * dev: every table is emptied, every seed user has a known password.
 * staging: users outside the seed (and their sessions and profile images) are kept; the four role
 * logins take their passwords from the password file, every other seed user gets a random one.
 */
export type SeedMode = {
  staging: boolean;
  /** email -> password, from the password file */
  passwords: Record<string, string>;
};

async function createContext(
  prisma: ApiPrismaClient,
  mode: SeedMode = { staging: false, passwords: {} }
) {
  const apiConfig = getApiConfig();
  const rng = createRng();
  const manifest = readJsonAsset<Manifest>("images/manifest.json");
  const coordinates =
    readJsonAsset<
      Record<
        string,
        { lat: number; lng: number; postCode: string; suburb: string }
      >
    >("coordinates.json");
  const eventData = readJsonAsset<BerlinEventData>("berlin-de-events.json");
  const publicRoot = join(apiConfig.baseDir, apiConfig.publicDir);
  const users: Record<string, { id: number; role: string }> = {};
  const terms: Record<string, Record<string, number>> = {};
  const taxonomyIds: Record<string, number> = {};
  const locations: Record<
    string,
    {
      id: number;
      lat: number | null;
      lng: number | null;
      name: { de: string; en: string };
    }
  > = {};
  const events: Record<
    string,
    {
      id: number;
      title: { de: string; en: string };
      lastEventDate: Date | null;
    }
  > = {};
  const counters = { images: 0 };

  /** One Image row per use (own file copy), status UPLOADED, so the app's converter makes the sizes. */
  async function image(
    photo: number,
    ownerId: number,
    o: {
      orderNumber?: number;
      status?: number;
      imageType?: "normal" | "square";
    } = {}
  ) {
    const m = manifest[photo % manifest.length];
    counters.images += 1;
    const nanoid = `devseed${String(counters.images).padStart(4, "0")}${rng.int(
      100000,
      999999
    )}`;
    const folder = "/img/seed";
    const dir = join(publicRoot, folder);
    mkdirSync(dir, { recursive: true });
    const target = join(dir, `${nanoid}.jpg`);
    copyFileSync(assetPath(`images/${m.file}`), target);
    const credits = {
      de: `${m.author}, ${m.license}, via Wikimedia Commons`,
      en: `${m.author}, ${m.license}, via Wikimedia Commons`,
    };
    const row = await prisma.image.create({
      data: {
        nanoid,
        status: o.status ?? ImageStatus.UPLOADED,
        type: o.imageType === "square" ? "profile" : "image",
        orderNumber: o.orderNumber ?? 0,
        alt_de: m.title,
        alt_en: m.title,
        credits_de: credits.de,
        credits_en: credits.en,
        meta: {
          uploadFolder: folder,
          originalFileName: m.file,
          originalFileUrl: `${apiConfig.baseUrl.api}${folder}/${nanoid}.jpg`,
          originalFilePath: target,
          mimeType: "image/jpeg",
          imageType: o.imageType ?? "normal",
          size: statSync(target).size,
        },
        owner: { connect: { id: ownerId } },
      },
    });
    return row.id;
  }

  const termIds = (tax: string, keys: string[] = []) =>
    keys.map((k) => {
      const id = terms[tax]?.[k];
      if (!id) throw new Error(`[dev-seed] unknown term ${tax}.${k}`);
      return id;
    });

  return {
    prisma,
    apiConfig,
    mode,
    rng,
    manifest,
    coordinates,
    eventData,
    publicRoot,
    users,
    terms,
    taxonomyIds,
    locations,
    events,
    image,
    termIds,
    counters,
  };
}

/* ------------------------------------------------------------------ reset */

async function reset(ctx: SeedContext) {
  const rows = await ctx.prisma.$queryRawUnsafe<{ tablename: string }[]>(
    "SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations' ORDER BY tablename"
  );
  if (ctx.mode.staging) await resetKeepingUsers(ctx, rows);
  else
    await ctx.prisma.$executeRawUnsafe(
      `TRUNCATE ${rows
        .map((r) => `"${r.tablename}"`)
        .join(", ")} RESTART IDENTITY CASCADE`
    );
  rmSync(join(ctx.publicRoot, "img/seed"), { recursive: true, force: true });
  rmSync(join(ctx.apiConfig.baseDir, ctx.apiConfig.importDir, "seed"), {
    recursive: true,
    force: true,
  });
}

/**
 * Staging reset: empties the content but keeps every user outside the seed, with their sessions
 * and profile images. Users with a seed address are removed (with their sessions) and created
 * again by seedUsers. One transaction: a failure leaves the database as it was.
 */
async function resetKeepingUsers(
  ctx: SeedContext,
  rows: { tablename: string }[]
) {
  const kept = ["User", "Token", "Image"];
  const seedEmails = USERS.map((u) => u.email);
  await ctx.prisma.$transaction(
    async (tx) => {
      const usersBefore = await tx.user.count({
        where: { email: { notIn: seedEmails } },
      });
      // Image is left out of the TRUNCATE: User points at it (profile image), so CASCADE would empty User.
      await tx.$executeRawUnsafe(
        `TRUNCATE ${rows
          .filter((r) => !kept.includes(r.tablename))
          .map((r) => `"${r.tablename}"`)
          .join(", ")} RESTART IDENTITY CASCADE`
      );
      const keptProfileImages = (
        await tx.user.findMany({
          where: {
            email: { notIn: seedEmails },
            profileImageId: { not: null },
          },
          select: { profileImageId: true },
        })
      ).map((u) => u.profileImageId as number);
      await tx.image.deleteMany({
        where: { id: { notIn: keptProfileImages } },
      });
      await tx.user.deleteMany({ where: { email: { in: seedEmails } } });
      const usersAfter = await tx.user.count();
      if (usersAfter !== usersBefore)
        throw new Error(
          `[dev-seed] staging reset would remove kept users (${usersBefore} before, ${usersAfter} after) – nothing changed`
        );
    },
    { timeout: 120_000 }
  );
}

/* ------------------------------------------------------- modules, users */

async function seedModules(ctx: SeedContext) {
  const modules = [
    { key: "location", name: { de: "Kartenpunkte", en: "Locations" } },
    { key: "event", name: { de: "Veranstaltungen", en: "Events" } },
    { key: "tour", name: { de: "Touren", en: "Tours" } },
    { key: "page", name: { de: "Seiten", en: "Pages" } },
    { key: "users", name: { de: "Nutzer*innen", en: "Users" } },
    { key: "settings", name: { de: "Einstellungen", en: "Settings" } },
  ];
  for (const m of modules)
    await ctx.prisma.module.create({
      data: {
        key: m.key,
        name: m.name,
        withTaxonomies: ["location", "event"].includes(m.key),
      },
    });
}

/** random password of a seed user on staging: from the system's random source, never stored or shown */
const randomPassword = () => randomBytes(24).toString("base64url");

async function seedUsers(ctx: SeedContext) {
  const hashes: Record<string, string> = {};
  // On staging a kept user may already be a technical owner; the app uses the first match, so the seed adds no second one.
  const ownerTaken = {
    ownsEventImports:
      ctx.mode.staging &&
      (await ctx.prisma.user.count({ where: { ownsEventImports: true } })) > 0,
    ownsContentOnDelete:
      ctx.mode.staging &&
      (await ctx.prisma.user.count({ where: { ownsContentOnDelete: true } })) >
        0,
    ownsSubmittedSuggestions:
      ctx.mode.staging &&
      (await ctx.prisma.user.count({
        where: { ownsSubmittedSuggestions: true },
      })) > 0,
  };
  for (const u of USERS) {
    const fromFile = ctx.mode.passwords[u.email];
    let passwordHash: string;
    if (fromFile !== undefined) passwordHash = await bcrypt.hash(fromFile, 10);
    else if (ctx.mode.staging)
      passwordHash = await bcrypt.hash(randomPassword(), 10);
    else {
      const password = u.password ?? u.role;
      hashes[password] ??= await bcrypt.hash(password, 10);
      passwordHash = hashes[password];
    }
    const data = {
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role,
      password: passwordHash,
      emailVerified: u.emailVerified ?? false,
      acceptedTerms: u.acceptedTerms ?? false,
      userBanned: u.userBanned ?? false,
      ownsEventImports:
        (u.ownsEventImports ?? false) && !ownerTaken.ownsEventImports,
      ownsContentOnDelete:
        (u.ownsContentOnDelete ?? false) && !ownerTaken.ownsContentOnDelete,
      ownsSubmittedSuggestions:
        (u.ownsSubmittedSuggestions ?? false) &&
        !ownerTaken.ownsSubmittedSuggestions,
    };
    const row = await ctx.prisma.user.create({
      data: { ...data, fullText: fullText(data, daoUserFullTextKeys) },
    });
    ctx.users[u.key] = { id: row.id, role: u.role };
    if (u.profilePhoto !== undefined) {
      const imageId = await ctx.image(u.profilePhoto, row.id, {
        imageType: "square",
      });
      await ctx.prisma.user.update({
        where: { id: row.id },
        data: { profileImage: { connect: { id: imageId } } },
      });
    }
  }
}

/* ------------------------------------------------------------- taxonomies */

async function seedTaxonomies(ctx: SeedContext) {
  for (const t of TAXONOMIES) {
    const data = {
      name_de: t.name.de,
      name_en: t.name.en,
      slug_de: t.slug.de,
      slug_en: t.slug.en,
    };
    const tax = await ctx.prisma.taxonomy.create({
      data: {
        ...data,
        hasColor: t.hasColor ?? false,
        hasIcons: t.hasIcons ?? false,
        collectPrimaryTerm: t.collectPrimaryTerm ?? false,
        multiTerm: t.multiTerm,
        fullText: fullText(
          data,
          daoTaxonomyFullTextKeys,
          daoTaxonomyTranslatedColumns
        ),
        modules: { connect: t.modules.map((key) => ({ key })) },
      },
    });
    ctx.taxonomyIds[t.key] = tax.id;
    ctx.terms[t.key] = {};
    for (const term of t.terms) {
      const termData = {
        name_de: term.de,
        name_en: term.en,
        slug_de: term.slug?.de ?? slugify(term.de),
        slug_en: term.slug?.en ?? slugify(term.en),
      };
      const row = await ctx.prisma.term.create({
        data: {
          ...termData,
          color: term.color ?? "",
          colorDark: term.colorDark ?? "",
          iconKey: term.iconKey ?? "",
          berlinDeKey: term.berlinDeKey ?? "",
          hasReducedVisibility: term.hasReducedVisibility ?? false,
          fullText: fullText(
            termData,
            daoTermFullTextKeys,
            daoTermTranslatedColumns
          ),
          taxonomy: { connect: { id: tax.id } },
        },
      });
      ctx.terms[t.key][term.key] = row.id;
    }
  }
}

/* --------------------------------------------------------------- settings */

/** The value of an optional seed input that the calling case always sets; fails the seed otherwise. */
function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined)
    throw new Error(`[dev-seed] missing ${what}`);
  return value;
}

async function setting(
  ctx: SeedContext,
  scope: string,
  key: string,
  json: unknown
) {
  await ctx.prisma.setting.create({
    data: { scope, key, value: { json } as Prisma.InputJsonValue },
  });
}

async function seedSettings(ctx: SeedContext) {
  const s = (key: string, json: unknown) => setting(ctx, "settings", key, json);
  await s("contactEmail", "kultur@lichtenberg.example.org");
  await s(
    "contactInfo",
    p(
      "Kulturamt Lichtenberg",
      "Möllendorffstraße 6, 10367 Berlin",
      'E-Mail: <a href="mailto:kultur@lichtenberg.example.org">kultur@lichtenberg.example.org</a>'
    )
  );
  await s("suggestionsIntro", {
    de: p(
      "Sie kennen einen Kulturort in Lichtenberg, der auf der Karte fehlt? Schlagen Sie ihn vor – die Redaktion prüft jeden Vorschlag, bevor er veröffentlicht wird."
    ),
    en: p(
      "Do you know a cultural venue in Lichtenberg that is missing from the map? Suggest it – the editors check every suggestion before it is published."
    ),
  });
  await s("suggestionsIntroEvent", {
    de: p(
      "Hier können Sie eine Veranstaltung vorschlagen. Bitte geben Sie Ort, Datum und Uhrzeit möglichst genau an."
    ),
    en: p(
      "Suggest an event here. Please give the venue, date and time as precisely as possible."
    ),
  });
  await s("suggestionsTandCInfo", {
    de: p(
      "Mit dem Absenden bestätigen Sie, dass Sie die Rechte an Text und Bildern besitzen und der Veröffentlichung zustimmen."
    ),
    en: p(
      "By submitting you confirm that you own the rights to the text and images and agree to their publication."
    ),
  });
  await s("suggestionsMetaDesc", {
    de: "Kulturort oder Veranstaltung in Lichtenberg vorschlagen.",
    en: "Suggest a cultural venue or event in Lichtenberg.",
  });
  await s("quickSearchInfo", {
    de: p(
      "Suchen Sie nach Orten, Veranstaltungen und Touren, z. B. „Bibliothek“ oder „Konzert“."
    ),
    en: p("Search for venues, events and tours, e.g. “library” or “concert”."),
  });
  await s("defaultMetaDesc", {
    de: p(
      "Die Kulturkarte Lichtenberg zeigt Kulturorte, Veranstaltungen und Touren im Bezirk."
    ),
    en: p(
      "The Lichtenberg culture map shows cultural venues, events and tours in the district."
    ),
  });
  await s("centerOfGravity", { lat: CENTRE.lat, lng: CENTRE.lng });
  await s("taxMapping", {
    typeOfInstitution: String(ctx.taxonomyIds.typeOfInstitution),
    typeOfOrganisation: String(ctx.taxonomyIds.typeOfOrganisation),
    targetAudience: String(ctx.taxonomyIds.targetAudience),
    eventType: String(ctx.taxonomyIds.eventType),
    accessibility: String(ctx.taxonomyIds.accessibility),
  });
  // saved as the admin's term picker saves it: the id as text
  await s(
    "eventPlaceTermId",
    String(ctx.terms.typeOfInstitution[EVENT_PLACE_TERM_KEY])
  );
}

/* -------------------------------------------------------------- locations */

type LocInput = {
  key: string;
  title: { de: string; en: string };
  slug?: { de: string; en: string };
  status?: number;
  ownerId: number;
  point: { lat: number; lng: number } | null;
  address?: Record<string, string>;
  groups?: LocationGroups;
  description?: { de: string; en: string };
  offers?: { de: string; en: string };
  accessibilityInformation?: { de: string; en: string };
  metaDesc?: { de: string; en: string };
  contactInfo?: Record<string, string>;
  socialMedia?: Record<string, string>;
  heroPhoto?: number;
  heroStatus?: number;
  galleryPhotos?: number[];
  eventLocationId?: number;
  agency?: string;
  visibleFrom?: Date;
  visibleUntil?: Date;
  /** all terms of all location taxonomies instead of `groups` */
  allTerms?: boolean;
};

const STATUS: Record<string, number> = {
  draft: PublishStatus.DRAFT,
  forReview: PublishStatus.FORREVIEW,
  rejected: PublishStatus.REJECTED,
  published: PublishStatus.PUBLISHED,
  trashed: PublishStatus.TRASHED,
  imported: PublishStatus.IMPORTED,
  importedWarnings: PublishStatus.IMPORTEDWARNINGS,
  suggestion: PublishStatus.SUGGESTION,
};

function accessibilityText(
  keys: string[] = [],
  extra?: { de: string; en: string }
) {
  const parts = keys.map((k) => ACCESSIBILITY_TEXT[k]).filter(Boolean);
  if (extra) parts.push(extra);
  if (!parts.length) return undefined;
  return {
    de: p(parts.map((x) => x.de).join(" ")),
    en: p(parts.map((x) => x.en).join(" ")),
  };
}

function realisticTexts(
  ctx: SeedContext,
  name: { de: string; en: string },
  groups: LocationGroups
) {
  const primary = groups.institution[0];
  const d = ctx.rng.pick(DESCRIPTIONS[primary]);
  return {
    description: { de: p(fill(d.de, name.de)), en: p(fill(d.en, name.en)) },
    offers: { de: p(OFFERS[primary].de), en: p(OFFERS[primary].en) },
    metaDesc: {
      de: fill(META_DESC.de, name.de),
      en: fill(META_DESC.en, name.en),
    },
    accessibilityInformation: accessibilityText(
      groups.accessibility,
      ctx.rng.chance(0.3) ? ctx.rng.pick(ACCESSIBILITY_EXTRA) : undefined
    ),
  };
}

function addressJson(
  a: Street,
  postCode: string,
  extra: { co?: string; street2?: string } = {}
) {
  return {
    co: extra.co ?? "",
    street1: a.street,
    street2: extra.street2 ?? "",
    houseNumber: a.number,
    postCode: a.postCode ?? postCode,
    city: "Berlin",
  };
}

export async function createLocation(ctx: SeedContext, o: LocInput) {
  const slug = o.slug ?? { de: slugify(o.title.de), en: slugify(o.title.en) };
  let termIdList: number[] = [];
  let primary: number[] = [];
  if (o.allTerms) {
    for (const tax of [
      "typeOfInstitution",
      "targetAudience",
      "typeOfOrganisation",
      "accessibility",
    ])
      termIdList.push(
        ...Object.entries(ctx.terms[tax])
          .filter(([key]) => key !== EVENT_PLACE_TERM_KEY)
          .map(([, id]) => id)
      );
    primary = [ctx.terms.typeOfInstitution.kultureinrichtungen];
  } else if (o.groups) {
    termIdList = [
      ...ctx.termIds("typeOfInstitution", o.groups.institution),
      ...ctx.termIds("targetAudience", o.groups.audience),
      ...ctx.termIds(
        "typeOfOrganisation",
        o.groups.organisation ? [o.groups.organisation] : []
      ),
      ...ctx.termIds("accessibility", o.groups.accessibility),
    ];
    primary = ctx.termIds(
      "typeOfInstitution",
      o.groups.institution.slice(0, 1)
    );
  }
  const heroImageId =
    o.heroPhoto !== undefined
      ? await ctx.image(o.heroPhoto, o.ownerId, { status: o.heroStatus })
      : undefined;
  const gallery: number[] = [];
  for (const [i, ph] of (o.galleryPhotos ?? []).entries())
    gallery.push(await ctx.image(ph, o.ownerId, { orderNumber: i }));

  const columns = {
    title_de: o.title.de,
    title_en: o.title.en,
    slug_de: o.title.de ? slug.de : "",
    slug_en: o.title.en ? slug.en : "",
    description_de: o.description?.de ?? "",
    description_en: o.description?.en ?? "",
    offers_de: o.offers?.de ?? "",
    offers_en: o.offers?.en ?? "",
    accessibilityInformation_de: o.accessibilityInformation?.de ?? "",
    accessibilityInformation_en: o.accessibilityInformation?.en ?? "",
    metaDesc_de: o.metaDesc?.de ?? "",
    metaDesc_en: o.metaDesc?.en ?? "",
  };
  const row = await ctx.prisma.location.create({
    data: {
      ...columns,
      status: o.status ?? PublishStatus.PUBLISHED,
      lat: o.point?.lat ?? null,
      lng: o.point?.lng ?? null,
      address: (o.address ?? {}) as Prisma.InputJsonValue,
      contactInfo: (o.contactInfo ?? {}) as Prisma.InputJsonValue,
      socialMedia: (o.socialMedia ?? {}) as Prisma.InputJsonValue,
      eventLocationId: o.eventLocationId ?? null,
      agency: o.agency ?? null,
      visibleFrom: o.visibleFrom ?? null,
      visibleFromTime: o.visibleFrom ?? null,
      visibleUntil: o.visibleUntil ?? null,
      visibleUntilTime: o.visibleUntil ?? null,
      fullText: fullText(
        columns,
        daoLocationFullTextKeys,
        daoLocationTranslatedColumns
      ),
      owner: { connect: { id: o.ownerId } },
      ...(termIdList.length
        ? { terms: { connect: [...new Set(termIdList)].map((id) => ({ id })) } }
        : {}),
      ...(primary.length
        ? { primaryTerms: { connect: primary.map((id) => ({ id })) } }
        : {}),
      ...(heroImageId ? { heroImage: { connect: { id: heroImageId } } } : {}),
      ...(gallery.length
        ? { images: { connect: gallery.map((id) => ({ id })) } }
        : {}),
    },
  });
  ctx.locations[o.key] = {
    id: row.id,
    lat: o.point?.lat ?? null,
    lng: o.point?.lng ?? null,
    name: o.title,
  };
  return row.id;
}

const contactFor = (slug: string, n: number) => ({
  email1: `kontakt@${slug}.example.org`,
  email2: "",
  phone1: `+49 30 5550 ${String(1000 + n).slice(-4)}`,
  phone2: "",
});

async function createFeatureLocation(
  ctx: SeedContext,
  key: FeatureKey,
  label: string,
  address?: Street
) {
  const { users } = ctx;
  const c = address ? ctx.coordinates[addressKey(address)] : undefined;
  if (address && !c)
    throw new Error(`[dev-seed] no coordinates for ${addressKey(address)}`);
  const point = c ? { lat: c.lat, lng: c.lng } : null;
  // The "AAA " prefix puts the feature locations first in the website's A-Z list. The slugs and
  // the texts that mention the name keep the name without the prefix.
  const plainTitle = {
    de: `Location: ${label} (DE)`,
    en: `Location: ${label} (EN)`,
  };
  const title = { de: `AAA ${plainTitle.de}`, en: `AAA ${plainTitle.en}` };
  const slug = { de: slugify(plainTitle.de), en: slugify(plainTitle.en) };
  const groups: LocationGroups = {
    institution: ["kultureinrichtungen"],
    organisation: "frei",
    audience: ["familien"],
    accessibility: ["rollstuhlgerecht"],
  };
  const name = plainTitle;
  const base = (): LocInput => ({
    key: `feature-${key}`,
    title,
    slug,
    ownerId: users.editor.id,
    point,
    address: address && c ? addressJson(address, c.postCode) : undefined,
    groups,
    ...realisticTexts(ctx, name, groups),
    contactInfo: contactFor(slugify(label), 900),
    heroPhoto: ctx.rng.int(0, ctx.manifest.length - 1),
  });

  switch (key) {
    case "complete":
      return createLocation(ctx, {
        ...base(),
        allTerms: true,
        address: {
          co: "c/o Kulturamt Lichtenberg",
          street1: "Frankfurter Allee",
          street2: "Hinterhaus, 2. OG",
          houseNumber: "150",
          postCode: must(c, "coordinates of the complete location").postCode,
          city: "Berlin",
        },
        description: {
          de: p(
            "Dieser Kartenpunkt hat jedes Feld ausgefüllt: alle Begriffe aller Taxonomien, Bilder, Kontakt, Social Media, Angebote, Barrierefreiheit und ein Sichtbarkeitsfenster."
          ),
          en: p(
            "This location has every field filled in: every term of every taxonomy, images, contact, social media, offers, accessibility and a visibility window."
          ),
        },
        offers: {
          de: p(
            "Ausstellungen, Konzerte, Lesungen, Workshops, Führungen, Raumvermietung"
          ),
          en: p(
            "Exhibitions, concerts, readings, workshops, guided tours, room hire"
          ),
        },
        accessibilityInformation: accessibilityText(
          Object.keys(ACCESSIBILITY_TEXT),
          ACCESSIBILITY_EXTRA[0]
        ),
        metaDesc: {
          de: "Location: complete – jedes Feld ausgefüllt.",
          en: "Location: complete – every field filled in.",
        },
        contactInfo: {
          email1: "kontakt@complete.example.org",
          email2: "presse@complete.example.org",
          phone1: "+49 30 5550 0001",
          phone2: "+49 30 5550 0002",
        },
        socialMedia: {
          website: "https://complete.example.org",
          facebook: "https://facebook.com/complete.example",
          instagram: "https://instagram.com/complete.example",
          bluesky: "https://bsky.app/profile/complete-example.bsky.social",
          // a legacy value: venues no longer have a twitter field, the website must keep it hidden
          twitter: "https://twitter.com/complete_example",
          youtube: "https://youtube.com/@complete.example",
        },
        heroPhoto: 0,
        galleryPhotos: [3, 11, 29, 33],
        agency: "Kulturamt Lichtenberg",
        visibleFrom: berlin(`${day(-30)} 00:00`),
        visibleUntil: berlin(`${day(365)} 23:59`),
      });
    case "minimal":
      return createLocation(ctx, {
        key: `feature-${key}`,
        title,
        slug,
        ownerId: users.editor.id,
        point,
      });
    case "draft":
    case "forReview":
    case "rejected":
    case "published":
    case "trashed":
    case "imported":
    case "importedWarnings":
      return createLocation(ctx, {
        ...base(),
        status: STATUS[key],
        ownerId: key === "forReview" ? users.contributor.id : users.editor.id,
      });
    case "suggestion":
      return createLocation(ctx, {
        ...base(),
        status: PublishStatus.SUGGESTION,
        ownerId: users.ownsSuggestions.id,
      });
    case "deOnly": {
      const b = base();
      return createLocation(ctx, {
        ...b,
        title: { de: title.de, en: "" },
        description: {
          de: must(b.description, "description of the base location").de,
          en: "",
        },
        offers: {
          de: must(b.offers, "offers of the base location").de,
          en: "",
        },
        metaDesc: {
          de: must(b.metaDesc, "metaDesc of the base location").de,
          en: "",
        },
        accessibilityInformation: b.accessibilityInformation
          ? { de: b.accessibilityInformation.de, en: "" }
          : undefined,
      });
    }
    case "enOnly": {
      const b = base();
      return createLocation(ctx, {
        ...b,
        title: { de: "", en: title.en },
        description: {
          de: "",
          en: must(b.description, "description of the base location").en,
        },
        offers: {
          de: "",
          en: must(b.offers, "offers of the base location").en,
        },
        metaDesc: {
          de: "",
          en: must(b.metaDesc, "metaDesc of the base location").en,
        },
        accessibilityInformation: b.accessibilityInformation
          ? { de: "", en: b.accessibilityInformation.en }
          : undefined,
      });
    }
    case "longTitle":
      return createLocation(ctx, {
        ...base(),
        title: {
          de: `AAA Location: long title${LONG_TITLE_SUFFIX} (DE)`,
          en: `AAA Location: long title${LONG_TITLE_SUFFIX} (EN)`,
        },
        slug: {
          de: slugify(`Location: long title${LONG_TITLE_SUFFIX} (DE)`),
          en: slugify(`Location: long title${LONG_TITLE_SUFFIX} (EN)`),
        },
      });
    case "umlauts":
      return createLocation(ctx, {
        ...base(),
        description: {
          de: p(
            "Größere Übersicht für Bürger*innen: Straße, Maß, Öffnungszeiten."
          ),
          en: p(
            "Umlauts and ß in title and slug: the slug turns them into ae, oe, ue and ss."
          ),
        },
      });
    case "html":
      return createLocation(ctx, {
        ...base(),
        description: HTML_SAMPLE,
        offers: {
          de: "<ul><li>Workshops</li><li><strong>Führungen</strong></li></ul>",
          en: "<ul><li>Workshops</li><li><strong>Guided tours</strong></li></ul>",
        },
      });
    case "visibleFromNextWeek":
      return createLocation(ctx, {
        ...base(),
        visibleFrom: berlin(`${day(7)} 00:00`),
      });
    case "visibleUntilYesterday":
      return createLocation(ctx, {
        ...base(),
        visibleUntil: berlin(`${day(-1)} 23:59`),
      });
    case "usedByTourStop":
    case "manyEvents":
    case "ownPlaceHost":
    case "threeInstitutionTypes":
      return createLocation(ctx, {
        ...base(),
        groups:
          key === "threeInstitutionTypes"
            ? {
                institution: ["kuenstler", "bildung", "kreativwirtschaft"],
                organisation: "privat",
              }
            : groups,
      });
    case "twoParagraphs": {
      // Its own random sequence and no image, so adding it leaves the texts and images of
      // every record seeded after it unchanged.
      const own = { ...ctx, rng: createRng(key.length) };
      return createLocation(ctx, {
        key: `feature-${key}`,
        title,
        slug,
        ownerId: users.editor.id,
        point,
        groups,
        ...realisticTexts(own, name, groups),
        contactInfo: contactFor(slugify(label), 900),
        description: {
          de: p(
            "Seit vielen Jahren gehört Schloss Friedrichsfelde zu den festen Adressen der Lichtenberger Kulturlandschaft.",
            "Das ist ein zweiter Paragraph der als Highlight nur mit einem Leerzeichen getrennt angezeigt werden sollte."
          ),
          en: p(
            "For many years Friedrichsfelde Palace has been one of the fixed addresses of Lichtenberg's cultural landscape.",
            "This is a second paragraph that a highlight should show separated by a single space only."
          ),
        },
      });
    }
    case "noCoordinates":
      return createLocation(ctx, {
        ...base(),
        point: null,
        address: {
          co: "",
          street1: "Treskowallee",
          street2: "Ecke Römerweg",
          houseNumber: "",
          postCode: "10318",
          city: "Berlin",
        },
      });
    case "sameAddressA":
    case "sameAddressB":
      return createLocation(ctx, {
        ...base(),
        groups: {
          ...groups,
          institution: [
            key === "sameAddressA" ? "begegnung" : "kulturinitiativen",
          ],
        },
      });
    case "nextToAnother": {
      const a = ctx.locations["feature-sameAddressA"];
      const near = offset(
        {
          lat: must(a.lat, "latitude of the first same-address location"),
          lng: must(a.lng, "longitude of the first same-address location"),
        },
        5,
        90
      );
      return createLocation(ctx, {
        ...base(),
        point: near,
        address: {
          co: "",
          street1: "Rummelsburger Straße",
          street2: "",
          houseNumber: "3a",
          postCode: "10315",
          city: "Berlin",
        },
      });
    }
    case "noTerms":
      return createLocation(ctx, { ...base(), groups: undefined });
    case "ownedByContributor":
      return createLocation(ctx, {
        ...base(),
        ownerId: users.contributor.id,
        status: PublishStatus.PUBLISHED,
      });
    case "imageFailed":
      return createLocation(ctx, { ...base(), heroStatus: ImageStatus.ERROR });
    case "manyImages":
      return createLocation(ctx, {
        ...base(),
        galleryPhotos: [1, 2, 4, 5, 6, 7, 10, 12, 13, 16],
      });
    case "edgeOfArea": {
      // on the ellipse, due north of the centre (a hair inside, so rounding keeps it in the area)
      const edge = offset(CENTRE, AREA.northSouthM - 5, 0);
      if (!inArea(edge))
        throw new Error("[dev-seed] edge point is outside the area");
      return createLocation(ctx, {
        ...base(),
        point: edge,
        address: {
          co: "",
          street1: "Ahrensfelder Chaussee",
          street2: "",
          houseNumber: "",
          postCode: "13057",
          city: "Berlin",
        },
      });
    }
  }
}

async function seedLocations(ctx: SeedContext) {
  const { rng, users } = ctx;
  const staff = [
    users.editor.id,
    users.editor.id,
    users.administrator.id,
    users.u13.id,
    users.u14.id,
    users.u27.id,
  ];
  const contributors = [
    users.contributor.id,
    users.u15.id,
    users.u16.id,
    users.u17.id,
    users.u19.id,
    users.u21.id,
    users.u22.id,
  ];
  const usedPhotos = new Set<number>();
  const photoPool = () => {
    const free = ctx.manifest
      .map((_, i) => i)
      .filter((i) => !usedPhotos.has(i));
    const pick = free.length
      ? rng.pick(free)
      : rng.int(0, ctx.manifest.length - 1);
    usedPhotos.add(pick);
    return pick;
  };
  let n = 0;

  // berlin.de venues (eventLocationId links the imported events, as in the import)
  for (const v of Object.values(ctx.eventData.veranstaltungsorte)) {
    const profile = VENUES[String(v.id)];
    if (!profile)
      throw new Error(
        `[dev-seed] no profile for berlin.de venue ${v.id} ${v.name}`
      );
    n += 1;
    const name = { de: v.name, en: profile.en ?? v.name };
    const texts = realisticTexts(ctx, name, profile);
    const slug = slugify(name.de);
    await createLocation(ctx, {
      key: `venue-${v.id}`,
      title: name,
      ownerId: rng.pick(staff),
      point: v.lat == null || v.lng == null ? null : { lat: v.lat, lng: v.lng },
      address: {
        co: "",
        street1: v.strasse,
        street2: v.adresszusatz ?? "",
        houseNumber: v.hausnummer,
        postCode: v.plz,
        city: "Berlin",
      },
      groups: profile,
      ...texts,
      contactInfo: contactFor(slug, n),
      socialMedia: {
        website: `https://${slug}.example.org`,
        facebook: "",
        instagram: "",
        bluesky: "",
        youtube: "",
      },
      eventLocationId: v.id,
      heroPhoto: profile.photo ?? (rng.chance(0.6) ? photoPool() : undefined),
    });
  }

  // realistic locations
  for (const [i, f] of FILLERS.entries()) {
    n += 1;
    const c = ctx.coordinates[addressKey(f.address)];
    if (!c)
      throw new Error(
        `[dev-seed] no coordinates for ${addressKey(
          f.address
        )} – run scripts/seed/geocode-locations.ts`
      );
    const texts = realisticTexts(ctx, f.name, f);
    const slug = slugify(f.name.de);
    const owner = f.status ? rng.pick(contributors) : rng.pick(staff);
    const withGallery = i % 7 === 0;
    await createLocation(ctx, {
      key: `filler-${i}`,
      title: f.name,
      status: f.status ? STATUS[f.status] : PublishStatus.PUBLISHED,
      ownerId: owner,
      point: { lat: c.lat, lng: c.lng },
      address: addressJson(f.address, c.postCode),
      groups: f,
      ...texts,
      contactInfo: contactFor(slug, n),
      socialMedia: rng.chance(0.6)
        ? {
            website: `https://${slug}.example.org`,
            facebook: "",
            instagram: rng.chance(0.4)
              ? `https://instagram.com/${slug.replace(/-/g, "")}`
              : "",
            bluesky: "",
            youtube: "",
          }
        : {},
      heroPhoto: f.photo ?? (rng.chance(0.7) ? photoPool() : undefined),
      galleryPhotos: withGallery ? [photoPool(), photoPool()] : undefined,
    });
  }

  // feature locations
  for (const f of FEATURES)
    await createFeatureLocation(ctx, f.key, f.title, f.address);
}

/* ------------------------------------------------- events (berlin.de dump) */

/** What the imported event's full text reads from the event columns and its feed meta. */
type ImportedEventText = {
  description_de: string;
  description_en: string;
  title_de: string;
  title_en: string;
  slug_de: string;
  slug_en: string;
  isFree: boolean;
  meta?: {
    veranstaltungsort?: { name?: string; strasse?: string } | null;
    veranstalter?: { name?: string; strasse?: string } | null;
  };
};

/** fullText as import.berlin.de.calendar.ts › extractFullText writes it for imported events. */
const importFullText = (data: ImportedEventText) => `
  ${data.description_de} ${data.description_en}
  ${data.title_de} ${data.title_en}
  ${data.slug_de} ${data.slug_en}
  ${data.isFree ? "free freier eintritt gratis" : ""}
  ${data?.meta?.veranstaltungsort?.name} ${
    data?.meta?.veranstaltungsort?.strasse
  }
  ${data?.meta?.veranstalter?.name} ${data?.meta?.veranstalter?.strasse}
`;

const v = (x: unknown) => (x ? `${x}`.trim() : "");
const postal = (o: BerlinFeedPlace | null | undefined) =>
  o
    ? convertToHtml(
        `${v(o.name)}\n${v(o.strasse)} ${v(o.hausnummer)}\n${v(o.plz)} ${v(
          o.ort
        )}`.trim()
      )
    : "";

async function seedImportedEvents(ctx: SeedContext) {
  const data = ctx.eventData;
  // shift the dump by whole days so its recording day lands on the run day (then a further
  // OTHER_EVENTS_SHIFT_DAYS later, so the feature events come first on the website): the same events and dates
  // survive on every day, so the IDs of all later events do not depend on the weekday (the weekdays of
  // the imported events do move with the run day)
  const shift = daysBetween(data.recordedOn, TODAY);
  const owner = ctx.users.ownsImports.id;
  const catTerm: Record<string, number> = {};
  const eventTypeTerms = await ctx.prisma.term.findMany({
    where: { taxonomyId: ctx.taxonomyIds.eventType },
    select: { id: true, name_de: true },
  });
  for (const [id, cat] of Object.entries(data.kategorien)) {
    const t = eventTypeTerms.find((x) => x.name_de === cat.DE.trim());
    if (t) catTerm[id] = t.id;
  }
  const a11yTerms = await ctx.prisma.term.findMany({
    where: {
      taxonomyId: ctx.taxonomyIds.accessibility,
      NOT: { berlinDeKey: "" },
    },
    select: { id: true, berlinDeKey: true },
  });

  for (const event of data.events) {
    const venue =
      data.veranstaltungsorte[String(event.event_veranstaltungsort_id)] ?? null;
    const organiser =
      data.veranstalter[String(event.event_veranstalter_id)] ?? null;
    const dates: DateRow[] = Object.values(event.termine)
      .map((t) => ({ ...t, tag_von: addDays(t.tag_von, shift) }))
      .filter((t) => t.tag_von >= TODAY) // the import keeps upcoming dates only
      // only after the filter, so the same events and dates survive as without the extra shift
      .map((t) => ({
        ...t,
        tag_von: addDays(t.tag_von, OTHER_EVENTS_SHIFT_DAYS),
      }))
      .map((t) => {
        const begin = t.uhrzeit_von.slice(0, 5);
        if (String(t.uhrzeit_bis_nutzen) !== "0") {
          return dateRow(t.tag_von, begin, t.uhrzeit_bis.slice(0, 5));
        }
        // the feed marks the end as unused: the import assumes a fixed length, counted as elapsed time
        const row = dateRow(t.tag_von, begin, begin);
        return {
          ...row,
          end: new Date(row.begin.getTime() + UNUSED_END_MINUTES * 60_000),
        };
      });
    if (!dates.length) continue;
    const titleEn =
      event.event_titel_en !== "" ? event.event_titel_en : event.event_titel_de;
    const columns = {
      description_de: convertToHtml(event.event_beschreibung_de),
      description_en: convertToHtml(event.event_beschreibung_en),
      title_de: event.event_titel_de,
      title_en: titleEn,
      slug_de: `veranstaltung-${slugify(event.event_titel_de)}-${
        event.event_id
      }`,
      slug_en: `event-${slugify(titleEn)}-${event.event_id}`,
    };
    const meta = {
      event,
      veranstalter: organiser,
      veranstaltungsort: venue,
      lastUpdate: new Date().toUTCString(),
    };
    // the intended value: the import compares with the string "1" and stores false, the feed sends the number 1
    const isFree = Number(event.event_ist_gratis) === 1;
    const termIds = [
      ...Object.keys(event.kategorie_ids ?? {})
        .map((k) => catTerm[k])
        .filter(Boolean),
      ...Object.keys(venue?.barrierefreiheit ?? {})
        .map((k) => a11yTerms.find((t) => t.berlinDeKey === k)?.id)
        .filter(Boolean),
    ] as number[];
    const location = ctx.locations[`venue-${event.event_veranstaltungsort_id}`];
    const full = { ...columns, isFree, meta };
    const row = await ctx.prisma.event.create({
      data: {
        ...columns,
        organiser: postal(organiser),
        address: postal(venue),
        socialMedia: { website: event.event_homepage },
        meta: meta as Prisma.InputJsonValue,
        isFree,
        isImported: true,
        importedEventHash: hash({ id: event.event_id }),
        status: PublishStatus.PUBLISHED,
        fullText: importFullText(full),
        ...firstAndLast(dates),
        owner: { connect: { id: owner } },
        dates: { createMany: { data: dates } },
        ...(termIds.length
          ? { terms: { connect: [...new Set(termIds)].map((id) => ({ id })) } }
          : {}),
        ...(location ? { locations: { connect: { id: location.id } } } : {}),
      },
    });
    ctx.events[`imported-${event.event_id}`] = {
      id: row.id,
      title: { de: columns.title_de, en: columns.title_en },
      lastEventDate: firstAndLast(dates).lastEventDate,
    };
  }
}

/** Writes one event; used by events.ts for the feature events. */
export async function createEvent(
  ctx: SeedContext,
  o: {
    key: string;
    title: { de: string; en: string };
    slug?: { de: string; en: string };
    description?: { de: string; en: string };
    metaDesc?: { de: string; en: string };
    status?: number;
    ownerId: number;
    dates: DateRow[];
    isFree?: boolean;
    ticketFee?: string;
    organiser?: string;
    address?: string;
    /** The event's own place: switch, point, postal address, directions (one text for both languages), place terms. */
    hasOwnPlace?: boolean;
    lat?: number;
    lng?: number;
    fullAddress?: {
      street1: string;
      houseNumber: string;
      postCode: string;
      city: string;
      co?: string;
      street2?: string;
    };
    directions?: string;
    placeTerms?: {
      taxonomy: "typeOfInstitution" | "typeOfOrganisation" | "targetAudience";
      keys: string[];
    }[];
    socialMedia?: Record<string, string>;
    eventTypes?: string[];
    allTerms?: boolean;
    accessibility?: string[];
    locationKeys?: string[];
    heroPhoto?: number;
    galleryPhotos?: number[];
    /** the status of the gallery images (default: uploaded, converted at the end of the seed) */
    galleryStatus?: number;
    /** images that already exist (a location's), shown in this gallery too */
    sharedGalleryImageIds?: number[];
    isImported?: boolean;
    meta?: object;
    importedEventHash?: string;
  }
) {
  const slug = o.slug ?? {
    de: o.title.de ? slugify(o.title.de) : "",
    en: o.title.en ? slugify(o.title.en) : "",
  };
  const columns = {
    title_de: o.title.de,
    title_en: o.title.en,
    slug_de: slug.de,
    slug_en: slug.en,
    description_de: o.description?.de ?? "",
    description_en: o.description?.en ?? "",
    metaDesc_de: o.metaDesc?.de ?? "",
    metaDesc_en: o.metaDesc?.en ?? "",
  };
  const termIds = o.allTerms
    ? [
        ...Object.values(ctx.terms.eventType),
        ...Object.values(ctx.terms.accessibility),
      ]
    : [
        ...ctx.termIds("eventType", o.eventTypes),
        ...ctx.termIds("accessibility", o.accessibility),
      ];
  const heroImageId =
    o.heroPhoto !== undefined
      ? await ctx.image(o.heroPhoto, o.ownerId)
      : undefined;
  const gallery: number[] = [];
  for (const [i, ph] of (o.galleryPhotos ?? []).entries())
    gallery.push(
      await ctx.image(ph, o.ownerId, {
        orderNumber: i,
        status: o.galleryStatus,
      })
    );
  gallery.push(...(o.sharedGalleryImageIds ?? []));
  const locationIds = (o.locationKeys ?? []).map((k) => {
    const l = ctx.locations[k];
    if (!l) throw new Error(`[dev-seed] unknown location ${k}`);
    return l.id;
  });
  const placeTermIds = (o.placeTerms ?? []).flatMap((g) =>
    ctx.termIds(g.taxonomy, g.keys)
  );
  const fl = firstAndLast(o.dates);
  const row = await ctx.prisma.event.create({
    data: {
      ...columns,
      status: o.status ?? PublishStatus.PUBLISHED,
      hasOwnPlace: o.hasOwnPlace ?? false,
      lat: o.lat ?? null,
      lng: o.lng ?? null,
      directions: o.directions ?? null,
      fullAddress: (o.fullAddress
        ? { co: "", street2: "", ...o.fullAddress }
        : {}) as Prisma.InputJsonValue,
      ...(placeTermIds.length
        ? { placeTerms: { connect: placeTermIds.map((id) => ({ id })) } }
        : {}),
      isFree: o.isFree ?? false,
      ticketFee: o.ticketFee ?? "",
      organiser: o.organiser ?? "",
      address: o.address ?? "",
      socialMedia: (o.socialMedia ?? {}) as Prisma.InputJsonValue,
      meta: (o.meta ?? {}) as Prisma.InputJsonValue,
      isImported: o.isImported ?? false,
      importedEventHash: o.importedEventHash ?? null,
      fullText: fullText(
        columns,
        daoEventFullTextKeys,
        daoEventTranslatedColumns
      ),
      ...fl,
      owner: { connect: { id: o.ownerId } },
      ...(o.dates.length ? { dates: { createMany: { data: o.dates } } } : {}),
      ...(termIds.length
        ? { terms: { connect: [...new Set(termIds)].map((id) => ({ id })) } }
        : {}),
      ...(locationIds.length
        ? { locations: { connect: locationIds.map((id) => ({ id })) } }
        : {}),
      ...(heroImageId ? { heroImage: { connect: { id: heroImageId } } } : {}),
      ...(gallery.length
        ? { images: { connect: gallery.map((id) => ({ id })) } }
        : {}),
    },
  });
  ctx.events[o.key] = {
    id: row.id,
    title: o.title,
    lastEventDate: fl.lastEventDate,
  };
  return row.id;
}

/* ---------------------------------------------------- tours, pages helpers */

export async function createTour(
  ctx: SeedContext,
  o: {
    key: string;
    title: { de: string; en: string };
    teaser?: { de: string; en: string };
    description?: { de: string; en: string };
    metaDesc?: { de: string; en: string };
    duration?: { de: string; en: string };
    distance?: { de: string; en: string };
    status?: number;
    ownerId: number;
    orderNumber: number;
    heroPhoto?: number;
    path: object;
  }
) {
  const columns: Record<string, string> = {
    title_de: o.title.de,
    title_en: o.title.en,
    slug_de: o.title.de ? slugify(o.title.de) : "",
    slug_en: o.title.en ? slugify(o.title.en) : "",
  };
  for (const k of [
    "teaser",
    "description",
    "metaDesc",
    "duration",
    "distance",
  ] as const) {
    columns[`${k}_de`] = o[k]?.de ?? "";
    columns[`${k}_en`] = o[k]?.en ?? "";
  }
  const heroImageId =
    o.heroPhoto !== undefined
      ? await ctx.image(o.heroPhoto, o.ownerId)
      : undefined;
  const row = await ctx.prisma.tour.create({
    data: {
      ...columns,
      orderNumber: o.orderNumber,
      status: o.status ?? PublishStatus.PUBLISHED,
      path: o.path as Prisma.InputJsonValue,
      fullText: fullText(
        columns,
        daoTourFullTextKeys,
        daoTourTranslatedColumns
      ),
      owner: { connect: { id: o.ownerId } },
      ...(heroImageId ? { heroImage: { connect: { id: heroImageId } } } : {}),
    },
  });
  return row.id;
}

export async function createTourStop(
  ctx: SeedContext,
  o: {
    tourId: number;
    number: number;
    locationKey: string;
    ownerId: number;
    title: { de: string; en: string };
    teaser?: { de: string; en: string };
    description?: { de: string; en: string };
    heroPhoto?: number;
    galleryPhotos?: number[];
  }
) {
  const columns: Record<string, string> = {
    title_de: o.title.de,
    title_en: o.title.en,
  };
  for (const k of ["teaser", "description"] as const) {
    columns[`${k}_de`] = o[k]?.de ?? "";
    columns[`${k}_en`] = o[k]?.en ?? "";
  }
  const heroImageId =
    o.heroPhoto !== undefined
      ? await ctx.image(o.heroPhoto, o.ownerId)
      : undefined;
  const gallery: number[] = [];
  for (const [i, ph] of (o.galleryPhotos ?? []).entries())
    gallery.push(await ctx.image(ph, o.ownerId, { orderNumber: i }));
  const location = ctx.locations[o.locationKey];
  if (!location)
    throw new Error(`[dev-seed] unknown location ${o.locationKey}`);
  await ctx.prisma.tourStop.create({
    data: {
      ...columns,
      number: o.number,
      fullText: fullText(
        columns,
        daoTourStopFullTextKeys,
        daoTourStopTranslatedColumns
      ),
      tour: { connect: { id: o.tourId } },
      location: { connect: { id: location.id } },
      owner: { connect: { id: o.ownerId } },
      ...(heroImageId ? { heroImage: { connect: { id: heroImageId } } } : {}),
      ...(gallery.length
        ? { images: { connect: gallery.map((id) => ({ id })) } }
        : {}),
    },
  });
}

export async function createPage(
  ctx: SeedContext,
  o: {
    key: string;
    title: { de: string; en: string };
    // set where the frontend links to the page by a fixed slug that differs from the slugified title
    slug?: { de: string; en: string };
    intro?: { de: string; en: string };
    content?: { de: string; en: string };
    metaDesc?: { de: string; en: string };
    status?: number;
    ownerId: number;
    heroPhoto?: number;
  }
) {
  const columns: Record<string, string> = {
    title_de: o.title.de,
    title_en: o.title.en,
    slug_de: o.slug?.de ?? (o.title.de ? slugify(o.title.de) : ""),
    slug_en: o.slug?.en ?? (o.title.en ? slugify(o.title.en) : ""),
  };
  for (const k of ["intro", "content", "metaDesc"] as const) {
    columns[`${k}_de`] = o[k]?.de ?? "";
    columns[`${k}_en`] = o[k]?.en ?? "";
  }
  const heroImageId =
    o.heroPhoto !== undefined
      ? await ctx.image(o.heroPhoto, o.ownerId)
      : undefined;
  const row = await ctx.prisma.page.create({
    data: {
      ...columns,
      status: o.status ?? PublishStatus.PUBLISHED,
      fullText: fullText(
        columns,
        daoPageFullTextKeys,
        daoPageTranslatedColumns
      ),
      owner: { connect: { id: o.ownerId } },
      ...(heroImageId ? { heroImage: { connect: { id: heroImageId } } } : {}),
    },
  });
  return { id: row.id, title: o.title };
}

/* --------------------------------------------------------------- homepage */

async function seedHomepage(
  ctx: SeedContext,
  missionPage: { id: number; title: { de: string; en: string } },
  tourHighlight: { id: number; title: { de: string; en: string } }
) {
  // the shape the admin's autocomplete saves: `label` is the title in the UI language (German here)
  const item = (id: number, title: { de: string; en: string }) => ({
    id,
    label: title.de,
  });
  const loc = (k: string) => ({
    type: "location",
    id: ctx.locations[k].id,
    item: item(ctx.locations[k].id, ctx.locations[k].name),
  });
  const ev = (k: string) => ({
    type: "event",
    id: ctx.events[k].id,
    item: item(ctx.events[k].id, ctx.events[k].title),
  });
  await setting(ctx, "homepage", "highlights", [
    loc("feature-complete"),
    loc("feature-twoParagraphs"),
    ev("feature-noLocation"),
    ev("feature-homepageHighlight"),
    {
      type: "tour",
      id: tourHighlight.id,
      item: item(tourHighlight.id, tourHighlight.title),
    },
    loc("filler-30"),
    ev("feature-expiredHomepageHighlight"),
  ]);
  await setting(ctx, "homepage", "missionStatement", {
    de: p(
      "Lichtenberg ist vielfältig: Von der Bibliothek im Kiez bis zum Schlosspark, vom Stasi-Museum bis zur Graffitiwand. Die Kulturkarte zeigt, was es zu entdecken gibt."
    ),
    en: p(
      "Lichtenberg is diverse: from the neighbourhood library to the palace park, from the Stasi Museum to the graffiti wall. The culture map shows what there is to discover."
    ),
  });
  await setting(ctx, "homepage", "metaDesc", {
    de: "Kulturkarte Lichtenberg: Orte, Veranstaltungen und Touren im Bezirk.",
    en: "Lichtenberg culture map: venues, events and tours in the district.",
  });
  await setting(
    ctx,
    "homepage",
    "missionStatementPage",
    item(missionPage.id, missionPage.title)
  );
}

/* -------------------------------------------------------- image conversion */

async function convertAllImages(ctx: SeedContext) {
  // the converter handles 10 UPLOADED images per run (as the cron does every few minutes)
  for (let round = 0; round < 1000; round++) {
    const left = await ctx.prisma.image.count({
      where: { status: ImageStatus.UPLOADED },
    });
    if (!left) return;
    await convertImages();
    const after = await ctx.prisma.image.count({
      where: { status: ImageStatus.UPLOADED },
    });
    if (after >= left)
      throw new Error(
        `[dev-seed] image conversion made no progress (${after} left)`
      );
  }
}

/* ------------------------------------------------------------------- main */

export async function run(argv: string[] = process.argv.slice(2)) {
  const apiConfig = getApiConfig();
  assertSafeToSeed(apiConfig.db.url, argv);
  const staging = argv.includes("--staging");
  const passwordFile = passwordFileFrom(argv);
  if (staging && !passwordFile)
    throw new Error(
      '[dev-seed] the staging seed needs the password file of the role logins: --passwords <file> or SEED_PASSWORDS_FILE (packages/api/src/db/seed/dev/README.md, "Staging seed")'
    );
  // read and checked before the database is touched
  const passwords = passwordFile ? loadPasswordFile(passwordFile) : {};
  const prisma = createPrismaClient({ log: [] });
  const started = Date.now();
  try {
    const ctx = await createContext(prisma, { staging, passwords });
    await reset(ctx);
    await seedModules(ctx);
    await seedUsers(ctx);
    await seedTaxonomies(ctx);
    await seedSettings(ctx);
    await seedLocations(ctx);
    await seedImportedEvents(ctx);
    await seedEventFeatures(ctx);
    const tourHighlight = await seedTours(ctx);
    const missionPage = await seedPages(ctx);
    await seedHomepage(ctx, missionPage, tourHighlight);
    await seedImportsExports(ctx);
    // Edit links come last, so no id of an earlier record moves, and only in the dev seed: its fixed token must not exist on a server.
    const shareUrl = staging ? undefined : await seedShareLinks(ctx);
    if (!argv.includes("--skip-image-conversion")) await convertAllImages(ctx);

    const counts = {
      users: await prisma.user.count(),
      locations: await prisma.location.count(),
      events: await prisma.event.count(),
      eventDates: await prisma.eventDate.count(),
      tours: await prisma.tour.count(),
      tourStops: await prisma.tourStop.count(),
      pages: await prisma.page.count(),
      taxonomies: await prisma.taxonomy.count(),
      terms: await prisma.term.count(),
      images: await prisma.image.count(),
      dataImports: await prisma.dataImport.count(),
      dataExports: await prisma.dataExport.count(),
    };
    console.log(
      `[${staging ? "staging" : "dev"}-seed] done in ${Math.round(
        (Date.now() - started) / 1000
      )} s, run day ${TODAY}:`,
      counts
    );
    if (shareUrl)
      console.log(
        `[dev-seed] edit link, open it in the admin app: ${shareUrl}`
      );
    return counts;
  } finally {
    await prisma.$disconnect();
  }
}

if (isMainModule(import.meta.url)) {
  run()
    .then(() => {
      console.log(
        process.argv.includes("--staging")
          ? "🎉  Staging seed successful (role logins: the passwords of your password file)"
          : "🎉  Dev seed successful (logins: packages/api/src/db/seed/dev/README.md)"
      );
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      console.error("\n❌  Dev seed failed. See above.");
      process.exit(1);
    });
}
