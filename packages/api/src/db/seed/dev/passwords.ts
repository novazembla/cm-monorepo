/**
 * Password file of the seed: sets the passwords of the four role logins
 * (administrator@user.com, editor@user.com, contributor@user.com, user@user.com).
 *
 *   { "administrator@user.com": "…", "editor@user.com": "…", "contributor@user.com": "…", "user@user.com": "…" }
 *
 * Mandatory for the staging seed, optional for the dev seed. Passed with `--passwords <file>` or
 * the environment variable SEED_PASSWORDS_FILE. The file is read and checked before the seed
 * touches the database; its contents are never logged.
 */
import { readFileSync } from "node:fs";

export const PASSWORD_FILE_EMAILS = [
  "administrator@user.com",
  "editor@user.com",
  "contributor@user.com",
  "user@user.com",
] as const;

/** the server requires at least ten characters (docs/rules/auth.md, "Passwords") */
export const MIN_PASSWORD_LENGTH = 10;

/** Path of the password file from `--passwords <file>`, `--passwords=<file>` or SEED_PASSWORDS_FILE. */
export function passwordFileFrom(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const i = argv.findIndex(
    (a) => a === "--passwords" || a.startsWith("--passwords=")
  );
  if (i >= 0) {
    const value = argv[i].includes("=")
      ? argv[i].slice("--passwords=".length)
      : argv[i + 1];
    if (!value || value.startsWith("--"))
      throw new Error("[dev-seed] --passwords needs the path of the file");
    return value;
  }
  return env.SEED_PASSWORDS_FILE || undefined;
}

/** Reads and checks the password file; throws with a message that names the problem but no password. */
export function loadPasswordFile(path: string): Record<string, string> {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    throw new Error(`[dev-seed] password file "${path}" cannot be read`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`[dev-seed] password file "${path}" is not valid JSON`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new Error(
      `[dev-seed] password file "${path}" must hold one JSON object: { "<email>": "<password>", … }`
    );

  const entries = parsed as Record<string, unknown>;
  const allowed = new Set<string>(PASSWORD_FILE_EMAILS);
  const unknown = Object.keys(entries).filter((k) => !allowed.has(k));
  const missing = PASSWORD_FILE_EMAILS.filter((e) => !(e in entries));
  const tooShort = PASSWORD_FILE_EMAILS.filter(
    (e) =>
      e in entries &&
      (typeof entries[e] !== "string" ||
        (entries[e] as string).length < MIN_PASSWORD_LENGTH)
  );
  const problems = [
    missing.length && `missing: ${missing.join(", ")}`,
    unknown.length && `unknown entries: ${unknown.join(", ")}`,
    tooShort.length &&
      `not a text of at least ${MIN_PASSWORD_LENGTH} characters: ${tooShort.join(", ")}`,
  ].filter(Boolean);
  if (problems.length)
    throw new Error(
      `[dev-seed] password file "${path}": ${problems.join("; ")}`
    );

  return Object.fromEntries(
    PASSWORD_FILE_EMAILS.map((e) => [e, entries[e] as string])
  );
}
