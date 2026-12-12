/**
 * Factories (test plan §4): typed per-test data, written through Prisma.
 * No imports from packages/api/src or vitest (loads in Playwright/tsx too);
 * only Prisma calls stable from 3 to 6 (create, nested connect/create, update).
 *
 *   const f = createFactories(prisma, base);           // integration: use getFactories() from support/db.ts
 *   const { id } = await f.event({ title: "Jazz", status: PublishStatus.DRAFT, ownerId: base.users.contributor.id });
 *   await f.event({ dates: 3 });                       // 2030-05-01..03, 10:00–18:00 Berlin
 *   await f.event({ dates: [{ day: "2030-03-31", begin: "02:30", end: "11:00" }] });
 *   const u = await f.user({ role: "editor", ownsEventImports: true });
 *   const tax = await f.taxonomy({ name: "Barrierefreiheit", modules: ["event"], hasIcons: true,
 *                                  terms: [{ name: "Rollstuhl", berlinDeKey: "1" }] });
 *   await f.dataImport({ type: "event", status: DataImportStatus.PROCESS, fileId, mapping });
 *
 * Locations round additions (all options optional, existing calls unchanged):
 *   const loc = await f.location({ heroImage: true, images: 2, terms: [t1], primaryTerms: [t1],
 *                                  address: { street1: "Unter den Linden", houseNumber: "1", postCode: "10117", city: "Berlin" },
 *                                  lat: null, lng: null, status: PublishStatus.TRASHED, ownerId, updatedAt });
 *   loc.heroImage / loc.images   // [{ id, files: [absolute paths on disk] }] – READY images with real files
 *   const img = await f.image({ withFiles: true });   // { id, nanoid, files } – files under <filesRoot>/public/img/factory/
 *   await f.page({ status, ownerId, heroImage: true, updatedAt }); await f.tour({ ... }); await f.tourStop({ tourId, locationId });
 * Gallery round addition: `f.event({ images: 3 })` (a count, or image options as for locations) gives the event a
 * gallery of READY images with real files, orderNumber = index; the answer carries `images` as the location's does.
 * Tours round additions (opt-in):
 *   const tour = await f.tour({ title: { de, en }, teaser: { de, en }, orderNumber: 3, path: TOUR_PATH });
 *   const stop = await f.tourStop({ tourId: tour.id, locationId, ownerFromTour: true, numberByCount: true,
 *                                   heroImage: true, images: 2, metaDesc: { de, en } });   // { id, number, ownerId, heroImage, images }
 *   await f.tourStop({ tourId: null, locationId });   // orphaned stop (no tour)
 *   await f.token({ userId, type: "access", expires: new Date(...) });
 *   await f.setting({ scope: "homepage", key: "highlights", json: [{ type: "event", id }] });   // upsert by key
 * Real files: `createFactories(db, base, { filesRoot, baseUrl })` – filesRoot defaults to process.cwd()
 * (the sandbox in unit/integration), baseUrl (image URLs) to "http://localhost". The files sit where
 * housekeeping looks for them (`<cwd>/public<uploadFolder>/<file name from availableSizes[*].url>`).
 *
 * Determinism: counters live in the factories object (create a new one per test,
 * after the DB reset); default titles "Event 1", slugs "event-1" / "event-1-en";
 * default status PUBLISHED, default owner = baseline editor.
 * fullText is built like the DAO: " title_de title_en slug_de slug_en [description_de description_en metaDesc_de metaDesc_en]".
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import type { Baseline, Role } from "./baseline";
import { addDays, berlin } from "./berlin-time";
import { hashPassword } from "./passwords";

/** Numeric enums as stored in the DB (mirrors packages/core/src/utils/enums.ts; core is not imported here). */
export const PublishStatus = {
  AUTODRAFT: 0,
  DRAFT: 1,
  FORREVIEW: 2,
  REJECTED: 3,
  PUBLISHED: 4,
  TRASHED: 5,
  DELETED: 6,
  IMPORTED: 7,
  IMPORTEDWARNINGS: 8,
  SUGGESTION: 9,
} as const;
export const ImageStatus = {
  UPLOADED: 0,
  PROCESSING: 1,
  FAILEDRETRY: 2,
  ERROR: 3,
  READY: 4,
  TRASHED: 5,
  DELETED: 6,
} as const;
export const FileStatus = {
  UPLOADED: 0,
  PROCESSING: 1,
  OK: 2,
  ERROR: 3,
  DELETED: 4,
} as const;
export const DataImportStatus = {
  CREATED: 0,
  ASSIGN: 1,
  PROCESS: 2,
  PROCESSING: 3,
  PROCESSED: 4,
  ERROR: 5,
  DELETED: 6,
} as const;
export const DataExportStatus = {
  CREATED: 0,
  PROCESS: 1,
  PROCESSING: 2,
  PROCESSED: 3,
  ERROR: 4,
  DELETED: 5,
} as const;

