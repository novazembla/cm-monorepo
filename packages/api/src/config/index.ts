import dotenv from "dotenv";
import merge from "deepmerge";
import { isPlainObject } from "is-plain-object";
import type { CorsOptions } from "cors";
import {
  type PartialRecord,
  type AppScopes,
  safeGuardVariable,
} from "@culturemap/core";
import type {
  ApiImageFormatInfo,
  ApiImageSizeInfoType,
} from "@culturemap/core";
import { join, resolve, dirname } from "node:path";
import type { GeoLocation } from "../types/index.js";

import { logger } from "../services/serviceLogging.js";

dotenv.config({ quiet: true });

// The allowed origin is not part of these defaults: it always comes from the
// CORS_ALLOWED_ORIGINS allowlist, parsed once below and applied by the app.
const corsOptions: CorsOptions = {
  credentials: true,
  methods: "GET,PUT,POST,OPTIONS",
  allowedHeaders: "Content-Type,Authorization",
  // the browser may read how long to wait after a rate-limited request (a cross-origin answer hides other headers)
  exposedHeaders: "Retry-After",
};

export type CulturemapGeoCodingScopes = "autocomplete" | "import";

export type CulturemapGeoCodingProviders = "here" | "nominatim" | "komoot";

export type CulturemapScopes =
  | "all"
  | "location"
  | "event"
  | "tour"
  | "user"
  | "taxonomy"
  | "term"
  | "image"
  | "page";

export const DEFAULT_PAGE_SIZE = 50;

export type ApiUploadKind = "images" | "documents" | "import";

export type ApiUploadType =
  | "jpeg"
  | "png"
  | "webp"
  | "pdf"
  | "doc"
  | "docx"
  | "csv";

export interface ApiUploadRule {
  /** in bytes */
  maxFileSize: number;
  types: ApiUploadType[];
}

export const apiUploadTypesByKind: Record<ApiUploadKind, ApiUploadType[]> = {
  images: ["jpeg", "png", "webp"],
  documents: ["pdf", "doc", "docx"],
  import: ["csv"],
};

const MEBIBYTE = 1024 * 1024;

/** requests per window and client address on the upload routes: `public` for the anonymous route, `session` for each logged-in route */
export interface ApiUploadRateLimit {
  windowSeconds: number;
  public: number;
  session: number;
}

/**
 * Limits of the GraphQL operations that anonymous callers use to attack an
 * account or to send mail: calls per window (counted per e-mail address for the
 * login and the password request, per user for the verification mail, per client
 * address for the signup and the exchange of an edit link). Read when the GraphQL server is created, so a change
 * needs a restart.
 */
export interface ApiGraphqlRateLimit {
  windowSeconds: number;
  authLogin: number;
  authPasswordRequest: number;
  authRequestEmailVerificationEmail: number;
  userSignup: number;
  authShareLogin: number;
}

export interface ApiConfigDB {
  url: string;
  defaultPageSize: number;
  maxPageSize: number;
  privateJSONDataKeys: PartialRecord<CulturemapScopes, Array<string>>;
}

export interface ApiConfigSmtp {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
}

export interface ApiConfigSecurity {
  saltRounds: number;
}

export interface ApiConfigEmail {
  subjectPrefix: string;
  from: string;
  formName: string;
}

export interface ApiConfigJwt {
  secret: string;
  expiration: {
    access: number;
    refresh: number;
    preview: number;
    passwordReset: number;
    emailConfirmation: number;
  };
}

export interface ApiConfig {
  enablePublicRegistration: boolean;
  baseDir: string;
  publicDir: string;
  importDir: string;
  uploadDir: string;
  packageBaseDir: string;
  appName: string;
  baseUrl: PartialRecord<AppScopes, Array<string>>;
  db: ApiConfigDB;
  smtp: ApiConfigSmtp;
  email: ApiConfigEmail;
  env: typeof process.env;
  corsOptions: CorsOptions;
  jwt: ApiConfigJwt;
  security: ApiConfigSecurity;
  imageFormats: Record<ApiImageSizeInfoType, ApiImageFormatInfo[]>;
  mapOuterBounds: [GeoLocation, GeoLocation];
  geoCodingProvider: Record<CulturemapGeoCodingScopes, string>;
  geoCodingBaseUrls: Record<CulturemapGeoCodingProviders, string>;
  geoCodingRegions: string[];
  geoCodingThrottle: number;
  eventDataImportUrl: string;
  eventDataImportScriptName: string;
  activeLanguages: string[];
  defaultLanguage: string;
  defaultPinColor: string;
  eventPinColor: string;
  uploads: Record<ApiUploadKind, ApiUploadRule>;
  uploadRateLimit: ApiUploadRateLimit;
  graphqlRateLimit: ApiGraphqlRateLimit;
  /** how long a signed export download link works, in hours */
  exportDownloadHours: number;
}

