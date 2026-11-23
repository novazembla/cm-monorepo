# Decisions log – Chakra UI 3 round (CK-D…)

Part of the decisions log (index: `docs/testing/decisions-log.md`). These decisions answer the owner questions of `docs/upgrade/plan-chakra.md` §5. They hold for the Chakra round.

The owner answered on 2026-11-22.

### CK-D1 The plan lives in `docs/upgrade/plan-chakra.md` (owner, 2026-11-22)
- **What:** the draft written in `docs/plans/` moves to `docs/upgrade/plan-chakra.md` (runbook §12).
- **Alternative:** keep it in `docs/plans/`.
- **Undo:** move the file back.

### CK-D2 The Chakra 2 look is kept (owner, 2026-11-22)
- **What:**
  - WP3 re-declares the Chakra 2 design in the Chakra 3 theme:
    - the gray scale and `wine` with semantic tokens;
    - radii, shadows, fonts;
    - breakpoints with `base: "0em"`;
    - global styles, layer styles;
    - recipes for the components `theme/chakra.components.ts` overrides;
    - the WP31 line-height fixes.
  - Only the replaced widgets may look different, and the owner approves each differing shot in WP-V.
- **Alternative:** adopt the Chakra 3 default look (every page changes).
- **Undo:** drop the re-declared tokens and recipes from the theme.

### CK-D3 "Homepage / Startseite" is the admin route `/homepage` (owner, 2026-11-22)
- **What:** the requested homepage shots show the module `DashBoard` at `/homepage` (navigation "Startseite"). The seed includes the mission-statement page, so F8 (404 without it) does not turn the shot into an error screen.
- **Alternative:** –
- **Undo:** –

### CK-D4 A mobile screenshot set at 390×844 (owner, 2026-11-22)
- **What:** WP0b adds `mobile.visual.spec.ts`: login, and homepage with the sidebar closed and open, at 390×844.
- **Alternative:** desktop shots only (1280×900).
- **Undo:** delete the spec and its baselines.

### CK-D5 The new Chakra 2 baselines are taken at the start of the Chakra round (owner, 2026-11-22)
- **What:**
  - WP0a checks the 48 existing baselines, and WP0b adds the new shots. Both run on the Chakra 2 tree after the API round's handover, not inside the API round.
  - The commit with the complete Chakra 2 baselines gets the tag `chakra2-visual-reference`, and a copy of the PNGs goes to `work/chakra/chakra2-reference/`.
- **Alternative:** take them now, inside the API round (outside its plan).
- **Undo:** –

### CK-D6 Select boxes keep filtering by typing: react-select → fixed-option `Combobox` (owner, 2026-11-22)
- **What:**
  - `FieldSelect`, `FieldPublishStatusSelect` and `FieldImageCropPositionSelect` become a Chakra `Combobox` with a fixed collection: filter by typing, no free text. This is today's react-select behaviour.
  - The `downshift` autocompletes become an async `Combobox`.
  - The `combobox` role and `chooseInSelect` stay as they are.
- **Alternative:** Chakra `Select` (first-letter jump only, no filtering).
- **Undo:** swap the three wrappers to `Select`.

### CK-D7 Bugs closed in this round (owner, 2026-11-22)
- **What:**
  - WP3 closes A11, A9, KB-9505 and KB-10403 (pattern `autocomplete-debounce-per-render`).
  - WP5 closes UI-11 and UI-4. The `FieldTextEditor` `shouldDirty` fix joins WP5.
  - All other admin-app entries stay open and pinned, including KB-5 and UI-20 in `AdminTable`.
- **Alternative:** close none and only port the code.
- **Undo:** per bug, revert the fix; the `[BUG]` test and the entry come back.

### CK-D8 Chakra AI skills installed and committed; no MCP server (owner, 2026-11-22)
- **What:**
  - WP0c installs `chakra-ui-builder`, `chakra-ui-migrate` and `chakra-ui-refactor` from `https://github.com/chakra-ui/chakra-ui/tree/main/skills`, first into a scratch directory.
  - Every file is read before they move under `.claude/skills/`. The source commit is pinned and recorded, and the skills are committed with WP0c.
  - Briefs state that `CLAUDE.md`, the bug policy, the runbook and the plan take precedence over the skills.
  - The Chakra MCP server is not added.
