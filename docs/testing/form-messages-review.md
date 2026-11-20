# Review: field error messages in the admin forms (2026-11-20)

This is a read-only review of `apps/backend/src`. No tests were run and no code was changed. Its purpose is to find every wrong or inconsistent field error message before the Chakra/React upgrade. Under the bug policy, read-only review agents report instead of writing tests. Each finding below still needs a `[BUG]` test and an entry once the owner confirms it.

Versions read in `apps/backend/package.json` and `node_modules`: yup 0.32.9, react-hook-form 7.19.0, @hookform/resolvers 2.8.3, i18next 21.4.0. The library behaviour cited below was checked in `node_modules`, not taken from memory.

## Known, not repeated here

- **V-L1 to V-L5:** the create-form screenshots of 2026-11-20.
- **Known bug entries:** KB-9601 (null `agency`), UI-5 (no rule for `dates`), KB-602 and UI-21.
- **Audit leads (`docs/testing/coverage-audit-admin-components.md` §D):**
  - D4: CreateTerm does not set `hasIcons`/`hasColor`.
  - D7: the Settings schemas do not match the field names, so the Settings stars are not enforced.
  - D11: there are two sources for the default language.
  - D20: lists "valaue" (but it has no bug entry, see F-6).
- **Owner conflict to settle:** `docs/known-bugs/README.md` › "Decided as intended" still says that the generic "This field is a required field" for a required taxonomy is intended (Q18). V-L1 now records the same message as confirmed wrong. One of the two needs updating.

## How a message reaches the screen

These are the facts the findings rely on.

- **Locale setup.** `apps/backend/src/config/translations.ts` calls `setLocale`. Every built-in yup message becomes `{ key, values }`. `apps/backend/src/components/forms/FieldErrorMessage.tsx › FieldErrorMessage` then calls `t(key, values)`. A custom message given as a plain string is passed to `t(string)` **without values**.
- **First error wins.** The resolver validates with `abortEarly: false` and keeps the **first** error per field. Within a field, yup 0.32 runs `typeError` and `oneOf` first, as "initial tests". If one of them fails, the other tests do not run. After that, the rules run in the order they were written.
- **Empty translations hide the message.** i18next 21 has `returnEmptyString: true` and `skipOnVariables: true`. An empty translation therefore yields `""`, and `FieldErrorMessage` renders nothing for it. A placeholder without a value stays visible as a literal `{{max}}`.
- **The star.** `apps/backend/src/validation/yupIsFieldRequired.ts › yupIsFieldRequired` reads only `fields[key].exclusiveTests.required`. It does not see a required rule inside `mixed().when(...)` or a `oneOf([true])` rule. Many other stars are hard-coded (`isRequired={true}` or `defaultRequired: true`) and are not derived from the schema.

## Cross-form causes (one fix closes …)

- **C1 – custom HTML rules lose their parameters** (`apps/backend/src/config/validation.ts › nonEmptyHtml`, `› html`). The rules call `createError({ message: "validation.string.max", params })` with a bare string, so the params never reach `t()`.
  - One fix closes F-1 for every rich-text field with a max: event description, location description, offers and accessibility, tour and tour-stop teaser, DashBoard mission statement.
  - Fix: pass `message: ({ max }) => ({ key, values: { max } })`, or let `FieldErrorMessage` accept params.
- **C2 – `oneOf` runs before `required`.** This is the same mechanism as V-L1, which is about `typeError`. One fix (check `required` before `oneOf`, or treat `""` as absent) closes F-9 in the four forms with a password confirmation: signup, password reset, profile password and user create.
- **C3 – `.matches(...)` before `.required()`** (the V-L2 pattern). Swapping the order, or using `excludeEmptyString`, closes:
  - F-23: the slug in Pages, Taxonomies and Terms, and in the Location and Tour **update** forms;
  - F-25: the term `color`/`colorDark`.
- **C4 – the star is not derived from the rules.** One shared helper that reads the resolved schema (incl. `when`/`oneOf`) closes:
  - F-10 (terms switch);
  - F-20 (tour-stop images);
  - F-22 (page intro);
  - F-26 (term icon key and colour);
  - F-30 (DashBoard);
  - F-31 (import forms);
  - F-32 (hero image star timing);
  - the Settings part of F-28.
