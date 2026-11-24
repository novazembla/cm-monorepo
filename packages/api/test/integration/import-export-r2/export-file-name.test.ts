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

  it("[BUG] F24 the random part of the export file name is drawn from all 62 letters and digits (H, X, Y and Z included)", async () => {
    await getFactories().event();
    const id = await createExport({ as: "editor" });
    alphabets.length = 0;

    const err = await runExport(id);
    if (err) throw new Error(`setup: export run failed: ${err}`);
    const { fileName } = await readExportSheet(id);

    // the export script creates its generator once, at module load, with size 24
    const used = alphabets.find((a) => a.size === 24);
    expect(used, "export script built a 24-character generator").toBeDefined();
    expect(fileName).toMatch(/^export-[0-9A-Za-z]{24}\.xlsx$/);
    const missing = [...ALPHANUMERIC].filter(
      (c) => !used!.alphabet.includes(c)
    );
    expect(missing).toEqual([]);
  });
});
