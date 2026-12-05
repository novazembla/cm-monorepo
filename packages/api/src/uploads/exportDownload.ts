import { createHmac, timingSafeEqual } from "node:crypto";
import { stat } from "node:fs/promises";
import type { Stats } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { NextFunction, Request, Response } from "express";
import httpStatus from "http-status";

import { getApiConfig } from "../config/index.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Downloads of the written export files: a link carries its expiry and a
 * signature over the file name and the expiry, made with a key derived from
 * the site's JWT secret. The files live in `public/exports`, which the static
 * folder must never serve on its own.
 */

const EXPORT_FILE_NAME = /^export-[A-Za-z0-9_-]+\.xlsx$/;

const secretOrThrow = (): string => {
  const { secret } = getApiConfig().jwt;
  // an empty key would let anyone sign a link
  if (!secret)
    throw new Error("jwt.secret is empty: export links cannot be signed");
  return secret;
};

const signature = (fileName: string, expires: number): string => {
  const key = createHmac("sha256", secretOrThrow())
    .update("export-download")
    .digest();
  return createHmac("sha256", key)
    .update(`${fileName}\n${expires}`)
    .digest("base64url");
};

/** the download URL of an export file, valid until `expiresAt` */
export const signExportUrl = (fileName: string, expiresAt: Date): string => {
  const expires = Math.floor(expiresAt.getTime() / 1000);
  const query = new URLSearchParams({
    expires: String(expires),
    signature: signature(fileName, expires),
  });
  return `${
    getApiConfig().baseUrl.api
  }/exports/${fileName}?${query.toString()}`;
};

/** the download URL for an export written now: it works as long as the file is kept */
export const signExportUrlForNewFile = (fileName: string): string =>
  signExportUrl(
    fileName,
    new Date(Date.now() + getApiConfig().exportDownloadHours * 60 * 60 * 1000)
  );

export const verifyExportSignature = (
  fileName: string,
  expires: unknown,
  given: unknown,
  now: Date = new Date()
): boolean => {
  if (typeof expires !== "string" || !/^\d{1,12}$/.test(expires)) return false;
  if (typeof given !== "string" || given.length === 0) return false;

  const expiresAt = Number(expires);
  if (expiresAt * 1000 < now.getTime()) return false;

  let expected: Buffer;
  try {
    expected = Buffer.from(signature(fileName, expiresAt));
  } catch {
    // no usable secret: nothing can be valid
    return false;
  }
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

const exportsDir = () =>
  join(getApiConfig().baseDir, getApiConfig().publicDir, "exports");

/** `GET /exports/:fileName?expires=&signature=` */
export const getExportDownload = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const { fileName } = req.params;
  if (typeof fileName !== "string" || !EXPORT_FILE_NAME.test(fileName)) {
    next(new ApiError(httpStatus.NOT_FOUND, "Not found"));
    return;
  }

  if (
    !verifyExportSignature(fileName, req.query.expires, req.query.signature)
  ) {
    next(new ApiError(httpStatus.FORBIDDEN, "Access Denied"));
    return;
  }

  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  // relative to the root, so a dot folder above the exports folder is no "hidden file"
  res.download(
    fileName,
    fileName,
    { root: exportsDir(), dotfiles: "deny" },
    (err) => {
      if (!err) return;
      if (res.headersSent) return;
      res.removeHeader("Cache-Control");
      next(
        (err as NodeJS.ErrnoException).code === "ENOENT"
          ? new ApiError(httpStatus.NOT_FOUND, "Not found")
          : err
      );
    }
  );
};

/**
 * Keeps the static folder away from `public/exports`, however the path is
 * spelled: the first path segment is resolved on the disk and compared with
 * the exports folder (same device and inode), so case folding, `..`, `//`,
 * `%2F` and `%65` all end in the same answer.
 */
export const guardExportsFromStatic = async (
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (req.method !== "GET" && req.method !== "HEAD") {
      next();
      return;
    }

    let pathname: string;
    try {
      pathname = decodeURIComponent(req.path);
    } catch {
      next(new ApiError(httpStatus.BAD_REQUEST, "Bad request"));
      return;
    }

    const root = resolve(getApiConfig().baseDir, getApiConfig().publicDir);
    const target = resolve(root, `.${sep}${pathname.replace(/^[/\\]+/, "")}`);
    if (target !== root && !target.startsWith(root + sep)) {
      next();
      return;
    }

    const first = target.slice(root.length + 1).split(sep)[0];
    if (!first) {
      next();
      return;
    }

    let exportsStat: Stats;
    try {
      exportsStat = await stat(exportsDir());
    } catch {
      next();
      return;
    }

    let firstStat: Stats;
    try {
      firstStat = await stat(join(root, first));
    } catch {
      next();
      return;
    }

    if (
      firstStat.dev === exportsStat.dev &&
      firstStat.ino === exportsStat.ino
    ) {
      next(new ApiError(httpStatus.NOT_FOUND, "Not found"));
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
};
