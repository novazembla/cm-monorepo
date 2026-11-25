# Backlog: Node 26

Status: open; agreed by the owner on 2026-11-25 for a round after `api-deps`.

- **Goal:** run the repo and production on Node 26 (active LTS since October 2026).
- **Touches:** root `engines` (today `>=24.15.0`), the Node floor in `README.md` and `apps/api/README.md`, the deploy scripts (`nvm use 24`), the admin build, Vitest browser and Playwright, Testcontainers, the native prebuilds of `bcrypt` and `sharp`, the git hooks, the production server.
- **Check:** `npm ci` from scratch on Node 26, then the full verification (`verify:step`, `verify:build`, the visual run); deploy notes for the server.
