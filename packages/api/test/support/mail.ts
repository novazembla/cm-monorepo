/**
 * Mail capture with Mailpit (Testcontainers GenericContainer), for tests of password-reset and verification mails.
 *
 *   const mail = await startMailCapture();                       // once per file, BEFORE startTestApi
 *   const api = await startTestApi({ config: mail.apiConfig });  // the API's SMTP transport points at Mailpit
 *   await api.gql(passwordRequestMutation, { scope: "backend", email: "editor@test.local" });
 *   const [msg] = await mail.waitFor("editor@test.local");       // polls until 1 message arrived (default 5 s)
 *   msg.subject; msg.text; msg.to                                 // ["editor@test.local"]
 *   await mail.messages("nobody@test.local")                      // [] – everything sent to that address so far
 *   await mail.messages()                                        // all messages
 *   await mail.clear();                                          // delete all (e.g. in beforeEach)
 *
 * Opting in: `services/serviceEmail.ts` creates its nodemailer transport at IMPORT time
 * from `getApiConfig().smtp`. startTestApi applies `config` before it imports the app,
 * so `startTestApi({ config: mail.apiConfig })` works – but only if it is the FIRST
 * startTestApi() call of the file (it is cached per file). Files without mail capture
 * keep TEST_ENV's unreachable SMTP (127.0.0.1:1); sendEmail() swallows the error.
 * Sending is not awaited by every caller, so always poll with waitFor(), never sleep.
 *
 * Image: MAILPIT_IMAGE (pinned tag, see the decisions log). Pulling it is the only network
 * access besides loopback; the container accepts any SMTP credentials (TEST_ENV sends
 * MAIL_USERNAME/MAIL_PASSWORD) and has the version check disabled. The container is
 * stopped in the file's afterAll (db.worker teardown); Ryuk reaps it after a crash.
 */
import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers";
import { onFileTeardown } from "./db";

export const MAILPIT_IMAGE = "axllent/mailpit:v1.34.0";

export interface CapturedMail {
  id: string;
  from: string;
  to: string[];
  subject: string;
  /** Plain-text body (fetched per message). */
  text: string;
}

export interface MailCapture {
  smtp: { host: string; port: number };
  /** Pass to startTestApi({ config }) – sets smtp.host/port/secure. */
  apiConfig: { smtp: { host: string; port: number; secure: boolean } };
  /** Mailpit's HTTP API base, e.g. http://127.0.0.1:55001 */
  httpUrl: string;
  messages(to?: string): Promise<CapturedMail[]>;
  waitFor(to: string, opts?: { count?: number; timeoutMs?: number }): Promise<CapturedMail[]>;
  clear(): Promise<void>;
  stop(): Promise<void>;
}

const host = (c: StartedTestContainer) => (c.getHost() === "localhost" ? "127.0.0.1" : c.getHost());

export async function startMailCapture(): Promise<MailCapture> {
  const container = await new GenericContainer(MAILPIT_IMAGE)
    .withExposedPorts(1025, 8025)
    .withEnvironment({
      MP_SMTP_AUTH_ACCEPT_ANY: "true",
      MP_SMTP_AUTH_ALLOW_INSECURE: "true",
      MP_DISABLE_VERSION_CHECK: "true",
    })
    .withWaitStrategy(Wait.forHttp("/livez", 8025))
    .start();
  const h = host(container);
  const smtp = { host: h, port: container.getMappedPort(1025) };
  const httpUrl = `http://${h}:${container.getMappedPort(8025)}`;

  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${httpUrl}${path}`, init);
    if (!res.ok) throw new Error(`mailpit ${init?.method ?? "GET"} ${path}: HTTP ${res.status}`);
    return res;
  };

  const messages = async (to?: string): Promise<CapturedMail[]> => {
    const list: any = await (await api("/api/v1/messages?limit=500")).json();
    const rows = (list.messages ?? []).filter(
      (m: any) => !to || (m.To ?? []).some((r: any) => String(r.Address).toLowerCase() === to.toLowerCase())
    );
    const out: CapturedMail[] = [];
    for (const m of rows.reverse()) {
      const full: any = await (await api(`/api/v1/message/${m.ID}`)).json();
      out.push({
        id: m.ID,
        from: m.From?.Address ?? "",
        to: (m.To ?? []).map((r: any) => r.Address),
        subject: m.Subject ?? "",
        text: full.Text ?? "",
      });
    }
    return out; // oldest first
  };

  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    await container.stop();
  };
  onFileTeardown(stop);

  return {
    smtp,
    apiConfig: { smtp: { ...smtp, secure: false } },
    httpUrl,
    messages,
    waitFor: async (to, opts = {}) => {
      const count = opts.count ?? 1;
      const deadline = performance.now() + (opts.timeoutMs ?? 5_000); // performance.now: unaffected by freezeDate()
      for (;;) {
        const got = await messages(to);
        if (got.length >= count) return got;
        if (performance.now() > deadline) throw new Error(`mail: expected ${count} message(s) to ${to}, got ${got.length}`);
        await new Promise((ok) => setTimeout(ok, 100));
      }
    },
    clear: async () => {
      await api("/api/v1/messages", { method: "DELETE" });
    },
    stop,
  };
}
