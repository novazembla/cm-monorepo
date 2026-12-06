/**
 * App shell without the session singletons: route guards, the sidebar per role, the header menu, and
 * `useAuthentication`'s preview opener and logged-in rule. (Tab-wide login reload and the session code have their own files.)
 *
 * Targets:
 * - apps/backend/src/components/app/RoutePrivate.tsx › RoutePrivate
 * - apps/backend/src/components/app/RoutePublic.tsx › RoutePublic
 * - apps/backend/src/components/app/RouteHome.tsx › RouteHome
 * - apps/backend/src/components/app/Sidebar.tsx › Sidebar (links per permission, active link, mobile toggle)
 * - apps/backend/src/components/app/Header.tsx › Header (avatar menu, profile link)
 * - apps/backend/src/hooks/useAuthentication.ts › useAuthentication (openPreview, isLoggedIn)
 * - apps/backend/src/hooks/mutations/useAuthPreviewTicketMutation.ts › useAuthPreviewTicketMutation
 * - apps/backend/src/components/modules/ModulePageAccessDenied.tsx › ModulePageAccessDenied
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { Sidebar } from "~/components/app/Sidebar";
import { Header } from "~/components/app/Header";
import { useAuthentication } from "~/hooks";
import { user } from "~/services";
import { renderAppRoutes } from "../../support/routes";
import { renderWithProviders } from "../../support/render";
import { eventListHandlers } from "../events/fixtures";
import { userHandlers, userListItem, type Role } from "../../support/data";

describe("RoutePrivate", () => {
  it("logged out on /users goes to /login and remembers where it came from (U-UI20)", async () => {
    const r = renderAppRoutes({ route: "/users", user: null });

    await expect
      .element(page.getByRole("heading", { name: "Login" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/login");
    expect(
      (r.history.location as { state?: { from?: { pathname?: string } } }).state
        ?.from?.pathname
    ).toBe("/users");
  });

  it("logged in without the permission shows Access denied and stays on the path (U-UI20)", async () => {
    const r = renderAppRoutes({
      route: "/users",
      user: "editor",
      handlers: userHandlers({ role: "editor" }),
    });

    await expect
      .element(page.getByRole("heading", { name: "Access denied" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/users");
    expect(r.apollo.callsOf("users")).toHaveLength(0);
  });

  it("logged in with the permission shows the screen (U-UI20)", async () => {
    const r = renderAppRoutes({
      route: "/users",
      user: "administrator",
      handlers: userHandlers({
        list: [userListItem({ id: 7, email: "seven@test.local" })],
      }),
    });

    await expect.element(page.getByText("seven@test.local")).toBeVisible();
    expect(
      page.getByRole("heading", { name: "Access denied" }).elements()
    ).toHaveLength(0);
    expect(r.apollo.callsOf("users")).toHaveLength(1);
  });
});

describe("RoutePublic and RouteHome", () => {
  it("logged in on /login the public route sends the user to the start route /events (U-UI21)", async () => {
    const r = renderAppRoutes({
      route: "/login",
      user: "editor",
      handlers: { ...eventListHandlers(), ...userHandlers({ role: "editor" }) },
    });

    await expect.poll(() => r.history.location.pathname).toBe("/events");
  });

  it("logged out the public routes show their page (U-UI21)", async () => {
    const r = renderAppRoutes({ route: "/forgot-password", user: null });

    await expect
      .element(page.getByRole("heading", { name: "Forgot your password?" }))
      .toBeVisible();
    expect(r.history.location.pathname).toBe("/forgot-password");
  });

  it("the root path sends a logged-in user to /events (U-UI21)", async () => {
    const r = renderAppRoutes({
      route: "/",
      user: "editor",
      handlers: { ...eventListHandlers(), ...userHandlers({ role: "editor" }) },
    });

    await expect.poll(() => r.history.location.pathname).toBe("/events");
  });

  it("the root path sends a logged-in role user to /profile (U-UI22)", async () => {
    const r = renderAppRoutes({
      route: "/",
      user: "user",
      handlers: userHandlers({ role: "user" }),
    });

    await expect.poll(() => r.history.location.pathname).toBe("/profile");
    expect(
      page.getByRole("heading", { name: "Access denied" }).elements()
    ).toHaveLength(0);
  });

  for (const role of ["administrator", "contributor"] as const) {
    it(`the root path sends a logged-in ${role} to /events (U-UI21)`, async () => {
      const r = renderAppRoutes({
        route: "/",
        user: role,
        handlers: { ...eventListHandlers(), ...userHandlers({ role }) },
      });

      await expect.poll(() => r.history.location.pathname).toBe("/events");
    });
  }

  describe("under StrictMode", () => {
    it("the root path sends a logged-in role user to /profile (U-UI22)", async () => {
      const r = renderAppRoutes({
        route: "/",
        user: "user",
        handlers: userHandlers({ role: "user" }),
        strict: true,
      });

      await expect.poll(() => r.history.location.pathname).toBe("/profile");
      expect(
        page.getByRole("heading", { name: "Access denied" }).elements()
      ).toHaveLength(0);
    });

    for (const role of ["administrator", "contributor"] as const) {
      it(`the root path sends a logged-in ${role} to /events (U-UI21)`, async () => {
        const r = renderAppRoutes({
          route: "/",
          user: role,
          handlers: { ...eventListHandlers(), ...userHandlers({ role }) },
          strict: true,
        });

        await expect.poll(() => r.history.location.pathname).toBe("/events");
      });
    }
  });

  it("the root path sends a logged-out visitor to /login (U-UI21)", async () => {
    const r = renderAppRoutes({ route: "/", user: null });

    await expect.poll(() => r.history.location.pathname).toBe("/login");
  });
});

const NAV = [
  "Events",
  "Locations",
  "Tours",
  "Pages",
  "Taxonomies",
  "Users",
  "Homepage",
  "Settings",
];
const LINKS_PER_ROLE: Record<Role, string[]> = {
  administrator: NAV,
  editor: ["Events", "Locations", "Tours", "Pages", "Taxonomies", "Homepage"],
  contributor: ["Events", "Locations", "Tours", "Pages", "Homepage"],
  user: ["Homepage"],
};
const navLinkNames = () =>
  page
    .getByRole("link")
    .elements()
    .map((a) => (a.textContent ?? "").trim());

describe("Sidebar", () => {
  for (const role of Object.keys(LINKS_PER_ROLE) as Role[]) {
    it(`role ${role} sees exactly the links its permissions allow (U-UI23)`, async () => {
      renderWithProviders(<Sidebar />, { route: "/locations", user: role });

      await expect
        .element(page.getByRole("link", { name: "Homepage" }))
        .toBeVisible();
      expect(navLinkNames()).toEqual(LINKS_PER_ROLE[role]);
    });
  }

  it("the link of the current path is the active one (U-UI23)", async () => {
    renderWithProviders(<Sidebar />, {
      route: "/events/create",
      user: "editor",
    });

    await expect
      .element(page.getByRole("link", { name: "Events" }))
      .toBeVisible();
    const active = page
      .getByRole("link")
      .elements()
      .filter((a) => a.classList.contains("active"));
    expect(active.map((a) => (a.textContent ?? "").trim())).toEqual(["Events"]);
  });

  it("the Homepage link is the current page on /homepage", async () => {
    renderWithProviders(<Sidebar />, { route: "/homepage", user: "editor" });
    await expect
      .element(page.getByRole("link", { name: "Homepage" }))
      .toHaveAttribute("aria-current", "page");
  });

  it("the Homepage link is not the current page on /homepage/ (trailing slash)", async () => {
    renderWithProviders(<Sidebar />, { route: "/homepage/", user: "editor" });
    await expect
      .element(page.getByRole("link", { name: "Homepage" }))
      .toBeVisible();
    expect(
      page
        .getByRole("link", { name: "Homepage" })
        .element()
        .hasAttribute("aria-current")
    ).toBe(false);
    expect(
      page
        .getByRole("link", { name: "Homepage" })
        .element()
        .classList.contains("active")
    ).toBe(false);
  });

  it("a click on a link navigates to its module (U-UI23)", async () => {
    const r = renderWithProviders(<Sidebar />, {
      route: "/locations",
      user: "editor",
    });

    await page.getByRole("link", { name: "Tours" }).click();

    expect(r.history.location.pathname).toBe("/tours");
  });

  it("on a narrow screen the menu is closed and the toggle button opens and closes it (U-UI23)", async () => {
    await page.viewport(500, 800);
    try {
      renderWithProviders(<Sidebar />, { route: "/locations", user: "editor" });

      await expect
        .element(page.getByRole("button", { name: "Open menu" }))
        .toBeVisible();
      const panel = () =>
        document.querySelector(".active.closed, .active.open");
      expect(panel()?.classList.contains("closed")).toBe(true);

      await page.getByRole("button", { name: "Open menu" }).click();
      await expect
        .element(page.getByRole("button", { name: "Close menu" }))
        .toBeVisible();
      expect(panel()?.classList.contains("open")).toBe(true);

      await page.getByRole("button", { name: "Close menu" }).click();
      await expect
        .element(page.getByRole("button", { name: "Open menu" }))
        .toBeVisible();
      expect(panel()?.classList.contains("closed")).toBe(true);
    } finally {
      await page.viewport(1280, 900);
    }
  });

  it("without a user the sidebar renders nothing (U-UI23)", async () => {
    renderWithProviders(<Sidebar />, { route: "/locations", user: null });

    expect(page.getByRole("link").elements()).toHaveLength(0);
  });
});

describe("Not Found page", () => {
  it("its link home is not marked as the current page on an unknown path", async () => {
    renderAppRoutes({ route: "/no-such-page", user: null });

    await expect
      .element(page.getByRole("link", { name: "Go back to home screen" }))
      .toBeVisible();
    expect(
      page
        .getByRole("link", { name: "Go back to home screen" })
        .element()
        .hasAttribute("aria-current")
    ).toBe(false);
    expect(
      page
        .getByRole("link", { name: "Go back to home screen" })
        .element()
        .classList.contains("active")
    ).toBe(false);
  });
});

describe("Header", () => {
  it("the avatar carries the user's name and opens a menu with 'My profile' and 'Logout' (U-UI24)", async () => {
    renderWithProviders(<Header />, { route: "/locations", user: "editor" });

    await expect
      .element(page.getByRole("img", { name: "Editor Test" }))
      .toBeVisible();
    await page.getByRole("button").first().click();

    await expect
      .element(page.getByRole("menuitem", { name: "My profile" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("menuitem", { name: "Logout" }))
      .toBeVisible();
  });

  it("'My profile' goes to /profile (U-UI24)", async () => {
    const r = renderWithProviders(<Header />, {
      route: "/locations",
      user: "editor",
    });

    await page.getByRole("button").first().click();
    await page.getByRole("menuitem", { name: "My profile" }).click();

    expect(r.history.location.pathname).toBe("/profile");
  });

  it("the logo link goes to /events (U-UI24)", async () => {
    const r = renderWithProviders(<Header />, {
      route: "/locations",
      user: "editor",
    });

    await page.getByRole("link", { name: "CultureMap" }).click();

    expect(r.history.location.pathname).toBe("/events");
  });
});

describe("useAuthentication", () => {
  let observed: { loggedIn: boolean } | null = null;
  const Probe = ({ slug }: { slug: string }) => {
    const [, { openPreview, isLoggedIn }] = useAuthentication();
    observed = { loggedIn: isLoggedIn() };
    return (
      <>
        <p>probe</p>
        <button
          type="button"
          onClick={() => void openPreview(`/event/${slug}`)}
        >
          Preview
        </button>
      </>
    );
  };

  /** A stand-in for the new tab: a document of its own, an opener to be cleared, and a close spy. */
  const fakeTab = () => ({
    document: document.implementation.createHTMLDocument(""),
    opener: window as Window | null,
    close: vi.fn(),
  });

  /** Records the forms the app submits instead of leaving the page. */
  const spyOnFormSubmit = () => {
    const posted: {
      method: string;
      action: string;
      fields: [string, string][];
    }[] = [];
    vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(function (
      this: HTMLFormElement
    ) {
      posted.push({
        method: this.method,
        action: this.action,
        fields: [...new FormData(this).entries()].map(([k, v]) => [
          k,
          String(v),
        ]),
      });
    });
    return posted;
  };

  afterEach(() => {
    observed = null;
    vi.restoreAllMocks();
    user.setRefreshing(false);
  });

  it("Preview opens a blank tab at once, asks for a ticket and posts only the ticket to the website's preview route in that tab (U-UI29)", async () => {
    const tab = fakeTab();
    const open = vi
      .spyOn(window, "open")
      .mockReturnValue(tab as unknown as Window);
    const posted = spyOnFormSubmit();
    let answer: (v: { data: unknown }) => void = () => undefined;
    const r = renderWithProviders(<Probe slug="a-page" />, {
      route: "/",
      user: "editor",
      config: { frontendUrl: "https://front.test" },
      handlers: {
        previewTicket: () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      },
    });

    await page.getByRole("button", { name: "Preview" }).click();

    // the tab is opened on the click, before the ticket arrives, and has no link to the admin app
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab.opener).toBeNull();
    await vi.waitFor(() =>
      expect(r.apollo.callsOf("previewTicket")).toHaveLength(1)
    );
    expect(r.apollo.lastCall("previewTicket")?.variables).toEqual({
      path: "/event/a-page",
    });
    expect(posted).toEqual([]);

    answer({
      data: {
        previewTicket: {
          __typename: "PreviewTicket",
          ticket: "v1.sealed",
          expires: "2030-01-01T00:00:00.000Z",
        },
      },
    });

    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toEqual({
      method: "post",
      action: "https://front.test/api/preview",
      fields: [["ticket", "v1.sealed"]],
    });
    expect(tab.close).not.toHaveBeenCalled();
    // no token or secret in any address of this document
    expect(window.location.href).not.toContain("v1.sealed");
  });

  it("when the ticket request fails the tab is closed, nothing is posted and the general error shows (U-UI29)", async () => {
    const tab = fakeTab();
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    const posted = spyOnFormSubmit();
    renderWithProviders(<Probe slug="a-page" />, {
      route: "/",
      user: "editor",
      handlers: {
        previewTicket: () => ({
          errors: [
            { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
          ],
        }),
      },
    });

    await page.getByRole("button", { name: "Preview" }).click();

    await vi.waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
    expect(posted).toEqual([]);
    await expect
      .element(page.getByText(/could not be processed/))
      .toBeVisible();
  });

  it("when the browser blocks the new tab no ticket is asked for and the general error shows (U-UI29)", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const posted = spyOnFormSubmit();
    const r = renderWithProviders(<Probe slug="a-page" />, {
      route: "/",
      user: "editor",
    });

    await page.getByRole("button", { name: "Preview" }).click();

    await expect
      .element(page.getByText(/could not be processed/).first())
      .toBeVisible();
    expect(r.apollo.callsOf("previewTicket")).toHaveLength(0);
    expect(posted).toEqual([]);
  });

  it("a logged-out user is not logged in, but is while a token refresh is running (U-UI29)", async () => {
    renderWithProviders(<Probe slug="x" />, { route: "/", user: null });
    await expect.element(page.getByText("probe")).toBeVisible();
    expect(observed?.loggedIn).toBe(false);

    user.setRefreshing(true);
    renderWithProviders(<Probe slug="x" />, { route: "/", user: null });
    await expect.element(page.getByText("probe").first()).toBeVisible();
    expect(observed?.loggedIn).toBe(true);
  });
});