export interface ApiConfigOverwrite {
  enablePublicRegistration?: boolean;
  baseDir?: string;
  uploadDir?: string;
  importDir?: string;
  publicDir?: string;
  packageBaseDir?: string;
  appName?: string;
  baseUrl?: PartialRecord<AppScopes, Array<string>>;
  db?: Partial<ApiConfigDB>;
  /**
   * Site config files put these two at the top level. They are moved into
   * `db`; when both places are set the top-level value wins.
   */
  defaultPageSize?: number;
  privateJSONDataKeys?: PartialRecord<CulturemapScopes, Array<string>>;
  uploads?: Partial<Record<ApiUploadKind, Partial<ApiUploadRule>>>;
  uploadRateLimit?: Partial<ApiUploadRateLimit>;
  graphqlRateLimit?: Partial<ApiGraphqlRateLimit>;
  exportDownloadHours?: number;
  smtp?: Partial<ApiConfigSmtp>;
  email?: Partial<ApiConfigEmail>;
  imageFormats?: PartialRecord<ApiImageSizeInfoType, ApiImageFormatInfo[]>;
  corsOptions: CorsOptions;
  security?: Partial<ApiConfigSecurity>;
  jwt: Partial<ApiConfigJwt>;
  mapOuterBounds?: [GeoLocation, GeoLocation];
  geoCodingProvider?: Record<CulturemapGeoCodingScopes, string>;
  geoCodingBaseUrls?: Partial<Record<CulturemapGeoCodingProviders, string>>;
  // https://en.wikipedia.org/wiki/ISO_3166-1_alpha-3 country codes
  geoCodingRegions?: string[];
  geoCodingThrottle?: number;
  eventDataImportUrl?: string;
  eventDataImportScriptName?: string;
  activeLanguages?: string[];
  defaultLanguage?: string;
  defaultPinColor?: string;
  eventPinColor?: string;
}
const db: ApiConfigDB = {
  url: safeGuardVariable(
    logger,
    "string",
    process.env.DATABASE_URL,
    "",
    "Error: missing/wrong .env config: DATABASE_URL"
  ),
  defaultPageSize: DEFAULT_PAGE_SIZE,
  maxPageSize: 500,
  privateJSONDataKeys: {
    all: ["password"],
    location: ["fullText"],
    event: ["fullText"],
    tour: ["fullText"],
    taxonomy: ["fullText"],
    term: ["fullText"],
    page: ["fullText"],
    image: [],
    user: ["password", "fullText"],
  },
};

const trimTrailingSlash = (str: string) =>
  str.endsWith("/") ? str.slice(0, -1) : str;

const CORS_ENV_NAME = "CORS_ALLOWED_ORIGINS";
const CORS_EXPECTED_FORM = "expected form: scheme://host[:port]";

const corsOriginProblem = (entry: string): string | null => {
  if (entry.includes("*")) return "wildcard";
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    return "not an http(s) origin";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    return "not an http(s) origin";
  if (url.origin === entry) return null;
  if (entry.endsWith("/") && url.origin === entry.slice(0, -1))
    return "trailing slash";
  if (url.pathname !== "/" || url.search || url.hash) return "path";
  return `not in canonical form (write "${url.origin}")`;
};

/**
 * Turns the comma separated CORS_ALLOWED_ORIGINS value into a list of exact
 * origins. Without any entry the origins of the fallback URLs are used. An
 * invalid entry throws.
 */
