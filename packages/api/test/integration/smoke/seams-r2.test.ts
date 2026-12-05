/**
 * Round-two WP0 integration smoke for the seams N1–N5 (plan round two §6): each one can
 * be called from a test against the container DB. These tests show the seam works; they
 * deliberately assert nothing about the bugs the seams exist for.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { PublishStatus } from "@culturemap/core";
import { getFactories, testDb } from "../../support/db";
import { DataImportStatus, ImageStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { fixtureImages, uploadedImageRow } from "../../support/images";
import { geocoderConfig, startGeocoderStub } from "../../support/geocoder";
import { apiModule } from "../../support/interleave";
import { ago, days, toBerlinDay, useClock } from "../../support/time";
import { refusedUrl } from "../../support/fixture-server";
import { expectFound } from "../../support/graphql-result";

describe("R2 WP0 smoke: N1 sitemaps", () => {
  it("runScript('generateSitemaps') builds the sitemaps into the sandbox", async () => {
    await getFactories().event({ title: "Sitemap Event" });
    await runScript("generateSitemaps");
    const index = sandboxPath("public/sitemap/sitemap_index.xml");
    expect(existsSync(index)).toBe(true);
    expect(readFileSync(index, "utf8")).toContain("sitemap_events_1.xml");
  });

  it("a failing build can be injected without another seam (refused db.url), and the run rejects", async () => {
    const url = await refusedUrl();
    const dead = `postgresql://cm:cm@${new URL(url).host}/cm_test_dead`;
    // a failed sitemap run rejects (assertion changed, decided by KB-9704)
    await expect(
      runScript("generateSitemaps", [], { config: { db: { url: dead } } })
    ).rejects.toThrow();
    // the half-built copy is gone; the sitemaps of the earlier run stay
    expect(existsSync(sandboxPath("public/sitemap.building"))).toBe(false);
  }, 30_000);
});

describe("R2 WP0 smoke: N2 trash purge / clear items", () => {
  it("cronDbClearItems can be called for one run", async () => {
    // last date two days ago (no clock frozen here; see the clock smoke for @updatedAt)
    const ev = await getFactories().event({
      title: "Past event",
      dates: [{ day: toBerlinDay(ago(days(2))) }],
    });
    const { cronDbClearItems } = await apiModule<
      typeof import("../../../src/cron-jobs/cronDbClearItems")
    >("cron-jobs/cronDbClearItems");
    await cronDbClearItems();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.status).toBe(PublishStatus.TRASHED);
  });

  it("explicit updatedAt values reach the purge query (purge ages are set, not waited for)", async () => {
    useClock(new Date("2031-01-01T12:00:00Z"));
    const ev = await getFactories().event({
      status: PublishStatus.TRASHED,
      updatedAt: ago(days(400)),
    });
    const row = expectFound(
      await testDb().event.findUnique({ where: { id: ev.id } }),
      "row"
    );
    expect(row.updatedAt.getTime()).toBeLessThan(
      new Date("2030-01-01").getTime()
    );
  });
});

describe("R2 WP0 smoke: N3 image conversion with real sharp", () => {
  it("runScript('dbConvertImages') converts an UPLOADED fixture image to READY", async () => {
    const img = await fixtureImages();
    const { id } = await uploadedImageRow(img.jpeg);
    await runScript("dbConvertImages");
    const row = await testDb().image.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe(ImageStatus.READY);
    const { availableSizes } = row.meta as {
      availableSizes: Record<string, unknown>;
    };
    expect(Object.keys(availableSizes)).toContain("original");
    expect(Object.keys(availableSizes).length).toBeGreaterThan(1);
  }, 30_000);

  it("the fixture set has a corrupt file sharp rejects and large/wide images with the stated sizes", async () => {
    const sharp = (await import("sharp")).default;
    const img = await fixtureImages();
    await expect(sharp(img.corrupt).metadata()).rejects.toThrow();
    expect(await sharp(img.large).metadata()).toMatchObject({
      width: 4000,
      height: 3000,
      format: "jpeg",
    });
    expect(await sharp(img.wide).metadata()).toMatchObject({
      width: 3000,
      height: 200,
    });
    expect(await sharp(img.png).metadata()).toMatchObject({
      format: "png",
      hasAlpha: true,
    });
  });
});

describe("R2 WP0 smoke: N4 geocoder base URLs", () => {
  it("each provider client sends its request to the loopback stub configured in apiConfig.geoCodingBaseUrls", async () => {
    const config =
      await apiModule<typeof import("../../../src/config")>("config");
    const geo =
      await apiModule<typeof import("../../../src/utils/geocoding")>(
        "utils/geocoding"
      );
    const prisma = (
      await apiModule<typeof import("../../../src/db/client")>("db/client")
    ).getPrismaClient();
    const defaults = { ...config.getApiConfig().geoCodingBaseUrls };
    expect(defaults).toEqual({
      here: "https://geocode.search.hereapi.com/v1/",
      nominatim: "https://nominatim.openstreetmap.org/",
      komoot: "https://photon.komoot.io/api/",
    });
    const stubs = {
      here: await startGeocoderStub("here"),
      nominatim: await startGeocoderStub("nominatim"),
      komoot: await startGeocoderStub("komoot"),
    };
    try {
      config.updateApiConfig(
        geocoderConfig(
          stubs.here,
          stubs.nominatim,
          stubs.komoot
        ) as unknown as Parameters<typeof config.updateApiConfig>[0]
      );
      const address = {
        street1: "Alexanderplatz",
        houseNumber: "1",
        postCode: "10178",
        city: "Berlin",
      } as Parameters<typeof geo.GeoCoderKomoot.prototype.query>[0];
      const n = await new geo.GeoCoderNominatim().query(address, "import");
      const h = await new geo.GeoCoderHere().query(address, "import");
      const k = await new geo.GeoCoderKomoot().query(address, prisma, {
        lat: 52.5,
        lng: 13.4,
      });
      expect(stubs.nominatim.requests[0].path).toMatch(/^\/search\?/);
      expect(stubs.here.requests[0].path).toMatch(/^\/geocode\?/);
      expect(stubs.komoot.requests).toHaveLength(1);
      expect([n, h, k].map((r) => r.features.length)).toEqual([1, 1, 1]);

      stubs.nominatim.respondWith({ status: 500 });
      const before = stubs.nominatim.requests.length;
      await new geo.GeoCoderNominatim().query(address, "import");
      expect(stubs.nominatim.requests.length - before).toBeGreaterThan(1); // axios-retry repeats 5xx
    } finally {
      config.updateApiConfig({
        geoCodingBaseUrls: defaults,
      } as unknown as Parameters<typeof config.updateApiConfig>[0]);
      for (const s of Object.values(stubs)) await s.close();
    }
  }, 30_000);
});

describe("R2 WP0 smoke: N5 location CSV import", () => {
  it("runScript('processLocationDataImportFile') reads argv", async () => {
    await expect(
      runScript("processLocationDataImportFile", [])
    ).rejects.toThrow(/importId/);
    const imp = await getFactories().dataImport({
      type: "location",
      status: DataImportStatus.CREATED,
    });
    // not in PROCESS: the script refuses; the behaviour itself is WP5's business
    await runScript("processLocationDataImportFile", [
      `--importId=${imp.id}`,
    ]).catch(() => undefined);
  });
});

describe("R2 WP0 smoke: location CSV export seam", () => {
  it("processLocationDataExportFile imports without running and runScript can call run()", async () => {
    const mod = await import(
      "../../../src/scripts/processLocationDataExportFile"
    );
    expect(typeof mod.run).toBe("function");
    await expect(
      runScript("processLocationDataExportFile", [])
    ).rejects.toThrow(/exportId/);
    // a missing export: the script refuses; the behaviour itself is the export work package's business
    await runScript("processLocationDataExportFile", ["--exportId=999"]).catch(
      () => undefined
    );
  });
});
