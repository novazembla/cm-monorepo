/**
 * Round two, admin SPA: the Chakra theme (apps/backend/src/theme/system.ts). Reads the app's own
 * recipe overrides from the config the system is built from and asserts the resolved values.
 */
import { describe, expect, it } from "vitest";
import { appConfig } from "~/theme/system";

type RecipeOverrides = {
  variants?: { variant?: Record<string, Record<string, unknown>> };
};

const variant = (recipe: string, name: string): Record<string, unknown> =>
  (appConfig.theme?.recipes as Record<string, RecipeOverrides> | undefined)?.[
    recipe
  ]?.variants?.variant?.[name] ?? {};

describe("Chakra theme", () => {
  it("the Input outline variant resolves the app's field background and border (control)", () => {
    const style = variant("input", "outline");

    expect(style.bg).toBe("#fff");
    expect(style.borderColor).toBe("gray.400");
  });

  it("the Textarea outline variant resolves the app's background and border", () => {
    const style = variant("textarea", "outline");

    expect(style.bg).toBe("#fff");
    expect(style.borderColor).toBe("gray.400");
  });

  it("the theme carries no colour-mode keys", () => {
    const keys = JSON.stringify(appConfig);

    for (const key of ["initialColorMode", "useSystemColorMode", "colorMode"]) {
      expect(keys).not.toContain(`"${key}"`);
    }
  });
});
