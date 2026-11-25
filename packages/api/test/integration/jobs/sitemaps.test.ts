/**
 * Sitemap generation (`src/scripts/generateSitemaps.ts`) run in-process through
 * `runScript("generateSitemaps")`. It writes `<baseDir>/public/sitemap/` (baseDir = the
 * sandbox cwd). A build failure is injected with a refused `db.url`: the build cannot reach the
 * database and run() rejects (the sitemaps in place stay).
 */
import { describe, expect, it } from "vitest";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { getFactories } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import { sandboxPath } from "../../support/sandbox";
import { refusedUrl } from "../../support/fixture-server";

const sitemapDir = () => sandboxPath("public/sitemap");

const deadDbUrl = async () =>
  `postgresql://cm:cm@${new URL(await refusedUrl()).host}/cm_test_dead`;

describe("sitemap index", () => {
  it("sitemap_index.xml lists its entries without separators between them", async () => {
    const f = getFactories();
    await f.event({ title: "Sitemap event", status: PublishStatus.PUBLISHED });
    await f.location({
      title: "Sitemap location",
      status: PublishStatus.PUBLISHED,
    });

    await runScript("generateSitemaps");

    const xml = readFileSync(join(sitemapDir(), "sitemap_index.xml"), "utf8");
    const entries = xml.match(/<sitemap>[\s\S]*?<\/sitemap>/g) ?? [];
    if (entries.length < 2)
      throw new Error(
        `setup: expected at least 2 index entries, got ${entries.length}`
      );
    const between = xml
      .replace(/<sitemap>[\s\S]*?<\/sitemap>/g, "")
      .replace(/<[^>]+>/g, "");
    expect(between.trim()).toBe("");
  });

  it("lists one sitemap file per published module with content", async () => {
    const f = getFactories();
    await f.event({ title: "Sitemap event", status: PublishStatus.PUBLISHED });
    await f.location({
      title: "Sitemap location",
      status: PublishStatus.PUBLISHED,
    });

    await runScript("generateSitemaps");

    const xml = readFileSync(join(sitemapDir(), "sitemap_index.xml"), "utf8");
    expect(xml).toContain("sitemap_events_1.xml");
    expect(xml).toContain("sitemap_locations_1.xml");
    expect(existsSync(join(sitemapDir(), "sitemap_events_1.xml"))).toBe(true);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  });
});

describe("sitemap rebuild", () => {
  it("a failing build keeps the previous sitemaps", async () => {
    mkdirSync(sitemapDir(), { recursive: true });
    writeFileSync(
      join(sitemapDir(), "sitemap_index.xml"),
      "<sitemapindex>previous</sitemapindex>"
    );
    writeFileSync(
      join(sitemapDir(), "sitemap_events_1.xml"),
      "<urlset>previous</urlset>"
    );

    const outcome = await runScript("generateSitemaps", [], {
      config: { db: { url: await deadDbUrl() } },
    }).then(
      () => "resolved",
      () => "rejected"
    );

    expect(outcome).toBe("rejected");
    expect(existsSync(`${sitemapDir()}.building`)).toBe(false);
    expect(readdirSync(sitemapDir()).sort()).toEqual(
      expect.arrayContaining(["sitemap_events_1.xml", "sitemap_index.xml"])
    );
    expect(readFileSync(join(sitemapDir(), "sitemap_index.xml"), "utf8")).toBe(
      "<sitemapindex>previous</sitemapindex>"
    );
  }, 30_000);

  it("the backup of an interrupted swap is restored when the next build fails", async () => {
    mkdirSync(`${sitemapDir()}.replaced`, { recursive: true });
    writeFileSync(
      join(`${sitemapDir()}.replaced`, "sitemap_index.xml"),
      "<sitemapindex>previous</sitemapindex>"
    );

    await runScript("generateSitemaps", [], {
      config: { db: { url: await deadDbUrl() } },
    }).catch(() => undefined);

    expect(readFileSync(join(sitemapDir(), "sitemap_index.xml"), "utf8")).toBe(
      "<sitemapindex>previous</sitemapindex>"
    );
    expect(existsSync(`${sitemapDir()}.replaced`)).toBe(false);
  }, 30_000);

  it("a successful build replaces the previous sitemaps", async () => {
    mkdirSync(sitemapDir(), { recursive: true });
    writeFileSync(
      join(sitemapDir(), "sitemap_index.xml"),
      "<sitemapindex>previous</sitemapindex>"
    );
    writeFileSync(
      join(sitemapDir(), "sitemap_tours_1.xml"),
      "<urlset>previous</urlset>"
    );

    await runScript("generateSitemaps");

    expect(
      readFileSync(join(sitemapDir(), "sitemap_index.xml"), "utf8")
    ).not.toContain("previous");
    expect(existsSync(join(sitemapDir(), "sitemap_tours_1.xml"))).toBe(false);
  });
});