- **C5 – German message texts without the limit.** `de › validation.string.min`/`max` drop `{{min}}`/`{{max}}`. One translation fix closes F-2. A second translation fix (fill the two empty German strings) closes F-3.
- **C6 – server errors mapped by text.** `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError` turns every "Slug is not unique in [..]" into `slug_<lang>` errors. "Email already taken" is mapped nowhere in the admin forms. This covers F-11, F-14 and F-27.
- **C7 – two default-language sources** (V-L5, audit D11). Besides the tour-stop intro, this also gives F-16 (an invisible error that blocks saving an event with a hero image).
- **C8 – raw yup type names.** `validation.mixed.notType` prints `{{type}}` ("number", "string"). This is already known for V-L3 and KB-9601. It also shows up in F-21 (non-numeric order number) and F-28 (Settings map centre).

## Shared pieces and translation files

- **F-1** – every rich-text field with a max.
  - **What the user sees:** after typing more than the limit, the English UI shows "This field must be at most {{max}} characters long", with the braces.
  - **What looks intended:** "… at most 200 characters long".
  - **Where:** `apps/backend/src/config/validation.ts › nonEmptyHtml`, `› html` (`createError` with `message: "validation.string.max"`); `apps/backend/src/components/forms/FieldErrorMessage.tsx › FieldErrorMessage`.
  - **Fields affected:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › description_de`; `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › description_*, offers_*, accessibilityInformation_*`; `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › teaser_*` (tour and tour stop); `apps/backend/src/modules/DashBoard/forms/validationSchema.ts › missionStatement_*`.
  - **Confidence:** sure from code (i18next 21 `skipOnVariables: true` checked in `node_modules`).
- **F-2** – password fields and rich-text max, German UI.
  - **What the user sees:** a password that is too short shows "Der Text in diesem Feld ist zu kurz" without the minimum (10). A text that is too long shows "… zu lang" without the limit. English states both numbers.
  - **What looks intended:** "… mindestens {{min}} Zeichen" and "… höchstens {{max}} Zeichen".
  - **Where:** `apps/backend/src/locales/de/translation.json › validation.string.min`, `› validation.string.max`.
  - **Confidence:** sure from code.
- **F-3** – password confirmation, German UI.
  - **What the user sees:** with two different passwords the field turns red, but **no text** is shown.
  - **What looks intended:** "Die Passwörter stimmen nicht überein".
  - **Where:** `apps/backend/src/locales/de/translation.json › validation.page.passwordreset.passwordDoNotMatch` and `› module.users.forms.create.field.confirmPasswordNoMatch` are both `""`. The rule is used in `apps/backend/src/validation/UserSignupValidationSchema.ts`, `apps/backend/src/validation/PasswordResetValidationSchema.ts` (also the profile password form) and `apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersCreateSchema`.
  - **Confidence:** sure from code (`returnEmptyString: true`, and `FieldErrorMessage` returns null for an empty message).
- **F-4** – location latitude and longitude, and the Settings map centre.
  - **English:** an invalid latitude reads "**Longitudes** are numbers between -90.00 and 90.00".
  - **German:** the latitude message says "**Längengrade** …" and the longitude message says "**Breitengrade** …", so the two are swapped.
  - **What looks intended:** "Latitudes … -90 … 90", "Breitengrade … -90 … 90", "Längengrade … -180 … 180".
  - **Where:** `apps/backend/src/locales/en/translation.json › validation.number.nolatitude`; `apps/backend/src/locales/de/translation.json › validation.number.nolatitude`, `› validation.number.nolongitude`; the extraction comment in `apps/backend/src/config/validation.ts › latitude` repeats the English error.
  - **Confidence:** sure from code.
- **F-5** – latitude or longitude exactly 0.
  - **What the user sees:** the value is rejected with the range message. The check `if (value)` and `!!(value && …)` treats 0 as missing.
  - **What looks intended:** 0 is valid. The practical impact for Berlin is low.
  - **Where:** `apps/backend/src/config/validation.ts › latitude`, `› longitude`; `apps/backend/src/config/settings.ts › settingFields.centerOfGravity` (`is-lat`, `is-lng`).
  - **Confidence:** sure from code.
- **F-6** – a slug that is not unique (every module).
  - **What the user sees:** "This valaue is not unique".
  - **What looks intended:** "This value is not unique".
  - **Where:** `apps/backend/src/locales/en/translation.json › validation.notunique`; the default text in `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`; the comment in `apps/backend/src/config/translations.ts`.
  - **Confidence:** sure from code.
  - **Note:** this is listed only as an audit lead (§D 20) and has no bug entry. `apps/backend/test/browser/events/create.browser.test.tsx` and `apps/backend/test/browser/locations/create.browser.test.tsx` assert the misspelt text and need updating with the fix.
- **F-7** – other English message texts.
  - **Visible:**
    - signup terms: "Please accept **out** terms & conditions" (`validation.page.register.acceptedTermsRequiredError`);
    - Settings map centre: "This seems not to be a **latitiude** value" (`form.error.notCorrectLatitude`).
  - **Not used by any rule today:**
    - `validation.date.max` "must be **at earlier** than";
    - `validation.string.uppercase` "must be **a upper** case string";
    - `validation.array.min` "at least {{min}} items" (no plural handling);
    - `validation.slug.*` is used as the namespace for hex colour, location and ticket-fee messages, which is misleading for maintenance.
  - **Where:** `apps/backend/src/locales/en/translation.json`.
  - **Confidence:** sure from code.
- **F-8** – other German message texts.
  - **Visible:**
    - `validation.array.minOneItem` uses the informal "Bitte **wähle** …", while all other messages use "Sie";
    - `validation.page.login.passwordRequiredError` and `validation.page.register.passwordRequiredError` write "**ihr** Passwort" in lower case, next to "Ihre Emailadresse";
    - "Emailadresse" (`validation.page.*.emailRequiredError`) is spelled differently from "E-Mail-Adresse" (`validation.string.email`);
    - `validation.slug.invalidcharacters` uses "ausschliesslich", and `validation.number.moreThan` uses "grösser", while `validation.number.min` uses "größer".
  - **Not used today, but wrong:**
    - `validation.mixed.notOneOf` says "muss einer der folgenden **Typen sein**", which inverts the meaning;
    - `validation.array.length` "Dieses muss …" is missing "Feld";
    - `validation.string.length` "Der Text in entspricht …" is missing a word;
    - `validation.slug.ticketFee` has the typo "Verantstaltung".
  - **Where:** `apps/backend/src/locales/de/translation.json`.
  - **Confidence:** sure from code.

## Public pages (login, signup, password request and reset) and Profile

- **F-9** – password confirmation left empty after the password was typed (signup, password reset, profile password form, user create).
  - **What the user sees:** "The passwords do not match" (and nothing in German, see F-3). yup 0.32 runs `oneOf` before `required`, and `oneOf` only skips `undefined`, not `""`.
  - **What looks intended:** "Please confirm your password" or "Please confirm your new password". In user create, the generic required message.
  - **Where:** `apps/backend/src/validation/UserSignupValidationSchema.ts › confirmPassword`; `apps/backend/src/validation/PasswordResetValidationSchema.ts › confirmPassword` (used by `apps/backend/src/pages/ChangePassword/PasswordReset.tsx` and `apps/backend/src/modules/Profile/Password.tsx`); `apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersCreateSchema.confirmPassword`.
  - **Confidence:** sure from code (`node_modules/yup/lib/schema.js › _validate`, `initialTests`).
- **F-10** – signup "I do accept the terms and conditions".
  - **What the user sees:** no required star, although the form cannot be sent without the switch on. `bool().oneOf([true])` is not seen by `yupIsFieldRequired`.
  - **What looks intended:** a star on the switch.
  - **Where:** `apps/backend/src/validation/UserSignupValidationSchema.ts › acceptedTerms`; `apps/backend/src/pages/Signup/Signup.tsx › Signup`; `apps/backend/src/validation/yupIsFieldRequired.ts › yupIsFieldRequired`.
  - **Confidence:** sure from code.
- **F-11** – Users create, Users update and Profile update with an email that is already in use.
  - **What the user sees:** only the generic form error "general.writeerror.desc". Nothing appears at the Email field. The API answers "Email already taken" (`packages/api/src/dao/user.ts › daoUserCreate`, `packages/api/src/services/serviceUser.ts`). Signup does recognise this text, but shows it above the form, not at the field.
  - **What looks intended:** "The given email address is already in use" at the Email field. The key `page.register.emailtaken` exists in both languages.
  - **Where:** `apps/backend/src/modules/Users/Create.tsx › Create` (`onSubmit`), `apps/backend/src/modules/Users/Update.tsx › Update` (`onSubmit`), `apps/backend/src/modules/Profile/Update.tsx › Update` (`onSubmit`), `apps/backend/src/pages/Signup/Signup.tsx › Signup`.
  - **Confidence:** likely (server text read; screen not rendered).
- **F-12** – Users form compared with the Profile and Signup forms, same fields.
  - **What the user sees:** first name, last name, email and password left empty in Users create/update show the generic "This field is a required field". Profile and Signup show "Please enter your first name", "… last name" and "… email address"; Signup shows "Please enter your password" and the profile password form "Please enter your new password".
  - **What looks intended:** the same message for the same field in every form.
  - **Where:** `apps/backend/src/modules/Users/forms/ValidationSchemas.ts › ModuleUsersUpdateSchema`, `› ModuleUsersCreateSchema`; compare `apps/backend/src/modules/Profile/forms/ValidationSchema.ts › UserProfileUpdateValidationSchema`.
  - **Confidence:** sure from code (an inconsistency, owner to decide).

## Events

- **F-13** – event slug.
  - **What the user sees:** any text is accepted, including spaces, capitals and umlauts. There is never an "only A–Z, - and numbers" message. Locations, Tours, Pages, Taxonomies and Terms all apply `.lowercase().matches(...)`.
  - **What looks intended:** the same slug rule as the other modules.
  - **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventCreateSchema.slug_de`.
  - **Confidence:** sure from code.
