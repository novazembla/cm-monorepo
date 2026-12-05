/**
 * Smoke: per-file isolation of the shared Mailpit (one container per integration run).
 * Two startMailCapture() calls in one file stand in for two test files that run at the same
 * time. Each sends to the SAME address with its own `apiConfig.smtp` (host, port, user = tag);
 * a third message goes out without SMTP auth. Sent directly with nodemailer (no API needed).
 * Subjects carry a per-run marker so the untagged message can be found in the shared Mailpit.
 */
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { deleteMessagesById } from "../../support/mailpit";

const TO = "editor@test.local";
const marker = randomUUID().slice(0, 8);
const subjectA = `isolation A ${marker}`;
const subjectB = `isolation B ${marker}`;
const subjectNoAuth = `isolation no-auth ${marker}`;

let a: MailCapture;
let b: MailCapture;
let noAuthId: string | undefined;

async function send(
  smtp: { host: string; port: number; user?: string },
  subject: string
) {
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: false,
    ...(smtp.user ? { auth: { user: smtp.user, pass: "x" } } : {}),
  });
  try {
    await transport.sendMail({
      from: "noreply@test.local",
      to: TO,
      subject,
      text: subject,
    });
  } finally {
    transport.close();
  }
}

/** All messages in the shared Mailpit with the given subject, regardless of tag. */
async function findAnyTag(httpUrl: string, subject: string): Promise<string[]> {
  const query = encodeURIComponent(`subject:"${subject}"`);
  const res = await fetch(`${httpUrl}/api/v1/search?query=${query}&limit=50`);
  if (!res.ok) throw new Error(`mailpit search: HTTP ${res.status}`);
  const body = (await res.json()) as {
    messages?: { Subject: string; ID: string }[];
  };
  return (body.messages ?? [])
    .filter((m) => m.Subject === subject)
    .map((m) => m.ID);
}

describe("smoke: mail capture isolation in the shared Mailpit", () => {
  beforeAll(async () => {
    a = await startMailCapture();
    b = await startMailCapture();
    expect(a.apiConfig.smtp.user).not.toBe(b.apiConfig.smtp.user);
    await send(a.apiConfig.smtp, subjectA);
    await send(b.apiConfig.smtp, subjectB);
    await send({ host: a.smtp.host, port: a.smtp.port }, subjectNoAuth);
  }, 60_000);

  afterAll(async () => {
    // The untagged message belongs to no capture, so no capture's clear() removes it.
    if (noAuthId) await deleteMessagesById(a.httpUrl, [noAuthId]);
  });

  it("each capture sees only the message sent with its own SMTP user, also when both went to the same address", async () => {
    const [ma] = await a.waitFor(TO);
    const [mb] = await b.waitFor(TO);
    expect(ma.subject).toBe(subjectA);
    expect(mb.subject).toBe(subjectB);
    expect((await a.messages()).map((m) => m.subject)).toEqual([subjectA]);
    expect((await b.messages()).map((m) => m.subject)).toEqual([subjectB]);
    expect((await a.messages(TO)).map((m) => m.subject)).toEqual([subjectA]);
    expect((await b.messages(TO)).map((m) => m.subject)).toEqual([subjectB]);
    expect(await a.messages("nobody@test.local")).toEqual([]);
  }, 30_000);

  it("a message sent without SMTP auth reaches Mailpit but is visible to neither capture", async () => {
    const ids = await vi.waitFor(
      async () => {
        const found = await findAnyTag(a.httpUrl, subjectNoAuth);
        if (found.length !== 1)
          throw new Error(
            `untagged message not in Mailpit yet (${found.length})`
          );
        return found;
      },
      { timeout: 5_000, interval: 100 }
    );
    noAuthId = ids[0];
    expect((await a.messages(TO)).map((m) => m.subject)).not.toContain(
      subjectNoAuth
    );
    expect((await b.messages(TO)).map((m) => m.subject)).not.toContain(
      subjectNoAuth
    );
    expect((await a.messages()).map((m) => m.subject)).toEqual([subjectA]);
    expect((await b.messages()).map((m) => m.subject)).toEqual([subjectB]);
  }, 30_000);

  it("clear() of one capture deletes only its own messages and leaves the other capture's message", async () => {
    await a.waitFor(TO);
    await b.waitFor(TO);
    await a.clear();
    expect(await a.messages()).toEqual([]);
    expect((await b.messages()).map((m) => m.subject)).toEqual([subjectB]);
    expect((await b.messages(TO)).map((m) => m.subject)).toEqual([subjectB]);
  }, 30_000);
});
