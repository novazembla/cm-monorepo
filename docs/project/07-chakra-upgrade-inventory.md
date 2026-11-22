# 07 – Chakra UI upgrade inventory (`apps/backend`)

Status: done (round chakra, 2026-11-23). The admin app runs `@chakra-ui/react` 3.38.0 (Ark UI 5.40.0, `@emotion/react` 11.14.0, one copy each) on React 18.3.1. The theme is `theme/system.ts` with `theme/palettes.ts` (`createSystem`, `globalCss`); `framer-motion`, `@emotion/styled`, `@chakra-ui/icons`, `@hacknug/react-icons`, `react-select`, `downshift`, `react-highlight-words`, `react-dropzone`, `react-spinners`, `@datepicker-react/styled`, `styled-components` and `sass` are gone; the replacements are `SelectCombobox`, `SingleDatePicker`, `FileUpload`, `Spinner` and the Chakra `Combobox`. The counts and tables in §0–§4 are the measurements of the Chakra 2 tree taken before the round; the current tree is described in [`04-backend-admin.md`](./04-backend-admin.md).

Scope: the React admin SPA in `apps/backend/src` (285 `.ts`/`.tsx` files). Architecture, provider tree, module walkthroughs and e2e selector notes are in [`04-backend-admin.md`](./04-backend-admin.md) and are not repeated here.

Method: counts come from regex/AST-lite scripts run over `apps/backend/src` on 2026-11-18 (named imports from `@chakra-ui/*`, JSX opening tags, top-level JSX props). "Files" = files importing/using the item; "uses" = JSX elements or call sites. Version facts come from `npm view` (2026-11-18) and from unpacking the published `@chakra-ui/react@2.10.10`, `@chakra-ui/react@3.38.0` and `@chakra-ui/codemod@3.38.0` tarballs (type definitions and transform sources). Items marked **(docs)** come from the official migration guides and were not verified in package sources.

---

## 0. Headline numbers

| Metric | Value |
|---|---|
| Files importing any `@chakra-ui/*` | **111** of 285 (39 %) |
| …of which shared `components/*` | 55 (`forms` 29, `ui` 15, `app` 6, `modules` 4, `housekeeping` 1) |
| …of which `modules/*` | 46 (23 of them import only `Divider` or only `Badge`) |
| …of which `pages/*` | 7 (all auth pages) |
| …other | `hooks/useSuccessToast.ts`, `app/AppProviders.tsx`, `theme/chakra.ts` |
| Distinct Chakra exports imported | 78 |
| Theme files | 2 (`theme/chakra.ts` 230 lines, `theme/chakra.components.ts` 142 lines) |
| Hard-coded `var(--chakra-*)` references | 51 (23 in `index.scss`, 15 in `theme/styledComponents.ts`, 13 in 7 `.tsx`/`.ts` files) |
| `useColorMode` / `ColorModeScript` / `useColorModeValue` | 0 |
| `forwardRef` / `useStyleConfig` / `useMultiStyleConfig` / `StylesProvider` from Chakra | 0 |
| `chakra()` factory calls | 0 (but 65 `<chakra.xxx>` JSX elements in 25 files) |
| Direct `framer-motion` / `@emotion/*` imports | 0 (both are peer deps only) |
| `@choc-ui/paginator` imports | **0** – declared in `package.json`, unused |
| Tests in `apps/backend` | none; `data-testid` attributes: 0; `aria-label`: 44 in 17 files |

Packages declared: `@chakra-ui/react` 1.6.9, `@chakra-ui/system` 1.12.1 (never imported directly), `@chakra-ui/icons` 1.0.17 (1 file), `@chakra-ui/popper` 2.3.0 (2 files). `@chakra-ui/theme-tools` is imported in `theme/chakra.ts` but **not declared** in `package.json` (resolved transitively).

---

## 1. Inventory

### 1.1 Chakra imports by group

Counts: files / JSX uses (or call sites for hooks). Areas: `c/forms` = `components/forms`, etc.

**Layout**

| Export | Files | Uses | Where |
|---|---|---|---|
| `Box` | 58 | 191 | everywhere |
| `Divider` | 35 | 79 | 34 in `modules/*` + `pages/*`; 20 module files import *only* `Divider` (Create/Update page shells) |
| `Flex` | 32 | 43 | everywhere |
| `Grid` | 10 | 10 | `c/app/Header`, `c/app/LayoutFull`, `c/forms/FieldImages`, `FieldSingleImage`, `LocationPicker`, `c/housekeeping/AlertEmailVerification`, `c/ui/AlertBox`, `MapLocation`, `modules/Profile/Index`, `Profile/forms/UpdateForm` |
| `HStack` | 9 | 12 | `FieldImages`, `TextEditor`, `ModuleSubNav`, `AdminTable`, `InlineLanguageButtons`, `DashBoard`, `Events/forms/ModuleForm`, `Locations/Update`, `Tours/forms/TourStopListing` |
| `Container` | 2 | 2 | `LayoutBlank`, `LayoutLight` |
| `AspectRatio` | 2 | 2 | `LocationPicker`, `MapLocation` (map containers) |
| `SimpleGrid` | 1 | 1 | `TwoColFieldRow` |

**Forms** (all but two files live in `components/forms`)

