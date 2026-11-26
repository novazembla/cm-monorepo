# Product rules

These files hold the current rules that the CultureMap product and its contract obey. Each rule states what holds today, not how it came about; git and the round tags hold the history. Read the file of the area you work on.

- `contract.md` – the contract with consumers, error codes, GraphQL transport, CORS, lists and filters, public output.
- `permissions.md` – roles, the single policy, status, ownership, visibility, links, imports and exports, users.
- `content.md` – languages, deleting, event dates, concurrent saves, slugs, content workflow and status.
- `uploads.md` – REST uploads, who may upload, limits and types, rate limits, export downloads.
- `auth.md` – API side of tokens, sessions, passwords, e-mail addresses, auth rate limits, registration.
- `admin-app.md` – admin session, retries and tabs, dates, UI, forms and required fields.
- `import-export-jobs.md` – berlin.de sync, retries, CSV import, export, taxonomy mapping, trash and job runs.

Changing a rule is an owner decision. Make the change by editing the rule here, in the same commit as the code change.

Rules that are decided but not yet met by the code are not listed here. Each one lives in its open bug entry in `docs/known-bugs/`, under **What it should do**.

A test that holds an owner decision may name the rule file and rule title in its header comment, so a grep for the title finds it.
