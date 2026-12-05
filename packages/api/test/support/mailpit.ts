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
 * Tag lock: the keeper itself is the first message of a fresh, empty tag, so it is exposed to the
 * same prune while it is stored (Mailpit creates the tag and links the message in separate
 * steps). A probe with other clients deleting in a loop lost 4–33 % of fresh-tag keepers (stored
 * with `Tags: []`, or rejected with SMTP 451 and stored untagged); re-tagging such a keeper runs
 * into the same window with the same odds. So the keeper's SMTP send and every delete of this
 * client (`clear`, `clearAll`, `deleteMessagesById`) hold one lock shared by all worker processes
 * of the run (`withTagLock`, a directory per Mailpit address): no prune can run while a fresh tag
 * is being created. Mailpit answers SMTP only after the message and its tag link are stored, so
 * the lock covers the send until it settles. Every Mailpit delete must go through this module.
 *
 * Start-up: image pinned (MAILPIT_IMAGE), wait-strategy timeout MAILPIT_STARTUP_TIMEOUT_MS,
 * one logged retry of the container start (support/startup.ts). Testcontainers' own wait for
 * Docker to bind the ports is a fixed 30 s (not configurable); the retry covers it.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import nodemailer from "nodemailer";
import {
  GenericContainer,
  Wait,
  type StartedTestContainer,
} from "testcontainers";
import {
  STARTUP_LABEL,
  attemptId,
  firstLine,
  removeContainersByLabel,
  startWithRetry,
} from "./startup";