| Export | Files | Uses | Where |
|---|---|---|---|
| `FormControl` | 20 | 20 | 19 `c/forms`, 1 `c/ui/DangerZoneAlertDialog` |
| `FormLabel` | 18 | 20 | 16 `c/forms`, 2 `c/ui` (`AdminTable`, `DangerZoneAlertDialog`) |
| `FormErrorMessage` | 1 | 1 | `c/forms/FieldErrorMessage` (the only error renderer) |
| `Input` | 8 | 9 | `FieldInput`, `FieldMultiLangInput`, `FieldAutocomplete`, `FieldSingleSelectAutocomplete`, `TextEditor`, `AdminTable`, `DangerZoneAlertDialog`, **`modules/Events/forms/ModuleForm`** |
| `InputGroup`, `InputRightElement` | 1 | 1 | `FieldInput` (password reveal) |
| `Checkbox` | 2 | 2 | `FieldCheckbox`, `FieldRadioOrCheckboxGroup` |
| `RadioGroup`, `Radio` | 1 | 1/2 | `FieldRadioGroup` |
| `Switch` | 1 | 1 | `FieldSwitch` |
| `Textarea` | 1 | 1 | `FieldMultiLangTextarea` |
| `NumberInput`, `NumberInputField` | 1 | 1 | `FieldNumberInput` |
| `Select` (native) | 1 | 1 | `AdminTable` (page size) – all other selects are react-select |
| `RequiredIndicator` | 1 | 1 | `FieldRadioOrCheckboxGroup` |
| `Button` | 19 | 27 | 7 `pages`, 4 `c/ui`, 2 `c/forms`, 1 each `c/housekeeping`, `c/modules`, `DashBoard`, `Events/Index`, `Locations/Index`, `Tours/TourStopListing` |
| `IconButton` | 16 | 39 | 6 `c/forms`, `AdminTable`, `Sidebar`, `DashBoard`, 3 Events, 3 Locations, 1 Tours |
| `CloseButton` | 1 | 1 | `AlertBox` |

**Overlay / modal / menu / popover**

| Export | Files | Uses | Where |
|---|---|---|---|
| `AlertDialog` + `Overlay/Content/Header/Body/Footer` | 1 | 1 each | `c/ui/DangerZoneAlertDialog` (used via `hooks/useDeleteByIdButton`, 15 consumer files) |
| `Menu`, `MenuButton`, `MenuList`, `MenuItem` | 1 | 1/1/1/2 | `c/app/Header` (user menu) |
| `Portal` | 1 | 1 | `TextEditor` |
| `usePopper` (`@chakra-ui/popper`) | 2 | 2 | `FieldAutocomplete`, `FieldSingleSelectAutocomplete` (downshift dropdowns) |
| `Modal`, `Drawer`, `Popover`, `Tooltip` | 0 | 0 | – |

**Feedback / toast**

| Export | Files | Uses | Where |
|---|---|---|---|
| `Alert` / `AlertIcon` | 14 / 13 | 20 / 19 | 13 module files (Events 5, Locations 5, Tours 2, Pages 1) + `AlertBox` |
| `AlertTitle`, `AlertDescription` | 2 | 2 | `AlertBox`, `AlertEmailVerification` |
| `useToast` (+ `UseToastOptions` type) | 1 | 1 | `hooks/useSuccessToast.ts` only; its wrappers `useSuccessfullySavedToast`/`useSuccessfullyDeletedToast` are used in **27 files** |

**Data display / table**

| Export | Files | Uses | Where |
|---|---|---|---|
| `Table`, `Thead`, `Th`, `Td` | 6 | 7/6/17/16 | `AdminTable`, `Events/forms/ModuleForm`, `Events/forms/ModuleImportUpdateForm`, `Locations/Update`, `Locations/forms/ModuleImportUpdateForm`, `Tours/forms/TourStopListing` |
| `Tbody`, `Tr`, `Tfoot` | 4 / 4 / 1 | 4/10/1 | subset of the above |
| `Badge` | 5 | 9 | `AdminTable`, `TextEditor`, `Events/DataExports`, `Locations/DataExports`, `Users/Index` |
| `OrderedList`, `UnorderedList`, `ListItem` | 4 | 6/4/16 | `Events/Export`, `Locations/Export`, both `ModuleImportUpdateForm` |
| `Stat`, `StatLabel`, `StatNumber` | 2 | 4 each | `Profile/Index`, `Settings/Index` |
| `Avatar` | 1 | 1 | `Header` |
| `Img` | 1 | 1 | `ApiImage` |
| `VisuallyHidden` | 7 | 9 | `FieldAutocomplete`, `FieldSelect`, `FieldSingleSelectAutocomplete`, `TextEditor`, `AdminTable`, `DangerZoneAlertDialog`, `Events/forms/ModuleForm` |

**Typography**

| Export | Files | Uses | Where |
|---|---|---|---|
| `Text` | 20 | 39 | 7 `pages`, 5 `c/forms`, 3 `c/modules`, 3 `c/ui`, 2 `Settings` |
| `Heading` | 17 | 21 | 7 `pages`, 3 `c/app`, 3 `c/modules`, Events/Locations/Tours forms; 21 uses carry `as="h…"` |
| `Link` | 8 | 8 | `Header`, `Sidebar`, `ModuleSubNav`, `ApiFile`, 4 auth pages (all `as={RouterLink}` or plain `href`) |

**Icons**

| Item | Files | Uses |
|---|---|---|
| Chakra `Icon` (always `as={ReactIconsComponent}`) | 6 | 8 (`Header`, `Sidebar`, `AdminTable`, `AlertBox`, `DangerZoneAlertDialog`, `TourStopListing`) |
| `@chakra-ui/icons` (`ChevronRightIcon`) | 1 | 1 |
| `react-icons/*` (devDependency 4.3.1) | 19 files, 33 imports (`hi` 12, `md` 8, others 1–2) | |
| `@hacknug/react-icons/ri` | 3 imports (`AdminTable`, `FieldSingleSelectAutocomplete`, `TextEditor`) | |

**Hooks**

| Hook | Files | Calls | Where |
|---|---|---|---|
| `useClipboard` | 4 | 10 | `Events/Export`, `Locations/Export`, both `ModuleImportUpdateForm` (uses `hasCopied`/`onCopy`, 20 refs) |
| `useMediaQuery` | 3 | 3 | `Header`, `Sidebar`, `AlertBox` – all `useMediaQuery("(min-width: 55em)")` (string argument) |
| `useToken` | 3 | 3 | `FieldAutocomplete`, `FieldSingleSelectAutocomplete` (`wine.100`), `LoadingIcon` (`wine.400`) |
| `useBreakpointValue` | 2 | 2 | `TwoColFieldRow` (`{base:2, t:6}`), `DangerZoneAlertDialog` (`{base:"md", t:"lg"}`) |
| `useBoolean` | 1 | 1 | `FieldInput` |
| `useDisclosure` | 1 | 1 | `Sidebar` |
| `useToast` | 1 | 1 | `hooks/useSuccessToast.ts` |
| `useColorMode`, `useColorModeValue`, `useStyleConfig`, `useMultiStyleConfig`, `useTheme` | 0 | 0 | – |

