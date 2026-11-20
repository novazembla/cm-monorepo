/**
 * Mailpit container and a per-file mail client (no vitest imports: used by the integration
 * globalSetup `global/mail.global-setup.ts` and by `mail.ts` in the workers).
 *
 *   const mp = await startMailpit();                      // once per integration run (global setup)
 *   const client = mailClient(mp.httpUrl, "cmmail-…");   // one tag per test file
 *   await client.messages("editor@test.local"); await client.clear();
 *
 * Isolation: Mailpit runs with `MP_TAGS_USERNAME=true`, so every message is tagged with the
 * SMTP username it was sent with. Each test file sends with its own username (mail.ts puts it
 * into `apiConfig.smtp.user`), and the client reads and deletes only messages with that tag
 * (`/api/v1/search?query=tag:"…"`). Files that send to the same address therefore never see
 * each other's mail. A message sent without SMTP auth gets no tag and is invisible to every
 * file (fails closed, never leaks).
 *
 * Keeper: Mailpit deletes every tag that has no messages whenever ANY client deletes mail
 * (`pruneUnusedTags`). If that happens while a message of an emptied tag is being stored, the
 * message keeps a link to the deleted tag and shows no tag – invisible, a lost mail. So every
 * client keeps one message of its own (`startKeeper`, to KEEPER_TO) for its whole life: its tag
 * never runs empty and is never pruned. `messages`/`waitFor` never return the keeper and
 * `clear()` spares it; `clearAll()` (file teardown) deletes it too. The container runs with
 * `MP_MAX_MESSAGES=0` (Mailpit's default deletes the oldest messages beyond 500 – the keepers).
 *
 * Start-up: image pinned (MAILPIT_IMAGE), wait-strategy timeout MAILPIT_STARTUP_TIMEOUT_MS,
 * one logged retry of the container start (support/startup.ts). Testcontainers' own wait for
 * Docker to bind the ports is a fixed 30 s (not configurable); the retry covers it.
 */
import nodemailer from "nodemailer";
import { GenericContainer, Wait, type StartedTestContainer } from "testcontainers";
import { STARTUP_LABEL, attemptId, removeContainersByLabel, startWithRetry } from "./startup";

/** What global/mail.global-setup.ts provides to the workers: the run's Mailpit, or its start-up error. */
export type ProvidedMailpit = { host: string; smtpPort: number; httpUrl: string } | { error: string };

declare module "vitest" {
  export interface ProvidedContext {
    /** Set by global/mail.global-setup.ts: the run's Mailpit, or its start-up error. */
    mailpit: ProvidedMailpit;
  }
}

/**
 * The check startMailCapture() (mail.ts) applies to the provided value: returns the running
 * Mailpit, or throws – so only files that capture mail fail when the global setup could not
 * start the container. Exported for the rig test of that path.
 */
export function providedMailpitOrThrow(mp: ProvidedMailpit | undefined): Exclude<ProvidedMailpit, { error: string }> {
  if (!mp) throw new Error("[mail] no Mailpit provided – is globalSetup global/mail.global-setup.ts configured for this project?");
  if ("error" in mp) throw new Error(`[mail] Mailpit failed to start in global setup: ${mp.error}`);
  return mp;
}

export const MAILPIT_IMAGE = "axllent/mailpit:v1.34.0";
export const MAILPIT_STARTUP_TIMEOUT_MS = 90_000;

export interface CapturedMail {
  id: string;
  from: string;
  to: string[];
  subject: string;
  /** Plain-text body (fetched per message). */
  text: string;
}

export interface RunningMailpit {
  container: StartedTestContainer;
  host: string;
  smtpPort: number;
  /** Mailpit's HTTP API base, e.g. http://127.0.0.1:55001 */
  httpUrl: string;
  stop(): Promise<void>;
}

