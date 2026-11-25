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
import { LocationsUpdate } from "~/modules/Locations/Update";
import { PagesUpdate } from "~/modules/Pages/Update";
import { TextEditor } from "~/components/forms/TextEditor";
import { toaster } from "~/components/chakra/toasterInstance";
import { present } from "../../support/narrow";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import {
  locationFixture,
  locationHandlers,
  locationUpdateRoute,
  pageFixture,
  pageHandlers,
  pageUpdateRoute,
} from "../../support/data";
import { button } from "./helpers";

const NO_MAP = { mapStyleUrl: "" };
const EMPTY = { de: "", en: "" };

const renderUpdate = (location = locationFixture({ offers: EMPTY })) => {
  mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    handlers: locationHandlers({ location }),
    config: NO_MAP,
  });
};

const offersEn = () =>
  page.getByRole("textbox", { name: "Offers (EN)", exact: true });
/** The `.editor` container around the "Offers (EN)" editor: its toolbar and its badge. */
const offersEnEditor = () =>
  page.elementLocator(offersEn().element().closest(".editor") as HTMLElement);
const toolbarButton = (name: string) =>
  offersEnEditor().getByRole("button", { name, exact: true });

const save = async (r: ReturnType<typeof renderUpdate>) => {
  const before = r.apollo.callsOf("locationUpdate").length;
  await button("Update").click();
  await expect
    .poll(() => r.apollo.callsOf("locationUpdate").length)
    .toBe(before + 1);
  return present(r.apollo.lastCall("locationUpdate"), "the locationUpdate call")
    .variables.data;
};

/** The links of a saved HTML string. */
const linksIn = (html: string) => [
  ...new DOMParser().parseFromString(html, "text/html").querySelectorAll("a"),
];

/** Selects the whole text of the editor's first paragraph through the DOM selection. */
const selectFirstParagraph = (editor: Element) => {
  const paragraph = present(
    editor.querySelector("p"),
    "a <p> element in the editor"
  );
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  const selection = present(window.getSelection(), "the window selection");
  selection.removeAllRanges();
  selection.addRange(range);
};

describe("TextEditor", () => {
  it("bold text is saved as <strong>, and the badge counts the characters: 0/750, then 5/750 (AG-CM8)", async () => {
    const r = renderUpdate();
    await expect.element(offersEn()).toBeVisible();
    await expect
      .element(offersEnEditor().getByText("0/750 characters", { exact: true }))
      .toBeVisible();

    await offersEn().click();
    await toolbarButton("Format text bold").click();
    await userEvent.keyboard("Hello");

    await expect
      .element(offersEnEditor().getByText("5/750 characters", { exact: true }))
      .toBeVisible();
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
    await userEvent.type(
      offersEnEditor().getByRole("textbox", { name: /^Url/ }),
      "https://example.org/visit"
    );
    await toolbarButton("Open link in new tab").click();
    await toolbarButton("Save").click();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);

    const data = await save(r);
    const links = linksIn(data.offers.en);
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://example.org/visit");
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].textContent).toBe("Visit site");
  });

  it("emptying the URL of a stored link removes the link and keeps its text (AG-CM7)", async () => {
    const r = renderUpdate(
      locationFixture({
        offers: {
          de: "",
          en: '<p>See <a target="_blank" href="https://example.org/visit">our site</a></p>',
        },
      })
    );
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);

    await page
      .elementLocator(
        present(
          offersEn().element().querySelector("a"),
          "a <a> element in the editor"
        )
      )
      .click();
    await expect.element(toolbarButton("Remove link")).toBeVisible();
    await toolbarButton("Add link").click();
    const url = offersEnEditor().getByRole("textbox", { name: /^Url/ });
    await expect.element(url).toHaveValue("https://example.org/visit");
    await userEvent.clear(url);
    await toolbarButton("Save").click();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(0);

    const data = await save(r);
    expect(linksIn(data.offers.en)).toHaveLength(0);
    expect(data.offers.en).toBe("<p>See our site</p>");
  });
});

