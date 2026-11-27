/**
 * A refused upload (401/403) is answered before its file is read; the server reads at most the
 * route's size limit of it and then closes the connection.
 */
import { connect } from "node:net";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";

const MIB = 1024 * 1024;
const BOUNDARY = "----refused-drain";
const CHUNK = Buffer.alloc(64 * 1024);

/**
 * streams a multipart body of `total` file bytes over a plain socket (an HTTP client would stop
 * sending once it has the answer) and reports how much of it the server took and what it answered
 */
const streamUpload = (url: string, route: string, total: number) =>
  new Promise<{ sent: number; closedEarly: boolean; answer: string }>(
    (resolve) => {
      const { hostname, port } = new URL(url);
      const head = Buffer.from(
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="image"; filename="big.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`
      );
      const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`);
      let sent = 0;
      let answer = "";
      let finished = false;
      const socket = connect({ host: hostname, port: Number(port) });
      const done = () => {
        if (finished) return;
        finished = true;
        resolve({ sent, closedEarly: sent < total, answer });
      };
      socket.on("data", (chunk) => {
        answer += chunk.toString("latin1");
      });
      socket.on("error", () => undefined);
      socket.on("close", done);

      const write = () => {
        while (sent < total && !socket.destroyed) {
          const size = Math.min(CHUNK.length, total - sent);
          sent += size;
          if (!socket.write(CHUNK.subarray(0, size))) {
            socket.once("drain", write);
            return;
          }
        }
        if (!socket.destroyed) socket.end(tail);
      };
      socket.write(
        `POST ${route} HTTP/1.1\r\nHost: ${hostname}\r\nContent-Type: multipart/form-data; boundary=${BOUNDARY}\r\nContent-Length: ${
          head.length + total + tail.length
        }\r\n\r\n`
      );
      socket.write(head);
      write();
    }
  );

describe("a refused upload is read only up to the size limit", () => {
  it("an anonymous upload far over the limit is cut off: the server closes the connection before it is sent", async () => {
    const api = await startTestApi();
    const total = 200 * MIB;

    const { sent, closedEarly, answer } = await streamUpload(
      api.url,
      "/image",
      total
    );

    expect(answer).toContain("401");
    expect(closedEarly).toBe(true);
    // it read the route's 10 MiB limit (and a little more), not the whole body
    expect(sent).toBeGreaterThanOrEqual(10 * MIB);
    expect(sent).toBeLessThan(total / 2);
  });

  it("an anonymous upload within the limit is answered 401 in full", async () => {
    const api = await startTestApi();

    const res = await api.rest.upload("/image", {
      file: {
        content: Buffer.alloc(4 * MIB),
        filename: "big.jpg",
        type: "image/jpeg",
      },
      field: "image",
      order: "file-first",
    });

    expect(res.status).toBe(401);
  });
});