- **F-14** – event create when the generated English slug collides.
  - **What the user sees:** nothing. Create sets `slug.en = slug.de + "-en"`, and on "Slug is not unique in [en]" calls `setError("slug_en")`. The form has no `slug_en` field (`activeLanguages={["de"]}`). Because a slug error was found, `hasFormError` is not set either, so the save fails silently.
  - Event update probably behaves the same way: `slug` is in `apps/backend/src/modules/Events/moduleConfig.ts › multiLangFields`, so `reset` loads the stored `slug_en`, which is sent with the update (not rendered; needs a render).
  - **What looks intended:** a visible message at "Slug (DE)" or above the form.
  - **Where:** `apps/backend/src/modules/Events/Create.tsx › Create` (`onSubmit`); `apps/backend/src/modules/Events/Update.tsx › Update` (`onSubmit`); `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`.
  - **Confidence:** likely for create (code read); needs a render for update.
- **F-15** – event ticket fee and location.
  - **What the user sees:** the messages "Please state further information regarding the admission fee/costs of the event" (`validation.slug.ticketFee`) and "Please choose a location" exist only as `t()` comments in the schema. Their rules are `ticketFee: string()` and `locationId: mixed()`, so the messages can never show.
  - **What looks intended:** probably that the ticket fee is required when "This event is free" is off. Needs an owner decision.
  - **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventCreateSchema` (`ticketFee`, `locationId`).
  - **Confidence:** sure from code that the messages never show; the intended rule is an owner question.
- **F-16** – event update with a hero image when `VITE_DEFAULT_LANGUAGE` is not `de` (as in the test setup).
  - **What the user sees:** saving does nothing, and no field shows an error. The schema requires `heroImage_alt_en`/`heroImage_credits_en`, but the event form renders only the DE inputs.
  - **What looks intended:** the rule and the rendered field use the same language.
  - **Where:** `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleEventUpdateSchema`; `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (`FieldSingleImage … activeLanguages={["de"]}`).
  - **Confidence:** needs a render. Same cause as V-L5; production is probably `de`.