describe("FieldMultiLangTextarea", () => {
  it("text typed into 'Meta Description (EN)' is saved (AG-CM18)", async () => {
    const r = renderUpdate();
    const metaEn = page.getByRole("textbox", {
      name: /^Meta Description \(en\)$/i,
    });
    await expect.element(metaEn).toHaveValue("Meta en");

    await userEvent.clear(metaEn);
    await userEvent.type(metaEn, "A new meta description");
    await expect.element(metaEn).toHaveValue("A new meta description");

    const data = await save(r);
    expect(data.metaDesc).toEqual({ de: "Meta", en: "A new meta description" });
  });
});

/* ------------------------------------------------------------------ editor behaviour pinned before TipTap 3 ---- */
// The tests below assert the saved HTML, accessible names, `data-active` (set by the toolbar button) and
// visible text only. The saved HTML strings are today's exact output.

/** The shortcut modifier TipTap maps to `Mod`: Cmd on macOS, Ctrl elsewhere. */
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? "Meta" : "Control";

const renderOffers = (offersEnHtml: string) =>
  renderUpdate(locationFixture({ offers: { de: "", en: offersEnHtml } }));

/**
 * Chakra keeps a toast on screen for seconds, also across tests, and one left over from an earlier save can
 * sit on top of the Update button. Dismisses all toasts and waits until they are gone.
 */
const settleToasts = async () => {
  toaster.dismiss();
  await expect
    .poll(() => document.querySelectorAll('[role="status"]').length)
    .toBe(0);
};

const saveClean = async (r: ReturnType<typeof renderUpdate>) => {
  await settleToasts();
  return save(r);
};

/** Puts the cursor into the element by clicking it. */
const clickInto = (el: Element) => page.elementLocator(el).click();

describe("TextEditor: formatting, saved HTML (AD-E1)", () => {
  it("italic text is saved as <em> (AD-E1)", async () => {
    const r = renderUpdate();
    await expect.element(offersEn()).toBeVisible();
    await offersEn().click();
    await toolbarButton("Format text italic").click();
    await userEvent.keyboard("Slanted");
    await saveClean(r).then((data) =>
      expect(data.offers.en).toBe("<p><em>Slanted</em></p>")
    );
  });

  it("bold and italic together are saved as <strong><em> in today's order (AD-E1)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await toolbarButton("Format text bold").click();
    await toolbarButton("Format text italic").click();
    await userEvent.keyboard("Both");
    const data = await saveClean(r);
    expect(data.offers.en).toBe("<p><strong><em>Both</em></strong></p>");
  });

  it("'Add a new line' inserts a hard break: <br> inside one paragraph (AD-E1)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("one");
    await toolbarButton("Add a new line").click();
    await userEvent.keyboard("two");
    expect((await saveClean(r)).offers.en).toBe("<p>one<br>two</p>");
  });

  it("Shift+Enter inserts a hard break, Enter starts a new paragraph (AD-E1)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two{Enter}three");
    expect((await saveClean(r)).offers.en).toBe(
      "<p>one<br>two</p><p>three</p>"
    );
  });

  it("'Clear Formatting' with the text selected removes the marks (AD-E1)", async () => {
    const r = renderOffers("<p><strong><em>styled</em></strong></p>");
    await expect
      .poll(() => offersEn().element().querySelectorAll("strong").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("strong"),
        "a <strong> element in the editor"
      )
    );
    selectFirstParagraph(offersEn().element());
    await toolbarButton("Clear Formatting").click();
    expect((await saveClean(r)).offers.en).toBe("<p>styled</p>");
  });

  it("Undo takes back the last typing and Redo restores it (AD-E1)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("abc");
    await expect
      .element(offersEnEditor().getByText("3/750 characters", { exact: true }))
      .toBeVisible();
    await toolbarButton("Undo").click();
    await expect
      .element(offersEnEditor().getByText("0/750 characters", { exact: true }))
      .toBeVisible();
    await toolbarButton("Redo").click();
    await expect
      .element(offersEnEditor().getByText("3/750 characters", { exact: true }))
      .toBeVisible();
    expect((await saveClean(r)).offers.en).toBe("<p>abc</p>");
  });

  it("Undo of the only typing saves the empty editor as <p></p> (AD-E1)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("abc");
    await toolbarButton("Undo").click();
    expect((await saveClean(r)).offers.en).toBe("<p></p>");
  });
});

