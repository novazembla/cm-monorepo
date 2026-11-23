import {
  createSystem,
  defaultConfig,
  defineConfig,
  defineRecipe,
  defineSlotRecipe,
} from "@chakra-ui/react";
import { v2Palettes, wine } from "./palettes";

// The look of the admin app on Chakra 3. Chakra 2 values (palettes, radii, shadows, sizes) are
// kept so the screens look as they did. Recipes only list what differs from the Chakra 3 default:
// font size, padding, line height and colours sit in `variants` (the default recipe sets them
// there, a value in `base` would lose against it).

// A slot list replaces the default one position by position, so every slot recipe repeats the full default list.
const defaultSlots = (name: string): string[] => [
  ...(defaultConfig.theme?.slotRecipes?.[name]?.slots ?? []),
];

const token = (value: string) => ({ value });

// Chakra 2 colour scheme mapping (light): solid 500, contrast white, text 600, subtle 100,
// muted 200, emphasized 300. Chakra 2 used `gray` differently, see `grayScheme`.
const scheme = (palette: string) => ({
  solid: token(`{colors.${palette}.500}`),
  solidHover: token(`{colors.${palette}.600}`),
  solidActive: token(`{colors.${palette}.700}`),
  contrast: token("white"),
  fg: token(`{colors.${palette}.600}`),
  subtle: token(`{colors.${palette}.100}`),
  muted: token(`{colors.${palette}.200}`),
  emphasized: token(`{colors.${palette}.300}`),
  ghostHover: token(`{colors.${palette}.50}`),
  ghostActive: token(`{colors.${palette}.100}`),
  border: token(`{colors.${palette}.500}`),
  focusRing: token(`{colors.${palette}.500}`),
});

const grayScheme = {
  solid: token("{colors.gray.100}"),
  solidHover: token("{colors.gray.200}"),
  solidActive: token("{colors.gray.300}"),
  contrast: token("{colors.gray.800}"),
  fg: token("{colors.gray.800}"),
  subtle: token("{colors.gray.100}"),
  muted: token("{colors.gray.200}"),
  emphasized: token("{colors.gray.300}"),
  ghostHover: token("{colors.gray.100}"),
  ghostActive: token("{colors.gray.200}"),
  border: token("{colors.gray.200}"),
  focusRing: token("{colors.gray.500}"),
};

const schemes = Object.fromEntries(
  [
    "wine",
    "red",
    "green",
    "blue",
    "orange",
    "yellow",
    "teal",
    "cyan",
    "purple",
    "pink",
  ].map((p) => [p, scheme(p)])
);

// The app has no dark mode: both modes carry the same shadow.
const shadow = (value: string) => ({ value: { _light: value, _dark: value } });

const lineHeights = {
  normal: "normal",
  none: "1",
  shorter: "1.25",
  short: "1.375",
  base: "1.5",
  tall: "1.625",
  taller: "2",
  moderate: "1.5",
  "3": ".75rem",
  "4": "1rem",
  "5": "1.25rem",
  "6": "1.5rem",
  "7": "1.75rem",
  "8": "2rem",
  "9": "2.25rem",
  "10": "2.5rem",
};

// Fill, border and hover of the text-like form fields
const fieldLook = {
  bg: "#fff",
  borderColor: "gray.400",
  borderRadius: "l2",
  _hover: { borderColor: "gray.500" },
  _invalid: {
    borderColor: "var(--error-color)",
    boxShadow: "0 0 0 1px var(--error-color)",
  },
  _disabled: { opacity: 0.4 },
  _autofill: { bg: "wine.300" },
  _placeholder: { color: "gray.400" },
};

const fieldColors = {
  "--focus-color": "colors.gray.500",
  "--error-color": "colors.red.400",
};

// IconButton sets its icon to 1.2 times the button's font size; the icons of the old buttons were
// exactly the font size, so the box is divided by the factor again.
const iconSize = { width: "calc(1em / 1.2)", height: "calc(1em / 1.2)" };