- **Alternative:** a local install only; also add the MCP server.
- **Undo:** delete `.claude/skills/chakra-ui-*`.

### CK-D9 `sass` is removed (owner, 2026-11-22)
- **What:** WP8 moves `apps/backend/src/index.scss` into the theme (`globalCss` and recipes), then deletes the file and the `sass` dependency.
- **Alternative:** keep `index.scss` and `sass`.
- **Undo:** revert WP8.

### CK-D10 The Chakra 3 version is the `latest` release at WP0a (owner, 2026-11-22)
- **What:** WP0a records the `latest` `@chakra-ui/react` 3.x release (3.38.0 on 2026-11-22) and its `@ark-ui/react` version, and WP3 pins both exactly.
- **Alternative:** pin 3.38.0 now.
- **Undo:** –

### CK-D11 The round runs in one go without per-step owner sign-off (owner, 2026-11-22)
- **What:**
  - The orchestrator runs WP0a…WP10 without stopping for the owner. Where the plan asks for an owner look (the WP0b pictures, the tag `chakra2-visual-reference`), the orchestrator inspects and decides, records it in `work/chakra-open-points.md`, and the owner reviews it at the end.
  - The Chakra skills are installed and committed before WP0b rather than in WP0c, so they are available to the round from the start.
  - WP-V becomes the owner's single review at the end: every shot side by side, Chakra 2 reference against Chakra 3. The orchestrator tries to close every pixel difference first; small anti-aliasing drift may remain and is listed.
  - Questions that still need the owner (contract changes, changed assertions, bugs outside the plan) go to `work/chakra-open-points.md`; the step takes the conservative option (no contract change, no assertion change) and the round goes on.
- **Alternative:** owner sign-off at WP0b and WP-V as planned.
- **Undo:** –

### CK-D12 Test changes that keep the behaviour are allowed (owner, 2026-11-22)
- **What:**
  - In this round a test may change without a further owner decision as long as the behaviour it pins stays the same: selectors, added assertions, and setup or calls adapted to a changed library or component API (e.g. Chakra 3 props, Ark events, the toaster).
  - What a user sees and does must not change through a test edit: roles (a combobox stays a `combobox`; `alertdialog`, `table`, `row` stay), accessible names, texts, field ids, values sent to the API.
  - "API" here means the library and component APIs the tests use; the GraphQL contract (plan §1) stays unchanged.
  - Each changed test is listed in the step report and the handover review list (runbook §8); the reviewer checks that the pinned behaviour is the same.
- **Alternative:** runbook §8 as written (an assertion change needs an owner decision).
- **Undo:** –

### CK-D13 Short fixed lists are real selects, decided per field (owner, 2026-11-23)
- **What:**
  - A field with a short fixed list is a select: no text input, the field shows the chosen label, and typing a letter jumps to the option that starts with it, with the list open or closed. It keeps the `combobox` role and its accessible name.
  - Select: Publish status, User role, Homepage highlight Type, the Settings taxonomy mapping, and image crop position.
  - Combobox with type-to-filter (unchanged): Author, Homepage highlight Item and Mission Statement Page, primary term, and the CSV import column mapping.
  - The rule is set per field, not by option count: Author is short on test data but stays a combobox, and the taxonomy mapping depends on data but is a select.
  - Disabled options stay unreachable by typeahead too (SEC-5 / UI-11).
  - Tests that read the value of these fields or typed into them to filter change with the behaviour. They are listed in the step report.
- **Alternative:** every fixed list stays a combobox (WP5), or the choice is made by option count (fewer than 12 → select).
- **Undo:** set the field back to `SelectCombobox`.

### CK-D14 A homepage highlight's type is locked while the row links to an item (owner, 2026-11-23)
- **What:** the Type select of a highlight row is disabled as long as the row has an item; clearing the item unlocks it. This replaces the admin-round decision Q11 ("changing the type clears the item"): the type can no longer change under a linked item. On a row without an item the item search follows the chosen type. KB-11601 is closed by it.
- **Alternative:** Q11 as decided (the type stays free and a change clears the item).
- **Undo:** drop `isDisabled` on the highlight Type in `DashBoard.tsx`.