describe("TextEditor: toolbar state (AD-E2)", () => {
  it("the bold button is named 'Format text bold' in plain text and 'Remove bold text format' in bold text, and flips back (AD-E2)", async () => {
    renderOffers("<p>plain <strong>heavy</strong> plain</p>");
    await expect
      .poll(() => offersEn().element().querySelectorAll("strong").length)
      .toBe(1);

    await clickInto(
      present(
        offersEn().element().querySelector("strong"),
        "a <strong> element in the editor"
      )
    );
    await expect
      .element(toolbarButton("Remove bold text format"))
      .toHaveAttribute("data-active", "");
    await expect
      .element(toolbarButton("Format text italic"))
      .not.toHaveAttribute("data-active");

    await clickInto(
      present(
        offersEn().element().querySelector("p"),
        "a <p> element in the editor"
      )
    );
    await userEvent.keyboard("{Home}");
    await expect
      .element(toolbarButton("Format text bold"))
      .not.toHaveAttribute("data-active");
    await expect
      .element(toolbarButton("Remove bold text format"))
      .not.toBeInTheDocument();
  });

  it("the italic button is named 'Remove italic text format' inside italic text (AD-E2)", async () => {
    renderOffers("<p>plain <em>slanted</em></p>");
    await expect
      .poll(() => offersEn().element().querySelectorAll("em").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("em"),
        "a <em> element in the editor"
      )
    );
    await expect
      .element(toolbarButton("Remove italic text format"))
      .toHaveAttribute("data-active", "");
  });

  it("clicking the bold button toggles its name while the cursor stays in the editor (AD-E2)", async () => {
    renderUpdate();
    await offersEn().click();
    await toolbarButton("Format text bold").click();
    await expect
      .element(toolbarButton("Remove bold text format"))
      .toHaveAttribute("data-active", "");
    await toolbarButton("Remove bold text format").click();
    await expect
      .element(toolbarButton("Format text bold"))
      .not.toHaveAttribute("data-active");
  });

  it("the link button is disabled without a selection and enabled on a link (AD-E2)", async () => {
    renderOffers(
      '<p>See <a href="https://example.org/x">our site</a> and more</p>'
    );
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    await offersEn().click();
    await userEvent.keyboard("{End}");
    await expect.element(toolbarButton("Add link")).toBeDisabled();
    await clickInto(
      present(
        offersEn().element().querySelector("a"),
        "a <a> element in the editor"
      )
    );
    await expect.element(toolbarButton("Add link")).toBeEnabled();
    await expect
      .element(toolbarButton("Add link"))
      .toHaveAttribute("data-active", "");
  });
});

describe("TextEditor: character count (AD-E3)", () => {
  it("one character is counted as 1/750, with the plural word of today's text (AD-E3)", async () => {
    renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("x");
    // the word is today's "characters" (see the known bug on the English singular); only the count is pinned here
    await expect
      .element(offersEnEditor().getByText(/^1\/750 characters?$/))
      .toBeVisible();
  });

  // The badge counts the document's content size, not only the typed text: every further paragraph and every hard
  // break adds markup to the count.
  it("two paragraphs 'a' and 'b' count as 4/750 (AD-E3)", async () => {
    renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("a{Enter}b");
    await expect
      .element(offersEnEditor().getByText(/^4\/750 characters?$/))
      .toBeVisible();
  });

  it("'one', a hard break and 'two' count as 7/750 (AD-E3)", async () => {
    renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("one{Shift>}{Enter}{/Shift}two");
    await expect
      .element(offersEnEditor().getByText(/^7\/750 characters?$/))
      .toBeVisible();
  });

  // The word after the count is wrong in German today (an English word); only the count is pinned here.
  it("in German the badge counts one character as 1/750 and two as 2/750 (AD-E3)", async () => {
    mockWindowFetch();
    renderWithProviders(<LocationsUpdate />, {
      ...locationUpdateRoute(),
      handlers: locationHandlers({
        location: locationFixture({ offers: EMPTY }),
      }),
      config: NO_MAP,
      language: "de",
    });
    const offersDe = page.getByRole("textbox", {
      name: "Angebote (EN)",
      exact: true,
    });
    await expect.element(offersDe).toBeVisible();
    const editor = () =>
      page.elementLocator(offersDe.element().closest(".editor") as HTMLElement);
    await offersDe.click();
    await userEvent.keyboard("x");
    await expect.element(editor().getByText(/^1\/750 \S+$/)).toBeVisible();
    await userEvent.keyboard("y");
    await expect.element(editor().getByText(/^2\/750 \S+$/)).toBeVisible();
  });
});