export async function startMailpit(): Promise<RunningMailpit> {
  let attempt = "";
  const container = await startWithRetry(
    "mailpit container",
    (n) => {
      attempt = attemptId("mailpit", n);
      return new GenericContainer(MAILPIT_IMAGE)
        .withExposedPorts(1025, 8025)
        .withEnvironment({
          MP_SMTP_AUTH_ACCEPT_ANY: "true",
          MP_SMTP_AUTH_ALLOW_INSECURE: "true",
          MP_DISABLE_VERSION_CHECK: "true",
          MP_TAGS_USERNAME: "true",
          MP_MAX_MESSAGES: "0", // no pruning of the oldest messages (they are the keepers)
        })
        .withLabels({ [STARTUP_LABEL]: attempt })
        .withWaitStrategy(Wait.forHttp("/livez", 8025))
        .withStartupTimeout(MAILPIT_STARTUP_TIMEOUT_MS)
        .start();
    },
    { cleanup: () => removeContainersByLabel(attempt) }
  );
  const host = container.getHost() === "localhost" ? "127.0.0.1" : container.getHost();
  return {
    container,
    host,
    smtpPort: container.getMappedPort(1025),
    httpUrl: `http://${host}:${container.getMappedPort(8025)}`,
    stop: async () => {
      await container.stop();
    },
  };
}

/** Recipient of the keeper message (never a recipient a test uses). */
export const KEEPER_TO = "mail-keeper@keeper.test.local";

export interface MailClient {
  /** Messages of this client's tag, oldest first, without the keeper; `to` filters by recipient (case-insensitive). */
  messages(to?: string): Promise<CapturedMail[]>;
  waitFor(to: string, opts?: { count?: number; timeoutMs?: number }): Promise<CapturedMail[]>;
  /** Deletes this client's messages except the keeper. */
  clear(): Promise<void>;
  /** Deletes all of this client's messages, the keeper too (only when the client is done). */
  clearAll(): Promise<void>;
  /**
   * Sends the keeper with this client's tag as SMTP user and waits until it is visible under the
   * tag; throws if it is not within `timeoutMs` (the caller retries once, logged).
   */
  startKeeper(smtp: { host: string; port: number }, timeoutMs?: number): Promise<void>;
}

/** Mail client limited to the messages tagged `tag` (= the SMTP username they were sent with). */
export function mailClient(httpUrl: string, tag: string): MailClient {
  if (!/^[a-z0-9-]+$/.test(tag)) throw new Error(`mail tag must be [a-z0-9-]: ${tag}`);
  const query = encodeURIComponent(`tag:"${tag}"`);

  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${httpUrl}${path}`, init);
    if (!res.ok) throw new Error(`mailpit ${init?.method ?? "GET"} ${path}: HTTP ${res.status}`);
    return res;
  };

  const sentTo = (m: any, to: string) => (m.To ?? []).some((r: any) => String(r.Address).toLowerCase() === to.toLowerCase());
  const isKeeper = (m: any) => sentTo(m, KEEPER_TO);

  /** Summary rows of this tag, newest first, keeper included. */
  const tagRows = async (): Promise<any[]> => {
    const list: any = await (await api(`/api/v1/search?query=${query}&limit=500`)).json();
    return (list.messages ?? []).filter((m: any) => (m.Tags ?? []).includes(tag));
  };

  const messages = async (to?: string): Promise<CapturedMail[]> => {
    const rows = (await tagRows()).filter((m: any) => !isKeeper(m) && (!to || sentTo(m, to)));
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

  return {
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
      // by ID, keeper spared: the tag keeps a message and is never pruned
      const ids = (await tagRows()).filter((m: any) => !isKeeper(m)).map((m: any) => m.ID);
      if (ids.length === 0) return;
      await api(`/api/v1/messages`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ IDs: ids }) });
    },
    clearAll: async () => {
      await api(`/api/v1/search?query=${query}`, { method: "DELETE" });
    },
    startKeeper: async (smtp, timeoutMs = 5_000) => {
      const transport = nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: false, auth: { user: tag, pass: "x" } });
      try {
        await transport.sendMail({ from: "noreply@test.local", to: KEEPER_TO, subject: "keeper", text: `keeps the tag ${tag} from running empty` });
      } finally {
        transport.close();
      }
      const deadline = performance.now() + timeoutMs;
      while (!(await tagRows()).some(isKeeper)) {
        if (performance.now() > deadline) throw new Error(`mail keeper not visible under tag ${tag} after ${timeoutMs} ms`);
        await new Promise((ok) => setTimeout(ok, 100));
      }
    },
  };
}
