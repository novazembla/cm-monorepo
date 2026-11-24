/**
 * Mail capture with Mailpit, for tests of password-reset and verification mails.
 *
 *   const mail = await startMailCapture();                       // once per file, BEFORE startTestApi
 *   const api = await startTestApi({ config: mail.apiConfig });  // the API's SMTP transport points at Mailpit
 *   await api.gql(passwordRequestMutation, { scope: "backend", email: "editor@test.local" });
 *   const [msg] = await mail.waitFor("editor@test.local");       // polls until 1 message arrived (default 5 s)
 *   msg.subject; msg.text; msg.to                                 // ["editor@test.local"]
 *   await mail.messages("nobody@test.local")                      // [] – everything this file sent to that address
 *   await mail.messages()                                        // all messages of this file
 *   await mail.clear();                                          // delete this file's messages (e.g. in beforeEach)
 *
 * One Mailpit container per integration run (globalSetup `global/mail.global-setup.ts`, pinned
 * image, explicit start-up timeout, one logged retry of the start – see support/mailpit.ts).
 * Every startMailCapture() call gets its own SMTP username (`apiConfig.smtp.user`); Mailpit
 * tags each message with it, and `messages`/`waitFor`/`clear` only see this file's tag. So
 * files that run at the same time and send to the same address stay separated, exactly as
 * with one container per file. If the container could not be started, startMailCapture()
 * throws "Mailpit failed to start in global setup: …" (only the mail files fail).
 *
 * Keeper: startMailCapture() sends one keeper message with the file's tag (to KEEPER_TO) and
 * waits for it, so the tag never runs empty – Mailpit prunes empty tags on every delete of any
 * file, and a mail stored at that moment loses its tag and is never seen (mailpit.ts). The
 * keeper opens a fresh tag, so its send and every delete hold one lock shared by all workers
 * (mailpit.ts › withTagLock). One logged start-up retry if the keeper does not appear.
 * `messages`/`waitFor` never return it, `clear()` spares it; the file teardown deletes it.
 *
 * Opting in: `services/serviceEmail.ts` creates its nodemailer transport at IMPORT time
 * from `getApiConfig().smtp`. startTestApi applies `config` before it imports the app,
 * so `startTestApi({ config: mail.apiConfig })` works – but only if it is the FIRST
 * startTestApi() call of the file (it is cached per file). Files without mail capture
 * keep TEST_ENV's unreachable SMTP (127.0.0.1:1); sendEmail() swallows the error.
 * Sending is not awaited by every caller, so always poll with waitFor(), never sleep.
 *
 * The container accepts any SMTP credentials and has the version check disabled; pulling the
 * image is the only network access besides loopback. This file's messages are deleted in its
 * afterAll (db.worker teardown); the container is stopped by the global teardown (Ryuk reaps
 * it after a crash).
 */
import { inject } from "vitest";
import { onFileTeardown } from "./db";
import {
  mailClient,
  providedMailpitOrThrow,
  type CapturedMail,
} from "./mailpit";
import { startWithRetry } from "./startup";

export { MAILPIT_IMAGE, type CapturedMail } from "./mailpit";

export interface MailCapture {
  smtp: { host: string; port: number };
  /** Pass to startTestApi({ config }) – sets smtp.host/port/secure and this file's SMTP user (the tag). */
  apiConfig: {
    smtp: { host: string; port: number; secure: boolean; user: string };
  };
  /** Mailpit's HTTP API base, e.g. http://127.0.0.1:55001 */
  httpUrl: string;
  messages(to?: string): Promise<CapturedMail[]>;
  waitFor(
    to: string,
    opts?: { count?: number; timeoutMs?: number }
  ): Promise<CapturedMail[]>;
  clear(): Promise<void>;
  stop(): Promise<void>;
}

let captures = 0;

export async function startMailCapture(): Promise<MailCapture> {
  const mp = providedMailpitOrThrow(inject("mailpit"));

  captures += 1;
  const tag = `cmmail-${process.env.VITEST_POOL_ID ?? "0"}-${process.pid}-${captures}-${Math.random().toString(36).slice(2, 8)}`;
  const client = mailClient(mp.httpUrl, tag);
  const smtp = { host: mp.host, port: mp.smtpPort };

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await client.clearAll();
  };
  onFileTeardown(stop);

  await startWithRetry(`mail keeper (${tag})`, () => client.startKeeper(smtp));

  return {
    smtp,
    apiConfig: { smtp: { ...smtp, secure: false, user: tag } },
    httpUrl: mp.httpUrl,
    messages: client.messages,
    waitFor: client.waitFor,
    clear: client.clear,
    stop,
  };
}