describe("TextEditor: link dialog (AD-E4)", () => {
  const withLink = () =>
    renderOffers(
      '<p>See <a target="_blank" href="https://example.org/visit">our site</a></p>'
    );

  it("Cancel in the link dialog leaves the link unchanged (AD-E4)", async () => {
    const r = withLink();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("a"),
        "a <a> element in the editor"
      )
    );
    await toolbarButton("Add link").click();
    const url = offersEnEditor().getByRole("textbox", { name: /^Url/ });
    await expect.element(url).toHaveValue("https://example.org/visit");
    await userEvent.clear(url);
    await userEvent.type(url, "https://changed.example");
    await toolbarButton("Cancel").click();
    await expect
      .element(offersEnEditor().getByRole("textbox", { name: /^Url/ }))
      .not.toBeInTheDocument();
    const links = linksIn((await saveClean(r)).offers.en);
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://example.org/visit");
    expect(links[0].textContent).toBe("our site");
  });

  it("'Remove link' takes the link away and keeps its text (AD-E4)", async () => {
    const r = withLink();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("a"),
        "a <a> element in the editor"
      )
    );
    await toolbarButton("Remove link").click();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(0);
    await expect.element(toolbarButton("Remove link")).not.toBeInTheDocument();
    expect((await saveClean(r)).offers.en).toBe("<p>See our site</p>");
  });

  it("a new URL typed into the dialog of an existing link replaces the href and keeps the text (AD-E4)", async () => {
    const r = withLink();
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("a"),
        "a <a> element in the editor"
      )
    );
    await toolbarButton("Add link").click();
    const url = offersEnEditor().getByRole("textbox", { name: /^Url/ });
    await userEvent.clear(url);
    await userEvent.type(url, "https://other.example/");
    await toolbarButton("Save").click();
    const links = linksIn((await saveClean(r)).offers.en);
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://other.example/");
    expect(links[0].textContent).toBe("our site");
  });

  it("Enter in the URL field saves the link like the Save button (AD-E4)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard("Visit");
    selectFirstParagraph(offersEn().element());
    await expect.element(toolbarButton("Add link")).toBeEnabled();
    await toolbarButton("Add link").click();
    await userEvent.type(
      offersEnEditor().getByRole("textbox", { name: /^Url/ }),
      "https://example.org/enter{Enter}"
    );
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    const links = linksIn((await saveClean(r)).offers.en);
    expect(links[0].getAttribute("href")).toBe("https://example.org/enter");
    expect(links[0].textContent).toBe("Visit");
  });
});

