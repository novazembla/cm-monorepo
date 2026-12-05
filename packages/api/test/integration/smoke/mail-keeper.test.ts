/**
 * Smoke: the keeper message of a mail capture in the shared Mailpit.
 * Mailpit deletes every tag without messages whenever any client deletes mail; a mail stored at
 * that moment under an emptied tag loses its tag and is never seen. The keeper keeps each
 * capture's tag non-empty. Here a second capture sends and clears in a loop (each clear makes
 * Mailpit prune unused tags) while the first one clears, sends and waits ~200 times: no mail may
 * go missing. And the keeper stays hidden: clear() spares it, messages()/waitFor() never return it.
 * Sent directly with nodemailer (no API needed).
 *
 * Targets (file › function):
 * - packages/api/test/support/mail.ts › startMailCapture
 * - packages/api/test/support/mailpit.ts › mailClient (messages, waitFor, clear, clearAll, startKeeper)
 */
import nodemailer from "nodemailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { KEEPER_TO } from "../../support/mailpit";

const ROUNDS = 200;

let a: MailCapture;
let b: MailCapture;

const transportOf = (c: MailCapture) =>
  nodemailer.createTransport({
    host: c.smtp.host,
    port: c.smtp.port,
    secure: false,
    auth: { user: c.apiConfig.smtp.user, pass: "x" },
  });

/** Every message in Mailpit under the capture's tag, keeper included (raw search). */
async function rawTagged(
  c: MailCapture
): Promise<{ ID: string; To: { Address: string }[] }[]> {
  const query = encodeURIComponent(`tag:"${c.apiConfig.smtp.user}"`);
  const res = await fetch(
    `${c.httpUrl}/api/v1/search?query=${query}&limit=500`
  );
  if (!res.ok) throw new Error(`mailpit search: HTTP ${res.status}`);
  return (
    (
      (await res.json()) as {
        messages?: { ID: string; To: { Address: string }[] }[];
      }
    ).messages ?? []
  );
}

describe("smoke: mail capture keeper in the shared Mailpit", () => {
  beforeAll(async () => {
    a = await startMailCapture();
    b = await startMailCapture();
  }, 60_000);

  afterAll(async () => {
    await a?.stop();
    await b?.stop();
  });

  it("the keeper is in Mailpit under the capture's tag, but clear() spares it and messages()/waitFor() never return it", async () => {
    const ta = transportOf(a);
    try {
      await ta.sendMail({
        from: "noreply@test.local",
        to: "keeper-smoke@test.local",
        subject: "one",
        text: "one",
      });
    } finally {
      ta.close();
    }
    expect(
      (await a.waitFor("keeper-smoke@test.local")).map((m) => m.subject)
    ).toEqual(["one"]);
    expect((await a.messages()).map((m) => m.subject)).toEqual(["one"]);

    await a.clear();
    expect(await a.messages()).toEqual([]);
    expect(await a.messages(KEEPER_TO)).toEqual([]);
    await expect(a.waitFor(KEEPER_TO, { timeoutMs: 300 })).rejects.toThrow(
      "expected 1 message(s)"
    );
    const raw = await rawTagged(a);
    expect(raw.map((m) => m.To.map((r) => r.Address))).toEqual([[KEEPER_TO]]);
  });

  it(`no mail goes missing while another capture keeps deleting mail (${ROUNDS} clear-then-send rounds)`, async () => {
    const ta = transportOf(a);
    const tb = transportOf(b);
    let stop = false;
    let bRounds = 0;
    const other = (async () => {
      while (!stop) {
        await tb.sendMail({
          from: "noreply@test.local",
          to: "other@test.local",
          subject: `b${bRounds}`,
          text: "b",
        });
        await b.clear();
        bRounds += 1;
      }
    })();

    const missing: string[] = [];
    try {
      for (let i = 0; i < ROUNDS; i++) {
        await a.clear();
        const subject = `a${i}`;
        await ta.sendMail({
          from: "noreply@test.local",
          to: "round@test.local",
          subject,
          text: subject,
        });
        const got = await a
          .waitFor("round@test.local", { timeoutMs: 2_000 })
          .catch(() => []);
        if (!got.some((m) => m.subject === subject)) missing.push(subject);
      }
    } finally {
      stop = true;
      await other;
      ta.close();
      tb.close();
    }

    expect(bRounds).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  }, 60_000);
});
