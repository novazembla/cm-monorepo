/**
 * Shared text inputs, driven through the Locations Update form and its save:
 * - components/forms/TextEditor.tsx (tiptap, inside FieldMultiLangTextEditor): bold, link, and the
 *   character count badge;
 * - components/forms/FieldMultiLangTextarea.tsx: the "Meta Description" textarea.
 *
 * The rich-text editors share identical toolbar buttons, so each test scopes them to the editor's
 * own `.editor` container. Nothing here asserts the dirty state (editor changes do not mark the
 * form dirty; known bug).
 */
import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import Update from "~/modules/Locations/Update";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import { locationFixture, locationHandlers, locationUpdateRoute } from "../../support/data";
import { button } from "./helpers";

const NO_MAP = { mapStyleUrl: "" };
const EMPTY = { de: "", en: "" };

const renderUpdate = (location = locationFixture({ offers: EMPTY })) => {
  mockWindowFetch();
  return renderWithProviders(<Update />, { ...locationUpdateRoute(), handlers: locationHandlers({ location }), config: NO_MAP });
};

const offersEn = () => page.getByRole("textbox", { name: "Offers (EN)", exact: true });
/** The `.editor` container around the "Offers (EN)" editor: its toolbar and its badge. */
const offersEnEditor = () => page.elementLocator(offersEn().element().closest(".editor") as HTMLElement);
const toolbarButton = (name: string) => offersEnEditor().getByRole("button", { name, exact: true });

const save = async (r: ReturnType<typeof renderUpdate>) => {
  const before = r.apollo.callsOf("locationUpdate").length;
  await button("Update").click();
  await expect.poll(() => r.apollo.callsOf("locationUpdate").length).toBe(before + 1);
  return r.apollo.lastCall("locationUpdate")!.variables.data;
};

/** The links of a saved HTML string. */
const linksIn = (html: string) => [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a")];

/** Selects the whole text of the editor's first paragraph through the DOM selection. */
const selectFirstParagraph = (editor: Element) => {
  const paragraph = editor.querySelector("p")!;
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const selection = window.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
};

describe("TextEditor", () => {
  it("bold text is saved as <strong>, and the badge counts the characters: 0/750, then 5/750 (AG-CM8)", async () => {
    const r = renderUpdate();
    await expect.element(offersEn()).toBeVisible();
    await expect.element(offersEnEditor().getByText("0/750 characters", { exact: true })).toBeVisible();

    await offersEn().click();
    await toolbarButton("Format text bold").click();
    await userEvent.keyboard("Hello");

    await expect.element(offersEnEditor().getByText("5/750 characters", { exact: true })).toBeVisible();
    const data = await save(r);
    expect(data.offers.en).toBe("<p><strong>Hello</strong></p>");
  });

  it("a link set with 'Open link in new tab' is saved as <a href … target=\"_blank\"> (AG-CM7)", async () => {
    const r = renderUpdate();
    await expect.element(offersEn()).toBeVisible();

    await offersEn().click();
    await userEvent.keyboard("Visit site");
    await expect.element(offersEn()).toHaveTextContent("Visit site");
    selectFirstParagraph(offersEn().element());
    await expect.element(toolbarButton("Add link")).toBeEnabled();

    await toolbarButton("Add link").click();
    await userEvent.type(offersEnEditor().getByRole("textbox", { name: /^Url/ }), "https://example.org/visit");
    await toolbarButton("Open link in new tab").click();
    await toolbarButton("Save").click();
    await expect.poll(() => offersEn().element().querySelectorAll("a").length).toBe(1);

    const data = await save(r);
    const links = linksIn(data.offers.en);
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://example.org/visit");
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].textContent).toBe("Visit site");
  });

  it("emptying the URL of a stored link removes the link and keeps its text (AG-CM7)", async () => {
    const r = renderUpdate(
      locationFixture({ offers: { de: "", en: '<p>See <a target="_blank" href="https://example.org/visit">our site</a></p>' } })
    );
    await expect.poll(() => offersEn().element().querySelectorAll("a").length).toBe(1);

    await page.elementLocator(offersEn().element().querySelector("a")!).click();
    await expect.element(toolbarButton("Remove link")).toBeVisible();
    await toolbarButton("Add link").click();
    const url = offersEnEditor().getByRole("textbox", { name: /^Url/ });
    await expect.element(url).toHaveValue("https://example.org/visit");
    await userEvent.clear(url);
    await toolbarButton("Save").click();
    await expect.poll(() => offersEn().element().querySelectorAll("a").length).toBe(0);

    const data = await save(r);
    expect(linksIn(data.offers.en)).toHaveLength(0);
    expect(data.offers.en).toBe("<p>See our site</p>");
  });
});

describe("FieldMultiLangTextarea", () => {
  it("text typed into 'Meta Description (EN)' is saved (AG-CM18)", async () => {
    const r = renderUpdate();
    const metaEn = page.getByRole("textbox", { name: /^Meta Description \(en\)$/i });
    await expect.element(metaEn).toHaveValue("Meta en");

    await userEvent.clear(metaEn);
    await userEvent.type(metaEn, "A new meta description");
    await expect.element(metaEn).toHaveValue("A new meta description");

    const data = await save(r);
    expect(data.metaDesc).toEqual({ de: "Meta", en: "A new meta description" });
  });
});