describe("TextEditor: keyboard (AD-E5)", () => {
  it("Mod+B makes the typed text bold and Mod+Z undoes it (AD-E5)", async () => {
    const r = renderUpdate();
    await offersEn().click();
    await userEvent.keyboard(`{${MOD}>}b{/${MOD}}`);
    await expect
      .element(toolbarButton("Remove bold text format"))
      .toHaveAttribute("data-active", "");
    await userEvent.keyboard("Hello");
    await expect
      .element(offersEnEditor().getByText("5/750 characters", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard(`{${MOD}>}z{/${MOD}}`);
    await expect
      .element(offersEnEditor().getByText("0/750 characters", { exact: true }))
      .toBeVisible();
    await userEvent.keyboard(`{${MOD}>}b{/${MOD}}`);
    await userEvent.keyboard("Again");
    expect((await saveClean(r)).offers.en).toBe(
      "<p><strong>Again</strong></p>"
    );
  });

  it("Mod+B on a selected word makes it bold, Mod+B again takes it back (AD-E5)", async () => {
    const r = renderOffers("<p>word</p>");
    await expect
      .poll(() => offersEn().element().querySelectorAll("p").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("p"),
        "a <p> element in the editor"
      )
    );
    selectFirstParagraph(offersEn().element());
    await userEvent.keyboard(`{${MOD}>}b{/${MOD}}`);
    await expect
      .poll(() => offersEn().element().querySelectorAll("strong").length)
      .toBe(1);
    await userEvent.keyboard(`{${MOD}>}b{/${MOD}}`);
    await expect
      .poll(() => offersEn().element().querySelectorAll("strong").length)
      .toBe(0);
    expect((await saveClean(r)).offers.en).toBe("<p>word</p>");
  });
});

describe("TextEditor: paste (AD-E6)", () => {
  it("pasting a URL over selected text makes the text a link (AD-E6)", async () => {
    const r = renderOffers("<p>click here</p>");
    await expect
      .poll(() => offersEn().element().querySelectorAll("p").length)
      .toBe(1);
    await clickInto(
      present(
        offersEn().element().querySelector("p"),
        "a <p> element in the editor"
      )
    );
    selectFirstParagraph(offersEn().element());
    await expect.element(toolbarButton("Add link")).toBeEnabled();
    const data = new DataTransfer();
    data.setData("text/plain", "https://example.org/pasted");
    offersEn()
      .element()
      .dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        })
      );
    await expect
      .poll(() => offersEn().element().querySelectorAll("a").length)
      .toBe(1);
    const links = linksIn((await saveClean(r)).offers.en);
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toBe("https://example.org/pasted");
    expect(links[0].textContent).toBe("click here");
  });
});