export const parseCorsAllowedOrigins = (
  value: string | undefined,
  fallbackUrls: string[]
): string[] => {
  const entries = (value ?? "")
    .split(",")
    .map((piece) => piece.trim())
    .filter((piece) => piece !== "");

  const origins: string[] = [];

  if (entries.length === 0) {
    fallbackUrls
      .filter((u) => u !== "")
      .forEach((u) => {
        try {
          origins.push(new URL(u).origin);
        } catch {
          logger.warn(`Cannot derive a CORS origin from the URL ${u}`);
        }
      });
  } else {
    entries.forEach((entry) => {
      const problem = corsOriginProblem(entry);
      if (problem)
        throw new Error(
          `Invalid ${CORS_ENV_NAME} entry "${entry}": ${problem} (${CORS_EXPECTED_FORM})`
        );
      origins.push(entry);
    });
  }

  return [...new Set(origins)];
};

const corsAllowedOrigins = parseCorsAllowedOrigins(
  process.env.CORS_ALLOWED_ORIGINS,
  [process.env.BASE_URL_FRONTEND ?? "", process.env.BASE_URL_BACKEND ?? ""]
);

/** The allowlist parsed when the config was loaded. */
export const getCorsAllowedOrigins = (): string[] => corsAllowedOrigins;

/** CRON_JOBS_DISABLED: "true" or "1" keeps startApi() from creating its cron jobs. Read when the config loads. */
const cronJobsDisabled = ["true", "1"].includes(
  process.env.CRON_JOBS_DISABLED ?? ""
);

export const getCronJobsDisabled = (): boolean => cronJobsDisabled;

const PREVIEW_KEY_PATTERN = /^[0-9a-fA-F]{64}$/;

/**
 * The key that seals preview tickets: 64 hex characters (32 bytes). The
 * messages never contain the value.
 */
export const parsePreviewKey = (value: string | undefined): Buffer => {
  if (value === undefined || value === "")
    throw new Error(
      "PREVIEW_KEY is missing: set 64 hex characters (32 bytes), the same value as the website's"
    );
  if (!PREVIEW_KEY_PATTERN.test(value))
    throw new Error(
      "PREVIEW_KEY is malformed: expected 64 hex characters (32 bytes)"
    );
  return Buffer.from(value, "hex");
};

// Read once when the config loads. Loading never throws, so scripts and seeds that
// do not serve requests keep working; the API refuses to start instead.
let previewKey: Buffer | undefined;
let previewKeyError: unknown;
try {
  previewKey = parsePreviewKey(process.env.PREVIEW_KEY);
} catch (err) {
  previewKeyError = err;
}

/** The preview key parsed at load; throws the parse error when it was missing or malformed. */
export const getPreviewKey = (): Buffer => {
  if (!previewKey) throw previewKeyError;
  return previewKey;
};

export const assertUploadConfig = (
  uploads: Record<ApiUploadKind, ApiUploadRule>
): void => {
  Object.keys(uploads ?? {}).forEach((key) => {
    if (!(key in apiUploadTypesByKind))
      throw new Error(
        `uploads.${key} is not a known upload kind; known kinds: ${Object.keys(
          apiUploadTypesByKind
        ).join(", ")}`
      );
  });
  (Object.keys(apiUploadTypesByKind) as ApiUploadKind[]).forEach((kind) => {
    const allowed = apiUploadTypesByKind[kind];
    const rule = uploads?.[kind];
    if (!rule || typeof rule !== "object")
      throw new Error(`uploads.${kind} is missing`);
    if (!Number.isInteger(rule.maxFileSize) || rule.maxFileSize <= 0)
      throw new Error(
        `uploads.${kind}.maxFileSize must be a positive integer (bytes)`
      );
    if (!Array.isArray(rule.types) || rule.types.length === 0)
      throw new Error(
        `uploads.${kind}.types must be a non-empty array of: ${allowed.join(
          ", "
        )}`
      );
    rule.types.forEach((type) => {
      if (!allowed.includes(type))
        throw new Error(
          `uploads.${kind}.types: "${type}" is not allowed for ${kind}; allowed: ${allowed.join(
            ", "
          )}`
        );
    });
  });
};

