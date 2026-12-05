/**
 * Upload requests that hang or block the API, run against the API in a child process (with
 * the in-process API such a test would hang or block the test runner itself). The deadlines
 * detect hangs and a blocked event loop; they do not order anything.
 *
 * Intended behaviour:
 * - an upload whose destination folder cannot be prepared ends with an error response, and no
 *   rejection is left unhandled;
 * - a large CSV upload without line breaks is answered (refused or parsed) within seconds, and
 *   other requests are still answered meanwhile.
 *
 * Requests are sent with an editor's session, so the tests keep failing for their own reason
 * once the routes require a login.
 */
import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  fetchWithDeadline,
  startChildApi,
  withDeadline,
  type ChildApi,
} from "../../support/child-api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { DataImportStatus } from "../../support/factories";

const FIFTY_MB = 50 * 1024 * 1024;
const LOGIN = `mutation authLogin($scope: String!, $email: EmailAddress!, $password: String!) {
  authLogin(scope: $scope, email: $email, password: $password) { tokens { access { token } } }
}`;

async function editorToken(child: ChildApi): Promise<string> {
  const { editor } = getBaseline().users;
  const res = await fetchWithDeadline(
    `${child.url}/graphql`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: LOGIN,
        variables: {
          scope: "backend",
          email: editor.email,
          password: editor.password,
        },
      }),
    },
    10_000
  );
  const token = JSON.parse(res.body ?? "{}")?.data?.authLogin?.tokens?.access
    ?.token;
  if (!token) throw new Error(`login in the child API failed: ${res.body}`);
  return token;
}

const uploadForm = (
  field: string,
  content: Buffer,
  filename: string,
  type: string,
  fields: Record<string, string>
) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append(field, new Blob([new Uint8Array(content)], { type }), filename);
  return form;
};

const pause = (ms: number) =>
  withDeadline(new Promise<never>(() => undefined), ms);

describe("uploads that hang or block the API (child process)", () => {
  it("an /image upload whose upload folder cannot be created answers with an error within 5 s and leaves no unhandled rejection", async () => {
    const child = await startChildApi();
    const token = await editorToken(child);
    // the upload folder is public/img/<UTC year>/<UTC month>: a plain file where the year folder belongs makes mkdir fail
    const now = new Date();
    mkdirSync(join(child.cwd, "public/img"), { recursive: true });
    writeFileSync(
      join(child.cwd, "public/img", String(now.getUTCFullYear())),
      "not a folder"
    );
    const { editor } = getBaseline().users;

    const res = await fetchWithDeadline(
      `${child.url}/image`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: uploadForm(
          "image",
          Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]),
          "a.jpg",
          "image/jpeg",
          { ownerId: String(editor.id) }
        ),
      },
      5_000
    );
    const unhandled = await child.waitForOutput(/unhandled ?rejection/i, 1_000);
    await child.stop();

    expect(res.timedOut).toBe(false);
    expect(res.response?.status).toBeGreaterThanOrEqual(400);
    expect(unhandled).toBe(false);
  }, 90_000);

  it("a 50 MB CSV without line breaks posted to /import is answered within 15 s, and a GraphQL query sent meanwhile within 5 s", async () => {
    const child = await startChildApi();
    const token = await editorToken(child);
    const { editor } = getBaseline().users;
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.id,
      lang: "en",
    });

    let uploadDone = false;
    const uploadRequest = fetchWithDeadline(
      `${child.url}/import`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: uploadForm(
          "file",
          Buffer.alloc(FIFTY_MB),
          "huge.csv",
          "text/csv",
          {
            ownerId: String(editor.id),
            connectWith: JSON.stringify({
              dataImports: { connect: { id: imp.id } },
            }),
          }
        ),
      },
      15_000
    ).finally(() => {
      uploadDone = true;
    });

    const probeTimeouts: number[] = [];
    for (let i = 0; i < 5 && !uploadDone; i += 1) {
      await pause(2_000);
      if (uploadDone) break;
      const probe = await fetchWithDeadline(
        `${child.url}/graphql`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: "{ events { totalCount } }" }),
        },
        5_000
      );
      if (probe.timedOut) probeTimeouts.push(i);
    }
    const upload = await uploadRequest;
    await child.stop();

    expect(probeTimeouts).toEqual([]);
    expect(upload.timedOut).toBe(false);
  }, 90_000);
});

describe("a CSV whose first row has no end (child process)", () => {
  it("a valid header followed by 2 MiB without a line break is answered within 5 s with errors, no file and no File row, and the long row is not parsed", async () => {
    const child = await startChildApi();
    const token = await editorToken(child);
    const { editor } = getBaseline().users;
    const imp = await getFactories().dataImport({
      status: DataImportStatus.CREATED,
      ownerId: editor.id,
      lang: "en",
    });

    const res = await fetchWithDeadline(
      `${child.url}/import`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: uploadForm(
          "file",
          Buffer.from(
            "Event ID;Title (EN);Description (EN);Dates (ISO);Organiser;Event type\n" +
              "a".repeat(2 * 1024 * 1024)
          ),
          "long.csv",
          "text/csv",
          {
            ownerId: String(editor.id),
            connectWith: JSON.stringify({
              dataImports: { connect: { id: imp.id } },
            }),
          }
        ),
      },
      5_000
    );
    await child.stop();

    expect(res.timedOut).toBe(false);
    expect(res.response?.status).toBe(200);
    const body = JSON.parse(res.body ?? "{}");
    expect(body.file).toBeNull();
    expect(body.initialParseResult.errors.length).toBeGreaterThan(0);
    // the parse reads only the first MiB up to its last line break, here the header: the 2 MiB row
    // is never read (without that cap it would be parsed and quoted in an "Invalid row" error)
    expect(body.initialParseResult.errors).toEqual(["No data row(s) found"]);
    expect(body.initialParseResult.log).toEqual(["Parsed first 0 rows"]);
    expect(await testDbFileCount()).toBe(0);
  }, 90_000);
});

const testDbFileCount = () => testDb().file.count();
