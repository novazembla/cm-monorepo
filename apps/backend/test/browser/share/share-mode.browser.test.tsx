/**
 * Share mode (src/share/*): the page `/share#<token>` that the holder of an edit link uses. It runs
 * the location and event edit forms with the share session, inside session mode so that the admin
 * store and client exist next to it.
 */
import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { PublishStatus } from "@culturemap/core";

import { authentication } from "~/services";
import {
  locationFixture,
  locationHandlers,
  locationImage,
} from "../../support/data";
import { httpAnswer, useSessionMode } from "../../support/session";
import { eventFixture, updateQueryResult } from "../events/fixtures";
import { leaveGuardArmed } from "../locations/helpers";
import { imageFile, stubUploads } from "../../support/uploads";
import {
  NEEDS_REFRESH,
  SHARE_ENDED,
  SHARE_INVALID,
  SHARE_ROOT_FIELDS,
  SHARE_TOKEN,
  renderSharePage,
  sentOperations,
  setAddressHash,
  shareSessionAnswer,
} from "./harness";

describe("Share mode", () => {
  const session = useSessionMode();

  const baseHandlers = () => ({
    ...locationHandlers({ location: locationFixture() }),
    settings: { data: { settings: [], modules: [] } },
    locationUpdate: (v: Record<string, unknown>) => ({
      data: { locationUpdate: { id: v.id, status: PublishStatus.FORREVIEW } },
    }),
  });

  const openShared = async (hash: string | null = SHARE_TOKEN) => {
    setAddressHash(hash ?? "");
    return renderSharePage(session);
  };

  const titleDe = () => page.getByRole("textbox", { name: "Title (de)" });

  describe("Share mode: opening the link", () => {
    it("exchanges the token once, removes it from the address and shows the record", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });
      const before = window.history.length;

      await openShared();

      await expect.element(titleDe()).toHaveValue("Haus am See");
      expect(session.callsOf("authShareLogin")).toHaveLength(1);
      expect(session.callsOf("authShareLogin")[0].variables).toEqual({
        token: SHARE_TOKEN,
      });
      expect(window.location.hash).toBe("");
      // the history entry was replaced, not added to
      expect(window.history.length).toBe(before);
      // the record comes from the session answer, and is read with the share token
      expect(session.lastCall("location")?.variables).toEqual({ id: 21 });
      expect(session.lastCall("location")?.authorization).toBe(
        "Bearer share-access-1"
      );
    });

    it("restores the session from the cookie on a reload (no token in the address)", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareRefresh: shareSessionAnswer("authShareRefresh", {
          subject: "Location",
          recordId: 21,
        }),
      });

      await openShared(null);

      await expect.element(titleDe()).toHaveValue("Haus am See");
      expect(session.callsOf("authShareLogin")).toHaveLength(0);
      expect(session.callsOf("authShareRefresh")).toHaveLength(1);
    });

    it("shows an event when the session says so", async () => {
      session.setHandlers({
        event: updateQueryResult(eventFixture({ id: 12 })),
        settings: { data: { settings: [], modules: [] } },
        eventUpdate: (v: Record<string, unknown>) => ({
          data: { eventUpdate: { id: v.id, status: PublishStatus.FORREVIEW } },
        }),
        authShareRefresh: shareSessionAnswer("authShareRefresh", {
          subject: "Event",
          recordId: 12,
        }),
      });

      await openShared(null);

      await expect.element(titleDe()).toHaveValue("Jazzabend");
      expect(session.lastCall("event")?.variables).toEqual({ id: 12 });
    });

    it("shows one page for a link that is expired, revoked or unknown, and removes the token", async () => {
      session.setHandlers({ authShareLogin: SHARE_INVALID });

      await openShared();

      await expect
        .element(page.getByRole("heading", { name: "This link does not work" }))
        .toBeVisible();
      expect(window.location.hash).toBe("");
      expect(
        page.getByRole("textbox", { name: "Title (de)" }).elements()
      ).toHaveLength(0);
    });

    it("keeps the token in the address when the API cannot be reached, so a reload can try again", async () => {
      session.setHandlers({ authShareLogin: httpAnswer(500) });

      await openShared();

      await expect
        .element(
          page.getByRole("heading", { name: "The page could not be opened" })
        )
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Try again" }))
        .toBeVisible();
      expect(window.location.hash).toBe(`#${SHARE_TOKEN}`);
    });

    it("shows the ended page when a new tab has no valid share cookie", async () => {
      session.setHandlers({ authShareRefresh: SHARE_ENDED });

      await openShared(null);

      await expect
        .element(
          page.getByRole("heading", { name: "Your editing session has ended" })
        )
        .toBeVisible();
    });
  });

  describe("Share mode: the shell and the form", () => {
    it("shows only the edit form with Preview and Update: no menu, no owner, no status, no list", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      await expect
        .element(page.getByRole("button", { name: "Update" }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Preview" }))
        .toBeVisible();

      for (const name of ["Share", "Cancel", "My profile"]) {
        expect(page.getByRole("button", { name }).elements()).toHaveLength(0);
        expect(page.getByRole("link", { name }).elements()).toHaveLength(0);
      }
      expect(page.getByRole("navigation").elements()).toHaveLength(0);
      expect(
        page.getByRole("combobox", { name: "Publish status" }).elements()
      ).toHaveLength(0);
      expect(page.getByText("Owner", { exact: true }).elements()).toHaveLength(
        0
      );
      // the associated events of the location are not offered
      expect(page.getByText("Associated events").elements()).toHaveLength(0);
    });

    it("reads only what a share token may run (no list of users, no owner)", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      const operations = sentOperations();
      expect(operations.length).toBeGreaterThan(1);
      for (const operation of operations) {
        for (const field of operation.rootFields)
          expect(
            SHARE_ROOT_FIELDS[operation.kind as "query" | "mutation"],
            `${operation.name} runs ${field}`
          ).toContain(field);
      }
      expect(operations.flatMap((o) => o.rootFields)).not.toContain(
        "adminUsers"
      );
    });

    it("saves without an owner, as FORREVIEW, and tells that the entry waits for review", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(page.getByText(/The entry now waits for review/))
        .toBeVisible();
      const call = session.lastCall("locationUpdate");
      expect(call?.authorization).toBe("Bearer share-access-1");
      const data = call?.variables.data as Record<string, unknown>;
      expect(call?.variables.id).toBe(21);
      expect(data.status).toBe(PublishStatus.FORREVIEW);
      expect(data).not.toHaveProperty("owner");
    });

    it("sends an image's texts only when they were changed", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();
      await expect.poll(() => session.callsOf("locationUpdate").length).toBe(1);

      const first = session.lastCall("locationUpdate")?.variables.data as {
        heroImage?: { connect: unknown; update?: unknown };
        images?: { update: unknown[] };
      };
      // nothing about the images changed: they are sent back as they are
      expect(first.heroImage).toEqual({ connect: { id: 301 } });
      expect(first.images?.update).toEqual([]);

      const hero = page
        .getByRole("textbox", { name: "Alternative text (de)" })
        .first();
      await hero.fill("Neuer Text");
      await page.getByRole("button", { name: "Update" }).click();
      await expect.poll(() => session.callsOf("locationUpdate").length).toBe(2);

      const second = session.lastCall("locationUpdate")?.variables.data as {
        heroImage?: { update?: { alt_de?: string } };
      };
      expect(second.heroImage?.update?.alt_de).toBe("Neuer Text");
    });

    const refused = {
      errors: [{ message: "Access Denied", extensions: { code: "FORBIDDEN" } }],
      data: null,
    };

    it("explains a refused save that edited an image instead of the general error", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        locationUpdate: refused,
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await page
        .getByRole("textbox", { name: "Alternative text (de)" })
        .first()
        .fill("Neuer Text");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(page.getByText("The changes could not be saved"))
        .toBeVisible();
      await expect.element(page.getByText(/also used elsewhere/)).toBeVisible();
    });

    it("shows the general error when a refused save did not touch an image", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        locationUpdate: refused,
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(page.getByText(/Something went wrong/))
        .toBeVisible();
      expect(page.getByText(/also used elsewhere/).elements()).toHaveLength(0);
    });

    it("asks for a preview ticket with the share token and posts it to the website in a new tab", async () => {
      const tab = {
        document: document.implementation.createHTMLDocument(""),
        opener: window as Window | null,
        close: vi.fn(),
      };
      const open = vi
        .spyOn(window, "open")
        .mockReturnValue(tab as unknown as Window);
      const posted: { method: string; action: string; fields: string[][] }[] =
        [];
      const submit = vi
        .spyOn(HTMLFormElement.prototype, "submit")
        .mockImplementation(function (this: HTMLFormElement) {
          posted.push({
            method: this.method,
            action: this.action,
            fields: [...new FormData(this).entries()].map(([k, v]) => [
              k,
              String(v),
            ]),
          });
        });
      try {
        session.setHandlers({
          ...baseHandlers(),
          authShareLogin: shareSessionAnswer("authShareLogin"),
          previewTicket: {
            data: {
              previewTicket: {
                __typename: "PreviewTicket",
                ticket: "v1.sealed",
                expires: "2030-01-01T00:00:00.000Z",
              },
            },
          },
        });

        await openShared();
        await expect.element(titleDe()).toHaveValue("Haus am See");
        await page.getByRole("button", { name: "Preview" }).click();

        await vi.waitFor(() => expect(posted).toHaveLength(1));
        expect(open).toHaveBeenCalledWith("", "_blank");
        expect(tab.opener).toBeNull();
        const call = session.lastCall("previewTicket");
        expect(call?.variables).toEqual({
          path: "/location/house-by-the-lake",
        });
        expect(call?.authorization).toBe("Bearer share-access-1");
        expect(posted[0]).toMatchObject({
          method: "post",
          action: expect.stringMatching(/\/api\/preview$/),
          fields: [["ticket", "v1.sealed"]],
        });
      } finally {
        open.mockRestore();
        submit.mockRestore();
      }
    });

    it("Preview with unsaved changes asks first; Save and preview saves for review, then posts the ticket with the share token", async () => {
      const tab = {
        document: document.implementation.createHTMLDocument(""),
        opener: window as Window | null,
        close: vi.fn(),
      };
      const open = vi
        .spyOn(window, "open")
        .mockReturnValue(tab as unknown as Window);
      const posted: string[][] = [];
      const submit = vi
        .spyOn(HTMLFormElement.prototype, "submit")
        .mockImplementation(function (this: HTMLFormElement) {
          posted.push([...new FormData(this).values()].map(String));
        });
      try {
        session.setHandlers({
          ...baseHandlers(),
          authShareLogin: shareSessionAnswer("authShareLogin"),
          previewTicket: {
            data: {
              previewTicket: {
                __typename: "PreviewTicket",
                ticket: "v1.sealed",
                expires: "2030-01-01T00:00:00.000Z",
              },
            },
          },
        });

        await openShared();
        await expect.element(titleDe()).toHaveValue("Haus am See");
        await titleDe().fill("Haus am Teich");
        await page.getByRole("button", { name: "Preview" }).click();
        await page
          .getByRole("alertdialog")
          .getByRole("button", { name: "Save and preview" })
          .click();

        await vi.waitFor(() => expect(posted).toEqual([["v1.sealed"]]));
        expect(open).toHaveBeenCalledTimes(1);
        await expect
          .element(page.getByText(/The entry now waits for review/))
          .toBeVisible();
        const update = session.lastCall("locationUpdate");
        expect(update?.authorization).toBe("Bearer share-access-1");
        expect(update?.variables.data).toMatchObject({
          status: PublishStatus.FORREVIEW,
        });
        expect(session.lastCall("previewTicket")?.authorization).toBe(
          "Bearer share-access-1"
        );
      } finally {
        open.mockRestore();
        submit.mockRestore();
      }
    });

    it("arms the leave guard while the form has unsaved changes", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      expect(leaveGuardArmed()).toBe(false);

      await titleDe().fill("Haus am Teich");

      await expect.poll(leaveGuardArmed).toBe(true);
    });
  });

  describe("Share mode: the access token", () => {
    it("renews a token that is about to end before it saves", async () => {
      let release: (() => void) | undefined;
      session.setHandlers({
        ...baseHandlers(),
        // ends within the margin: the next request needs a new one
        authShareLogin: shareSessionAnswer("authShareLogin", {
          access: "share-access-old",
          expiresInMinutes: 0.1,
        }),
        authShareRefresh: async () => {
          await new Promise<void>((ok) => {
            release = ok;
          });
          return shareSessionAnswer("authShareRefresh", {
            access: "share-access-new",
            expiresInMinutes: 5,
          });
        },
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();

      // the save waits for the renewed token
      await expect
        .poll(() => session.callsOf("authShareRefresh").length)
        .toBe(1);
      expect(session.callsOf("locationUpdate")).toHaveLength(0);

      release?.();

      await expect.poll(() => session.callsOf("locationUpdate").length).toBe(1);
      expect(session.lastCall("locationUpdate")?.authorization).toBe(
        "Bearer share-access-new"
      );
    });

    it("renews a token that is about to end before it uploads, and uploads with the new token", async () => {
      const up = stubUploads();
      let release: (() => void) | undefined;
      session.setHandlers({
        ...baseHandlers(),
        ...locationHandlers({ location: locationFixture({ heroImage: null }) }),
        authShareLogin: shareSessionAnswer("authShareLogin", {
          access: "share-access-old",
          expiresInMinutes: 0.1,
        }),
        authShareRefresh: async () => {
          await new Promise<void>((ok) => {
            release = ok;
          });
          return shareSessionAnswer("authShareRefresh", {
            access: "share-access-new",
            expiresInMinutes: 5,
          });
        },
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await userEvent.upload(
        page.getByLabelText(/^Image\s*\*?$/).first(),
        imageFile()
      );

      // the upload waits for the renewed token
      await expect
        .poll(() => session.callsOf("authShareRefresh").length)
        .toBe(1);
      expect(up.requests).toHaveLength(0);

      release?.();

      await expect.poll(() => up.requests.length).toBe(1);
      expect(up.last()?.config.headers?.authorization).toBe(
        "Bearer share-access-new"
      );
      expect(up.last()?.connectWith).toEqual({
        heroImageLocations: { connect: { id: 21 } },
      });
    });

    it("renews the token once and repeats a request that the API answers with 'maybe refresh'", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        authShareRefresh: shareSessionAnswer("authShareRefresh", {
          access: "share-access-2",
        }),
        locationUpdate: [
          NEEDS_REFRESH,
          (v: Record<string, unknown>) => ({
            data: {
              locationUpdate: { id: v.id, status: PublishStatus.FORREVIEW },
            },
          }),
        ] as never,
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(page.getByText(/The entry now waits for review/))
        .toBeVisible();
      expect(session.callsOf("authShareRefresh")).toHaveLength(1);
      expect(
        session.callsOf("locationUpdate").map((c) => c.authorization)
      ).toEqual(["Bearer share-access-1", "Bearer share-access-2"]);
    });

    it("shows the ended page when the renewal is refused", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        authShareRefresh: SHARE_ENDED,
        locationUpdate: NEEDS_REFRESH,
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");
      await titleDe().fill("Haus am Teich");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(
          page.getByRole("heading", { name: "Your editing session has ended" })
        )
        .toBeVisible();
    });
  });

  describe("Share mode with a second edit link in the same browser", () => {
    it("ends the page instead of turning into the record of the other link", async () => {
      session.setHandlers({
        ...baseHandlers(),
        event: updateQueryResult(eventFixture({ id: 12 })),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        // the cookie is one for every link: it now belongs to a link for an event
        authShareRefresh: shareSessionAnswer("authShareRefresh", {
          subject: "Event",
          recordId: 12,
        }),
      });

      const { shareSession } = await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      expect(await shareSession.refresh()).toBe(false);

      await expect
        .element(page.getByRole("heading", { name: "This link was replaced" }))
        .toBeVisible();
      expect(titleDe().elements()).toHaveLength(0);
      expect(session.callsOf("event")).toHaveLength(0);
      expect(shareSession.getToken()).toBeNull();
    });

    it("keeps the page when the refresh names the same record", async () => {
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
        authShareRefresh: shareSessionAnswer("authShareRefresh", {
          access: "share-access-2",
        }),
      });

      const { shareSession } = await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      expect(await shareSession.refresh()).toBe(true);

      expect(shareSession.getToken()?.token).toBe("share-access-2");
      await expect.element(titleDe()).toHaveValue("Haus am See");
    });
  });

  describe("Share mode and the admin session", () => {
    it("do not meet: tokens, store, storage and tab messages stay apart", async () => {
      const admin = await session.loginAs("editor");
      const adminToken = admin.access.token;
      localStorage.setItem("loginStatus", "logged-in");
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });
      const adminUserBefore = session.store.getState().user.appUserData;

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      // every request of the share page carries the share token, never the admin token
      const shareRequests = session.calls.filter(
        (c) => c.operationName !== "authShareLogin"
      );
      expect(shareRequests.length).toBeGreaterThan(0);
      for (const call of shareRequests)
        expect(call.authorization).toBe("Bearer share-access-1");

      // the admin session is untouched
      expect(authentication.getAuthToken()?.token).toBe(adminToken);
      expect(session.store.getState().user.appUserData).toBe(adminUserBefore);
      expect(session.callsOf("authRefresh")).toHaveLength(0);
      expect(localStorage.getItem("loginStatus")).toBe("logged-in");

      // the admin side logging out in another tab does not touch the share page
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "loginStatus",
          newValue: "logged-out",
        })
      );
      const channel = new BroadcastChannel("cm-admin-session");
      channel.postMessage({ kind: "cm-session", v: 1, reason: "refresh" });
      channel.close();

      await expect.element(titleDe()).toHaveValue("Haus am See");
      expect(session.callsOf("authShareRefresh")).toHaveLength(0);
    });

    it("uses a store of its own: the share user is not the admin user", async () => {
      await session.loginAs("editor");
      session.setHandlers({
        ...baseHandlers(),
        authShareLogin: shareSessionAnswer("authShareLogin"),
      });

      await openShared();
      await expect.element(titleDe()).toHaveValue("Haus am See");

      expect(session.store.getState().user.appUserData?.role).toBe("editor");
      expect(
        page.getByRole("button", { name: "Share" }).elements()
      ).toHaveLength(0);
    });
  });

  describe("Share mode: the gallery of an event", () => {
    const eventHandlers = (extra: Record<string, unknown> = {}) => ({
      event: updateQueryResult(
        eventFixture({
          id: 12,
          images: [locationImage(402), locationImage(403)],
        })
      ),
      settings: { data: { settings: [], modules: [] } },
      eventUpdate: (v: Record<string, unknown>) => ({
        data: { eventUpdate: { id: v.id, status: PublishStatus.FORREVIEW } },
      }),
      authShareLogin: shareSessionAnswer("authShareLogin", {
        subject: "Event",
        recordId: 12,
      }),
      ...extra,
    });
    const gallery = () => page.getByRole("group", { name: "Images" });
    const galleryAlt = (i: number) =>
      gallery().getByRole("textbox", { name: "Alternative text (de)" }).nth(i);

    it("shows the gallery and sends an image's texts only when they were changed", async () => {
      session.setHandlers(eventHandlers());

      await openShared();
      await expect.element(titleDe()).toHaveValue("Jazzabend");
      await expect.element(galleryAlt(1)).toHaveValue("Bild 403");
      await titleDe().fill("Jazzabend 2");
      await page.getByRole("button", { name: "Update" }).click();
      await expect.poll(() => session.callsOf("eventUpdate").length).toBe(1);

      const first = session.lastCall("eventUpdate")?.variables.data as {
        images?: { set: unknown[]; update: unknown[] };
      };
      // nothing about the images changed: the order is sent, and no text
      expect(first.images?.set).toEqual([{ id: 402 }, { id: 403 }]);
      expect(first.images?.update).toEqual([]);

      await galleryAlt(1).fill("Neuer Text");
      await page.getByRole("button", { name: "Update" }).click();
      await expect.poll(() => session.callsOf("eventUpdate").length).toBe(2);

      const second = session.lastCall("eventUpdate")?.variables.data as {
        images?: {
          update: { where: { id: number }; data: { alt_de?: string } }[];
        };
      };
      expect(second.images?.update).toHaveLength(1);
      expect(second.images?.update[0].where).toEqual({ id: 403 });
      expect(second.images?.update[0].data.alt_de).toBe("Neuer Text");
    });

    it("explains a refused save that edited a gallery image instead of the general error", async () => {
      session.setHandlers(
        eventHandlers({
          eventUpdate: {
            errors: [
              { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
            ],
            data: null,
          },
        })
      );

      await openShared();
      await expect.element(galleryAlt(0)).toHaveValue("Bild 402");
      await galleryAlt(0).fill("Neuer Text");
      await page.getByRole("button", { name: "Update" }).click();

      await expect
        .element(page.getByText("The changes could not be saved"))
        .toBeVisible();
      await expect.element(page.getByText(/also used elsewhere/)).toBeVisible();
    });

    it("uploads a gallery image with the share token, connected to the event", async () => {
      const up = stubUploads();
      session.setHandlers(eventHandlers());

      await openShared();
      await expect.element(galleryAlt(1)).toHaveValue("Bild 403");
      await gallery().getByRole("button", { name: "Add Image" }).click();
      await userEvent.upload(
        gallery()
          .getByLabelText(/^Image\s*\*?$/)
          .first(),
        imageFile()
      );

      await expect.poll(() => up.requests.length).toBe(1);
      expect(up.last()?.config.headers?.authorization).toBe(
        "Bearer share-access-1"
      );
      expect(up.last()?.connectWith).toEqual({
        events: { connect: { id: 12 } },
      });
    });
  });
});