**Style utilities**

| Item | Count |
|---|---|
| `<chakra.span>` 35, `<chakra.fieldset>` 19, `<chakra.li>` 6, `<chakra.pre>` 2, `<chakra.ul>` 2, `<chakra.td>` 1 | 65 elements in 25 files (`chakra.fieldset` in 12 files: 3 `c/forms`, 9 module forms/indexes) |
| `chakra()` factory, Chakra `forwardRef`, `useStyleConfig`, `useMultiStyleConfig` | 0 |
| `extendTheme`, `withDefaultColorScheme`, `withDefaultVariant` (×2), `withDefaultSize`, `createBreakpoints` | 1 file (`theme/chakra.ts`) |

### 1.2 Theme (`src/theme/`)

Provider: `app/AppProviders.tsx` → `<ChakraProvider theme={chakraTheme}>` wrapping a styled-components `<ThemeProvider theme={styledComponentsTheme}>` (only for the date picker). No `ColorModeScript`, no `resetCSS` prop.

`theme/chakra.ts` (`extendTheme(themeConfig, …overrides)`) customises:

- **Breakpoints** via `createBreakpoints` (from the undeclared `@chakra-ui/theme-tools`): `mn 0rem, sm/m 22rem, md/mw 30rem, lg/t 45rem, xl/tw 55rem, d 75rem, s 106rem`. Chakra's own `sm/md/lg/xl` are kept as aliases with duplicate values ("Chakra requirement, don't use"). Responsive-object usage by key in TSX: `base` 72, `t` 37, `tw` 27, `d` 9, `mw` 8, `s` 5; Chakra's `sm/md/lg/xl` keys: 0.
- **Colors**: one custom scale `wine` 50–900 (used as default `colorScheme`; `wine.N` tokens referenced 15× in 6 files). Built-in `gray.*` tokens are used **142× in 33 files** plus 21 `var(--chakra-colors-gray-*)` CSS references.
- **Shadows** (full set redefined, adds `button-wine`, custom pink `outline`), **radii** (`md` = 0.25rem), **fonts** (`Raleway` headings, `Open Sans` body via `@fontsource`).
- **Global styles** (`styles.global`): html/body, body background gradient (`bgGradient: "linear(-45deg, …)"`), link colours with selector `a:not(.chakra-button)` (depends on Chakra's generated class name), paragraph margins.
- **layerStyles** `pageContainerGray`, `pageContainerWhite` (used via `layerStyle=` in 6 files: `AuthenticationFormContainer`, `Sidebar`, `ModulePage`, `ModulePageAccessDenied`, `ModulePageNotFound`, `ModuleSubNav`). **textStyles** `h1`, `h2` defined, used 0×.
- **Default props via helpers**: `focusBorderColor`/`errorBorderColor` for Input/Textarea/Select/Button/NumberInput/PinInput; `withDefaultColorScheme("wine")` for Button/Badge/Checkbox/Switch; `withDefaultVariant` (`solid` Button/IconButton, `outline` inputs); `withDefaultSize("md")`.
- **Non-Chakra keys** `reactDatepicker` (top-level and as a fake `components.reactDatepicker`) – dead weight; the date picker reads the styled-components theme instead.
- **Color mode**: `initialColorMode: "dark"`, `useSystemColorMode`, `colorMode` are set at the **top level** of the theme, not under `theme.config`. Chakra reads them from `config`, so they are most likely ignored and the app renders in light mode (consistent with `body { color: gray.900 }` and the light gradient). Verify in the browser (`body.chakra-ui-light`) before migrating; no code calls color-mode APIs.
- Dev-only `console.log(chakraTheme)`.

`theme/chakra.components.ts` – component style configs (v1 `baseStyle`/`variants` objects): `Button` (baseStyle focus ring, `outline` variant bg), `Checkbox` (part `control`), `Divider` (border colour, `maxW 80%`, `my 6`, centred – changes the look of all 79 dividers), `Input`/`NumberInput`/`Select` (`outline.field` bg/border/hover/autofill), `Link` (wine colours), `Switch` (part `track`), `Textarea` (`outline.field` – Textarea is single-part in Chakra, so this override is probably a no-op today; verify visually).

`theme/styledComponents.ts`: styled-components theme for `@datepicker-react/styled`; 15 live `var(--chakra-…)` references (colors, shadows, radii, fontSizes, space) plus a ~420-line commented dump of v1 CSS variables. `theme/react-select-theme.ts`: 4 `var(--chakra-colors-…)` references.

`index.scss` (206 lines): 23 `var(--chakra-…)` references (space, radii, gray/red colours) styling the tiptap editor and other non-Chakra markup.

### 1.3 Style prop patterns

Counted on JSX elements whose tag is a Chakra import (or `chakra.*`); "app" = same prop name on the app's own wrapper components (not affected by Chakra directly, but the wrapper's prop name may want to follow).

