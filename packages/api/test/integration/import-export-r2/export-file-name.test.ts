/**
 * Round two – the random part of export file names. `nanoid` is wrapped for this file
 * so the test sees the alphabet the export script builds its generator from (the
 * generator still works as before).
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getFactories } from "../../support/db";
import {
  clearExportsDir,
  createExport,
  readExportSheet,
  runExport,
} from "../xlsx-export/helpers";
import {
  createLocationExport,
  locationTaxonomies,
  readExportSheet as readLocationExportSheet,
  runLocationExport,
} from "../location-export/helpers";

const alphabets = vi.hoisted(() => [] as { alphabet: string; size: number }[]);

vi.mock("nanoid", async (orig) => {
  const real = await orig<typeof import("nanoid")>();
  return {
    ...real,
    customAlphabet: (alphabet: string, size?: number) => {
      alphabets.push({ alphabet, size: size ?? 21 });
      return real.customAlphabet(alphabet, size);
    },
  };
});

const ALPHANUMERIC =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

describe("XLSX export: file name", () => {
  beforeEach(() => clearExportsDir());
  afterAll(() => clearExportsDir());

  it.each([
    {
      label: "event export",
      run: async () => {
        await getFactories().event();
        const id = await createExport({ as: "editor" });
        alphabets.length = 0;
        const err = await runExport(id);
        if (err) throw new Error(`setup: export run failed: ${err}`);
        return (await readExportSheet(id)).fileName;
      },
    },
    {
      label: "location export",
      run: async () => {
        await locationTaxonomies();
        await getFactories().location();
        const id = await createLocationExport({ as: "editor" });
        alphabets.length = 0;
        const err = await runLocationExport(id);
        if (err) throw new Error(`setup: export run failed: ${err}`);
        return (await readLocationExportSheet(id)).fileName;
      },
    },
  ])(
    "$label: the random part of the export file name is drawn from all 62 letters and digits (H, X, Y and Z included)",
    async (row) => {
      const fileName = await row.run();

      // every 24-character generator created while the script ran (its own or a shared one) draws from all 62 characters
      const used = alphabets.filter((a) => a.size === 24);
      expect(used.length, "a 24-character generator was built").toBeGreaterThan(
        0
      );
      const missing = used.map((a) =>
        [...ALPHANUMERIC].filter((c) => !a.alphabet.includes(c)).join("")
      );
      expect(missing).toEqual(used.map(() => ""));
      expect(fileName).toMatch(/^export-[0-9A-Za-z]{24}\.xlsx$/);
    }
  );
});