let apiConfig = {
  enablePublicRegistration: true,
  baseDir: resolve(dirname("")),
  publicDir: "public",
  importDir: "csv",
  uploadDir: "img",
  packageBaseDir: join(resolve(dirname(""), "packages/api")),
  db,
  env: process.env,
  corsOptions,
  appName: safeGuardVariable(
    logger,
    "string",
    process.env.APP_NAME,
    "",
    "Error: missing/wrong .env config: APP_NAME"
  ),
  baseUrl: {
    frontend: trimTrailingSlash(
      safeGuardVariable(
        logger,
        "string",
        process.env.BASE_URL_FRONTEND,
        "",
        "Error: missing/wrong .env config: BASE_URL_FRONTEND"
      )
    ),
    backend: trimTrailingSlash(
      safeGuardVariable(
        logger,
        "string",
        process.env.BASE_URL_BACKEND,
        "",
        "Error: missing/wrong .env config: BASE_URL_BACKEND"
      )
    ),
    api: trimTrailingSlash(
      safeGuardVariable(
        logger,
        "string",
        process.env.BASE_URL_API,
        "",
        "Error: missing/wrong .env config: BASE_URL_API"
      )
    ),
  },
  imageFormats: {
    normal: [
      {
        width: 480,
        height: 480,
        crop: false,
        asWebP: true,
        asJpg: true,
      },
      {
        width: 720,
        height: 720,
        crop: false,
        asWebP: true,
        asJpg: false,
      },
      {
        width: 1080,
        height: 1080,
        crop: false,
        asWebP: true,
        asJpg: true,
      },
      {
        width: 1700,
        height: 1700,
        crop: false,
        asWebP: true,
        asJpg: false,
      },
      {
        width: 2048,
        height: 2048,
        crop: false,
        asWebP: true,
        asJpg: true,
      },
      {
        width: 3000,
        height: 3000,
        crop: false,
        asWebP: true,
        asJpg: false,
      },
    ],
    square: [
      {
        width: 480,
        height: 480,
        crop: true,
        asWebP: true,
        asJpg: false,
      },
      {
        width: 720,
        height: 720,
        crop: true,
        asWebP: true,
        asJpg: true,
      },
      {
        width: 1080,
        height: 1080,
        crop: true,
        asWebP: true,
        asJpg: false,
      },
      {
        width: 1700,
        height: 1700,
        crop: true,
        asWebP: true,
        asJpg: true,
      },
    ],
  },
  email: {
    subjectPrefix: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_EMAIL_SUBJECT_PREFIX,
      "",
      "Error: missing/wrong .env config: MAIL_EMAIL_SUBJECT_PREFIX"
    ),
    from: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_FROM_ADDRESS,
      "",
      "Error: missing/wrong .env config: MAIL_FROM_ADDRESS"
    ),
    fromName: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_FROM_NAME,
      "",
      "Error: missing/wrong .env config: MAIL_FROM_NAME"
    ),
  },
  smtp: {
    host: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_HOST,
      "",
      "Error: missing/wrong .env config: MAIL_HOST"
    ),
    port: safeGuardVariable(
      logger,
      "int",
      process.env.MAIL_PORT,
      0,
      "Error: missing/wrong .env config: MAIL_PORT"
    ),
    secure: safeGuardVariable(
      logger,
      "boolean",
      `${process.env.MAIL_SECURE}` === "true",
      false,
      "Error: missing/wrong .env config: MAIL_SECURE"
    ),
    user: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_USERNAME,
      "",
      "Error: missing/wrong .env config: MAIL_USERNAME"
    ),
    password: safeGuardVariable(
      logger,
      "string",
      process.env.MAIL_PASSWORD,
      "",
      "Error: missing/wrong .env config: MAIL_PASSWORD"
    ),
  },
  security: {
    saltRounds: 10,
  },
  jwt: {
    secret: safeGuardVariable(
      logger,
      "string",
      process.env.JWT_SECRET,
      "",
      "Error: missing/wrong .env config: JWT_SECRET"
    ),
    expiration: {
      access: safeGuardVariable(
        logger,
        "int",
        process.env.JWT_ACCESS_EXPIRATION_MINUTES,
        10,
        "Error: missing/wrong .env config: JWT_ACCESS_EXPIRATION_MINUTES"
      ),
      preview:
        safeGuardVariable(
          logger,
          "int",
          process.env.JWT_ACCESS_EXPIRATION_MINUTES,
          10,
          "Error: missing/wrong .env config: JWT_ACCESS_EXPIRATION_MINUTES"
        ) * 4,
      refresh: safeGuardVariable(
        logger,
        "int",
        process.env.JWT_REFRESH_EXPIRATION_DAYS,
        30,
        "Error: missing/wrong .env config: JWT_REFRESH_EXPIRATION_DAYS"
      ),
      passwordReset: safeGuardVariable(
        logger,
        "int",
        process.env.JWT_RESET_PASSWORD_EXPIRATION_MINUTES,
        240,
        "Error: missing/wrong .env config: JWT_RESET_PASSWORD_EXPIRATION_MINUTES"
      ),
      emailConfirmation: safeGuardVariable(
        logger,
        "int",
        process.env.JWT_VERIFY_EMAIL_EXPIRATION_DAYS,
        480,
        "Error: missing/wrong .env config: JWT_VERIFY_EMAIL_EXPIRATION_DAYS"
      ),
    },
  },
  mapOuterBounds: [
    {
      lat: 52.29188494426961,
      lng: 13.000360654958342,
    },
    {
      lat: 52.71218794157272,
      lng: 13.813182965630787,
    },
  ],
  geoCodingProvider: {
    autocomplete: "nominatim",
    import: "nominatim",
  },
  geoCodingBaseUrls: {
    here: "https://geocode.search.hereapi.com/v1/",
    nominatim: "https://nominatim.openstreetmap.org/",
    komoot: "https://photon.komoot.io/api/",
  },
  geoCodingThrottle: 500,
  geoCodingRegions: ["DEU"],
  eventDataImportUrl: "https://www.berlin.de/land/kalender/json.php?c=5",
  eventDataImportScriptName: "import.berlin.de.js",
  // Adding a language needs a column per translated field on every model (migration) and
  // the same list in the admin app (apps/backend/src/config/internationalization.ts).
  activeLanguages: ["de", "en"],
  defaultLanguage: "de",
  defaultPinColor: "#660D36",
  // an event's own pin colour when no "Veranstaltungsort" term gives one; it has to stay
  // apart from the default and from the term colours so the pins can be told apart
  eventPinColor: "#7A4FD6",
  uploadRateLimit: { windowSeconds: 60, public: 10, session: 60 },
  graphqlRateLimit: {
    windowSeconds: 60,
    authLogin: 10,
    authPasswordRequest: 10,
    authRequestEmailVerificationEmail: 10,
    userSignup: 10,
    authShareLogin: 10,
  },
  exportDownloadHours: 25,
  uploads: {
    images: {
      maxFileSize: 10 * MEBIBYTE,
      types: [...apiUploadTypesByKind.images],
    },
    documents: {
      maxFileSize: 10 * MEBIBYTE,
      types: [...apiUploadTypesByKind.documents],
    },
    import: {
      maxFileSize: 50 * MEBIBYTE,
      types: [...apiUploadTypesByKind.import],
    },
  },
};

