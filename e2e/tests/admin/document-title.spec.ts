/**
 * Admin SPA document title: the app itself sets the browser tab title to the configured app name
 * (apps/backend/src/app/App.tsx). The configured name is the same text as the <title> in index.html, so the
 * page's HTML is served with a different <title> text (loopback only); the title can then only come from the app.
 */
import { test, expect } from "../../support/network";

const PLACEHOLDER_TITLE = "Title from the HTML file";

test.describe("Document title @admin", () => {
  test("AD-T7 the app sets the browser tab title to the configured app name", async ({
    page,
    network,
  }) => {
    let served = 0;
    await page.route(
      (url) => url.pathname === "/login",
      async (route) => {
        const response = await route.fetch();
        const html = await response.text();
        const body = html.replace(
          /<title>[^<]*<\/title>/,
          `<title>${PLACEHOLDER_TITLE}</title>`
        );
        // Without the swap, the HTML's own title would make this test pass on its own.
        expect(body).toContain(`<title>${PLACEHOLDER_TITLE}</title>`);
        served += 1;
        await route.fulfill({ response, body });
      }
    );

    await page.goto("/login");
    // The app has rendered once the login form is there.
    await expect(
      page.getByRole("textbox", { name: "Email Address", exact: true })
    ).toBeVisible();

    expect(served).toBe(1);
    await expect(page).toHaveTitle("CultureMap");
    expect(network.blocked).toEqual([]);
  });
});