| Pattern | On Chakra elements | Files | Notes |
|---|---|---|---|
| `as=` | 45 | 22 | `Heading` 21, `Icon` 8, `Link` 8 (`RouterLink`/`NavLink`), `Button` 5 (`NavLink`), `IconButton` 3 |
| `_hover/_active/_focus/_first/_last` | 44 (68 incl. `sx`/style objects) | 17 | `IconButton` 23, `Th` 6, `MenuItem` 4; by name: `_hover` 25, `_active` 10, `_last` 9, `_first` 5, `_focus` 2 |
| `icon=` | 41 | 17 | `IconButton` 39, `MenuItem` 2 |
| `variant=` | 32 | 15 | `IconButton` 19, `Badge` 10 |
| `colorScheme=` | 27 | 22 | `Badge` 10, `Button` 8, `IconButton` 6, `Alert` 2, `Switch` 1 (+7 on app `FieldSwitch`) |
| `isInvalid` | 19 | 16 | `FormControl` 16, `Checkbox` 2, `Switch` 1 |
| `isDisabled` | 13 | 10 | `IconButton` 6, `Button` 5 (+13 on app `FieldSelect`/`FieldInput`) |
| `sx=` | 10 | 7 | `AdminTable`, `FieldImageUploader`, `FieldFileUpload`, `Sidebar`, `Footer`, `TwoColFieldRow`, `TextEditor` |
| `isLoading` | 7 | 7 | `Button` (+43 on app `ModulePage`/`AdminTable`) |
| `size=` | 7 | 6 | |
| `layerStyle=` | 6 | 6 | see 1.2 |
| `spacing=` | 5 | 4 | `HStack` 4, `RadioGroup` 1 |
| `isRequired` | 5 | 5 | `FormControl` 3, `Switch`, `Checkbox` (+120 on app `Field*` wrappers) |
| `isChecked` / `isOpen` / `isReadOnly` | 2 / 1 / 1 | | `Switch`/`Checkbox`; `AlertDialog`; `Switch` |
| Responsive object `{ base: …, t: … }` | 63 | 24 | custom keys, see 1.2 |
| Responsive array | 1 | 1 | plus `textStyles` (unused) |
| `leftIcon`/`rightIcon`, `isFullWidth`, `isTruncated`, `noOfLines`, `isExternal`, `isLazy`, `isAttached`, `textStyle=`, `apply=`, `StackDivider` | 0 | 0 | |
| Chakra class names in selectors | 2 | 2 | `a:not(.chakra-button)` (theme), `"&.active .chakra-icon"` (`Sidebar` `sx`) |

**Forms + react-hook-form.** RHF is fully encapsulated in `components/forms`: `useFormContext` 62× in 31 files, `register(` 18 files, `<Controller>` 14× in 11 files. Pattern: `<FormControl id={id} isInvalid={!!error} isRequired=…>` + `<FormLabel>` + Chakra input + `<FieldErrorMessage>` → `FormErrorMessage`. The `FormControl id` propagates to the input `id` and label `htmlFor`, which `04-backend-admin.md` §5 relies on for e2e selectors. Modules pass `isRequired`/`isDisabled` to the app wrappers (`FieldInput` 53×, `FieldMultiLangInput` 13×, `FieldSelect` 12×, …), never to `FormControl` directly.

### 1.4 Third-party pieces coupled to Chakra / emotion / framer-motion

| Piece | Files | Coupling | Upgrade impact |
|---|---|---|---|
| `@choc-ui/paginator` 3.2.2 | **0** | none (unused; `AdminTable` builds its own pagination from `IconButton`s + native `Select`) | delete the dependency |
| `@datepicker-react/styled` 2.8.4 + `styled-components` 5.3.3 | `FieldSingleDate`, `Events/forms/ModuleForm`; theme `styledComponents.ts`; provider in `AppProviders` | styled via 15 `var(--chakra-*)`; last release 2022 | survives a Chakra swap as long as the CSS variables exist (v3 keeps the `--chakra-` prefix – verified in 3.38.0 sources), but colours shift with the v3 palette. Candidate for replacement by the v3 `DatePicker` component (present in 3.38.0) – removes styled-components entirely |
| `react-select` 5.10.2 (emotion-based) | `FieldSelect`, `FieldPublishStatusSelect`, `FieldImageCropPositionSelect` + `theme/react-select-theme.ts` | colours via `var(--chakra-colors-*)` (4 + 3 inline) | low; uses its own emotion instance |
| `react-table` 7.8 | `AdminTable`, `admin-table-utils`, 11 list screens via `AdminTable`; plus Chakra `Table` markup in 5 module files without react-table | headless; markup is Chakra `Table/Thead/Tr/Th/Td` | `AdminTable` (52 Chakra uses, the heaviest file) is the single choke point for 11 list screens |
| tiptap (`@tiptap/react` 2.26) | `TextEditor` (+ `FieldTextEditor`, `FieldMultiLangTextEditor`, 7 consumers) | menu bar = Chakra `HStack`/`IconButton`/`Portal`/`Badge`; editor chrome styled in `index.scss` with `var(--chakra-*)` | M; contained in 1 file + SCSS |
| leaflet / maplibre / geoman | `LocationPicker`, `MapLocation`, `Tours/utils/LeafletMapGeoman.ts` | containers are Chakra `Box`/`AspectRatio`/`Grid` with refs | S; `Box ref` and `AspectRatio` exist in v3 |
| `react-beautiful-dnd` 13.1.0 | `SortableList` (1 consumer) | `Box` receives `provided.innerRef`/`draggableProps` | not a Chakra problem; React 18 StrictMode problem (see 2.3) |
| downshift 6.1.7 + `@chakra-ui/popper` | `FieldAutocomplete`, `FieldSingleSelectAutocomplete` | positioning via `usePopper` | `usePopper` is gone in v3 (no export in 3.38.0) – needs `@floating-ui/react` or v3 `Combobox` |
| `react-icons` / `@hacknug/react-icons` | 19 files (33 imports) / 3 imports | passed into `IconButton icon=` and `Icon as=` | unchanged libraries, but every `icon=`/`as=` site is touched in v3 |
| `framer-motion` 4.1.17, `@emotion/react` 11.5, `@emotion/styled` 11.3 | 0 direct imports | peer deps of Chakra v1 | v2: framer-motion stays (peer `>=4.0.0`); v3: framer-motion and `@emotion/styled` can be dropped |

### 1.5 Wrappers vs direct usage

**Already encapsulated (upgrade once):**

