# Known bugs – module `admin-app` (entries whose **Module:** bullet names only `admin-app`)

Rules, entry format and IDs: `docs/known-bugs/README.md`. Policy: `docs/testing/bug-policy.md`.

## Admin SPA

### KB-20601 Editing only the End time of an overnight date row puts the end on the row's day
- **Severity:** low
- **Class:** FORM-UI, DATETIME
- **Module:** admin-app
- **What the code does:** a date row whose end lies on the day after its begin (22:00 to 02:00, an overnight event) is loaded correctly. When the user changes only the End time, the new end is built on the row's `date` day, so it lands before the begin. The row is then refused by the end-before-begin rule, so an overnight row cannot be saved once its End time is edited.
- **What it should do:** a changed End time keeps the end on the day the end had (the following day for an overnight row); 02:00 changed to 03:00 stays on the following day.
- **Where:** `apps/backend/src/modules/Events/forms/ModuleForm.tsx › ModuleForm` (the `onChange` of the End `TimeField`); `apps/backend/src/modules/Events/forms/eventDateRows.ts › atTime`
- **Proven by:** `apps/backend/test/browser/admin/event-dates.browser.test.tsx › Event date rows [BUG] KB-20601 editing only the End time of an overnight row keeps the end on the following day`

## Form error messages – WP5 follow-ups (fast-track)

### KB-20501 Settings screen shows required stars on fields with no required rule
- **Severity:** low
- **Class:** FORM-UI
- **Module:** admin-app
- **Pattern:** `star-hardcoded-not-schema`
- **What the code does:** every setting is defined with `required: true` and `UpdateForm` stars it (`isRequired={fieldDefinition.required}`), but only the map centre and the mapped taxonomies have a required rule. An admin who clears the starred "Contact email address" (or the contact information, the suggestion texts, the quick search text or the meta description) and saves gets no message and the empty value is saved.
- **What it should do:** star and rule agree: a starred setting that is empty gets a required message and is not saved, or it carries no star (the owner chooses; D21 OPEN-5 kept the stars for now).
- **Where:** `apps/backend/src/modules/Settings/forms/UpdateForm.tsx › UpdateForm` (`isRequired={fieldDefinition.required}`); `apps/backend/src/config/settings.ts › settingFields` (`required: true`, `validationSchema` without `required()`)
- **Proven by:** `apps/backend/test/browser/form-messages-other/settings-dashboard.browser.test.tsx › Settings [BUG] KB-20501 a Settings field with the required star is refused with a message when it is empty`

### KB-20502 German texts on the account screens mix informal du with formal Sie and spell Email-Adresse inconsistently
- **Severity:** low
- **Class:** I18N
- **Module:** admin-app
- **What the code does:** next to the formal messages, these German texts still use "du" forms, a lower-case "ihr" for "Ihr", or "Email-Adresse"/"Emailadresse" where the validation messages say "E-Mail-Adresse": `page.passwordreset.title` ("Setze dein Passwort zurück"), `page.passwordreset.youCanNowLogin`, `page.passwordreset.form_field_password_placeholder`, `…form_field_password_confirm_placeholder`, `…form_field_password_confirmation_label`, `module.profile.data.title.emailverificationstatus.notverified` ("Überprüfe deinen Posteingang!"), `page.login.form_field_login_label` and `_placeholder`, `page.passwordrequest.form_field_email_label` and `_placeholder`, `page.register.form_field_registration_placeholder`, `users.fields.label.email`, `users.fields.label.email verified`, `location.suggestion.fieldName.email`.
- **What it should do:** formal address throughout ("Ihr Passwort", "Setzen Sie Ihr Passwort zurück") and one spelling, "E-Mail-Adresse".
- **Where:** `apps/backend/src/locales/de/translation.json` (the keys above)
- **Proven by:** `apps/backend/test/browser/form-messages-content/messages.browser.test.tsx › German account texts [BUG] KB-20502 the German account texts use the formal Sie and spell 'E-Mail-Adresse' one way`

## Round admin-deps

## Round build-tools

### KB-18701 A tab that got tokens from another tab still refreshes on page load
- **Severity:** low
- **Class:** ASYNC
- **Module:** admin-app
- **What the code does:** a tab that receives tokens over the session-sharing BroadcastChannel before the session gate checks the page load already holds a valid access token. The gate still calls `user.refreshToken()`. `refresh()` records the count of handovers when it starts, so the handover that just arrived does not count, and the cookie looks unchanged; the tab sends its own `authRefresh`. It is harmless: one extra request, no logout.
- **What it should do:** a tab that already holds a valid access token received from another tab sends no `authRefresh` on page load.
- **Where:** `apps/backend/src/components/app/AuthenticationSessionActiveGate.tsx › AuthenticationSessionActiveGate` (the page-load refresh); `apps/backend/src/services/apollo.ts › refreshSession` (handover count read at the start)
- **Proven by:** `apps/backend/test/browser/shell/session-gate-handover.browser.test.tsx › AuthenticationSessionActiveGate after a handover from another tab [BUG] KB-18701 a tab that already holds a valid access token received from another tab sends no authRefresh on page load`
- **Note:** fix idea (owner: later): in the gate's page-load branch, skip `user.refreshToken()` when `authentication.getAuthToken()` already holds a valid token adopted from a handover. The test file's control test (no handover: exactly one `authRefresh`) must stay green, and so must the e2e test `e2e/tests/users/session.spec.ts › two logged-in tabs reloaded together send exactly one authRefresh and both stay logged in`. The window is short: between loading `apps/backend/src/services/sessionShare.ts` and the gate's mount check.
