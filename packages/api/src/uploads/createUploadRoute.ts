import { rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import httpStatus from "http-status";
import multer from "multer";
import { nanoid } from "nanoid";
import { defineAbilityFor } from "@culturemap/core";
import type { AppAbility, AuthenticatedApiUser } from "@culturemap/core";

import { authenticateRequest } from "../auth/authenticateRequest.js";
import type { RequestAuth } from "../auth/authenticateRequest.js";
import { getApiConfig } from "../config/index.js";
import type { ApiUploadKind, ApiUploadType } from "../config/index.js";
import { allowlist } from "../dao/allowlist.js";
import { createUploadLimiter } from "../middlewares/rateLimiter.js";
import { logger } from "../services/serviceLogging.js";
import { ApiError } from "../utils/ApiError.js";
import { detectUpload } from "./content.js";
import { discardRefusedBody } from "./discardRefusedBody.js";
import { isSharedConnectWith } from "./shareConnect.js";

export type UploadBucket = "public" | "session";

export interface UploadCaller {
  auth: RequestAuth | null;
  apiUser: AuthenticatedApiUser | null;
  ability: AppAbility;
}

/**
 * The user of a session upload. The route identifies the caller before it
 * reads anything, so a session handler always has one; the check only keeps
 * the type honest.
 */
export const sessionApiUser = (caller: UploadCaller): AuthenticatedApiUser => {
  if (!caller.apiUser)
    throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Upload failed");
  return caller.apiUser;
};

/**
 * The owner of the image an upload creates: the editor or administrator who made the link when a
 * link holder uploads (the holder has no user row), else the user of the session.
 */
export const uploadOwnerId = (caller: UploadCaller): number =>
  caller.apiUser?.share?.creatorId ?? sessionApiUser(caller).id;

/** a stored upload: every value comes from the server and from the content check */
export interface StoredUpload {
  path: string;
  dir: string;
  fileName: string;
  nanoid: string;
  type: ApiUploadType;
  ext: string;
  mimeType: string;
  size: number;
}

export interface UploadContext {
  caller: UploadCaller;
  file: StoredUpload;
  connectWith: Record<string, unknown>;
  /** call right after a row points at the file: it is then not removed any more */
  keep(): void;
}

type PreparedContext = UploadContext & { prepared: Record<string, unknown> };

export interface UploadRouteSpec<T> {
  /** the rule (size, types) is read from the config on every request */
  kind: ApiUploadKind;
  field: "image" | "file";
  /** `public`: the request is not identified at all */
  access: UploadBucket;
  /** checked before anything is stored */
  mayUpload?: (ability: AppAbility) => boolean;
  destination: () => Promise<string>;
  /** the relation keys the form may name; `[]` accepts only "nothing" */
  connectWith: { model: "Image" | "File"; keys: readonly string[] } | "ignored";
  /** after the form is read, before the content check */
  prepare?: (ctx: UploadContext) => Promise<Record<string, unknown>>;
  handle: (ctx: PreparedContext) => Promise<T>;
  /** the answer when the content is not allowed; default: 415 */
  onContentRefused?: (ctx: PreparedContext) => Promise<T>;
}

const NOTHING = new Set(["", "undefined", "null", "{}"]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const invalidConnectWith = () =>
  new ApiError(httpStatus.BAD_REQUEST, "Invalid connectWith input");

/** the form's connectWith: nothing, or an object of allowed relation keys whose values have the allowed shape */
const parseConnectWith = (
  raw: unknown,
  rule: { model: "Image" | "File"; keys: readonly string[] }
): Record<string, unknown> => {
  if (raw === undefined) return {};
  if (typeof raw !== "string") throw invalidConnectWith();
  if (NOTHING.has(raw.trim())) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw invalidConnectWith();
  }
  if (!isPlainObject(parsed)) throw invalidConnectWith();

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    const relation = rule.keys.includes(key)
      ? allowlist[rule.model].relations[key]
      : undefined;
    if (!relation?.schema.safeParse(value).success) throw invalidConnectWith();
    out[key] = value;
  }
  return out;
};

const removeQuietly = async (path: string | undefined) => {
  if (!path) return;
  try {
    await unlink(path);
  } catch (err) {
    if ((err as { code?: string } | null)?.code !== "ENOENT") logger.error(err);
  }
};

/** the status the client gets for an error raised anywhere in the pipeline */
const toApiError = (err: unknown): ApiError => {
  if (err instanceof ApiError) return err;

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE")
      return new ApiError(
        httpStatus.REQUEST_ENTITY_TOO_LARGE,
        "File too large"
      );
    if (err.code === "LIMIT_UNEXPECTED_FILE")
      return new ApiError(httpStatus.BAD_REQUEST, "Unexpected file field");
    return new ApiError(httpStatus.BAD_REQUEST, "Invalid upload");
  }

  const raised = err as
    | { extensions?: { code?: string }; message?: string }
    | null
    | undefined;

  switch (raised?.extensions?.code) {
    case "FORBIDDEN":
      return new ApiError(httpStatus.FORBIDDEN, "Access Denied");
    case "UNAUTHENTICATED":
      return new ApiError(httpStatus.UNAUTHORIZED, "Authentication failed");
    case "BAD_USER_INPUT":
      return new ApiError(
        httpStatus.UNPROCESSABLE_ENTITY,
        raised?.message as string
      );
    case "NOT_FOUND":
      return new ApiError(httpStatus.NOT_FOUND, "Not found");
    default:
      logger.error(err);
      return new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Upload failed");
  }
};