const buttonRecipe = defineRecipe({
  base: {
    colorPalette: "wine",
    borderWidth: 0,
    fontWeight: "semibold",
    borderRadius: "l2",
    _focusVisible: { outline: "none" },
    _focus: { boxShadow: "button-wine" },
    _disabled: { opacity: 0.4, boxShadow: "none" },
  },
  variants: {
    size: {
      sm: {
        h: "8",
        minW: "8",
        px: "3",
        textStyle: "app-sm-1.2",
        _icon: iconSize,
      },
      md: {
        h: "10",
        minW: "10",
        px: "4",
        textStyle: "app-md-1.2",
        gap: "2",
        _icon: iconSize,
      },
    },
    variant: {
      solid: {
        bg: "colorPalette.solid",
        color: "colorPalette.contrast",
        _hover: { bg: "colorPalette.solidHover" },
        _active: { bg: "colorPalette.solidActive" },
      },
      outline: {
        bg: "white",
        borderWidth: "1px",
        borderColor: "currentColor",
        color: "colorPalette.fg",
        _hover: { bg: "colorPalette.ghostHover" },
        _active: { bg: "colorPalette.ghostActive" },
      },
      ghost: {
        color: "colorPalette.fg",
        _hover: { bg: "colorPalette.ghostHover" },
        _active: { bg: "colorPalette.ghostActive" },
      },
    },
  },
});

const inputRecipe = defineRecipe({
  base: fieldColors,
  variants: {
    size: { md: { px: "4", textStyle: "app-md-inherit" } },
    variant: { outline: fieldLook },
  },
});

const textareaRecipe = defineRecipe({
  base: fieldColors,
  variants: {
    size: { md: { px: "4", py: "2", minH: "20", textStyle: "app-md-short" } },
    variant: { outline: fieldLook },
  },
});

const linkRecipe = defineRecipe({
  base: { display: "inline", colorPalette: "wine", gap: "0" },
  variants: {
    variant: {
      plain: {
        color: "wine.600",
        _hover: { color: "wine.800", textDecoration: "none" },
        _focusVisible: { outline: "none", boxShadow: "outline" },
      },
    },
  },
});

const headingRecipe = defineRecipe({
  base: { fontFamily: "heading" },
  variants: {
    size: {
      xl: {
        fontSize: { base: "3xl", sm: "4xl" },
        lineHeight: { base: "1.33", sm: "1.2" },
        fontWeight: "bold",
      },
    },
  },
});

const separatorRecipe = defineRecipe({
  base: {
    opacity: 0.6,
    borderColor: "gray.300",
    maxW: "80%",
    w: "100%",
    my: "6",
    mx: "auto",
  },
});

const badgeRecipe = defineRecipe({
  base: {
    colorPalette: "wine",
    textTransform: "uppercase",
    fontWeight: "bold",
    borderRadius: "sm",
    display: "inline-block",
    whiteSpace: "nowrap",
    verticalAlign: "middle",
    textAlign: "center",
  },
  variants: {
    size: {
      sm: { px: "1", textStyle: "app-xs-inherit", minH: "auto" },
      md: { px: "1", textStyle: "app-xs-inherit", minH: "auto" },
    },
    variant: {
      subtle: { bg: "colorPalette.subtle", color: "colorPalette.800" },
      outline: {
        color: "colorPalette.500",
        boxShadow: "inset 0 0 0px 1px var(--chakra-colors-color-palette-500)",
      },
      solid: { bg: "colorPalette.500", color: "white" },
    },
  },
});

const containerRecipe = defineRecipe({
  base: { px: "4", maxW: "60ch" },
});

const fieldSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("field"),
  base: {
    root: { display: "block", gap: 0 },
    label: {
      display: "block",
      textStyle: "app-md-inherit",
      fontWeight: "medium",
      marginEnd: "3",
      mb: "2",
      _disabled: { opacity: 0.4 },
    },
    requiredIndicator: {
      color: "red.500",
      marginStart: "1",
      lineHeight: "inherit",
    },
    errorText: {
      display: "flex",
      alignItems: "center",
      textStyle: "app-sm-inherit",
      fontWeight: "normal",
      color: "red.500",
      mt: "2",
    },
    helperText: { textStyle: "app-sm-inherit", color: "gray.600", mt: "2" },
  },
});

const checkboxSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("checkbox"),
  base: { root: { colorPalette: "wine", gap: "2" } },
  variants: {
    size: {
      md: {
        root: { gap: "2" },
        label: { textStyle: "app-md-inherit", fontWeight: "normal" },
        control: { boxSize: "4", p: 0, borderRadius: "l1" },
      },
    },
    variant: {
      solid: {
        control: {
          borderWidth: "2px",
          borderColor: "gray.500",
          "&:is([data-state=checked], [data-state=indeterminate])": {
            bg: "colorPalette.solid",
            borderColor: "colorPalette.solid",
            color: "white",
            _hover: {
              bg: "colorPalette.solidHover",
              borderColor: "colorPalette.solidHover",
            },
          },
          _disabled: { bg: "gray.100", borderColor: "gray.300", opacity: 1 },
        },
      },
    },
  },
});

const switchSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("switch"),
  base: { root: { colorPalette: "wine", lineHeight: "normal" } },
  variants: {
    size: {
      md: {
        root: {
          "--switch-width": "1.875rem",
          "--switch-height": "1rem",
          gap: "2",
        },
        control: {
          p: "0.5",
          boxSizing: "content-box",
          borderRadius: "full",
          position: "relative",
          top: "-1px",
          _disabled: { opacity: 0.4 },
        },
        thumb: { boxShadow: "none", borderRadius: "full" },
        label: {
          textStyle: "app-md-normal",
          fontWeight: "normal",
          _disabled: { opacity: 1 },
        },
      },
    },
    variant: {
      solid: {
        control: {
          bg: "gray.400",
          _checked: { bg: "colorPalette.solid" },
          _invalid: { bg: "red.400" },
        },
        thumb: { scale: "1", bg: "white", _checked: { bg: "white" } },
      },
    },
  },
});

const alertSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("alert"),
  base: {
    root: { alignItems: "center", borderRadius: "0", overflow: "hidden" },
    title: { fontWeight: "bold", lineHeight: "6", marginEnd: "2" },
    description: { lineHeight: "6" },
    indicator: { w: "5", h: "6", marginEnd: "3" },
  },
  variants: {
    variant: {
      subtle: {
        root: { bg: "colorPalette.subtle", color: "inherit" },
        indicator: { color: "colorPalette.500" },
      },
    },
    size: {
      md: {
        root: { px: "4", py: "3", gap: 0, textStyle: "app-md-inherit" },
        indicator: { textStyle: "app-md-inherit" },
      },
    },
  },
});

const menuSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("menu"),
  base: {
    content: {
      minW: "56",
      py: "2",
      px: 0,
      borderWidth: "1px",
      borderColor: "gray.200",
      borderRadius: "md",
      boxShadow: "sm",
      bg: "white",
    },
  },
  variants: {
    size: {
      md: {
        content: { padding: "0.5rem 0", scrollPadding: "0.5rem", minW: "56" },
        item: {
          py: "1.5",
          px: "3",
          textStyle: "app-inherit-inherit",
          borderRadius: 0,
          gap: "3",
          _highlighted: { bg: "gray.100" },
        },
      },
    },
  },
});

// The text input of the autocompletes looks like the other text fields.
const comboboxSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("combobox"),
  variants: {
    size: {
      md: {
        root: { "--combobox-input-padding-x": "spacing.4" },
        input: { textStyle: "app-md-inherit" },
        content: { textStyle: "app-md-inherit" },
        item: { textStyle: "app-md-inherit" },
      },
    },
    variant: { outline: { input: { ...fieldLook, ...fieldColors } } },
  },
});

// The trigger of the selects looks like the other text fields.
const selectSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("select"),
  variants: {
    size: {
      md: {
        trigger: { textStyle: "app-md-inherit" },
        content: { textStyle: "app-md-inherit" },
        item: { textStyle: "app-md-inherit" },
      },
    },
    variant: {
      outline: {
        trigger: { ...fieldLook, ...fieldColors, borderWidth: "1px" },
      },
    },
  },
});

const avatarSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("avatar"),
  variants: {
    size: {
      md: {
        root: {
          "--avatar-size": "sizes.12",
          "--avatar-font-size": "calc(3rem / 2.5)",
        },
      },
      sm: {
        root: {
          "--avatar-size": "sizes.8",
          "--avatar-font-size": "calc(2rem / 2.5)",
        },
      },
    },
  },
});

const tableSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("table"),
  base: {
    columnHeader: {
      fontFamily: "heading",
      fontWeight: "bold",
      textTransform: "uppercase",
      letterSpacing: "wider",
      color: "gray.600",
      textAlign: "start",
    },
  },
  variants: {
    size: {
      md: {
        root: { textStyle: "app-md-inherit" },
        columnHeader: { px: "6", py: "3", textStyle: "app-xs-4" },
        cell: { px: "6", py: "4", lineHeight: "5" },
      },
    },
    variant: {
      line: {
        columnHeader: { borderBottomWidth: "1px", borderColor: "gray.100" },
        cell: { borderBottomWidth: "1px", borderColor: "gray.100" },
        row: { bg: "transparent" },
      },
    },
  },
});

const statSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("stat"),
  base: {
    root: { display: "block", gap: 0 },
    label: {
      display: "block",
      textStyle: "app-sm-inherit",
      fontWeight: "medium",
      color: "inherit",
    },
    valueText: {
      display: "block",
      fontWeight: "semibold",
      letterSpacing: "normal",
    },
  },
  variants: {
    size: {
      md: { valueText: { fontSize: "2xl", lineHeight: "inherit" } },
    },
  },
});

const listSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("list"),
  variants: {
    variant: {
      marker: {
        root: { marginStart: "1em", display: "block" },
        item: { _marker: { color: "inherit" } },
      },
    },
  },
});

const nativeSelectSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("nativeSelect"),
  base: { field: fieldColors },
  variants: {
    size: { md: { field: { ps: "4", pe: "8", textStyle: "app-md-inherit" } } },
    variant: {
      outline: {
        field: {
          bg: "#fff",
          borderColor: "gray.400",
          borderRadius: "l2",
          _hover: { borderColor: "gray.500" },
        },
      },
    },
  },
});

const numberInputSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("numberInput"),
  base: { input: fieldColors },
  variants: {
    size: { md: { input: { px: "4", textStyle: "app-md-inherit" } } },
    variant: { outline: { input: fieldLook } },
  },
});

const dialogSlotRecipe = defineSlotRecipe({
  slots: defaultSlots("dialog"),
  base: {
    backdrop: { bg: "blackAlpha.600" },
    content: {
      borderRadius: "md",
      boxShadow: "lg",
      textStyle: "app-md-inherit",
    },
    header: { px: "6", py: "4", fontSize: "xl", fontWeight: "semibold" },
    body: { px: "6", py: "2" },
    footer: { px: "6", py: "4", gap: 0 },
    title: {
      fontSize: "inherit",
      fontWeight: "inherit",
      lineHeight: "inherit",
    },
  },
});

// Rich text editor (TextEditor). Class names are set by the component; the selectors keep the
// specificity the old global style sheet had.
const editorTypes = ["nomenu", "basic", "full"];
const framedEditor = Object.fromEntries(
  editorTypes.flatMap((type) => [
    [
      `.editor.${type}`,
      {
        borderRadius: "md",
        border: "1px solid {colors.gray.400}",
        transition: "all 0.25s",
      },
    ],
    [
      `.editor.${type} .wrapper`,
      { minHeight: "100px", maxHeight: "1000px", overflowY: "auto" },
    ],
    [
      `.editor.${type}.is-focussed`,
      {
        borderColor: "gray.500",
        boxShadow: "0 0 0 1px {colors.gray.500}",
      },
    ],
    [
      `.editor.${type} .ProseMirror`,
      {
        height: "100%",
        minHeight: "100px",
        backgroundColor: "#fff",
        overflowY: "auto",
        padding: "2",
      },
    ],
  ])
);

