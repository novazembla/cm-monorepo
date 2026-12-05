/**
 * Locations round WP0 smoke for the new integration helpers: the additive factory options
 * (location with hero/gallery images on disk, terms, address, no coordinates; page, tour,
 * tour stop, token, setting), the geocoder stub's hold(), and runScript for the homepage
 * highlights clean-up script. `child_process` is mocked for the whole file because the
 * housekeeping run would otherwise spawn scripts. These tests show the helpers work; they
 * assert nothing about the bugs they are meant for.
 */
import { describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { getBaseline, getFactories, testDb } from "../../support/db";
import {
  DataImportStatus,
  ImageStatus,
  PublishStatus,
} from "../../support/factories";
import {
  featureCollection,
  geocoderConfig,
  startGeocoderStub,
} from "../../support/geocoder";
import { apiModule } from "../../support/interleave";
import { runScript } from "../../support/scripts";
import { sandboxDir } from "../../support/sandbox";
import { seedLocationTaxonomies } from "../location-import/helpers";
import { expectFound } from "../../support/graphql-result";

const fakeSpawn = () => {
  const child = new EventEmitter() as EventEmitter & {
    unref: () => void;
    pid: number;
  };
  child.unref = () => undefined;
  child.pid = 0;
  return child;
};
vi.mock("child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));
vi.mock("node:child_process", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  spawn: vi.fn(fakeSpawn),
}));

describe("Locations helpers smoke: factories", () => {
  it("f.location stores address, terms, primary terms, a hero image and gallery images with real files", async () => {
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Art",
      modules: ["location"],
      terms: ["Museum", "Galerie"],
    });
    const loc = await f.location({
      title: "Haus am See",
      heroImage: true,
      images: 2,
      terms: tax.terms.map((t) => t.id),
      primaryTerms: [tax.terms[0].id],
      address: {
        street1: "Unter den Linden",
        houseNumber: "1",
        postCode: "10117",
        city: "Berlin",
      },
      status: PublishStatus.DRAFT,
    });

    const row = await testDb().location.findUniqueOrThrow({
      where: { id: loc.id },
      include: {
        terms: true,
        primaryTerms: true,
        heroImage: true,
        images: { orderBy: { orderNumber: "asc" } },
      },
    });
    expect(row.status).toBe(PublishStatus.DRAFT);
    expect(row.address).toMatchObject({
      street1: "Unter den Linden",
      city: "Berlin",
    });
    expect(row.terms.map((t) => t.id).sort()).toEqual(
      tax.terms.map((t) => t.id).sort()
    );
    expect(row.primaryTerms.map((t) => t.id)).toEqual([tax.terms[0].id]);
    const rowHero = expectFound(row.heroImage, "row.heroImage");
    expect(rowHero.id).toBe(expectFound(loc.heroImage, "loc.heroImage").id);
    expect(rowHero.status).toBe(ImageStatus.READY);
    expect(row.images.map((i) => i.id)).toEqual(loc.images.map((i) => i.id));
    expect(row.images.map((i) => i.orderNumber)).toEqual([0, 1]);

    const files = [
      ...expectFound(loc.heroImage, "loc.heroImage").files,
      ...loc.images.flatMap((i) => i.files),
    ];
    expect(files).toHaveLength(6);
    for (const file of files) {
      expect(file.startsWith(sandboxDir())).toBe(true);
      expect(existsSync(file)).toBe(true);
    }
    expect(await sharp(files[0]).metadata()).toMatchObject({
      format: "jpeg",
      width: 1,
      height: 1,
    });
  });

  it("the files of a DELETED factory image are where housekeeping removes them", async () => {
    const img = await getFactories().image({ withFiles: true });
    await testDb().image.update({
      where: { id: img.id },
      data: { status: ImageStatus.DELETED },
    });
    const cron = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbHouseKeeping")
    >("cron-jobs/cronDbHouseKeeping");

    await cron.cronDbHouseKeepingRun();

    expect(img.files.map((p) => existsSync(p))).toEqual([false, false]);
    expect(
      await testDb().image.findUnique({ where: { id: img.id } })
    ).toBeNull();
  });

  it("f.location without coordinates, and existing calls keep their defaults", async () => {
    const f = getFactories();
    const none = await f.location({ lat: null, lng: null });
    const plain = await f.location();
    const rows = await testDb().location.findMany({
      where: { id: { in: [none.id, plain.id] } },
      orderBy: { id: "asc" },
    });
    expect(rows.map((r) => [r.lat, r.lng])).toEqual([
      [null, null],
      [52.52, 13.405],
    ]);
    expect(rows[1]).toMatchObject({
      title_de: "Location 2",
      slug_de: "location-2",
      status: PublishStatus.PUBLISHED,
      heroImageId: null,
    });
    expect(plain.heroImage).toBeUndefined();
    expect(plain.images).toEqual([]);
  });

  it("f.page, f.tour, f.tourStop, f.token and f.setting create their rows", async () => {
    const f = getFactories();
    const base = getBaseline();
    const page = await f.page({
      status: PublishStatus.TRASHED,
      heroImage: true,
      updatedAt: new Date("2030-01-01T00:00:00Z"),
    });
    const tour = await f.tour({ title: "Rundgang" });
    const loc = await f.location();
    const stop = await f.tourStop({
      tourId: tour.id,
      locationId: loc.id,
      number: 2,
    });
    const expires = new Date(Date.now() - 1000);
    const token = await f.token({
      userId: base.users.contributor.id,
      type: "refresh",
      expires,
    });
    await f.setting({
      scope: "homepage",
      key: "highlights",
      json: [{ type: "event", id: 1 }],
    });
    await f.setting({ scope: "homepage", key: "highlights", json: [] });

    const db = testDb();
    expect(await db.page.findUnique({ where: { id: page.id } })).toMatchObject({
      status: PublishStatus.TRASHED,
      slug_de: "page-1",
      heroImageId: expectFound(page.heroImage, "page.heroImage").id,
      updatedAt: new Date("2030-01-01T00:00:00Z"),
    });
    expect(
      expectFound(page.heroImage, "page.heroImage").files.every((p) =>
        existsSync(p)
      )
    ).toBe(true);
    expect(await db.tour.findUnique({ where: { id: tour.id } })).toMatchObject({
      title_de: "Rundgang",
      status: PublishStatus.PUBLISHED,
    });
    expect(
      await db.tourStop.findUnique({ where: { id: stop.id } })
    ).toMatchObject({ tourId: tour.id, locationId: loc.id, number: 2 });
    expect(
      await db.token.findUnique({ where: { id: token.id } })
    ).toMatchObject({
      type: "refresh",
      userId: base.users.contributor.id,
      expires,
    });
    const settings = await db.setting.findMany({
      where: { key: "highlights" },
    });
    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({
      scope: "homepage",
      value: { json: [] },
    });
  });
});

