/**
 * Exit status of the scripts the crons start (sitemaps, image conversion) when a run fails.
 * Each is called through `runScript`; "run() rejects" stands for "the CLI exits non-zero"
 * (the CLI exits 1 only when run() rejects). The failure is a refused database URL.
 */
import { describe, expect, it } from "vitest";
import { refusedUrl } from "../../support/fixture-server";
import { runScript, type ScriptName } from "../../support/scripts";

const deadDbUrl = async () =>
  `postgresql://cm:cm@${new URL(await refusedUrl()).host}/cm_test_dead`;

const outcome = async (name: ScriptName) =>
  runScript(name, [], { config: { db: { url: await deadDbUrl() } } }).then(
    () => "resolved",
    () => "rejected"
  );

describe("scripts started by crons: failed runs", () => {
  it("[BUG] KB-9704 a sitemap run that cannot read the database rejects, so the CLI exits non-zero", async () => {
    expect(await outcome("generateSitemaps")).toBe("rejected");
  }, 30_000);

  it("[BUG] KB-9705 an image conversion run that cannot read the database rejects, so the CLI exits non-zero", async () => {
    expect(await outcome("dbConvertImages")).toBe("rejected");
  }, 30_000);
});