export type DateSpec = { day: string; begin?: string; end?: string };

export interface EventOverrides {
  title?: string | { de: string; en?: string };
  slug?: { de: string; en: string };
  description?: { de?: string; en?: string };
  metaDesc?: { de?: string; en?: string };
  status?: number;
  ownerId?: number;
  dates?: number | DateSpec[];
  termIds?: number[];
  primaryTermIds?: number[];
  locationIds?: number[];
  heroImage?: boolean;
  /** Count or image options per image: READY gallery images with real files, orderNumber = index. */
  images?: number | ImageOverrides[];
  isFree?: boolean;
  isImported?: boolean;
  importedEventHash?: string | null;
  meta?: object;
  address?: string;
  organiser?: string;
  updatedAt?: Date;
}

export type Factories = ReturnType<typeof createFactories>;

export interface FactoryOptions {
  /** Root under which `public/img/factory/` receives real image files (default: process.cwd()). */
  filesRoot?: string;
  /** Base URL written into image meta URLs (default "http://localhost"). */
  baseUrl?: string;
}

export interface ImageOverrides {
  ownerId?: number;
  status?: number;
  type?: string;
  /** Write a real original plus one resized file and store them in meta.availableSizes. */
  withFiles?: boolean;
  orderNumber?: number;
  alt?: { de?: string; en?: string };
  credits?: { de?: string; en?: string };
  cropPosition?: number;
}

export interface LocationOverrides {
  title?: string;
  slug?: { de: string; en: string };
  description?: { de?: string; en?: string };
  status?: number;
  eventLocationId?: number;
  ownerId?: number;
  /** null stores a location without coordinates. */
  lat?: number | null;
  lng?: number | null;
  address?: {
    co?: string;
    street1?: string;
    street2?: string;
    houseNumber?: string;
    postCode?: string;
    city?: string;
  };
  contactInfo?: {
    email1?: string;
    email2?: string;
    phone1?: string;
    phone2?: string;
  };
  socialMedia?: {
    website?: string;
    facebook?: string;
    bluesky?: string;
    /** legacy: stored values stay in the data, no field reads or writes them */
    twitter?: string;
    instagram?: string;
    youtube?: string;
  };
  geoCodingInfo?: object;
  /** Term ids (any taxonomy). */
  terms?: number[];
  primaryTerms?: number[];
  /** true or image options: a READY hero image with real files. */
  heroImage?: boolean | ImageOverrides;
  /** Count or image options per image: READY gallery images with real files, orderNumber = index. */
  images?: number | ImageOverrides[];
  updatedAt?: Date;
}

/**
 * A tour path as the admin path editor stores it: a FeatureCollection with one LineString feature
 * (`properties.type: "polyline"`, the editor's style options) inside the default Berlin map bounds.
 */
export const TOUR_PATH = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      id: "id-1",
      properties: { type: "polyline", options: { weight: 2, color: "black" } },
      geometry: {
        type: "LineString",
        coordinates: [
          [13.4, 52.52],
          [13.41, 52.515],
          [13.42, 52.51],
        ],
      },
    },
  ],
};