describe("Locations helpers smoke: geocoder stub hold()", () => {
  it("a held request stays unanswered until release(), then gets the configured answer", async () => {
    const stub = await startGeocoderStub("nominatim", {
      body: featureCollection([{ lat: 1, lng: 2, title: "Held" }]),
    });
    const h = stub.hold();
    let settled = false;
    const res = fetch(`${stub.url}search?q=x`).then(async (r) => {
      settled = true;
      return r.json();
    });

    await h.reached;
    expect(stub.requests).toHaveLength(1);
    await new Promise((ok) => setTimeout(ok, 50));
    expect(settled).toBe(false);
    expect(h.settled).toBe(false);

    h.release();
    expect((await res).features[0].properties.name).toBe("Held");
    expect(h.settled).toBe(true);

    // the next request is not held
    expect((await fetch(`${stub.url}search?q=y`)).status).toBe(200);
  });

  it("holds the geocoding request of a location import run while the run waits for it", async () => {
    const f = getFactories();
    const { mkdirSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { dataImportHeadersLocation } = await import("@culturemap/core");
    const keys = [
      "title-de",
      "title-en",
      "street1",
      "houseNumber",
      "postCode",
      "city",
    ];
    const dir = join(sandboxDir(), "csv", "loc-smoke");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, `hold-${Date.now()}.csv`);
    writeFileSync(
      path,
      `${[
        ["###", ...keys.map((k) => dataImportHeadersLocation[k].en)].join(";"),
        ["1", "Haus", "House", "Unter den Linden", "1", "10117", "Berlin"].join(
          ";"
        ),
      ].join("\n")}\n`
    );
    const file = await f.file({ path });
    const imp = await f.dataImport({
      type: "location",
      status: DataImportStatus.PROCESS,
      fileId: file.id,
      mapping: keys.map((k) => ({
        header: dataImportHeadersLocation[k].en,
        headerKey: k,
        row: "",
        match: k,
      })),
    });
    await seedLocationTaxonomies(); // a configured install maps the location taxonomies
    const nominatim = await startGeocoderStub("nominatim");
    const config = {
      ...geocoderConfig(nominatim),
      geoCodingProvider: { autocomplete: "nominatim", import: "nominatim" },
      geoCodingThrottle: 0,
    };

    const h = nominatim.hold();
    let done = false;
    const run = runScript(
      "processLocationDataImportFile",
      [`--importId=${imp.id}`],
      { config }
    ).finally(() => (done = true));
    try {
      await h.reached;
      expect(nominatim.requests).toHaveLength(1);
      expect(nominatim.requests[0].path).toContain("search");
      await new Promise((ok) => setTimeout(ok, 100));
      expect(done).toBe(false);
    } finally {
      h.release();
    }
    await run.catch(() => undefined);
    expect(done).toBe(true);
    expect(await testDb().location.count()).toBe(1);
  }, 30_000);
});

describe("Locations helpers smoke: runScript for the homepage highlights clean-up", () => {
  it("runScript('settings.homepage.highlights.clear') runs one clean-up against the test DB", async () => {
    const f = getFactories();
    const past = await f.event({ dates: [{ day: "2020-01-01" }] });
    const future = await f.event({ dates: [{ day: "2030-05-01" }] });
    const highlights = [
      { type: "event", id: past.id },
      { type: "event", id: future.id },
    ];
    await f.setting({ scope: "homepage", key: "highlights", json: highlights });

    await expect(
      runScript("settings.homepage.highlights.clear")
    ).resolves.toBeUndefined();

    const row = await testDb().setting.findUniqueOrThrow({
      where: { key: "highlights" },
    });
    expect((row.value as { json: unknown }).json).toEqual([highlights[1]]);
  });
});