## Locations

- **F-17** – Offers and Accessibility information.
  - **What the user sees:** the character counter under the editor reads "…/750 characters" and stays green up to 750. Above 600 the schema rejects the text, and English shows "at most {{max}} characters" (F-1).
  - **What looks intended:** one limit, either 600 or 750.
  - **Where:** `apps/backend/src/modules/Locations/forms/ModuleForm.tsx › ModuleForm` (`offers`, `accessibilityInformation`, `maxLength: 750`); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › offers_*`, `accessibilityInformation_*` (`html({ max: 600 })`).
  - **Confidence:** sure from code.
- **F-18** – location images, a row added with "Add a new image below" but no image uploaded.
  - **What the user sees:** the row is inserted with `id: undefined`, so the field probably shows the generic "This field is a required field". "Please upload an image" is wired only through `.typeError(...)`, the V-L1 pattern, and shows only when the value is a non-numeric string.
  - **What looks intended:** "Please upload an image".
  - **Where:** `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › images[].id`; `apps/backend/src/components/forms/FieldImages.tsx › FieldImages` (`insert(index + 1, { id: undefined })`).
  - **Confidence:** needs a render (it depends on what the hidden uploader input registers).
- **F-19** – other optional location fields that may hold `null`.
  - **Concern:** `offers_*` and `accessibilityInformation_*` are `String?` in `packages/api/prisma/schema.prisma`, and `address`/`socialMedia` are JSON. If any of them comes back as `null`, the plain `string()` rules would reject it with "This field must be of the type: string", like KB-9601.
  - **What looks intended:** an empty optional field never blocks the save.
  - **Where:** `apps/backend/src/modules/Locations/Update.tsx › Update` (`reset`); `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleLocationCreateSchema`.
  - **Confidence:** needs a render. Not confirmed: the database defaults are `""` and `{}`.

## Tours and tour stops

- **F-20** – tour stop update, Images block.
  - **What the user sees:** "Alternative text" and "Copyright information" carry a star in the default language for every image row (`defaultRequired: … || !!getValues("images")`, which is true for any array). The tour-stop schema has no rule for `images`, so nothing is enforced. Locations, with the same component, does enforce it.
  - **What looks intended:** the star and the rule agree, either both or neither.
  - **Where:** `apps/backend/src/modules/Tours/forms/TourStopForm.tsx › TourStopForm` (`FieldImages`); `apps/backend/src/components/forms/FieldImages.tsx › FieldImages`; `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourStopUpdateSchema`.
  - **Confidence:** likely.
- **F-21** – tour order number with a non-empty value. This extends V-L3, which covers the empty field.
  - **What the user sees:** "abc" gives the raw "This field must be of the type: number". "1.5" and "-3" are accepted without a message.
  - **What looks intended:** "Please enter a whole number", and probably `integer()`/`min(1)`.
  - **Where:** `apps/backend/src/modules/Tours/forms/ValidationSchemas.ts › ModuleTourSchemaCreate.orderNumber`; `apps/backend/src/modules/Tours/forms/TourForm.tsx › TourForm` (`type="text"`).
  - **Confidence:** sure from code (the allowed range is an owner question).

## Pages

- **F-22** – page Intro.
  - **What the user sees:** a required star on Intro (default language), but an empty Intro is saved without any message.
  - **What looks intended:** either a `nonEmptyHtml().required()` rule like Content has, or no star.
  - **Where:** `apps/backend/src/modules/Pages/forms/PageForm.tsx › PageForm` (`intro`, `defaultRequired: true`); `apps/backend/src/modules/Pages/forms/ValidationSchemas.ts › ModulePageCreateSchema.intro_*` (`string()`).
  - **Confidence:** sure from code. This is a different cause from V-L5.

## Slugs in the other forms (V-L2 pattern beyond location and tour create)

- **F-23** – empty slug.
  - **What the user sees:** "You can only use A-Z, -, and numbers" instead of the required message.
  - **Forms affected:** page create and update, taxonomy create and update, term create and update, location **update**, tour **update**.
  - **What looks intended:** the required message.
  - **Where:** `apps/backend/src/modules/Pages/forms/ValidationSchemas.ts › ModulePageCreateSchema.slug_*`; `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTaxonomySchema.slug_*`, `› ModuleTermSchema.slug_*`. The update schemas inherit these through `concat` (`ModulePageUpdateSchema`, `ModuleLocationUpdateSchema`, `ModuleTourSchemaUpdate`).
  - **Confidence:** sure from code.

## Taxonomies and terms

- **F-24** – taxonomy "Modules" checkbox group with nothing selected.
  - **What the user sees:** Create shows "Please select at least one item". Update shows the generic "This field is a required field", because Update uses `.typeError(...).required()` without the key.
  - **What looks intended:** the same specific message in both.
  - **Where:** `apps/backend/src/modules/Taxonomies/Create.tsx › Create` (`modules`, `.required("validation.array.minOneItem")`); `apps/backend/src/modules/Taxonomies/Update.tsx › Update` (`useEffect`, `modules`, `.required()`).
  - **Confidence:** sure from code.
- **F-25** – term colour fields when the taxonomy has colours.
  - **Colour (required):** left empty, it shows "Please provide a valid HEX color …" instead of the required message (`.matches` before `.required`).
  - **Colour (dark mode) (optional, no star):** left empty, it is rejected with the same HEX message, because `matches` has no `excludeEmptyString`. This blocks UpdateTerm, which sets `hasColor`, whenever the dark colour is empty.
  - **What looks intended:** the required message for the colour, and an empty dark colour accepted.
  - **Where:** `apps/backend/src/modules/Taxonomies/forms/ValidationSchemas.ts › ModuleTermSchema.color`, `› colorDark`.
  - **Confidence:** sure from code.
- **F-26** – term "Icon key" and "Colour".
  - **What the user sees:** no required star, but both are required when the taxonomy has icons or colours (`mixed().when(...)` is invisible to `yupIsFieldRequired`).
  - **What looks intended:** a star when the rule applies.
  - **Where:** `apps/backend/src/modules/Taxonomies/forms/TaxonomyForm.tsx › TaxonomyForm` (`iconKey`, `color`); `apps/backend/src/validation/yupIsFieldRequired.ts › yupIsFieldRequired`.
  - **Confidence:** sure from code.

## Server errors mapped into slug fields

- **F-27** – the same slug entered in DE and EN, in every module with two slug fields.
  - **What the user sees:** "This valaue is not unique" under both slugs, although no other record uses the slug. The API rejects the save because both languages are equal: `uniqueInObject`, with its own text "You can't use the same slug in the same object". The admin form maps every rejection to "not unique".
  - **What looks intended:** "The slug must differ between languages" (or the API should allow it).
  - **Where:** `packages/api/src/dao/shared.ts › daoSharedCheckSlugUnique`; `apps/backend/src/utils/formDataHelper.ts › multiLangSlugUniqueError`.
  - **Confidence:** likely.

## Settings

- **F-28** – Settings "Center of map" latitude and longitude.
  - **Field left empty:** the user probably sees the raw "This field must be of the type: number", because the rule has no `typeError` (C8).
  - **Required star:** none, because `LocationPicker` receives no `required` prop from the Settings form.
  - **Invalid value:** the message comes from different keys than the same check in Locations (`form.error.notCorrectLatitude` "This seems not to be a latitiude value" vs `validation.number.nolatitude`).
  - **What looks intended:** one latitude/longitude message set, a required message, and a star.
  - **Where:** `apps/backend/src/config/settings.ts › settingFields.centerOfGravity`; `apps/backend/src/modules/Settings/forms/UpdateForm.tsx › UpdateForm` (`getFormComponentProps`, no `required`); `apps/backend/src/components/forms/LocationPicker.tsx › LocationPicker`.
  - **Confidence:** needs a render (for the empty value; the key mismatch is sure from code).
- **F-29** – Settings "Contact email address".
  - **What the user sees:** any text is accepted. There is never an "invalid email" message (`string()`, `type: "text"`). The star is not enforced, which is already audit lead D7.
  - **What looks intended:** `.email()` with "This field must be a valid email address".
  - **Where:** `apps/backend/src/config/settings.ts › settingFields.contactEmail`.
  - **Confidence:** sure from code.

## DashBoard (homepage)

- **F-30** – DashBoard "Mission Statement Page" and the highlight "type" selects.
  - **What the user sees:** both carry a required star, but `ModuleDashboardSchema` has no rule for `missionStatementPage` or `highlights[].type`. Only `highlights` has `array().min(1)`, which is shown through its own `TextErrorMessage`. The page can be saved without a mission statement page.
  - **What looks intended:** either a rule with a message, or no star.
  - **Where:** `apps/backend/src/modules/DashBoard/DashBoard.tsx › Update` (`missionStatementPage`, `highlights[i].type`); `apps/backend/src/modules/DashBoard/forms/validationSchema.ts › ModuleDashboardSchema`.
  - **Confidence:** sure from code.

## Import forms (Events and Locations)

- **F-31** – import update, "CSV File" and the column mapping selects.
  - **What the user sees:** the file field and every mapping select carry a required star, but `ModuleImportUpdateSchema` has rules only for `title` and `status`. No field message ever appears for them; the only guard is the disabled "Schedule import" button and the alerts.
  - **What looks intended:** either rules with messages, or no stars.
  - **Where:** `apps/backend/src/modules/Events/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm`, `apps/backend/src/modules/Locations/forms/ModuleImportUpdateForm.tsx › ModuleImportUpdateForm`; `apps/backend/src/modules/Events/forms/ModuleEventValidationSchema.ts › ModuleImportUpdateSchema`, `apps/backend/src/modules/Locations/forms/ModuleLocationValidationSchema.ts › ModuleImportUpdateSchema`.
  - **Confidence:** sure from code (low impact).

## Image fields (all modules with a hero image)

- **F-32** – hero image "Alternative text" and "Copyright information" right after an upload.
  - **What the user sees:** the star is computed once at render from `!!getValues("heroImage")`, which is not reactive. After the first upload on a record without an image, the alt/credit fields may show no star, while the update schemas already require them (`mixed().when("heroImage", …)`). The star appears after a re-render.
  - **What looks intended:** the star appears as soon as an image is set.
  - **Where:** `apps/backend/src/components/forms/FieldSingleImage.tsx › FieldSingleImage` (`defaultRequired`); `heroImage_alt_*`/`heroImage_credits_*` in the Events, Locations, Pages and Tours update schemas.
  - **Confidence:** needs a render.

## Rich-text required check

- **F-33** – required rich-text fields (event description, page content, tour and tour-stop teaser and description, DashBoard mission statement).
  - **What the user sees:** a description that contains only a space (`<p> </p>`) passes as filled in. The `min` branch of `nonEmptyHtml`/`html` can never trigger (`min > 0 && length < 0`). No caller passes `min` today.
  - **What looks intended:** whitespace-only content counts as empty and gives the required message.
  - **Where:** `apps/backend/src/config/validation.ts › nonEmptyHtml`, `› html`.
  - **Confidence:** likely.

## Checked and fine

- **Login and password request email:** the order of `.email()` and `.required()` does not matter, because yup's `email()` skips empty strings. The required texts are specific and translated in both languages.
- **Password minimum length:** 10 everywhere (signup, reset, profile password, user create), all from `apps/backend/src/config/validation.ts › passwordMinimumLength`. The API enforces no minimum, which is outside this review.
- **Translation keys:** every key used by a schema exists in both files. No key is present in EN only or DE only. The only empty values are the two in F-3.
- **No native browser messages:** every admin and public form has `noValidate`, so no untranslated browser bubbles appear.
- **Field names match the schema keys and the error lookup:** `title_<lang>`, `images[i].alt_<lang>` through `flattenErrors`, `tax_<id>`, `modules`, `highlights`. The `id` and `name` are the same at every call site, so `register(id)` and the lookup `errors[name]` agree.
- **The slug "not unique" error is placed on the right field** for all modules with visible slug fields (only Events is affected by F-14).
- **Description limits:** the counter and the schema agree for the event description (2000), location description (2000), tour and tour-stop teaser (200) and DashBoard mission statement (250). The meta description textareas use a hard `maxLength` 350 and have no rule, which is consistent.
- **`FieldErrorMessage` and `TextErrorMessage`** handle both string and `{ key, values }` messages and capitalise the first letter. The custom `TextErrorMessage` for DashBoard highlights uses an existing key in both languages.
- **The users `role` select, the export title (Events and Locations index) and the import title** use the generic required message, consistent with the other forms.