/**
 * One route of the uploads: rate limit, login, rights, the file read into a
 * server-named file, `connectWith` checked, the content checked on the stored
 * file, the handler, and the cleanup of the stored file unless a row points at
 * it. Every refusal ends in an `ApiError` for the app's error handler.
 */
export const createUploadRoute = <T>(
  spec: UploadRouteSpec<T>
): RequestHandler[] => {
  const handler = async (req: Request, res: Response, next: NextFunction) => {
    const stored: string[] = [];
    let kept = false;
    let answer: { body: T } | undefined;
    let failure: ApiError | undefined;

    try {
      const rule = getApiConfig().uploads[spec.kind];

      let caller: UploadCaller;
      if (spec.access === "session") {
        const auth = await authenticateRequest(req, { previewAllowed: false });
        res.locals.auth = auth;

        // nothing of the body is read before this answer
        if (auth.bearer.outcome !== "accepted" || !auth.apiUser) {
          throw new ApiError(
            httpStatus.UNAUTHORIZED,
            "Authentication failed (maybe refresh)"
          );
        }

        const ability = defineAbilityFor(auth.apiUser);
        if (spec.mayUpload && !spec.mayUpload(ability)) {
          throw new ApiError(httpStatus.FORBIDDEN, "Access Denied");
        }
        caller = { auth, apiUser: auth.apiUser, ability };
      } else {
        // the anonymous route acts with the rights of nobody
        caller = { auth: null, apiUser: null, ability: defineAbilityFor(null) };
      }

      const single = multer({
        storage: multer.diskStorage({
          destination: (_req, _file, cb) => {
            spec.destination().then(
              (dir) => {
                cb(null, dir);
              },
              (err) => {
                cb(err, "");
              }
            );
          },
          filename: (_req, _file, cb) => cb(null, `${nanoid()}.upload`),
        }),
        limits: {
          fileSize: rule.maxFileSize,
          files: 1,
          fields: 8,
          fieldSize: 64 * 1024,
          parts: 10,
        },
      }).single(spec.field);

      await new Promise<void>((resolve, reject) => {
        single(req, res, (err?: unknown) => {
          if (!err) {
            resolve();
            return;
          }
          if (err instanceof multer.MulterError || err instanceof ApiError) {
            reject(err);
            return;
          }
          logger.error(err);
          reject(
            new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Upload failed")
          );
        });
      });

      if (!req.file) throw new ApiError(httpStatus.BAD_REQUEST, "No file");
      const received = req.file;
      stored.push(received.path);

      const connectWith =
        spec.connectWith === "ignored"
          ? {}
          : parseConnectWith(req.body?.connectWith, spec.connectWith);

      // a link holder's upload belongs to the shared record or is refused
      const share = caller.apiUser?.share;
      if (
        share &&
        spec.connectWith !== "ignored" &&
        !isSharedConnectWith(share, connectWith)
      )
        throw invalidConnectWith();

      const dir = dirname(received.path);
      const fileNanoId = received.filename.replace(/\.upload$/, "");
      const context: UploadContext = {
        caller,
        connectWith,
        keep: () => {
          kept = true;
        },
        file: {
          path: received.path,
          dir,
          fileName: received.filename,
          nanoid: fileNanoId,
          // placeholders until the content check has run: the real type and
          // extension are only known after it, and `prepare` must not rely on them
          type: "csv",
          ext: "upload",
          mimeType: "application/octet-stream",
          size: received.size,
        },
      };

      const prepared = spec.prepare ? await spec.prepare(context) : {};

      const detected = await detectUpload(received.path, rule.types);
      if (!detected) {
        if (!spec.onContentRefused)
          throw new ApiError(
            httpStatus.UNSUPPORTED_MEDIA_TYPE,
            "File type not allowed"
          );
        answer = {
          body: await spec.onContentRefused({ ...context, prepared }),
        };
      } else {
        const fileName = `${fileNanoId}.${detected.ext}`;
        const finalPath = join(dir, fileName);
        await rename(received.path, finalPath);
        stored.push(finalPath);

        const file: StoredUpload = {
          path: finalPath,
          dir,
          fileName,
          nanoid: fileNanoId,
          type: detected.type,
          ext: detected.ext,
          mimeType: detected.mimeType,
          size: received.size,
        };

        answer = { body: await spec.handle({ ...context, file, prepared }) };
      }
    } catch (err) {
      failure = toApiError(err);
    } finally {
      // the stored file is gone before the client gets its answer
      if (!kept) await Promise.all(stored.map((path) => removeQuietly(path)));
    }

    if (failure) {
      // a refusal for the login or the right comes before the file is read:
      // the rest of the body is drained up to the size limit, so the client
      // still gets the answer
      if (
        failure.statusCode === httpStatus.UNAUTHORIZED ||
        failure.statusCode === httpStatus.FORBIDDEN
      )
        discardRefusedBody(
          req,
          res,
          getApiConfig().uploads[spec.kind].maxFileSize
        );
      next(failure);
    } else res.json(answer?.body);
  };

  return [createUploadLimiter(spec.access), handler];
};