| Wrapper | Chakra inside | Consumers |
|---|---|---|
| `components/forms/*` (29 files: `FieldInput`, `FieldSelect`, `FieldSwitch`, `FieldRadioOrCheckboxGroup`, `FieldNumberInput`, `FieldMultiLang*`, `FieldImage*`, autocompletes, `FieldErrorMessage`, `TwoColFieldRow`, `FieldRow`, …) | all 20 `FormControl`, 16/18 `FormLabel`, the only `FormErrorMessage`, `Checkbox`, `Switch`, `Radio*`, `Textarea`, `NumberInput`, `usePopper`, `useBoolean` | e.g. `FieldInput` 18 files, `FieldRow` 31, `FieldSelect` 10, `TwoColFieldRow` 10 |
| `hooks/useSuccessToast.ts` | the only `useToast` | 27 files |
| `components/ui/DangerZoneAlertDialog` | the only `AlertDialog` | `useDeleteByIdButton` → 15 files |
| `components/ui/AdminTable` | `Table*`, `Badge`, `Select`, `IconButton`, pagination | 11 list screens |
| `components/modules/ModulePage`, `ModuleSubNav` | `layerStyle`, buttons, `Heading` | 39 files each |
| `components/app/Header`, `Sidebar` | the only `Menu`, `Avatar`, `useDisclosure`, 2 of 3 `useMediaQuery` | layout |

**Direct Chakra in screens (touched individually):**

- 20 module files that import only `Divider` (Create/Update shells) – mechanical rename in v3.
- 3 module files that import only `Badge` (column cell definitions with `colorScheme`).
- 13 module files with `Alert`/`AlertIcon` (no app `AlertBox`-style wrapper is used for these).
- 5 module files with hand-written Chakra `Table` markup (`Events/forms/ModuleForm`, both `ModuleImportUpdateForm`, `Locations/Update`, `Tours/forms/TourStopListing`).
- 4 module files with `useClipboard` + `List` components (export/import logs).
- 9 module forms/indexes using `<chakra.fieldset>`.
- 7 auth pages (`Login`, `Signup`, `PasswordRequest`, `PasswordReset`, `PasswordHasBeenReset`, `EmailConfirmation`, `NotFound`) – `Heading`/`Text`/`Button`/`Link as={RouterLink}`/`Divider`, no wrapper.

Heaviest files (Chakra JSX + hook uses): `c/ui/AdminTable` 52, `Events/forms/ModuleForm` 46, `Events/forms/ModuleImportUpdateForm` 44, `Locations/forms/ModuleImportUpdateForm` 44, `Locations/forms/ModuleForm` 31, `Tours/forms/TourStopListing` 26, `DashBoard` 23, `FieldSingleSelectAutocomplete` 20, `Events/Export` 20, `Locations/Export` 20, `FieldImages` 18, `DangerZoneAlertDialog` 17, `LocationPicker` 17, `Header` 15.

---

## 2. Upgrade paths

npm state (2026-11-18): `latest` = **3.38.0**, `v2-latest` = **2.10.10**, `v1-latest` = 1.8.9.

| | v1.8.9 (last v1) | v2.10.10 | v3.38.0 |
|---|---|---|---|
| `react`/`react-dom` peer | `>=16.8.6` | **`>=18`** | **`>=18`** |
| `framer-motion` peer | `3.x–6.x` | `>=4.0.0` | – (not needed) |
| `@emotion/react` | `^11` | `>=11` | `>=11` |
| `@emotion/styled` | `^11` | `>=11` | – (not needed) |
| Underlying engine | own components | own components (`@chakra-ui/hooks` etc. bundled) | Ark UI / Zag (`@ark-ui/react` 5.40) |
| `@chakra-ui/icons` | 1.x | 2.2.x (peer react `>=18`) | removed – use `react-icons` (**docs**) |

### 2.1 v1.6.9 → v2 (React 18 required)

The official v2 guide lists few breaking changes; the ones that matter here, checked against the `2.10.10` tarball:

| Change | Hits in this codebase |
|---|---|
| React 18 + `@types/react` 18 required ("not backwards compatible with React v17") (**docs**, consistent with peer `>=18`) | the whole app; blocked by other deps (2.3) |
| `isFullWidth`, `isTruncated`, `d` prop, `Grid area`, `defaultIsChecked`, `useEventCallback` removed | **0** occurrences |
| `createStandaloneToast` returns `{ ToastContainer, toast }` | 0 (only `useToast`, unchanged) |
| Color-mode behaviour changes (`useSystemColorMode`, transitions) | 0 call sites; theme keys are mis-placed anyway (1.2) |
| `usePopper`, `useBoolean`, `useClipboard`, `useToken`, `useMediaQuery`, `extendTheme`, `withDefault*`, `Divider`, `FormControl` | all still exported by `@chakra-ui/react` 2.10.10 (verified). `usePopper` moves from `@chakra-ui/popper` to `@chakra-ui/react` (2 files); `useMediaQuery` accepts `string \| string[]` |
| `createBreakpoints` | still exported by `@chakra-ui/theme-tools` 2.2.6 (deprecated); simplest is a plain object (1 file) |
| `@chakra-ui/system` / `@chakra-ui/popper` direct deps | drop from `package.json` (0 / 2 imports) |

Codemods: none mentioned for v1 → v2 (**docs**). The `@chakra-ui/codemod` package (3.38.0) declares peer `@chakra-ui/react >=3` and targets v2 → v3.

Assessment: the Chakra part of v2 is **S** (≈5 files: `package.json`, `theme/chakra.ts`, 2 popper imports, provider check) plus a visual pass. The cost is entirely the React 18 prerequisite.

### 2.2 v2 → v3

