import type { Request, Response } from "express";

/**
 * Room for what a multipart body carries besides the file: the part headers,
 * the boundaries and the form fields (at most 8 of 64 KiB each, see the route).
 */
const MULTIPART_ALLOWANCE = 1024 * 1024;

/**
 * A refused upload is answered before its file is read. A client that is still
 * sending its file must nevertheless get that answer, and it only does when the
 * server keeps reading until the client is done. So the rest of the body is
 * read and thrown away, up to the route's size limit plus the multipart
 * overhead. Past that, the client is not sending a file the route could ever
 * accept: the connection is closed once the answer has left, so a refused
 * upload costs at most one file size.
 */
export const discardRefusedBody = (
  req: Request,
  res: Response,
  maxFileSize: number
): void => {
  if (req.complete || req.readableEnded || req.destroyed) return;

  const limit = maxFileSize + MULTIPART_ALLOWANCE;
  let received = 0;
  let tooLarge = false;

  const closeAfterAnswer = () => {
    if (res.writableFinished) req.socket.destroy();
    else res.once("finish", () => req.socket.destroy());
  };

  req.on("data", (chunk: Buffer) => {
    received += chunk.length;
    if (tooLarge || received <= limit) return;
    tooLarge = true;
    req.removeAllListeners("data");
    closeAfterAnswer();
  });
  req.on("error", () => undefined);
  req.resume();
};
