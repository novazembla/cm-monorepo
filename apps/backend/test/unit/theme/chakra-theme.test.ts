/**
 * Round two, admin SPA: the Chakra theme object (apps/backend/src/theme/chakra.ts and
 * chakra.components.ts). Resolves style configs the way Chakra 1 does (variant styles are
 * functions of the style props or plain objects; multi-part components keep each part's style
 * under its part key) and asserts the resolved values.
 */
import { describe, expect, it } from "vitest";
import { chakraTheme } from "~/theme/chakra";

const styleProps = { theme: chakraTheme, colorScheme: "gray", colorMode: "light" };

const resolveVariant = (component: string, variant: string): Record<string, any> => {
  const config = (chakraTheme as any).components[component];
  const style = config?.variants?.[variant];
  return typeof style === "function" ? style(styleProps) : style ?? {};
};

describe("Chakra theme", () => {
  it("the Input outline variant resolves the app's field background and border (control)", () => {
    const field = resolveVariant("Input", "outline").field;

    expect(field.bg).toBe("#fff");
    expect(field.borderColor).toBe("gray.400");
  });

  it("[BUG] A11 the Textarea outline variant resolves the app's background and border", () => {
    // Textarea is a single-part component: its styles sit at the top of the variant, not under `field`
    const style = resolveVariant("Textarea", "outline");

    expect(style.bg).toBe("#fff");
    expect(style.borderColor).toBe("gray.400");
  });

  it("[BUG] A11 the colour-mode settings sit under config, where Chakra reads them", () => {
    const theme = chakraTheme as Record<string, any>;

    expect(Object.keys(theme).filter((key) => ["initialColorMode", "useSystemColorMode", "colorMode"].includes(key))).toEqual([]);
    expect(theme.config).toHaveProperty("initialColorMode");
    expect(theme.config).toHaveProperty("useSystemColorMode", false);
  });
});