const editorStyles = {
  ".editor": {
    width: "100%",
    position: "relative",
    backgroundColor: "#fff",
  },
  ".editor .menu-bar": {
    top: "-1px",
    left: "-1px",
    width: "100%",
    padding: "1",
    borderBottom: "1px solid {colors.gray.400}",
  },
  ...framedEditor,
  ".editor.large .wrapper": { maxHeight: "2000px" },
  ".editor.is-error.basic": {
    border: "1px solid {colors.red.400}",
    boxShadow: "0 0 0 1px {colors.red.400}",
  },
  ".editor.has-char-count .ProseMirror": { paddingBottom: "8" },
  ".editor .char-count": {
    position: "absolute",
    bottom: "2",
    left: "50%",
    transform: "translateX(-50%)",
  },
  ".ProseMirror": {
    overflowY: "auto",
    minHeight: "100px",
    "&:focus": { outline: "none" },
  },
  ".ProseMirror > * + *": { marginTop: "0.75em" },
  // placeholder at the top and on every new line
  ".ProseMirror p.is-editor-empty:first-child::before": {
    content: "attr(data-placeholder)",
    float: "left",
    color: "gray.400",
    pointerEvents: "none",
    height: 0,
  },
  ".ProseMirror p.is-empty::before": {
    content: '"..."',
    float: "left",
    color: "gray.400",
    pointerEvents: "none",
    height: 0,
  },
  ".ProseMirror h1, .ProseMirror h2, .ProseMirror h3, .ProseMirror h4": {
    fontSize: "1.1em",
    fontWeight: "bold",
    marginTop: "1.5em",
  },
  ".ProseMirror h1:first-child, .ProseMirror h2:first-child, .ProseMirror h3:first-child, .ProseMirror h4:first-child":
    { marginTop: 0 },
  ".ProseMirror ul, .ProseMirror ol": { marginBottom: "0.6em" },
  ".ProseMirror ul li, .ProseMirror ol li": {
    marginBottom: "0.1em",
    marginLeft: "1em",
  },
  ".ProseMirror ul li": { listStyleType: "disc" },
};

