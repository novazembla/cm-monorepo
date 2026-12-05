/**
 * WP0 e2e smoke: admin logs in through /login; the sidebar link "Events"
 * leads to the events list. Also checks the job runner and the network guard.
 */
import { test, expect } from "../../support/network";
import { resetAndSeed, e2eDb } from "../../support/db";
import { loginAs } from "../../support/auth";
import { runExportJob, runJob } from "../../support/jobs";
import {
  DataExportStatus,
  type Factories,
} from "../../../packages/api/test/support/factories";

test.describe("WP0 smoke", () => {
  let f: Factories;
  test.beforeEach(async () => {
    ({ f } = await resetAndSeed());
    await f.event({ title: "Smoke Event E2E" });
  });

  test("admin logs in and opens Events from the sidebar", async ({
    page,
    network,
  }) => {
    await loginAs(page, "administrator");
    await page.getByRole("link", { name: "Events" }).first().click();
    await expect(page).toHaveURL(/\/events$/);
    await expect(
      page.getByRole("heading", { name: "Events" }).first()
    ).toBeVisible();
    await expect(page.getByText("Smoke Event E2E")).toBeVisible();
    expect(network.blocked).toEqual([]);
  });

  test("Events update form: seam controls have their accessible names (U1–U5)", async ({
    page,
    network,
  }) => {
    const ev = await f.event({
      title: "Selector Event",
      description: { de: "<p>Beschreibung</p>", en: "<p>Description</p>" },
      address: "<p>Adresse</p>",
      organiser: "<p>Veranstalter</p>",
    });
    await loginAs(page, "administrator");
    // navigate inside the SPA: a full reload right after login can bounce back to /login
    // (session restore via authRefresh races), which is not what this smoke is about
    await page.getByRole("link", { name: "Events" }).first().click();
    await page
      .getByRole("row", { name: /Selector Event/ })
      .getByRole("link", { name: "Edit event" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/events/update/${ev.id}$`));

    await expect(
      page.getByRole("combobox", { name: "Publish status" })
    ).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Owner" })).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Location", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Description (DE)", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Address", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Organiser", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Date", exact: true })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Begin", exact: true })
    ).toHaveValue("10:00");
    await expect(
      page.getByRole("textbox", { name: "End", exact: true })
    ).toHaveValue("18:00");
    // the Events form renders the description editor for DE only
    await expect(
      page.getByRole("textbox", { name: /^Description \(/ })
    ).toHaveCount(1);
    expect(network.blocked).toEqual([]);
  });

  test("job runner runs an export against the e2e DB; a bad id exits 1", async ({
    request,
  }) => {
    const exp = await f.dataExport({
      type: "event",
      status: DataExportStatus.PROCESS,
      meta: {},
    });
    await runExportJob(exp.id);
    const row = await e2eDb().dataExport.findUnique({
      where: { id: exp.id },
      include: { file: true },
    });
    expect(row?.status).toBe(DataExportStatus.PROCESSED);
    // the job gets the API's BASE_URL_API, so the download link points at the e2e API; it is signed, the plain path is refused
    const fileUrl = (row?.file?.meta as { originalFileUrl?: string } | null)
      ?.originalFileUrl as string;
    expect(new URL(fileUrl).origin + new URL(fileUrl).pathname).toMatch(
      /^http:\/\/localhost:4499\/exports\/.+\.xlsx$/
    );
    const dl = await request.get(fileUrl);
    expect(dl.status()).toBe(200);
    expect(
      (
        await request.get(new URL(fileUrl).origin + new URL(fileUrl).pathname)
      ).status()
    ).toBe(403);
    expect((await dl.body()).subarray(0, 2).toString()).toBe("PK"); // xlsx = zip
    expect(
      (await runJob("processEventDataExportFile", ["--exportId=999"])).code
    ).toBe(1);
  });
});