Source: official migration guide (https://chakra-ui.com/docs/get-started/migration) cross-checked against `@chakra-ui/react@3.38.0` type definitions and `@chakra-ui/codemod@3.38.0` transforms.

**Package structure.** Remove `@emotion/styled`, `framer-motion`, `@chakra-ui/icons`, `@chakra-ui/theme-tools`, `@chakra-ui/popper`; keep `@chakra-ui/react` + `@emotion/react`. Theme tools are replaced by CSS color-mix syntax (`"blue.200/16"`) (**docs**). Minimum Node 20 for tooling (**docs**).

**Breaking changes mapped to this codebase:**

| v3 change | Verified how | Affected here |
|---|---|---|
| `extendTheme` → `createSystem(defaultConfig, { theme: { tokens, semanticTokens, recipes, slotRecipes }, globalCss })`; token values become `{ value: … }`; `ChakraProvider theme=` → `value={system}` | docs + codemod `theme-tokens` | `theme/chakra.ts` (229 lines), `AppProviders.tsx`. Codemod converts tokens/breakpoints/`textStyles`/`layerStyles`/global styles but **skips `components`, `variants`, `baseStyle`** |
| Style configs → recipes / slot recipes; `withDefaultColorScheme/Variant/Size` have no direct equivalent (→ recipe `defaultVariants`, `globalCss` `colorPalette`) | docs; codemod `style-config` only flags | all of `theme/chakra.components.ts` (9 component overrides, 2 multipart) + 4 `withDefault*` calls → **manual** |
| `focusBorderColor` / `errorBorderColor` props removed | absent from 3.38.0 types | theme default props for 6 components (manual) |
| Default palette changed (e.g. `gray.400` `#A0AEC0` → `#a1a1aa`) | 3.38.0 `theme/tokens/colors.js` | 142 `gray.*` token uses in 33 files + 21 `var(--chakra-colors-gray-*)` – visual drift everywhere unless the v1 gray scale is re-declared as tokens (recommended) |
| Custom `colorPalette` (our `wine`) needs semantic tokens (`solid`, `contrast`, `fg`, `muted`, `subtle`, `emphasized`, `focusRing`) | **docs** | 1 theme file; affects every `colorScheme` site |
| `colorScheme` → `colorPalette` | docs; codemod `color-palette` | 27 uses / 22 files (+ app `FieldSwitch` prop, 7) |
| Boolean props: `isDisabled→disabled`, `isInvalid→invalid`, `isRequired→required`, `isLoading→loading`, `isChecked→checked`, `isReadOnly→readOnly`, `isOpen→open` | no `is*` props in 3.38.0 types; codemod `boolean-props` | 48 uses on Chakra elements across ~25 files. The ~190 `is*` props on app wrappers are app API – rename only if desired |
| `FormControl` → `Field.Root` (+ `Field.Label`, `Field.ErrorText`, `Field.RequiredIndicator`); `FormErrorMessage` → `Field.ErrorText` | docs; codemod `form-control` | 20 + 18 + 1 + 1 files, all in `components/forms` + `DangerZoneAlertDialog`. **The `id` → input/label propagation the e2e selectors rely on must be re-checked** (v3 `Field.Root ids`/Ark id scheme) |
| Compound APIs: `Alert`→`Alert.Root/Indicator/Title/Description`, `Table`→`Table.Root/Header/Body/Row/ColumnHeader/Cell/Footer`, `Menu`→`Menu.Root/Trigger/Content/Item` (+ `Portal`/`Positioner`), `AlertDialog`→`Dialog` (`role="alertdialog"`), `Stat`→`Stat.Root`, `List`/`OrderedList`/`UnorderedList`→`List.Root/Item`, `Checkbox`→`Checkbox.Root/Control/Label/HiddenInput`, `RadioGroup`→`RadioGroup.Root/Item`, `Switch`→`Switch.Root/…`, `NumberInput`→`NumberInput.Root/Input`, `Select`→`NativeSelect.Root/Field`, `Avatar`→`Avatar.Root/Image/Fallback` | docs; codemod has transforms for alert, alertdialog, avatar, checkbox, form-control, list, menu, number-input, radio-group, select, stats, table (not switch) | Alert 14 files; Table 6; List 4; Stat 2; Menu 1; AlertDialog 1; Checkbox 2; RadioGroup 1; Switch 1; NumberInput 1; Select 1; Avatar 1 |
| `Divider` → `Separator` | docs; codemod `divider` | 35 files / 79 uses + theme override (`maxW 80%`, `my 6`) must move to a `separator` recipe or every page's spacing changes |
| `IconButton icon={…}` removed → icon as children | docs; codemod `icon-button` | 39 uses / 16 files |
| `spacing` → `gap` on stacks | docs; codemod `spacing-props` | 5 uses / 4 files |
| `as` typings loosened in favour of `asChild` | docs; codemod `as-props` | 45 uses / 22 files – the 13 `as={RouterLink/NavLink}` sites interact with react-router 5's `activeClassName` and `Sidebar`'s `.active .chakra-icon` selector |
| `Icon as={ReactIcon}` | codemod `icons`/`svg-icon` | 8 uses / 6 files |
| `@chakra-ui/icons` removed | docs | 1 file |
| `useToast` / `createStandaloneToast` removed → `createToaster` + `<Toaster>` snippet | `useToast` absent from 3.38.0; codemod only inserts `TODO(chakra-v3)` | **1 file** (`hooks/useSuccessToast.ts`) + render `<Toaster/>` once; options (`status`, `isClosable`, `position`, `variant`) change shape |
| Hooks package removed: `useBoolean`, `useClipboard` (Chakra version), `usePopper` gone; `useClipboard` now re-exported from Ark with a different API; `useMediaQuery(query: string[])` returns `boolean[]`; `useToken`, `useBreakpointValue`, `useDisclosure` kept | 3.38.0 types; codemod `hooks` deletes the import and suggests `react-use` replacements | `useBoolean` 1 file, `useClipboard` 4 files/20 refs (`hasCopied`/`onCopy`), `usePopper` 2 files, `useMediaQuery` 3 files (string arg must become array). `react-use` is already a dependency |
| Color mode (`ColorModeProvider`, `useColorMode`, `ColorModeScript`) removed → `next-themes` | docs | 0 call sites; just drop the misplaced theme keys |
| Global style `bgGradient: "linear(…)"` syntax | **docs** (v3 uses `bgGradient="to-r"` + `gradientFrom/To`) | 1 occurrence in theme |
| `--chakra-` CSS variable prefix and `chakra-button`/`chakra-icon` class names | verified in 3.38.0 sources (`cssVarsPrefix = "chakra"`) | 51 CSS var refs keep resolving; values shift with palette |

**Official codemod.** `npx @chakra-ui/codemod upgrade` (`--dry` to preview) – **docs** + package. The 3.38.0 package ships 65 transform modules in five groups (`removed`, `theme`, `components`, `props`, `types`), built on ts-morph. Covers: component renames and compound restructuring (list above), boolean/colour/spacing/`as`/stack props, removed hooks (deletes import, suggests replacement), `forwardRef`, color mode, theme tokens. Leaves `TODO(chakra-v3)` markers for toast, `ChakraProvider theme=`, `Input/Select/Textarea isInvalid` outside a `Field`, style configs. Not covered: component style configs/variants, `withDefault*`, `usePopper` replacement, `useMediaQuery` signature, visual parity. It targets v2-style code; this codebase uses none of the v1-only props that v2 removed, so running it directly on v1-era source is plausible but **untested**.

Assessment: **L** overall, but concentrated: ≈60 % of the files only need codemod-able renames (Divider, Badge, Alert, boolean props); the manual work sits in 2 theme files, `components/forms` (29), `AdminTable`, `DangerZoneAlertDialog`, `Header`/`Sidebar`, `useSuccessToast`, 2 autocomplete files, 4 clipboard files.

### 2.3 Ordering constraints with other pending majors

Peer ranges of the versions currently pinned (`npm view`, 2026-11-18):

| Package (pinned) | React peer | Blocks React 18? | Note |
|---|---|---|---|
| `@apollo/client` 3.4.16 | `^16.8 \|\| ^17` | **yes** | needs a 3.x minor upgrade with React 18 support first |
| `react-redux` 7.2.6 | `^16.8.3 \|\| ^17` | **yes** | bump |
| `react-hook-form` 7.19.0 | `^16.8 \|\| ^17` | **yes** | minor bump within v7 |
| `react-beautiful-dnd` 13.1.0 | `^16.8.5 \|\| ^17` | **yes** | 13.1.1 allows 18 but the library is deprecated and known to break under React 18 StrictMode (the app renders in `<React.StrictMode>`); `@hello-pangea/dnd` 18 supports React 18/19. 1 file (`SortableList`) |
| `react-spinners` 0.11, `react-use` 17.3.1, `react-highlight-words` 0.17 | max 17 | **yes** | bumps |
| `react-table` 7.8 | up to 18 | blocks 19 | |
| `react-router-dom` 5.3 | `>=15` | no | independent of Chakra except `as={NavLink}` sites (13) and `activeClassName`; doing router 6 and Chakra 3 together doubles churn in `Header`/`Sidebar`/`ModuleSubNav`/auth pages |
| `@tiptap/react` 2.26, `react-select` 5.10, downshift, react-dropzone, react-helmet, react-i18next 11, react-cookie | allow 18 | no | |
| `@datepicker-react/styled` + `styled-components` 5.3 | `>=16.8` | no | unmaintained; independent of Chakra version |
| `framer-motion` 4.1.17 | – | – | stays for Chakra v2; drop with v3 (no other importer) |

`index.tsx` uses `ReactDOM.render` → `createRoot` is part of the React 18 step.

Consequence: **neither Chakra v2 nor v3 can be installed before React 18**, and React 18 needs Apollo, react-redux, RHF, rbd (or replacement) and three small libs bumped first.

---

## 3. Recommendation

Evidence-based sequence (effort: S < 1 day, M a few days, L ≥ a week; file counts from §1):

1. **Prep on React 17 / Chakra 1 (S–M, no behaviour change).**
   - Remove unused `@choc-ui/paginator`; declare or remove `@chakra-ui/theme-tools` (replace `createBreakpoints` with a plain object); delete dead `reactDatepicker` theme keys and misplaced color-mode keys (1 file).
   - Add the safety net from §4 (tests + screenshots) – this is the gate for everything below.
   - Wrap what is still direct, to shrink the v3 blast radius:
     - `AppAlert` for the 13 module files using `Alert`/`AlertIcon` (S).
     - `AppDivider`/`Separator` re-export for the 35 `Divider` files (S, or leave to the codemod).
     - `useCopyToClipboard` app hook replacing `useClipboard` in 4 files (S; `react-use` is already installed).
     - `useIsDesktop()` replacing the 3 `useMediaQuery("(min-width: 55em)")` calls (S).
     - A `DataTable` primitive (or route the 5 hand-written Chakra tables through shared cell components) (M; 5 files, 3 of them in the top-5 heaviest).
     - An app-level `Popover`/positioning hook hiding `usePopper` in the 2 autocomplete fields (S).
   - Declare the v1 gray scale and `wine` explicitly in the theme now, so v3's palette change becomes a no-op (S).
2. **React 18 (M–L, outside Chakra).** Bump Apollo, react-redux, RHF, react-spinners, react-use, react-highlight-words; replace `react-beautiful-dnd` with `@hello-pangea/dnd` (1 file); switch to `createRoot`; keep StrictMode on and fix double-effect issues. Chakra 1.6.9 stays (its peer range `>=16.8.6` accepts 18 – **docs/peer range only, not run here**).
3. **Chakra v2 as a short stop (S).** Same API, so it isolates "React 18 + Chakra internals" regressions from the v3 API rewrite. ≈5 files. Optional if the team prefers one big step, but cheap and it keeps the app shippable between steps. Do not invest in v2-specific theming.
4. **Chakra v3 (L).** In order:
   1. Theme → `createSystem` (manual for `chakra.components.ts`; codemod for tokens): 2 files, **M**.
   2. Run `npx @chakra-ui/codemod upgrade --dry`, review, then apply: renames/compound/boolean props across ≈100 files, **M** (mostly mechanical, review-heavy).
   3. Manual: `components/forms` (29 files, `Field`/`Checkbox`/`Switch`/`RadioGroup`/`NumberInput` slot APIs, `focusBorderColor` removal) **L**; `useSuccessToast` → toaster (1 file + provider) **S**; `DangerZoneAlertDialog` → `Dialog` **S**; `Header` menu/avatar, `Sidebar` **S**; autocompletes without `usePopper` **M** (2 files, or move to v3 `Combobox`); `AdminTable` **M** (1 file, 11 screens).
   4. Drop `framer-motion`, `@emotion/styled`, `@chakra-ui/icons`, `@chakra-ui/popper`.
   5. Optional follow-up: replace `@datepicker-react/styled` with v3 `DatePicker` and remove styled-components (2 files + theme).
5. **react-router 6/7 after Chakra v3**, not in the same branch (13 `as={RouterLink|NavLink}` sites overlap).

Going straight from v1 to v3 skips a cheap step but merges two failure sources (React 18 runtime changes and the v3 API rewrite) into one diff; with zero existing tests that is the main argument for the v2 stop.

Relative effort per group (v3):

| Group | Files | Effort |
|---|---|---|
| Theme / tokens / recipes | 2 (+ visual drift in 33 files using `gray.*`) | M |
| Forms (`components/forms`) | 29 | L |
| Layout primitives (`Box`, `Flex`, `Grid`, `HStack`, `Container`, `chakra.*`) | ~70 | S (mostly unchanged; `spacing`→`gap` 4 files) |
| `Divider` → `Separator` | 35 | S (codemod) + recipe |
| Feedback (`Alert` 14, toast 1) | 15 | S–M |
| Data display (`Table` 6, `List` 4, `Stat` 2, `Badge` 7) | ~17 | M |
| Overlay (`AlertDialog` 1, `Menu` 1, `Portal` 1, `usePopper` 2) | 5 | M |
| Buttons/icons (`IconButton` 16, `Button` 19, `Icon` 6) | ~30 | S–M (codemod for `icon`, `colorScheme`, booleans) |
| Hooks (`useClipboard` 4, `useMediaQuery` 3, `useBoolean` 1) | 8 | S |
| CSS vars / SCSS / datepicker / react-select | 9 | S (prefix unchanged) |

---

## 4. What tests must protect

There are **no** tests in `apps/backend` today. `04-backend-admin.md` §5–6 describes the selector inventory and test harness options (Vitest browser mode, Playwright); this section only ranks by Chakra surface.

**Behaviour tests before the swap (highest Chakra surface first):**

1. **List screens via `AdminTable`** (11 screens; 52 Chakra uses): sorting, page size `Select`, pagination `IconButton`s, keyword filter, status `Badge`, row action buttons (edit/view/delete), sticky actions column.
2. **Event form** (`Events/forms/ModuleForm`, 46) and **Location form** (31): all `Field*` wrappers – required/invalid states, error messages (`FormErrorMessage`), dates table with add/remove `IconButton`s, `Alert` hint, date picker, taxonomy checkboxes/switches, autocompletes, image uploaders, tiptap editor menu.
3. **Import update forms** (Events/Locations, 44 each) and **Export** screens (20 each): `Table`, `List`, copy-to-clipboard buttons (`useClipboard`), `Alert`s.
4. **Tour stop listing** (26; Chakra `Table` + `SortableList`/dnd) and **Tour forms**.
5. **Delete flow** (`useDeleteByIdButton` → `DangerZoneAlertDialog`, 15 consumers): open, typed confirmation token, cancel/confirm, toast afterwards.
6. **Toasts** (27 consumer files, 1 implementation): "saved"/"deleted" appears after mutations.
7. **Layout**: `Header` user `Menu`, `Sidebar` mobile toggle (`useDisclosure`) and active-link styling (`.active .chakra-icon`), breakpoint switch at 55em (`useMediaQuery`), `ModuleSubNav` buttons.
8. **Auth pages** (7): login/signup/password reset forms, links.
9. **Dashboard** (23), **Profile/Settings** (`Stat`).

**Screenshot comparisons** are worth it where v3 changes look rather than behaviour: every page shell (Divider override, `layerStyle` containers, global gradient/link colours), form controls (focus/error borders currently set via `focusBorderColor`/`errorBorderColor` and style configs), buttons/badges in `wine`, `AdminTable`, the date picker and react-select (both styled through `--chakra-` variables). Take baselines on v1 at fixed viewports (≥ 880 px desktop, and < 880 px mobile for the sidebar) with animations disabled.

**Selector strategy (owner's rule).** Pick the first option that works, in this order:

1. **Role + accessible name**: `getByRole("button", { name })`, `dialog`/`alertdialog`, `table`, `row`, `checkbox`, `menuitem`, `link`.
2. **Label**: `getByLabel("Titel (DE)")`. This works as long as the `FormControl id` → input `id` / label `htmlFor` link holds; re-verify it on `Field.Root` in v3.
3. **Visible text**: `getByText(…)`. Stable only with a pinned UI language (the default is German, see 04 §2.7).
4. **An existing stable `id` or `name` attribute** that the app already sets: `#title_de`, `#email`, `#filter`, `#pagination`, hidden RHF inputs such as `input[name="status"]` (for asserting values).
5. **`data-testid`: a rare last resort.** Add one only where none of the above can identify the element, and record the reason in the test. There are 0 today; do not add them wholesale to wrappers.

| Survives the swap | Breaks or is at risk |
|---|---|
| ARIA roles + accessible names | Chakra-generated ids (`chakra-modal-*`, `menu-list-*`, `field-*`, `popover-*`); v3 uses Ark/Zag id schemes |
| Labels – provided the `id` → `htmlFor` link is preserved (re-verify in v3) | Class names `chakra-*` and emotion `css-xxxxx` hashes |
| Visible text – with the language pinned | DOM structure/nesting (compound components add wrappers: `Checkbox.Control`, `Switch.Thumb`, `Dialog.Positioner`, `Menu.Positioner`) |
| App-controlled `id`/`name` attributes (`#title_de`, `#email`, `input[name="ownerId"]`, … – from `FormControl id` and RHF) | `role` details that change with Ark: e.g. Chakra 1 `Switch` renders `role="checkbox"`; v3 `Switch` exposes a hidden `<input type="checkbox">` with `role="switch"` (**docs/Ark behaviour, verify**); toast container roles. Wrap switch lookups in one helper that accepts role `checkbox` or `switch` |
| | Portal placement and animation timing (framer-motion in v1/v2 vs CSS/presence in v3) |

Rule of thumb: never select on Chakra markup, generated ids or class names. Where an element has no accessible name today (for example an icon button without `aria-label`), the preferred fix is to give it one (`aria-label`, a `<label>`), which also improves accessibility; a `data-testid` is the fallback only when that is not possible. Known gaps found so far: the begin/end time inputs share `id="dates<i>end"` and the begin label points at nothing (04 §4.6), so date rows need row-scoped role/label queries or a fixed label.