describe("TextEditor: headings and lists in the 'full' editor of the Pages form (AD-E7)", () => {
  const renderPage = () => {
    mockWindowFetch();
    return renderWithProviders(<PagesUpdate />, {
      ...pageUpdateRoute(),
      user: "editor",
      handlers: pageHandlers({
        page: pageFixture({
          content: { de: "", en: "" },
          intro: { de: "<p>Anriss</p>", en: "<p>Intro</p>" },
        }),
      }),
    });
  };
  const contentEn = () =>
    page.getByRole("textbox", { name: "Content (EN)", exact: true });
  const contentEditor = () =>
    page.elementLocator(
      contentEn().element().closest(".editor") as HTMLElement
    );
  const tool = (name: string) =>
    contentEditor().getByRole("button", { name, exact: true });
  const savePage = async (r: ReturnType<typeof renderPage>) => {
    await settleToasts();
    const before = r.apollo.callsOf("pageUpdate").length;
    await button("Update").click();
    await expect
      .poll(() => r.apollo.callsOf("pageUpdate").length)
      .toBe(before + 1);
    return present(r.apollo.lastCall("pageUpdate"), "the pageUpdate call")
      .variables.data.content.en as string;
  };

  it("'Format as H2' makes the paragraph an <h2>, and the H2 button is then active (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("Heading");
    await tool("Format as H2").click();
    // The active H2 button's name has a wrong heading level today; either level is accepted here.
    await expect
      .element(
        contentEditor()
          .getByRole("button", { name: /^Remove H[23] format$/ })
          .first()
      )
      .toHaveAttribute("data-active", "");
    expect(await savePage(r)).toBe("<h2>Heading</h2>");
  });

  it("[BUG] KB-17001 the active H2 button reads 'Remove H2 format'", async () => {
    renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("Heading");
    await tool("Format as H2").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("h2").length)
      .toBe(1);
    expect(
      contentEditor()
        .getByRole("button", { name: "Remove H2 format", exact: true })
        .elements()
    ).toHaveLength(1);
  });

  it("'Format as H3' makes the paragraph an <h3> and toggling it again gives the paragraph back (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("Sub");
    await tool("Format as H3").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("h3").length)
      .toBe(1);
    await expect
      .element(tool("Format as H2"))
      .not.toHaveAttribute("data-active");
    await tool("Remove H3 format").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("h3").length)
      .toBe(0);
    expect(await savePage(r)).toBe("<p>Sub</p>");
  });

  const selectAll = () => userEvent.keyboard(`{${MOD}>}a{/${MOD}}`);

  it("'Toggle bullet list' wraps the paragraph with the cursor only: <ul><li><p> (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("first{Enter}second");
    await tool("Toggle bullet list").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("ul > li").length)
      .toBe(1);
    expect(await savePage(r)).toBe(
      "<p>first</p><ul><li><p>second</p></li></ul>"
    );
  });

  it("with everything selected, 'Toggle bullet list' makes a list item per paragraph (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("first{Enter}second");
    await selectAll();
    await tool("Toggle bullet list").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("ul > li").length)
      .toBe(2);
    expect(await savePage(r)).toBe(
      "<ul><li><p>first</p></li><li><p>second</p></li></ul>"
    );
  });

  it("a second click on 'Toggle bullet list' with the cursor in the item gives the paragraph back (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("item");
    await tool("Toggle bullet list").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("ul > li").length)
      .toBe(1);
    await tool("Toggle bullet list").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("ul").length)
      .toBe(0);
    expect(await savePage(r)).toBe("<p>item</p>");
  });

  it("with everything selected, 'Toggle ordered list' saves <ol><li><p> (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("first{Enter}second");
    await selectAll();
    await tool("Toggle ordered list").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("ol > li").length)
      .toBe(2);
    expect(await savePage(r)).toBe(
      "<ol><li><p>first</p></li><li><p>second</p></li></ol>"
    );
  });

  it("'Clear Formatting' turns a heading back into a paragraph (AD-E7)", async () => {
    const r = renderPage();
    await expect.element(contentEn()).toBeVisible();
    await contentEn().click();
    await userEvent.keyboard("Plain");
    await tool("Format as H2").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("h2").length)
      .toBe(1);
    await tool("Clear Formatting").click();
    await expect
      .poll(() => contentEn().element().querySelectorAll("h2").length)
      .toBe(0);
    expect(await savePage(r)).toBe("<p>Plain</p>");
  });
});

/** The placeholder text a user sees in the first paragraph: the generated content of its ::before (quotes removed), "" when none. */
const shownPlaceholder = (editor: Element) => {
  const paragraph = editor.querySelector("p");
  const content = paragraph
    ? getComputedStyle(paragraph, "::before").content
    : "none";
  return content === "none" || content === "normal"
    ? ""
    : content.replace(/^"|"$/g, "");
};

describe("TextEditor: placeholder (AD-E8)", () => {
  it("an empty editor given a placeholder shows its text and loses it with the first character (AD-E8)", async () => {
    renderWithProviders(
      <TextEditor
        name="note"
        type="basic"
        content=""
        placeholder="Write something"
        onChange={() => undefined}
        ariaLabel="Note"
      />,
      {}
    );
    const note = page.getByRole("textbox", { name: "Note", exact: true });
    await expect.element(note).toBeVisible();
    await expect
      .poll(() => shownPlaceholder(note.element()))
      .toBe("Write something");
    await note.click();
    await userEvent.keyboard("x");
    await expect.poll(() => shownPlaceholder(note.element())).toBe("");
  });
});

describe("TextEditor: placeholder of the form's editors", () => {
  it("[BUG] KB-18301 an empty 'Offers (EN)' editor shows the placeholder the form gives it ('Location offers')", async () => {
    renderUpdate();
    await expect.element(offersEn()).toBeVisible();
    await expect
      .element(offersEnEditor().getByText("0/750 characters", { exact: true }))
      .toBeVisible();
    await expect
      .poll(() => shownPlaceholder(offersEn().element()))
      .toBe("Location offers");
  });
});
