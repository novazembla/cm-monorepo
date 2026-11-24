/**
 * Integration globalSetup (main process, once per Vitest run): one Mailpit container for the
 * whole run (support/mailpit.ts – pinned image, explicit start-up timeout, one logged retry of
 * the start). provide("mailpit") gives the workers its SMTP and HTTP ports; each test file
 * reads only its own messages (support/mail.ts, per-file SMTP username = Mailpit tag).
 * If the start fails twice, the error is provided instead of thrown: only the files that call
 * startMailCapture() fail (with that error), the rest of the integration run goes on.
 * Teardown stops the container (Ryuk reaps it if the run crashes).
 */
import type { TestProject } from "vitest/node";
import { firstLine } from "../support/startup";
import { startMailpit } from "../support/mailpit";

export default async function setup(project: TestProject) {
  const started = Date.now();
  try {
    const mp = await startMailpit();
    project.provide("mailpit", {
      host: mp.host,
      smtpPort: mp.smtpPort,
      httpUrl: mp.httpUrl,
    });
    if (process.env.CM_TEST_VERBOSE)
      console.log(`[mail.global-setup] Mailpit in ${Date.now() - started} ms`);
    return async () => {
      await mp.stop();
    };
  } catch (err) {
    console.error(
      `[mail.global-setup] Mailpit did not start: ${firstLine(err)}`
    );
    project.provide("mailpit", { error: firstLine(err) });
    return undefined;
  }
}
