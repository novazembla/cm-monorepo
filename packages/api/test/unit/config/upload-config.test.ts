/**
 * Upload limits and allowed types per kind: defaults, site overrides, start-up validation.
 * Each test loads a fresh config module.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiConfigOverwrite } from "../../../src/config";

const MIB = 1024 * 1024;
const freshConfig = async () => import("../../../src/config");

beforeEach(() => {
  vi.resetModules();
});

describe("upload config", () => {
  it("the upload defaults are 10 MiB JPEG/PNG/WebP for images, 10 MiB PDF/DOC/DOCX for documents and 50 MiB CSV for import", async () => {
    const config = await freshConfig();
    expect(config.getApiConfig().uploads).toEqual({
      images: { maxFileSize: 10 * MIB, types: ["jpeg", "png", "webp"] },
      documents: { maxFileSize: 10 * MIB, types: ["pdf", "doc", "docx"] },
      import: { maxFileSize: 50 * MIB, types: ["csv"] },
    });
  });

  it("a site config changes size and types of one upload kind and keeps the others", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      uploads: { images: { maxFileSize: 5 * MIB, types: ["png"] } },
    } as ApiConfigOverwrite);
    const uploads = config.getApiConfig().uploads;
    expect(uploads.images).toEqual({ maxFileSize: 5 * MIB, types: ["png"] });
    expect(uploads.documents.types).toEqual(["pdf", "doc", "docx"]);
    expect(uploads.import.maxFileSize).toBe(50 * MIB);
    expect(() => config.assertUploadConfig(uploads)).not.toThrow();
  });

  it("an unknown upload type stops start-up with a message naming the kind and the type", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      uploads: { documents: { types: ["pdf", "exe"] } },
    } as ApiConfigOverwrite);
    expect(() =>
      config.assertUploadConfig(config.getApiConfig().uploads)
    ).toThrow(/documents.*exe/);
  });

  it("a type another kind accepts (csv for images) stops start-up", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      uploads: { images: { types: ["jpeg", "csv"] } },
    } as ApiConfigOverwrite);
    expect(() =>
      config.assertUploadConfig(config.getApiConfig().uploads)
    ).toThrow(/images.*csv/);
  });

  it("a maxFileSize that is not a positive integer stops start-up", async () => {
    const config = await freshConfig();
    for (const bad of [0, -1, 1.5, "10", Number.NaN]) {
      config.updateApiConfig({
        uploads: { import: { maxFileSize: bad } },
      } as ApiConfigOverwrite);
      expect(() =>
        config.assertUploadConfig(config.getApiConfig().uploads)
      ).toThrow(/import\.maxFileSize/);
    }
  });

  it("an unknown upload kind (a mistyped key) stops start-up with a message naming it", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      uploads: { image: { maxFileSize: MIB } },
    } as unknown as ApiConfigOverwrite);
    expect(() =>
      config.assertUploadConfig(config.getApiConfig().uploads)
    ).toThrow(/uploads\.image is not a known upload kind/);
  });

  it("initializeExpressApp stops on an unknown upload type", async () => {
    const config = await freshConfig();
    config.updateApiConfig({
      uploads: { images: { types: ["bmp"] } },
    } as unknown as ApiConfigOverwrite);
    const { initializeExpressApp } = await import("../../../src/app");
    expect(() => initializeExpressApp()).toThrow(/images.*bmp/);
    // importing the whole app is the first heavy import of the file and can pass 5 s under load
  }, 20_000);
});
