# CultureMap admin app (backend)

The admin app is a React single page app built with Vite. It is static: the build writes plain files to `apps/backend/build/`, and the app talks to the API in the browser. There is no server side part. The generic deploy order is also in the root [README.md](../../README.md#deploying-and-configuring).

All configuration is fixed at build time. Changing a value means building again.

## Build-time variables

Vite puts `VITE_*` variables into the built files, so they are public. Do not put anything secret in them (see the note on the preview secret).

| Variable                | Used for                                                            | Notes                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_API_URL`          | URL of the API. The GraphQL endpoint is `VITE_API_URL` + `/graphql` | Must be the public `BASE_URL_API` of the API, no trailing slash                                                                                                 |
| `VITE_FRONTEND_URL`     | URL of the public website. Used for the preview links               | Same value as `BASE_URL_FRONTEND` of the API                                                                                                                    |
| `VITE_PREVIEW_SECRET`   | Put in the preview link `<frontend>/api/preview?secret=...`         | Must be the same secret the frontend checks. The API does not read it. It ends up in the built files, so everyone who can load the app can read it              |
| `VITE_MAP_JSON`         | URL of the map style JSON (`mapStyleUrl`)                           | If unset the app uses the text `undefined` as the URL, so set it. For development against the local `cm-map` container: `http://127.0.0.1:4590/culturemap.json` |
| `VITE_DEFAULT_LANGUAGE` | Default language                                                    | Optional, default `de`                                                                                                                                          |

### The two build commands

Both build `packages/core` first and then run `npm run build -w backend` (`tsc && vite build`, so a type error stops the build) with `NODE_ENV=production`.

| Command                          | Where the values come from                                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run build:backend`          | `VITE_*` variables already in the shell environment                                          |
| `npm run build:backend-read-env` | Reads the `.env` file in the repo root and sets the `VITE_*` variables from it (table below) |

The deploy script uses `build:backend-read-env`. (`app:backend:build` and `app:backend:build-read-env` are the same without the core build.)

Mapping of `build:backend-read-env`:

| `.env` entry         | becomes               |
| -------------------- | --------------------- |
| `BASE_URL_API`       | `VITE_API_URL`        |
| `BASE_URL_FRONTEND`  | `VITE_FRONTEND_URL`   |
| `APP_PREVIEW_SECRET` | `VITE_PREVIEW_SECRET` |
| `APP_MAP_JSON`       | `VITE_MAP_JSON`       |

The script reads each line with `grep '^NAME' .env | cut -d '=' -f2`. This means:

- write the entries as `NAME=value` on one line, without quotes (quotes would become part of the value);
- a value that contains `=` is cut at the second `=` (a URL with a query string is damaged);
- an entry that is missing gives an empty value, without an error.

The `.env` file of the admin build can be the same file as the API's, so the API and the admin app share `BASE_URL_*` values.

## App settings

`apps/backend/src/config/config.ts` holds the defaults and merges `apps/backend/src/config/tmpappconfig.ts` over them. `tmpappconfig.ts` is the file that is really used. Edit it to change the app settings, then build again. `appconfig.example.ts` is not imported by any code (an older plan for a git-ignored `appconfig.ts`); use it only as a list of keys.

| Key                      | Default in `tmpappconfig.ts` | Meaning                                                                                          |
| ------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `appName`                | `CultureMap`                 | Name shown in the app                                                                            |
| `scope`                  | `backend`                    | Sent to the API with the login and session refresh. Keep `backend` unless the API is changed too |
| `enableOpenRegistration` | `false`                      | Open registration in the app                                                                     |
| `enableProfilePicture`   | `false`                      | Profile picture upload                                                                           |
| `defaultPageSize`        | `30`                         | Page size of the lists                                                                           |
| `defaultLanguage`        | `de`                         | Default language                                                                                 |
| `activeLanguages`        | `["de", "en"]`               | Content languages. Keep them the same as `activeLanguages` of the API site config                |
| `defaultCity`            | `Berlin`                     | Default city                                                                                     |
| `settings`               | `{}`                         | Custom settings fields                                                                           |
| `mapOuterBounds`         | Berlin box (in `config.ts`)  | Bounds of the map                                                                                |

## What must match the API

| Admin app                         | API                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------- |
| `VITE_API_URL`                    | `BASE_URL_API` (the API must be reachable there from the browser)                            |
| the origin the app is served from | listed in `CORS_ALLOWED_ORIGINS`, or equal to `BASE_URL_BACKEND` when that variable is empty |
| `VITE_FRONTEND_URL`               | `BASE_URL_FRONTEND`                                                                          |
| `VITE_PREVIEW_SECRET`             | the preview secret of the public frontend (not an API setting)                               |
| `scope` `backend`                 | sent as the `scope` variable of the session refresh (`authRefresh`)                          |
| `activeLanguages`                 | `activeLanguages` in `apps/api/culturemap.js`                                                |

The login uses cookies. In production builds the cookies are set `secure`, so the admin app and the API must be served over HTTPS.

## Serving

The build is the folder `apps/backend/build/`. Any static web server can serve it, with two conditions:

- The app uses `BrowserRouter` (history API URLs such as `/events/12`) and Vite `base: "/"`. The server must answer every path that is not a file with `index.html`, or a reload on a deep link gives a 404. The app has to be served from the root of its domain.
- Serve over HTTPS (see above).

Nothing in this repository configures the web server.

## Deploy

`scripts/cm_backend_deploy.sh` is the deploy script of the production server (paths are specific to that server). In order:

1. Loads `nvm`, goes to the build checkout `cm-backend-build`, discards local changes (`git stash`, `git stash drop`) and runs `git pull`. Stops on failure.
2. Switches to Node 24 and runs `npm ci` at the repo root. Stops on failure.
3. `npm run build:backend-read-env`, with the `.env` of that checkout. Stops on failure.
4. Swaps the folders `cm-backend-live` and `cm-backend-build`, so the new build is live. No restart is needed because the app is static.

Checklist for every admin app deploy:

1. The `.env` in the checkout has `BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_PREVIEW_SECRET` and `APP_MAP_JSON`.
2. The values match the API (table above). If the API URL changed, also update `CORS_ALLOWED_ORIGINS` of the API.
3. The web server falls back to `index.html`.
4. After the swap, open the app, log in and check that a preview link opens the frontend.

## Development

```bash
npm run dev:backend   # API and admin app, in watch mode
npm run dev           # API and admin app together
```

`npm run app:backend:dev` starts only the Vite dev server. It reads `DEV_BACKEND_PORT`, `BASE_URL_API`, `BASE_URL_FRONTEND`, `APP_PREVIEW_SECRET` and `APP_MAP_JSON` from `.env` (same mapping as above). In the repo `.env.example` the dev ports are `DEV_BACKEND_PORT=4001` and `DEV_API_PORT=4002`; the Vite config itself defaults to port 4001.

Other commands:

```bash
npm run verify:types:admin      # type check
npm run app:backend:lint        # lint
npm run i18n:extract -w backend # extract translation keys
npm run i18n:status -w backend  # translation status
npm run test:browser            # browser tests
```

## Not verified

- The web server settings of the production host.
- Whether the frontend reads the preview secret from an environment variable of its own; it is in the frontend repository, which was not looked at.