type Translated = { de?: string; en?: string };

/** `{ key_de, key_en }` columns for the given optional translated fields (only the ones passed). */
const translated = <K extends string>(
  o: Partial<Record<K, Translated>>,
  keys: readonly K[]
) => {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const v = o[key];
    if (v) {
      out[`${key}_de`] = v.de ?? "";
      out[`${key}_en`] = v.en ?? "";
    }
  }
  return out;
};

export interface TourOverrides {
  title?: string | { de: string; en?: string };
  slug?: { de: string; en: string };
  teaser?: Translated;
  description?: Translated;
  metaDesc?: Translated;
  duration?: Translated;
  distance?: Translated;
  orderNumber?: number;
  status?: number;
  ownerId?: number;
  heroImage?: boolean | ImageOverrides;
  /** Stored as given (default {}); the admin path editor stores a FeatureCollection of LineString features. */
  path?: object;
  updatedAt?: Date;
}

export interface TourStopOverrides {
  /** null: a stop without tour (orphan). */
  tourId: number | null;
  locationId: number;
  number?: number;
  /** number = current stop count of the tour + 1 (as tourStopCreate appends). */
  numberByCount?: boolean;
  title?: string | { de: string; en?: string };
  teaser?: Translated;
  description?: Translated;
  metaDesc?: Translated;
  ownerId?: number;
  /** owner = the tour's owner (as tourStopCreate sets it). */
  ownerFromTour?: boolean;
  heroImage?: boolean | ImageOverrides;
  images?: number | ImageOverrides[];
  updatedAt?: Date;
}

/** A valid 1×1 JPEG (written as every size of a factory image). */
const TINY_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64"
);

