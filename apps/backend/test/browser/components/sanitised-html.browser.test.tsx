/**
 * HTML that comes from settings is sanitised before the admin app renders it:
 * - components/app/Footer.tsx › Footer (the contact info, in every layout)
 * - components/ui/MultiLangHtml.tsx › MultiLangHtml (a plain string and a per-language object)
 * - components/forms/FieldTextEditor.tsx › FieldTextEditor (the disabled branch)
 *
 * Harmless markup (bold text, links) stays; event-handler attributes, script elements and
 * javascript: links go.
 */
import { describe, expect, it } from "vitest";
import { FormProvider, useForm } from "react-hook-form";
import { defaultLanguage } from "~/config/internationalization";
import { Footer } from "~/components/app/Footer";
import { MultiLangHtml } from "~/components/ui/MultiLangHtml";
import { FieldTextEditor } from "~/components/forms/FieldTextEditor";
import { renderWithProviders } from "../../support/render";
import { settingsState } from "../../support/data";

const DANGEROUS_HTML =
  '<p><b>Bold</b> <a href="mailto:info@test.local">mail us</a><a href="https://example.test/" target="_blank" rel="noopener noreferrer">out</a>' +
  '<img src="x" onerror="window.__xss=1">' +
  "<script>window.__xss=2</script>" +
  '<a href="javascript:window.__xss=3">bad link</a></p>';

const expectSanitised = (container: HTMLElement) => {
  expect(container.querySelector("b")?.textContent).toBe("Bold");
  expect(
    container.querySelector('a[href="mailto:info@test.local"]')?.textContent
  ).toBe("mail us");
  expect(
    container
      .querySelector('a[href="https://example.test/"]')
      ?.getAttribute("target")
  ).toBe("_blank");
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector("[onerror]")).toBeNull();
  const hrefs = Array.from(container.querySelectorAll("a")).map(
    (a) => a.getAttribute("href") ?? ""
  );
  expect(hrefs.some((h) => h.toLowerCase().startsWith("javascript:"))).toBe(
    false
  );
};

describe("Footer", () => {
  it("renders the contact info without event-handler attributes, scripts or javascript links", () => {
    const r = renderWithProviders(<Footer />, {
      settings: settingsState({ contactInfo: DANGEROUS_HTML }),
    });

    expectSanitised(r.container);
  });
});

describe("MultiLangHtml", () => {
  it("renders a plain HTML string without event-handler attributes, scripts or javascript links", () => {
    const r = renderWithProviders(<MultiLangHtml json={DANGEROUS_HTML} />);

    expectSanitised(r.container);
  });

  it("renders the HTML of the current language without event-handler attributes, scripts or javascript links", () => {
    const r = renderWithProviders(
      <MultiLangHtml json={{ de: "<p>Hallo</p>", en: DANGEROUS_HTML }} />,
      { language: "en" }
    );

    expectSanitised(r.container);
  });

  it("renders the fallback language without event-handler attributes, scripts or javascript links", () => {
    const other = defaultLanguage === "en" ? "de" : "en";
    const r = renderWithProviders(
      <MultiLangHtml
        json={{ [defaultLanguage]: DANGEROUS_HTML, [other]: "" }}
      />,
      { language: other }
    );

    expectSanitised(r.container);
  });
});

describe("FieldTextEditor", () => {
  const Host = () => {
    const methods = useForm();
    return (
      <FormProvider {...methods}>
        <FieldTextEditor
          id="notes"
          name="notes"
          label="Notes"
          type="basic"
          isDisabled
          settings={{ defaultValue: DANGEROUS_HTML }}
        />
      </FormProvider>
    );
  };

  it("renders the disabled content without event-handler attributes, scripts or javascript links", () => {
    const r = renderWithProviders(<Host />);

    expectSanitised(r.container);
  });
});