/** What global/mail.global-setup.ts provides to the workers: the run's Mailpit, or its start-up error. */
export type ProvidedMailpit =
  | { host: string; smtpPort: number; httpUrl: string }
  | { error: string };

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
export function providedMailpitOrThrow(
  mp: ProvidedMailpit | undefined
): Exclude<ProvidedMailpit, { error: string }> {
  if (!mp)
    throw new Error(
      "[mail] no Mailpit provided – is globalSetup global/mail.global-setup.ts configured for this project?"
    );
  if ("error" in mp)
    throw new Error(
      `[mail] Mailpit failed to start in global setup: ${mp.error}`
    );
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

/** Longest wait for the tag lock. It is held for one SMTP send or one delete (milliseconds); a
 * holder that never releases it (crashed while holding) makes the waiter fail with its pid. */
export const TAG_LOCK_WAIT_MS = 30_000;

/** The tag lock's directory for one Mailpit (shared by all worker processes of the run). */
export function tagLockPath(httpUrl: string): string {
  const u = new URL(httpUrl);
  return join(tmpdir(), `cm-mailpit-tag-lock-${u.hostname}-${u.port}`);
}

const pidState = (pid: number): string => {
  try {
    process.kill(pid, 0);
    return "alive";
  } catch (err) {
    return (err as { code?: string } | null)?.code === "EPERM"
      ? "alive"
      : "gone";
  }
};

/**
 * Runs `fn` while holding the tag lock of this Mailpit: no delete (and so no tag prune) of any
 * client runs while a keeper opens a fresh tag. `mkdir` is the atomic step across processes.
 */
export async function withTagLock<T>(
  httpUrl: string,
  fn: () => Promise<T>
): Promise<T> {
  const dir = tagLockPath(httpUrl);
  const deadline = performance.now() + TAG_LOCK_WAIT_MS;
  for (;;) {
    try {
      await mkdir(dir);
      break;
    } catch (err) {
      if ((err as { code?: string } | null)?.code !== "EEXIST") throw err;
    }
    if (performance.now() > deadline) {
      const holder =
        Number(await readFile(join(dir, "pid"), "utf8").catch(() => "")) || 0;
      const who = holder
        ? `pid ${holder} (${pidState(holder)})`
        : "an unknown holder";
      throw new Error(
        `mail tag lock ${dir} still held by ${who} after ${TAG_LOCK_WAIT_MS} ms`
      );
    }
    await sleep(5);
  }
  try {
    await writeFile(join(dir, "pid"), String(process.pid));
    return await fn();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Deletes the given Mailpit messages under the tag lock (the only way a test may delete mail directly). */
export async function deleteMessagesById(
  httpUrl: string,
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  await withTagLock(httpUrl, async () => {
    const res = await fetch(`${httpUrl}/api/v1/messages`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ IDs: ids }),
    });
    if (!res.ok)
      throw new Error(`mailpit DELETE /api/v1/messages: HTTP ${res.status}`);
  });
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
  const host =
    container.getHost() === "localhost" ? "127.0.0.1" : container.getHost();
  const httpUrl = `http://${host}:${container.getMappedPort(8025)}`;
  // a lock left behind by a crashed earlier run on the same port (no worker runs yet)
  await rm(tagLockPath(httpUrl), { recursive: true, force: true });
  return {
    container,
    host,
    smtpPort: container.getMappedPort(1025),
    httpUrl,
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
  waitFor(
    to: string,
    opts?: { count?: number; timeoutMs?: number }
  ): Promise<CapturedMail[]>;
  /** Deletes this client's messages except the keeper. */
  clear(): Promise<void>;
  /** Deletes all of this client's messages, the keeper too (only when the client is done). */
  clearAll(): Promise<void>;
  /**
   * Sends the keeper with this client's tag as SMTP user (under the tag lock) and waits until it
   * is visible under the tag; throws if it is not within `timeoutMs`, saying where the keeper
   * ended up (the caller retries once, logged).
   */
  startKeeper(
    smtp: { host: string; port: number },
    timeoutMs?: number
  ): Promise<void>;
}

/** Mail client limited to the messages tagged `tag` (= the SMTP username they were sent with). */
export function mailClient(httpUrl: string, tag: string): MailClient {
  if (!/^[a-z0-9-]+$/.test(tag))
    throw new Error(`mail tag must be [a-z0-9-]: ${tag}`);
  const query = encodeURIComponent(`tag:"${tag}"`);

  const api = async (path: string, init?: RequestInit) => {
    const res = await fetch(`${httpUrl}${path}`, init);
    if (!res.ok)
      throw new Error(
        `mailpit ${init?.method ?? "GET"} ${path}: HTTP ${res.status}`
      );
    return res;
  };

  /** The parts of a Mailpit message summary that are read here. */
  interface MailpitRow {
    ID: string;
    From?: { Address?: string };
    To?: { Address?: string }[];
    Subject?: string;
    Tags?: string[];
  }
  const sentTo = (m: MailpitRow, to: string) =>
    (m.To ?? []).some(
      (r) => String(r.Address).toLowerCase() === to.toLowerCase()
    );
  const isKeeper = (m: MailpitRow) => sentTo(m, KEEPER_TO);

  /** Summary rows of this tag, newest first, keeper included. */
  const tagRows = async (): Promise<MailpitRow[]> => {
    const list = (await (
      await api(`/api/v1/search?query=${query}&limit=500`)
    ).json()) as { messages?: MailpitRow[] };
    return (list.messages ?? []).filter((m) => (m.Tags ?? []).includes(tag));
  };

  const messages = async (to?: string): Promise<CapturedMail[]> => {
    const rows = (await tagRows()).filter(
      (m) => !isKeeper(m) && (!to || sentTo(m, to))
    );
    const out: CapturedMail[] = [];
    for (const m of rows.reverse()) {
      const full = (await (await api(`/api/v1/message/${m.ID}`)).json()) as {
        Text?: string;
      };
      out.push({
        id: m.ID,
        from: m.From?.Address ?? "",
        to: (m.To ?? []).map((r) => r.Address ?? ""),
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
        if (performance.now() > deadline)
          throw new Error(
            `mail: expected ${count} message(s) to ${to}, got ${got.length}`
          );
        await new Promise((ok) => setTimeout(ok, 100));
      }
    },
    clear: async () => {
      // by ID, keeper spared: the tag keeps a message and is never pruned
      const ids = (await tagRows())
        .filter((m) => !isKeeper(m))
        .map((m) => m.ID);
      await deleteMessagesById(httpUrl, ids);
    },
    clearAll: async () => {
      await withTagLock(httpUrl, () =>
        api(`/api/v1/search?query=${query}`, { method: "DELETE" })
      );
    },
    startKeeper: async (smtp, timeoutMs = 5_000) => {
      const subject = `keeper ${tag}`; // unique: the keeper can be found even when it lost its tag
      /** Where the keeper ended up, for the error message. */
      const whereIsKeeper = async (): Promise<string> => {
        const found = (await (
          await api(
            `/api/v1/search?query=${encodeURIComponent(`subject:"${subject}"`)}&limit=50`
          )
        ).json()) as { messages?: MailpitRow[] };
        const rows = (found.messages ?? []).filter(
          (m) => m.Subject === subject
        );
        if (rows.length === 0) return "not in Mailpit";
        return `${rows.length} stored, tags ${rows.map((m) => JSON.stringify(m.Tags ?? [])).join(" ")}`;
      };
      const transport = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: false,
        auth: { user: tag, pass: "x" },
      });
      try {
        // the send settles only after Mailpit stored the message and linked its tag
        await withTagLock(httpUrl, () =>
          transport.sendMail({
            from: "noreply@test.local",
            to: KEEPER_TO,
            subject,
            text: `keeps the tag ${tag} from running empty`,
          })
        );
      } catch (err) {
        throw new Error(
          `mail keeper send under tag ${tag} failed (${firstLine(err)}); keeper: ${await whereIsKeeper()}`
        );
      } finally {
        transport.close();
      }
      const deadline = performance.now() + timeoutMs;
      while (!(await tagRows()).some(isKeeper)) {
        if (performance.now() > deadline)
          throw new Error(
            `mail keeper not visible under tag ${tag} after ${timeoutMs} ms; keeper: ${await whereIsKeeper()}`
          );
        await new Promise((ok) => setTimeout(ok, 100));
      }
    },
  };
}