export const updateApiConfig = (aCfg: ApiConfigOverwrite) => {
  if (typeof aCfg !== "object")
    throw Error("Plase just pass objects to the apiConfig.update function");

  const {
    defaultPageSize,
    privateJSONDataKeys,
    db: dbOverwrite,
    ...rest
  } = aCfg;

  const normalisedDb: Partial<ApiConfigDB> = { ...dbOverwrite };
  if (defaultPageSize !== undefined)
    normalisedDb.defaultPageSize = defaultPageSize;

  // private keys add to the current lists (per scope) and never replace the
  // built-in ones; this keeps merging the same site config twice harmless
  const incomingKeys = {
    ...dbOverwrite?.privateJSONDataKeys,
    ...privateJSONDataKeys,
  };
  const currentKeys = apiConfig.db.privateJSONDataKeys;
  const unionKeys: PartialRecord<CulturemapScopes, string[]> = {};
  (Object.keys(incomingKeys) as CulturemapScopes[]).forEach((scope) => {
    unionKeys[scope] = [
      ...new Set([
        ...(currentKeys[scope] ?? []),
        ...(incomingKeys[scope] ?? []),
      ]),
    ];
  });
  if (Object.keys(unionKeys).length > 0)
    normalisedDb.privateJSONDataKeys = unionKeys;
  else delete normalisedDb.privateJSONDataKeys;

  try {
    apiConfig = merge(
      apiConfig,
      { ...rest, db: normalisedDb },
      {
        isMergeableObject: isPlainObject,
      }
    );
  } catch (Err) {
    console.error(Err);
  }
};

export const getApiConfig = () => apiConfig;

export const updateCors = (newCorsSettings: CorsOptions) => {
  apiConfig.corsOptions = newCorsSettings;
};

const defaults = {
  updateApiConfig,
  getApiConfig,
  updateCors,
};
export default defaults;
