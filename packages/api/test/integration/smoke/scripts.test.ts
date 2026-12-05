/**
 * WP0 integration smoke for the script seams (A2–A4) and the helpers WP3–WP5
 * build on: runScript, fixture server + base.json, frozen clock, readXlsx,
 * sandbox public/.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataExportStatus, DataImportStatus } from "../../support/factories";
import { runScript } from "../../support/scripts";
import {
  loadBerlinBase,
  loadBerlinMeta,
  refusedUrl,
  startFixtureServer,
} from "../../support/fixture-server";
import { berlin, freezeDate, toBerlinDay } from "../../support/time";
import { listSandboxFiles, sandboxPath } from "../../support/sandbox";
import { readXlsx } from "../../support/xlsx";
import { startTestApi } from "../../support/api";
import {
  dataExportCreateMutationGQL,
  dataExportReadQueryGQL,
} from "@culturemap/core";

describe("WP0 smoke: scripts", () => {
  it("processEventDataExportFile run() writes an xlsx into the sandbox (A4)", async () => {
    const f = getFactories();
    await f.event({
      title: "Export Smoke",
      termIds: [getBaseline().eventType.terms[0].id],
    });
    const exp = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
      meta: {},
    });

    await runScript("processEventDataExportFile", [`--exportId=${exp.id}`]);

    const row = await testDb().dataExport.findUnique({ where: { id: exp.id } });
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    const files = listSandboxFiles("public/exports");
    expect(files).toHaveLength(1);
    const book = await readXlsx(sandboxPath("public/exports", files[0]));
    expect(book.sheetNames).toEqual(["Export"]);
    expect(book.sheet("Export").data).toHaveLength(1);
  });

  it("processEventDataExportFile run() without --exportId rejects (CLI would exit 1)", async () => {
    await expect(runScript("processEventDataExportFile", [])).rejects.toThrow(
      /exportId/
    );
  });

  it("processEventDataImportFile run() reads argv (A3)", async () => {
    await expect(runScript("processEventDataImportFile", [])).rejects.toThrow(
      /importId/
    );
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
    });
    // not in PROCESS: the script refuses (behaviour itself is WP4's business)
    await runScript("processEventDataImportFile", [
      `--importId=${imp.id}`,
    ]).catch(() => undefined);
  });

  it("import.berlin.de.calendar run() imports base.json from the local fixture server (A2)", async () => {
    const meta = loadBerlinMeta() as { recordedAt: string };
    freezeDate(berlin(`${toBerlinDay(new Date(meta.recordedAt))} 08:00`));
    await getFactories().user({ role: "editor", ownsEventImports: true });
    const feed = await startFixtureServer({ body: loadBerlinBase() });
    try {
      await runScript("import.berlin.de.calendar", [], {
        config: { eventDataImportUrl: feed.url },
      });
    } finally {
      await feed.close();
    }
    expect(feed.requests).toHaveLength(1);
    const imports = await testDb().dataImport.findMany();
    expect(imports.map((i) => i.status)).toEqual([DataImportStatus.PROCESSED]);
    expect(await testDb().event.count()).toBeGreaterThan(0);
  });

  it("fixture server: status sequences and refused connections", async () => {
    const feed = await startFixtureServer({ status: 503 });
    feed.respondSequence([
      { status: 500 },
      { raw: "<html/>", contentType: "text/html" },
    ]);
    const a = await fetch(feed.url);
    const b = await fetch(feed.url);
    const c = await fetch(feed.url);
    expect([a.status, b.status, c.status]).toEqual([500, 200, 200]);
    expect(await c.text()).toBe("<html/>");
    await feed.close();
    await expect(fetch(await refusedUrl())).rejects.toThrow();
  });

  it("API and script in one file: dataExportCreate over GraphQL -> runScript -> dataExportRead", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    await getFactories().event({ title: "Flow Event" });
    const created = await api.gql(
      dataExportCreateMutationGQL,
      { data: { title: "Flow export", lang: "en", type: "event", meta: {} } },
      { as: editor }
    );
    expect(created.errors).toBeUndefined();
    const { dataExportCreate } = expectData<{
      dataExportCreate: { id: number; status: number };
    }>(created);
    const id = dataExportCreate.id;
    expect(dataExportCreate.status).toBe(DataExportStatus.PROCESS);

    await runScript("processEventDataExportFile", [`--exportId=${id}`]);

    const read = await api.gql(
      dataExportReadQueryGQL,
      { id, type: "event" },
      { as: editor }
    );
    expect(read.errors).toBeUndefined();
    const { dataExportRead } = expectData<{
      dataExportRead: {
        status: number;
        file: { meta: { originalFileName: string } };
      };
    }>(read);
    expect(dataExportRead.status).toBe(DataExportStatus.PROCESSED);
    expect(dataExportRead.file.meta.originalFileName).toMatch(/\.xlsx$/);
  });

  it("runScript can be called many times in one file (fresh module state each time)", async () => {
    const warnings: string[] = [];
    const onWarning = (w: Error) => warnings.push(w.name);
    process.on("warning", onWarning);
    try {
      for (let i = 0; i < 15; i += 1) {
        await expect(
          runScript("processEventDataExportFile", [])
        ).rejects.toThrow(/exportId/);
      }
      await new Promise((ok) => setTimeout(ok, 50));
    } finally {
      process.off("warning", onWarning);
    }
    expect(warnings).not.toContain("MaxListenersExceededWarning");
  });

  it("sandbox paths resolve inside the per-worker tmp dir", () => {
    expect(sandboxPath("public")).toBe(join(process.cwd(), "public"));
  });
});
