/**
 * Edit link journeys (@share): an editor hands out a link, the holder edits in share mode, and the two sessions stay apart.
 * Editor and English UI as in the other specs. The link holder always works in a fresh browser context (no admin session), except
 * in the separate-sessions case, where the share tab sits next to the editor's tab in one context on purpose.
 *
 * - SH-E1 an editor creates a link, a fresh browser opens it, edits a text, uploads the hero image, reloads and saves; the record
 *   waits for review, the image belongs to the editor, and the editor's screen shows the change came through a link.
 * - SH-E2 removing the hero image in share mode deletes it when only this record used it; the record waits for review.
 * - SH-E3 Preview in share mode posts a sealed ticket to the website (the website is not part of this stack: the post is answered
 *   by a stub), and the ticket's token reads the shared draft and no other draft.
 * - SH-E4 the editor revokes the link while the share tab is open: its next save is refused and the ended-session page shows;
 *   the link no longer opens.
 * - SH-E5 an editor session and a share session in one browser neither log out nor change each other.
 * - SH-E6 the holder of an event's edit link removes a gallery image, uploads one, and removes an image that a location also
 *   uses: that one is only detached from the event and stays with the location; the event waits for review.
 *
 * Targets:
 * - apps/backend/src/share/ShareApp.tsx › ShareRoot, ShareReady
 * - apps/backend/src/share/ShareLinksDialog.tsx › ShareLinksDialog
 * - apps/backend/src/hooks/useAuthentication.ts › openPreview
 */
import { createHash } from "node:crypto";
import type { Browser, BrowserContext, Page, TestInfo } from "@playwright/test";
import { test, expect, installNetworkGuard } from "../../support/network";
import { e2eDb, resetAndSeed } from "../../support/db";
import { loginWithSession, logout } from "../../support/auth";
import { photoPng } from "../../support/upload-files";
import { API_URL, FRONTEND_URL } from "../../paths";
import {
  ImageStatus,
  PublishStatus,
} from "../../../packages/api/test/support/factories";
import {
  TEST_PREVIEW_KEY,
  openPreviewTicket,
} from "../../../packages/api/test/support/preview-ticket";
import {
  adminLocation,
  openLocationForEdit,
  seededAt,
  titleDe,
  updateButton,
} from "../locations/helpers";

/** 43 base64url characters, as the API makes them. */
const TOKEN = "E2e-ShareLinkTokenForTheShareJourneys01234567".slice(0, 43);

const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000);

/** A link as the API stores it (the dialog is not what these journeys are about, except in SH-E1 and SH-E4's revoke). */
async function seedLink(
  locationId: number,
  createdById: number,
  token = TOKEN
) {
  return e2eDb().shareLink.create({
    data: {
      tokenHash: hashOf(token),
      locationId,
      createdById,
      expiresAt: inDays(14),
    },
  });
}

/** A link for an event, as the API stores it. */
async function seedEventLink(
  eventId: number,
  createdById: number,
  token = TOKEN
) {
  return e2eDb().shareLink.create({
    data: {
      tokenHash: hashOf(token),
      eventId,
      createdById,
      expiresAt: inDays(14),
    },
  });
}

const shareUrl = (token = TOKEN) => `/share#${token}`;

/** A second browser: its own cookies and storage, the project's viewport and language, and the network guard. */
async function freshBrowser(browser: Browser, testInfo: TestInfo) {
  const { baseURL, viewport, locale, timezoneId } = testInfo.project.use;
  const context = await browser.newContext({
    baseURL,
    viewport,
    locale,
    timezoneId,
  });
  const network = await installNetworkGuard(context);
  return { context, network };
}

const featuredImage = (page: Page) =>
  page.getByRole("group", { name: "Featured image" });
const reviewNotice = (page: Page) =>
  page.getByText(/The entry now waits for review/);
const savedByLinkNotice = (page: Page) =>
  page.getByText("Changed through an edit link", { exact: true });
const shareDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Edit link" });