export const appConfig = defineConfig({
  globalCss: {
    // lets the body gradient reach the canvas
    html: { bg: "transparent" },
    "*": { fontFeatureSettings: '"kern"' },
    "html, body": {
      color: "gray.900",
      lineHeight: "tall",
      margin: 0,
      padding: 0,
      height: "100%",
    },
    "#root": { height: "100%" },
    body: {
      WebkitFontSmoothing: "antialiased",
      MozOsxFontSmoothing: "grayscale",
      minHeight: "100%",
      background:
        "linear-gradient(-45deg, rgb(222,240,244), rgb(148,187,233)) fixed",
    },
    a: {
      transitionProperty: "color, background-color, border-color, box-shadow",
      transitionDuration: "150ms",
      cursor: "pointer",
      textDecoration: "none",
      outline: "none",
      _hover: { textDecoration: "none" },
    },
    "a:not(.chakra-button)": {
      color: "wine.600",
      _hover: { color: "wine.800" },
      _focus: { boxShadow: "outline" },
    },
    "p a": { textDecoration: "underline" },
    p: { mb: "0.6em", _last: { mb: "0" } },
    "p + p > button": { mt: "2" },
    // Chakra 2 kept list markers, the Chakra 3 reset removes them
    "ul, ol": { listStyle: "revert" },
    "*::placeholder": { color: "gray.400" },
    "select, option": { fontFamily: "Open Sans, Helvetica, Arial, sans-serif" },
    code: {
      fontFamily:
        'source-code-pro, Menlo, Monaco, Consolas, "Courier New", monospace',
    },
    // marker of the tour path map (Leaflet sets the icon size inline)
    ".number-icon": {
      width: "26px !important",
      height: "26px !important",
      textAlign: "center",
      lineHeight: "26px",
      color: "#fff",
      fontWeight: "bold",
      backgroundColor: "rgb(159, 62, 167)",
      borderRadius: "20px",
    },
    ".sr-only": { position: "fixed", top: "-300px" },
    ...editorStyles,
  },
  theme: {
    // Chakra needs sm/md/lg/xl, the app uses m/mw/t/tw/d/s
    breakpoints: {
      sm: "22rem",
      m: "22rem",
      md: "30rem",
      mw: "30rem",
      lg: "45rem",
      t: "45rem",
      xl: "55rem",
      tw: "55rem",
      d: "75rem",
      s: "106rem",
    },
    tokens: {
      fonts: {
        heading: token("Raleway"),
        body: token("Open Sans"),
      },
      colors: { ...v2Palettes, wine, black: token("#000000") },
      fontSizes: { "3xs": token("0.45rem") },
      fontWeights: { hairline: token("100"), thin: token("200") },
      lineHeights: Object.fromEntries(
        Object.entries(lineHeights).map(([k, v]) => [k, token(v)])
      ),
      letterSpacings: { normal: token("0") },
      spacing: { px: token("1px") },
      radii: {
        none: token("0"),
        sm: token("0.125rem"),
        base: token("0.25rem"),
        md: token("0.25rem"),
        lg: token("0.5rem"),
        xl: token("0.75rem"),
        "2xl": token("1rem"),
        "3xl": token("1.5rem"),
        full: token("9999px"),
      },
      shadows: {
        outline: token("0 0 0 3px rgba(255, 153, 225, 0.6)"),
        "button-wine": token("0 0 0 3px rgba(178, 72, 187, 0.6)"),
        base: token(
          "0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)"
        ),
        none: token("none"),
        "dark-lg": token(
          "rgba(0, 0, 0, 0.1) 0px 0px 0px 1px, rgba(0, 0, 0, 0.2) 0px 5px 10px, rgba(0, 0, 0, 0.4) 0px 15px 40px"
        ),
      },
    },
    semanticTokens: {
      colors: {
        fg: {
          DEFAULT: token("{colors.gray.900}"),
          muted: token("{colors.gray.600}"),
          error: token("{colors.red.500}"),
        },
        border: { DEFAULT: token("{colors.gray.200}") },
        gray: grayScheme,
        ...schemes,
      },
      // The Chakra 3 default sizes of the component corners map onto the Chakra 2 radii
      radii: {
        l1: token("{radii.sm}"),
        l2: token("{radii.md}"),
        l3: token("{radii.md}"),
      },
      shadows: {
        xs: shadow("0 0 0 1px rgba(0, 0, 0, 0.05)"),
        sm: shadow("0 1px 2px 0 rgba(0, 0, 0, 0.05)"),
        md: shadow(
          "0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)"
        ),
        lg: shadow(
          "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)"
        ),
        xl: shadow(
          "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)"
        ),
        "2xl": shadow("0 25px 50px -12px rgba(0, 0, 0, 0.25)"),
        inner: shadow("inset 0 2px 4px 0 rgba(0,0,0,0.06)"),
      },
    },
    layerStyles: {
      pageContainerGray: {
        value: { bg: "gray.100", borderRadius: "lg", shadow: "sm" },
      },
      pageContainerWhite: {
        value: {
          bg: "white",
          borderRadius: "lg",
          shadow: "md",
          p: { base: 4, tw: 5 },
        },
      },
    },
    // font size and line height as one unit: a Chakra text style set by a recipe size beats a loose line height
    textStyles: {
      "app-inherit-inherit": {
        value: { fontSize: "inherit", lineHeight: "inherit" },
      },
      "app-md-1.2": { value: { fontSize: "md", lineHeight: "1.2" } },
      "app-md-inherit": { value: { fontSize: "md", lineHeight: "inherit" } },
      "app-md-normal": { value: { fontSize: "md", lineHeight: "normal" } },
      "app-md-short": { value: { fontSize: "md", lineHeight: "short" } },
      "app-sm-1.2": { value: { fontSize: "sm", lineHeight: "1.2" } },
      "app-sm-inherit": { value: { fontSize: "sm", lineHeight: "inherit" } },
      "app-xs-4": { value: { fontSize: "xs", lineHeight: "4" } },
      "app-xs-inherit": { value: { fontSize: "xs", lineHeight: "inherit" } },
      h1: {
        value: {
          fontSize: { base: "48px", sm: "72px" },
          fontWeight: "bold",
          lineHeight: "110%",
          letterSpacing: "-2%",
        },
      },
      h2: {
        value: {
          fontSize: { base: "36px", sm: "48px" },
          fontWeight: "semibold",
          lineHeight: "110%",
          letterSpacing: "-1%",
        },
      },
    },
    recipes: {
      button: buttonRecipe,
      input: inputRecipe,
      textarea: textareaRecipe,
      link: linkRecipe,
      heading: headingRecipe,
      separator: separatorRecipe,
      badge: badgeRecipe,
      container: containerRecipe,
    },
    slotRecipes: {
      field: fieldSlotRecipe,
      checkbox: checkboxSlotRecipe,
      switch: switchSlotRecipe,
      alert: alertSlotRecipe,
      menu: menuSlotRecipe,
      avatar: avatarSlotRecipe,
      combobox: comboboxSlotRecipe,
      select: selectSlotRecipe,
      table: tableSlotRecipe,
      stat: statSlotRecipe,
      list: listSlotRecipe,
      nativeSelect: nativeSelectSlotRecipe,
      numberInput: numberInputSlotRecipe,
      dialog: dialogSlotRecipe,
    },
  },
});

export const system = createSystem(defaultConfig, appConfig);