let nanoCounter = 0;
const nano = (prefix: string) => {
  nanoCounter += 1;
  return `${prefix}${Date.now().toString(36)}${nanoCounter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
};

export function createFactories(
  db: PrismaClient,
  base: Baseline,
  opts: FactoryOptions = {}
) {
  const n = {
    user: 0,
    event: 0,
    location: 0,
    taxonomy: 0,
    image: 0,
    file: 0,
    dataImport: 0,
    dataExport: 0,
    page: 0,
    tour: 0,
    tourStop: 0,
    token: 0,
  };
  const next = (k: keyof typeof n) => (n[k] += 1);

  const moduleId = (key: "event" | "location") => base.modules[key].id;

  async function image(
    o: ImageOverrides = {}
  ): Promise<{ id: number; nanoid: string; files: string[] }> {
    const i = next("image");
    const nanoid = nano("img");
    let meta: Record<string, unknown> = {
      uploadFolder: "/img/2030/1",
      originalFileName: `image-${i}.jpg`,
      originalFileUrl: `http://localhost/img/2030/1/${nanoid}.jpg`,
      originalFilePath: `/tmp/cm-test-images/${nanoid}.jpg`,
      mimeType: "image/jpeg",
      imageType: "normal",
      size: 1000,
    };
    const files: string[] = [];
    if (o.withFiles) {
      const folder = "/img/factory";
      const dir = join(opts.filesRoot ?? process.cwd(), "public", folder);
      mkdirSync(dir, { recursive: true });
      const baseUrl = opts.baseUrl ?? "http://localhost";
      const original = join(dir, `${nanoid}.jpg`);
      const sized = join(dir, `${nanoid}-480-480.jpg`);
      writeFileSync(original, TINY_JPEG);
      writeFileSync(sized, TINY_JPEG);
      files.push(original, sized);
      meta = {
        ...meta,
        uploadFolder: folder,
        originalFileUrl: `${baseUrl}${folder}/${nanoid}.jpg`,
        originalFilePath: original,
        size: TINY_JPEG.length,
        availableSizes: {
          original: {
            width: 1,
            height: 1,
            url: `${baseUrl}${folder}/${nanoid}.jpg`,
            isJpg: true,
            isWebP: false,
          },
          "480-480-jpg": {
            width: 1,
            height: 1,
            url: `${baseUrl}${folder}/${nanoid}-480-480.jpg`,
            isJpg: true,
            isWebP: false,
          },
        },
      };
    }
    const row = await db.image.create({
      data: {
        nanoid,
        status: o.status ?? ImageStatus.READY,
        type: o.type ?? "image",
        meta: meta as Prisma.InputJsonValue,
        ...(o.orderNumber !== undefined ? { orderNumber: o.orderNumber } : {}),
        ...(o.alt ? { alt_de: o.alt.de ?? "", alt_en: o.alt.en ?? "" } : {}),
        ...(o.credits
          ? { credits_de: o.credits.de ?? "", credits_en: o.credits.en ?? "" }
          : {}),
        ...(o.cropPosition !== undefined
          ? { cropPosition: o.cropPosition }
          : {}),
        owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
      },
    });
    return { id: row.id, nanoid, files };
  }

  /** READY image with real files (hero/gallery images of the content factories). */
  const fileImage = (
    o: boolean | ImageOverrides | undefined,
    ownerId: number | undefined,
    orderNumber?: number
  ) =>
    image({
      ownerId,
      orderNumber,
      ...(typeof o === "object" ? o : {}),
      withFiles: true,
    });

  return {
    async user(
      o: {
        role?: Role;
        email?: string;
        password?: string;
        firstName?: string;
        lastName?: string;
        ownsEventImports?: boolean;
        ownsSubmittedSuggestions?: boolean;
        ownsContentOnDelete?: boolean;
        emailVerified?: boolean;
        userBanned?: boolean;
        updatedAt?: Date;
      } = {}
    ) {
      const i = next("user");
      const email = o.email ?? `user${i}@factory.test.local`;
      const password = o.password ?? `pw-factory-${i}`;
      const firstName = o.firstName ?? `First${i}`;
      const lastName = o.lastName ?? `Last${i}`;
      const row = await db.user.create({
        data: {
          email,
          password: await hashPassword(password),
          role: o.role ?? "user",
          firstName,
          lastName,
          emailVerified: o.emailVerified ?? true,
          acceptedTerms: true,
          userBanned: o.userBanned ?? false,
          ownsEventImports: o.ownsEventImports ?? false,
          ownsSubmittedSuggestions: o.ownsSubmittedSuggestions ?? false,
          ownsContentOnDelete: o.ownsContentOnDelete ?? false,
          fullText: ` ${firstName} ${lastName} ${email}`,
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return { id: row.id, email, password };
    },

    async taxonomy(o: {
      name: string;
      nameEn?: string;
      modules?: ("event" | "location")[];
      terms: (
        | string
        | { name: string; nameEn?: string; berlinDeKey?: string }
      )[];
      isRequired?: boolean;
      collectPrimaryTerm?: boolean;
      hasIcons?: boolean;
      multiTerm?: boolean;
    }) {
      next("taxonomy");
      const slug = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/(^-|-$)/g, "");
      const nameEn = o.nameEn ?? o.name;
      const tax = await db.taxonomy.create({
        data: {
          name_de: o.name,
          name_en: nameEn,
          slug_de: slug(o.name),
          slug_en: slug(nameEn),
          isRequired: o.isRequired ?? false,
          collectPrimaryTerm: o.collectPrimaryTerm ?? false,
          hasIcons: o.hasIcons ?? false,
          multiTerm: o.multiTerm ?? true,
          fullText: ` ${o.name} ${nameEn} ${slug(o.name)} ${slug(nameEn)}`,
          modules: {
            connect: (o.modules ?? ["event"]).map((k) => ({ id: moduleId(k) })),
          },
        },
      });
      const terms: { id: number; name_de: string }[] = [];
      for (const t of o.terms) {
        const spec = typeof t === "string" ? { name: t } : t;
        const en = spec.nameEn ?? spec.name;
        const term = await db.term.create({
          data: {
            name_de: spec.name,
            name_en: en,
            slug_de: slug(spec.name),
            slug_en: slug(en),
            berlinDeKey: spec.berlinDeKey ?? "",
            fullText: ` ${spec.name} ${en} ${slug(spec.name)} ${slug(en)}`,
            taxonomy: { connect: { id: tax.id } },
          },
        });
        terms.push({ id: term.id, name_de: spec.name });
      }
      return { id: tax.id, terms };
    },

    async location(o: LocationOverrides = {}) {
      const i = next("location");
      const title = o.title ?? `Location ${i}`;
      const slugDe = o.slug?.de ?? `location-${i}`;
      const slugEn = o.slug?.en ?? `location-${i}-en`;
      let fullText = ` ${title} ${title} ${slugDe} ${slugEn}`;
      if (o.description)
        fullText += ` ${o.description.de ?? ""} ${o.description.en ?? ""}`;

      const hero = o.heroImage
        ? await fileImage(o.heroImage, o.ownerId)
        : undefined;
      const imageSpecs: ImageOverrides[] =
        typeof o.images === "number"
          ? Array.from({ length: o.images }, () => ({}))
          : (o.images ?? []);
      const gallery: { id: number; files: string[] }[] = [];
      for (const [k, spec] of imageSpecs.entries()) {
        const img = await fileImage(spec, o.ownerId, spec.orderNumber ?? k);
        gallery.push({ id: img.id, files: img.files });
      }

      const row = await db.location.create({
        data: {
          title_de: title,
          title_en: title,
          slug_de: slugDe,
          slug_en: slugEn,
          ...(o.description
            ? {
                description_de: o.description.de ?? "",
                description_en: o.description.en ?? "",
              }
            : {}),
          status: o.status ?? PublishStatus.PUBLISHED,
          eventLocationId: o.eventLocationId ?? null,
          lat: o.lat !== undefined ? o.lat : 52.52,
          lng: o.lng !== undefined ? o.lng : 13.405,
          fullText,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
          ...(o.address ? { address: o.address } : {}),
          ...(o.contactInfo ? { contactInfo: o.contactInfo } : {}),
          ...(o.socialMedia ? { socialMedia: o.socialMedia } : {}),
          ...(o.geoCodingInfo
            ? { geoCodingInfo: o.geoCodingInfo as Prisma.InputJsonValue }
            : {}),
          ...(o.terms?.length
            ? { terms: { connect: o.terms.map((id) => ({ id })) } }
            : {}),
          ...(o.primaryTerms?.length
            ? {
                primaryTerms: { connect: o.primaryTerms.map((id) => ({ id })) },
              }
            : {}),
          ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
          ...(gallery.length
            ? { images: { connect: gallery.map((g) => ({ id: g.id })) } }
            : {}),
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return {
        id: row.id,
        slug: { de: slugDe, en: slugEn },
        heroImage: hero ? { id: hero.id, files: hero.files } : undefined,
        images: gallery,
      };
    },

    async event(o: EventOverrides = {}) {
      const i = next("event");
      const title =
        typeof o.title === "string"
          ? { de: o.title, en: o.title }
          : {
              de: o.title?.de ?? `Event ${i}`,
              en: o.title?.en ?? o.title?.de ?? `Event ${i}`,
            };
      const slug = o.slug ?? { de: `event-${i}`, en: `event-${i}-en` };
      const dateSpecs: DateSpec[] = Array.isArray(o.dates)
        ? o.dates
        : Array.from({ length: o.dates ?? 1 }, (_, k) => ({
            day: addDays("2030-05-01", k),
          }));
      const dates = dateSpecs.map((d) => ({
        date: berlin(d.day),
        begin: berlin(`${d.day} ${d.begin ?? "10:00"}`),
        end: berlin(`${d.day} ${d.end ?? "18:00"}`),
      }));
      const sorted = [...dates].sort(
        (a, b) => a.date.getTime() - b.date.getTime()
      );

      let fullText = ` ${title.de} ${title.en} ${slug.de} ${slug.en}`;
      if (o.description)
        fullText += ` ${o.description.de ?? ""} ${o.description.en ?? ""}`;
      if (o.metaDesc)
        fullText += ` ${o.metaDesc.de ?? ""} ${o.metaDesc.en ?? ""}`;

      const heroImageId = o.heroImage
        ? (await image({ ownerId: o.ownerId })).id
        : undefined;
      const imageSpecs: ImageOverrides[] =
        typeof o.images === "number"
          ? Array.from({ length: o.images }, () => ({}))
          : (o.images ?? []);
      const gallery: { id: number; files: string[] }[] = [];
      for (const [k, spec] of imageSpecs.entries()) {
        const img = await fileImage(spec, o.ownerId, spec.orderNumber ?? k);
        gallery.push({ id: img.id, files: img.files });
      }

      const row = await db.event.create({
        data: {
          title_de: title.de,
          title_en: title.en,
          slug_de: slug.de,
          slug_en: slug.en,
          description_de: o.description?.de ?? "",
          description_en: o.description?.en ?? "",
          metaDesc_de: o.metaDesc?.de ?? "",
          metaDesc_en: o.metaDesc?.en ?? "",
          address: o.address ?? "",
          organiser: o.organiser ?? "",
          status: o.status ?? PublishStatus.PUBLISHED,
          isFree: o.isFree ?? false,
          isImported: o.isImported ?? false,
          importedEventHash: o.importedEventHash ?? null,
          meta: (o.meta ?? {}) as Prisma.InputJsonValue,
          fullText,
          firstEventDate: sorted[0]?.date ?? null,
          lastEventDate: sorted[sorted.length - 1]?.date ?? null,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
          ...(dates.length ? { dates: { create: dates } } : {}),
          ...(o.termIds?.length
            ? { terms: { connect: o.termIds.map((id) => ({ id })) } }
            : {}),
          ...(o.primaryTermIds?.length
            ? {
                primaryTerms: {
                  connect: o.primaryTermIds.map((id) => ({ id })),
                },
              }
            : {}),
          ...(o.locationIds?.length
            ? { locations: { connect: o.locationIds.map((id) => ({ id })) } }
            : {}),
          ...(heroImageId
            ? { heroImage: { connect: { id: heroImageId } } }
            : {}),
          ...(gallery.length
            ? { images: { connect: gallery.map((g) => ({ id: g.id })) } }
            : {}),
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return { id: row.id, slug, images: gallery };
    },

    image,

    /** Page: default PUBLISHED, owner editor, title "Page <n>", slugs page-<n> / page-<n>-en. */
    async page(
      o: {
        title?: string;
        slug?: { de: string; en: string };
        status?: number;
        ownerId?: number;
        heroImage?: boolean | ImageOverrides;
        updatedAt?: Date;
      } = {}
    ) {
      const i = next("page");
      const title = o.title ?? `Page ${i}`;
      const slug = o.slug ?? { de: `page-${i}`, en: `page-${i}-en` };
      const hero = o.heroImage
        ? await fileImage(o.heroImage, o.ownerId)
        : undefined;
      const row = await db.page.create({
        data: {
          title_de: title,
          title_en: title,
          slug_de: slug.de,
          slug_en: slug.en,
          status: o.status ?? PublishStatus.PUBLISHED,
          fullText: ` ${title} ${title} ${slug.de} ${slug.en}`,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
          ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return {
        id: row.id,
        slug,
        heroImage: hero ? { id: hero.id, files: hero.files } : undefined,
      };
    },

    /**
     * Tour: default PUBLISHED, owner editor, title "Tour <n>", slugs tour-<n> / tour-<n>-en, path {}.
     * Opt-in (tours round): `title` as { de, en }, `teaser`, `description`, `metaDesc`, `duration`,
     * `distance` ({ de?, en? }, added to fullText in the DAO's key order) and `orderNumber`.
     */
    async tour(o: TourOverrides = {}) {
      const i = next("tour");
      const title =
        typeof o.title === "object"
          ? { de: o.title.de, en: o.title.en ?? o.title.de }
          : { de: o.title ?? `Tour ${i}`, en: o.title ?? `Tour ${i}` };
      const slug = o.slug ?? { de: `tour-${i}`, en: `tour-${i}-en` };
      let fullText = ` ${title.de} ${title.en} ${slug.de} ${slug.en}`;
      for (const key of [
        "duration",
        "distance",
        "teaser",
        "description",
        "metaDesc",
      ] as const) {
        const v = o[key];
        if (v) fullText += ` ${v.de ?? ""} ${v.en ?? ""}`;
      }
      const hero = o.heroImage
        ? await fileImage(o.heroImage, o.ownerId)
        : undefined;
      const row = await db.tour.create({
        data: {
          title_de: title.de,
          title_en: title.en,
          slug_de: slug.de,
          slug_en: slug.en,
          ...translated(o, [
            "duration",
            "distance",
            "teaser",
            "description",
            "metaDesc",
          ]),
          ...(o.orderNumber !== undefined
            ? { orderNumber: o.orderNumber }
            : {}),
          path: (o.path ?? {}) as Prisma.InputJsonValue,
          status: o.status ?? PublishStatus.PUBLISHED,
          fullText,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
          ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return {
        id: row.id,
        slug,
        heroImage: hero ? { id: hero.id, files: hero.files } : undefined,
      };
    },

    /**
     * Tour stop of `tourId` at `locationId` (number default 1, owner editor, title "Stop <n>").
     * Opt-in (tours round), so data looks like the app's:
     * - `ownerFromTour: true` – owner = the tour's owner (as tourStopCreate does); not with `ownerId`;
     * - `numberByCount: true` – number = current stop count of the tour + 1 (a new stop goes last); not with `number`;
     * - `heroImage: true | {…}`, `images: n | [{…}]` – READY images with real files, owned by the stop's owner
     *   (gallery orderNumber = index), returned as { id, files };
     * - `tourId: null` – a stop without tour (orphan); `ownerFromTour`/`numberByCount` need a tour;
     * - `title` as { de, en }, `teaser`, `description`, `metaDesc` (added to fullText in the DAO's key order), `updatedAt`.
     */
    async tourStop(o: TourStopOverrides) {
      const i = next("tourStop");
      if (o.ownerFromTour && o.ownerId !== undefined)
        throw new Error("f.tourStop: give either ownerFromTour or ownerId");
      if (o.numberByCount && o.number !== undefined)
        throw new Error("f.tourStop: give either numberByCount or number");
      if ((o.ownerFromTour || o.numberByCount) && o.tourId === null)
        throw new Error(
          "f.tourStop: ownerFromTour and numberByCount need a tourId"
        );
      const tourId = o.tourId;
      const title =
        typeof o.title === "object"
          ? { de: o.title.de, en: o.title.en ?? o.title.de }
          : { de: o.title ?? `Stop ${i}`, en: o.title ?? `Stop ${i}` };
      let fullText = ` ${title.de} ${title.en}`;
      for (const key of ["description", "metaDesc", "teaser"] as const) {
        const v = o[key];
        if (v) fullText += ` ${v.de ?? ""} ${v.en ?? ""}`;
      }
      let ownerId = o.ownerId ?? base.users.editor.id;
      if (o.ownerFromTour && tourId !== null) {
        const tour = await db.tour.findUnique({
          where: { id: tourId },
          select: { ownerId: true },
        });
        if (!tour) throw new Error(`f.tourStop: tour ${tourId} not found`);
        ownerId = tour.ownerId;
      }
      const number =
        o.numberByCount && tourId !== null
          ? (await db.tourStop.count({ where: { tourId } })) + 1
          : (o.number ?? 1);

      const hero = o.heroImage
        ? await fileImage(o.heroImage, ownerId)
        : undefined;
      const imageSpecs: ImageOverrides[] =
        typeof o.images === "number"
          ? Array.from({ length: o.images }, () => ({}))
          : (o.images ?? []);
      const gallery: { id: number; files: string[] }[] = [];
      for (const [k, spec] of imageSpecs.entries()) {
        const img = await fileImage(spec, ownerId, spec.orderNumber ?? k);
        gallery.push({ id: img.id, files: img.files });
      }

      const row = await db.tourStop.create({
        data: {
          title_de: title.de,
          title_en: title.en,
          ...translated(o, ["teaser", "description", "metaDesc"]),
          number,
          fullText,
          ...(tourId !== null ? { tour: { connect: { id: tourId } } } : {}),
          location: { connect: { id: o.locationId } },
          owner: { connect: { id: ownerId } },
          ...(hero ? { heroImage: { connect: { id: hero.id } } } : {}),
          ...(gallery.length
            ? { images: { connect: gallery.map((g) => ({ id: g.id })) } }
            : {}),
          ...(o.updatedAt ? { updatedAt: o.updatedAt } : {}),
        },
      });
      return {
        id: row.id,
        number,
        ownerId,
        heroImage: hero ? { id: hero.id, files: hero.files } : undefined,
        images: gallery,
      };
    },

    /** Token row (default: type "access" of the baseline editor, expires in 1 h of the real/fake clock). */
    async token(
      o: {
        userId?: number;
        type?:
          | "access"
          | "refresh"
          | "resetPassword"
          | "verifyEmail"
          | "preview";
        expires?: Date;
        token?: string;
      } = {}
    ) {
      const i = next("token");
      const row = await db.token.create({
        data: {
          token: o.token ?? nano(`token${i}-`),
          type: o.type ?? "access",
          expires: o.expires ?? new Date(Date.now() + 3600_000),
          user: { connect: { id: o.userId ?? base.users.editor.id } },
        },
      });
      return { id: row.id, token: row.token };
    },

    /** Setting row as the admin forms store it (`value: { json }`); upsert by `key` (unique), default scope "settings". */
    async setting(o: { key: string; json: unknown; scope?: string }) {
      const value = { json: o.json } as Prisma.InputJsonValue;
      const row = await db.setting.upsert({
        where: { key: o.key },
        create: { scope: o.scope ?? "settings", key: o.key, value },
        update: { scope: o.scope ?? "settings", value },
      });
      return { id: row.id };
    },

    async file(o: {
      path: string;
      ownerId?: number;
      status?: number;
      mimeType?: string;
    }) {
      next("file");
      const nanoid = nano("file");
      const name = o.path.split("/").pop() ?? "file";
      const row = await db.file.create({
        data: {
          nanoid,
          status: o.status ?? FileStatus.UPLOADED,
          meta: {
            uploadFolder: "",
            originalFileName: name,
            originalFileUrl: `http://localhost/${name}`,
            originalFilePath: o.path,
            mimeType: o.mimeType ?? "text/csv",
            size: 0,
          },
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
        },
      });
      return { id: row.id };
    },

    async dataImport(o: {
      type?: "event" | "location";
      status: number;
      ownerId?: number;
      fileId?: number;
      mapping?: object[];
      lang?: string;
      title?: string;
    }) {
      const i = next("dataImport");
      const row = await db.dataImport.create({
        data: {
          title: o.title ?? `Import ${i}`,
          type: o.type ?? "event",
          lang: o.lang ?? "en",
          status: o.status,
          mapping: (o.mapping ?? []) as Prisma.InputJsonValue,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
          ...(o.fileId ? { file: { connect: { id: o.fileId } } } : {}),
        },
      });
      return { id: row.id };
    },

    async dataExport(o: {
      type?: "event" | "location";
      status: number;
      ownerId?: number;
      meta?: object;
      lang?: string;
      title?: string;
    }) {
      const i = next("dataExport");
      const row = await db.dataExport.create({
        data: {
          title: o.title ?? `Export ${i}`,
          type: o.type ?? "event",
          lang: o.lang ?? "en",
          status: o.status,
          meta: (o.meta ?? {}) as Prisma.InputJsonValue,
          owner: { connect: { id: o.ownerId ?? base.users.editor.id } },
        },
      });
      return { id: row.id };
    },
  };
}