/** The share shell has only the form: no menu, no owner and no status controls. */
async function expectBareShell(page: Page) {
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Locations", exact: true })
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Test$/ })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Share", exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByText(/^(Owner|Publication status|Status)$/)
  ).toHaveCount(0);
}

/** Opens the share page on `page` and waits for the form of the record. */
async function openShare(page: Page, title: string, token = TOKEN) {
  await page.goto(shareUrl(token));
  await expect(titleDe(page)).toHaveValue(title);
}

async function closeContext(context: BrowserContext) {
  await context.close();
}

test.describe("Edit links @share", () => {
  test("an editor creates a link; a fresh browser edits, uploads, reloads and saves; the record waits for review (SH-E1)", async ({
    page,
    browser,
  }, testInfo) => {
    const { base, f } = await resetAndSeed();
    const loc = await adminLocation(f, {
      title: "Geteilter Ort",
      slug: { de: "geteilter-ort", en: "geteilter-ort-en" },
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      updatedAt: seededAt(1),
    });

    await loginWithSession(page, "editor");
    await openLocationForEdit(page, "Geteilter Ort", loc.id);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(shareDialog(page)).toBeVisible();
    await shareDialog(page)
      .getByRole("button", { name: "Create link" })
      .click();
    const address = shareDialog(page).getByRole("textbox", { name: "Link" });
    await expect(address).toHaveValue(/\/share#[\w-]{43}$/);
    const url = await address.inputValue();
    await shareDialog(page).getByRole("button", { name: "Close" }).click();
    await expect(shareDialog(page)).toHaveCount(0);

    const { context, network } = await freshBrowser(browser, testInfo);
    try {
      const share = await context.newPage();
      // the API builds the address from the admin host it is configured with; the stack's host is another, so open the same path here
      await share.goto(`/share${new URL(url).hash}`);
      await expect(titleDe(share)).toHaveValue("Geteilter Ort");
      // the token leaves the address bar
      await expect(share).toHaveURL(/\/share$/);
      expect(new URL(share.url()).hash).toBe("");
      await expectBareShell(share);

      // the session survives a reload through the share cookie
      await share.reload();
      await expect(titleDe(share)).toHaveValue("Geteilter Ort");
      await expectBareShell(share);

      await titleDe(share).fill("Geteilter Ort neu");
      await featuredImage(share)
        .getByLabel("Image", { exact: true })
        .setInputFiles(photoPng());
      await expect(
        featuredImage(share).getByRole("button", { name: "Delete image" })
      ).toBeVisible();
      // an image needs its English alternative text and copyright line
      await featuredImage(share)
        .getByRole("textbox", { name: "Alternative text (en)" })
        .fill("A photo");
      await featuredImage(share)
        .getByRole("textbox", { name: "Copyright information (en)" })
        .fill("Photo Studio");

      await updateButton(share).click();
      await expect(reviewNotice(share)).toBeVisible();
      expect(network.blocked).toEqual([]);
    } finally {
      await closeContext(context);
    }

    await expect
      .poll(async () => {
        const row = await e2eDb().location.findUnique({
          where: { id: loc.id },
          select: {
            status: true,
            title_de: true,
            heroImage: { select: { ownerId: true } },
          },
        });
        return {
          status: row?.status,
          title: row?.title_de,
          imageOwner: row?.heroImage?.ownerId,
        };
      })
      .toEqual({
        status: PublishStatus.FORREVIEW,
        title: "Geteilter Ort neu",
        imageOwner: base.users.editor.id,
      });

    // the editor sees that the last change came through a link
    await openLocationForEdit(page, "Geteilter Ort neu", loc.id);
    await expect(savedByLinkNotice(page)).toBeVisible();
  });

  test("removing the hero image in share mode deletes it when only this record used it; the record waits for review (SH-E2)", async ({
    browser,
  }, testInfo) => {
    const { base, f } = await resetAndSeed();
    const loc = await adminLocation(f, {
      title: "Ort mit Bild",
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      heroImage: true,
      updatedAt: seededAt(1),
    });
    const heroId = loc.heroImage?.id;
    expect(heroId).toBeDefined();
    await seedLink(loc.id, base.users.editor.id);

    const { context, network } = await freshBrowser(browser, testInfo);
    try {
      const share = await context.newPage();
      await openShare(share, "Ort mit Bild");
      await featuredImage(share)
        .getByRole("button", { name: "Delete image" })
        .click();
      await share.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(
        featuredImage(share).getByText(
          "Drag & drop an image here, or click to select one"
        )
      ).toBeVisible();
      await updateButton(share).click();
      await expect(reviewNotice(share)).toBeVisible();
      expect(network.blocked).toEqual([]);
    } finally {
      await closeContext(context);
    }

    // "deleted" is the image's status; the housekeeping removes the row later
    await expect
      .poll(
        async () =>
          (await e2eDb().image.findUnique({ where: { id: heroId } }))?.status
      )
      .toBe(ImageStatus.DELETED);
    const row = await e2eDb().location.findUnique({
      where: { id: loc.id },
      select: { status: true, heroImage: { select: { id: true } } },
    });
    expect(row?.status).toBe(PublishStatus.FORREVIEW);
    expect(row?.heroImage).toBeNull();
  });

  test("Preview in share mode posts a sealed ticket whose token reads the shared draft and no other draft (SH-E3)", async ({
    browser,
    request,
  }, testInfo) => {
    const { base, f } = await resetAndSeed();
    const shared = await adminLocation(f, {
      title: "Geteilter Entwurf",
      slug: { de: "geteilter-entwurf", en: "geteilter-entwurf-en" },
      status: PublishStatus.DRAFT,
      ownerId: base.users.editor.id,
      updatedAt: seededAt(1),
    });
    const other = await adminLocation(f, {
      title: "Anderer Entwurf",
      slug: { de: "anderer-entwurf", en: "anderer-entwurf-en" },
      status: PublishStatus.DRAFT,
      ownerId: base.users.editor.id,
      updatedAt: seededAt(2),
    });
    await seedLink(shared.id, base.users.editor.id);

    const { context } = await freshBrowser(browser, testInfo);
    try {
      const share = await context.newPage();
      // registered after the network guard, so it answers the website's address first: the website does not run in this stack
      const posted: {
        method: string;
        ticket: string | null;
        origin: string | undefined;
      }[] = [];
      await context.route(`${FRONTEND_URL}/api/preview`, async (route) => {
        const req = route.request();
        posted.push({
          method: req.method(),
          ticket: new URLSearchParams(req.postData() ?? "").get("ticket"),
          origin: (await req.allHeaders()).origin,
        });
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: "<p>preview stub</p>",
        });
      });

      await openShare(share, "Geteilter Entwurf");
      await share.getByRole("button", { name: "Preview", exact: true }).click();
      await expect.poll(() => posted.length).toBe(1);

      expect(posted[0].method).toBe("POST");
      // the website accepts a post only from the admin app's origin, so the form in the blank tab must send it
      expect(posted[0].origin).toBe(new URL(share.url()).origin);
      const opened = openPreviewTicket(
        posted[0].ticket ?? "",
        TEST_PREVIEW_KEY
      );
      expect(opened).not.toBeNull();
      expect(opened?.path).toMatch(/^\/location\/geteilter-entwurf(-en)?$/);

      const read = async (slug: string) => {
        const res = await request.post(`${API_URL}/graphql`, {
          headers: { authorization: `Bearer ${opened?.token}` },
          data: {
            operationName: "locationQuery",
            query:
              "query locationQuery($slug: String) { location(slug: $slug) { id status } }",
            variables: { slug },
          },
        });
        return (await res.json()) as {
          data?: { location?: { id: number; status: number } | null } | null;
        };
      };

      const own = await read("geteilter-entwurf");
      expect(own.data?.location).toEqual({
        id: shared.id,
        status: PublishStatus.DRAFT,
      });
      const foreign = await read("anderer-entwurf");
      expect(foreign.data?.location ?? null).toBeNull();
      expect(other.id).not.toBe(shared.id);
    } finally {
      await closeContext(context);
    }
  });

  test("revoking the link ends the open share tab at its next request, and the link no longer opens (SH-E4)", async ({
    page,
    browser,
  }, testInfo) => {
    const { base, f } = await resetAndSeed();
    const loc = await adminLocation(f, {
      title: "Ort zum Widerruf",
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      updatedAt: seededAt(1),
    });
    await seedLink(loc.id, base.users.editor.id);

    const { context } = await freshBrowser(browser, testInfo);
    try {
      const share = await context.newPage();
      await openShare(share, "Ort zum Widerruf");

      await loginWithSession(page, "editor");
      await openLocationForEdit(page, "Ort zum Widerruf", loc.id);
      await page.getByRole("button", { name: "Share", exact: true }).click();
      await shareDialog(page)
        .getByRole("button", { name: "Revoke link", exact: true })
        .click();
      await page
        .getByRole("alertdialog", { name: "Revoke this link?" })
        .getByRole("button", { name: "Revoke link", exact: true })
        .click();
      await expect(shareDialog(page).getByText("No open links")).toBeVisible();

      await titleDe(share).fill("Nach dem Widerruf");
      await updateButton(share).click();
      await expect(
        share.getByRole("heading", { name: "Your editing session has ended" })
      ).toBeVisible();

      const again = await context.newPage();
      await again.goto(shareUrl());
      await expect(
        again.getByRole("heading", { name: "This link does not work" })
      ).toBeVisible();
    } finally {
      await closeContext(context);
    }

    const row = await e2eDb().location.findUnique({
      where: { id: loc.id },
      select: { status: true, title_de: true },
    });
    expect(row).toEqual({
      status: PublishStatus.PUBLISHED,
      title_de: "Ort zum Widerruf",
    });
  });

  test("an editor session and a share session in one browser neither log out nor change each other (SH-E5)", async ({
    context,
    page: admin,
  }) => {
    const { base, f } = await resetAndSeed();
    const loc = await adminLocation(f, {
      title: "Ort zweier Sitzungen",
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      updatedAt: seededAt(1),
    });
    await seedLink(loc.id, base.users.editor.id);
    const editorButton = admin.getByRole("button", {
      name: "Editor Test",
      exact: true,
    });

    await loginWithSession(admin, "editor");
    await expect(editorButton).toBeVisible();

    const share = await context.newPage();
    await openShare(share, "Ort zweier Sitzungen");
    await expectBareShell(share);

    // a save in share mode leaves the admin tab alone
    await titleDe(share).fill("Ort zweier Sitzungen neu");
    await updateButton(share).click();
    await expect(reviewNotice(share)).toBeVisible();
    await admin
      .getByRole("link", { name: "Locations", exact: true })
      .first()
      .click();
    await expect(admin).toHaveURL(/\/locations$/);
    await expect(editorButton).toBeVisible();

    // an admin refresh leaves the share tab alone
    await admin.reload();
    await expect(editorButton).toBeVisible();
    await expect(titleDe(share)).toHaveValue("Ort zweier Sitzungen neu");
    await expect(
      share.getByRole("heading", { name: "Your editing session has ended" })
    ).toHaveCount(0);

    // a share reload restores the share session and leaves the admin tab the editor
    await share.reload();
    await expect(titleDe(share)).toHaveValue("Ort zweier Sitzungen neu");
    await expectBareShell(share);
    await expect(admin).toHaveURL(/\/locations$/);
    await expect(editorButton).toBeVisible();

    // a logout in the admin tab does not end the share session
    await logout(admin, "Editor Test");
    await share.reload();
    await expect(titleDe(share)).toHaveValue("Ort zweier Sitzungen neu");
    await titleDe(share).fill("Ort zweier Sitzungen nach dem Logout");
    await updateButton(share).click();
    await expect(reviewNotice(share)).toBeVisible();

    const row = await e2eDb().location.findUnique({
      where: { id: loc.id },
      select: { status: true, title_de: true },
    });
    expect(row).toEqual({
      status: PublishStatus.FORREVIEW,
      title_de: "Ort zweier Sitzungen nach dem Logout",
    });
  });

  test("an event's link holder edits the gallery: removes an image, uploads one, and can only detach an image that a location uses (SH-E6)", async ({
    browser,
  }, testInfo) => {
    const { base, f } = await resetAndSeed();
    const ev = await f.event({
      title: "Geteiltes Konzert",
      description: { de: "<p>Beschreibung</p>", en: "" },
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
      dates: [{ day: "2030-05-01", begin: "10:00", end: "18:00" }],
      images: [1, 2, 3].map((n) => ({
        alt: { de: `Picture ${n}`, en: `Bild ${n}` },
        credits: { de: `Photo ${n}`, en: `Foto ${n}` },
      })),
    });
    const [own, shared, kept] = ev.images.map((i) => i.id);
    // the second image is also in the gallery of a location
    const loc = await adminLocation(f, {
      title: "Ort mit gemeinsamem Bild",
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.editor.id,
    });
    await e2eDb().location.update({
      where: { id: loc.id },
      data: { images: { connect: { id: shared } } },
    });
    await seedEventLink(ev.id, base.users.editor.id);

    const gallery = (page: Page) => page.getByRole("group", { name: "Images" });
    const altTexts = (page: Page) =>
      gallery(page).getByRole("textbox", { name: "Alternative text (de)" });

    const { context, network } = await freshBrowser(browser, testInfo);
    try {
      const share = await context.newPage();
      await openShare(share, "Geteiltes Konzert");
      await expectBareShell(share);
      await expect(altTexts(share)).toHaveCount(3);

      // the image only this event used is deleted
      await gallery(share)
        .getByRole("button", { name: "Delete image" })
        .nth(0)
        .click();
      await share.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(altTexts(share)).toHaveCount(2);

      // the image that a location also uses is only detached
      await gallery(share)
        .getByRole("button", { name: "Delete image" })
        .nth(0)
        .click();
      await share.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(altTexts(share)).toHaveCount(1);

      // a new image, with its texts
      await gallery(share).getByRole("button", { name: "Add Image" }).click();
      await gallery(share)
        .getByLabel(/^Image\s*\*?$/)
        .setInputFiles(photoPng());
      await expect(
        gallery(share).getByRole("button", { name: "Delete image" })
      ).toHaveCount(2);
      await altTexts(share).nth(1).fill("A link holder's picture");
      await gallery(share)
        .getByRole("textbox", { name: "Copyright information (de)" })
        .nth(1)
        .fill("Link Holder");

      await updateButton(share).click();
      await expect(reviewNotice(share)).toBeVisible();
      expect(network.blocked).toEqual([]);
    } finally {
      await closeContext(context);
    }

    await expect
      .poll(
        async () =>
          (await e2eDb().image.findUnique({ where: { id: own } }))?.status
      )
      .toBe(ImageStatus.DELETED);
    // the shared image is no longer in the event's gallery, and is still in the location's
    const sharedRow = await e2eDb().image.findUnique({
      where: { id: shared },
      select: {
        status: true,
        events: { select: { id: true } },
        locations: { select: { id: true } },
      },
    });
    expect(sharedRow).toEqual({
      status: ImageStatus.READY,
      events: [],
      locations: [{ id: loc.id }],
    });
    const event = await e2eDb().event.findUnique({
      where: { id: ev.id },
      select: {
        status: true,
        images: {
          orderBy: [{ orderNumber: "asc" }, { id: "asc" }],
          select: { id: true, alt_de: true, credits_de: true },
        },
      },
    });
    expect(event?.status).toBe(PublishStatus.FORREVIEW);
    expect(event?.images.map((i) => i.alt_de)).toEqual([
      "Picture 3",
      "A link holder's picture",
    ]);
    expect(event?.images[0].id).toBe(kept);
    expect(event?.images[1].credits_de).toBe("Link Holder");
  });
});
