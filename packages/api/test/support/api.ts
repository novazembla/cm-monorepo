/**
 * In-process HTTP API for integration tests (test plan §3, 01 §10.1 #5).
 * Assembles Express + GraphQL through mountGraphQL() – never imports apps/api/src/index.ts and
 * never calls startApi() (no cron jobs). Listens on 127.0.0.1:<ephemeral>.
 *
 *   const api = await startTestApi();                 // once per file (cached; closed automatically in afterAll)
 *   const editor = await api.loginAs("editor");       // { accessToken, refreshCookie, user: { id, email } }
 *   const res = await api.gql(eventsQuery, { where: {} }, { as: editor });   // { status, data, errors, headers }
 *   const anon = await api.gql("query { events { totalCount } }");
 *   await api.gql(doc, vars, { token: "…" , cookie: "refreshToken=…" });   // explicit headers
 *   const up = await api.rest.importCsv({ importId: 7, ownerId: editor.user.id, csvPath, as: editor });
 *   const up2 = await api.rest.upload("/import", { file: { content: "a;b\n", filename: "x.csv", type: "text/csv" },
 *                                                 fields: { ownerId: 2, connectWith: { dataImports: { connect: { id: 7 } } } } });
 *   const dl = await api.rest.get("/exports/export-abc.xlsx");   // { status, headers, body: Buffer, text(), json() }
 *   api.url                                            // "http://127.0.0.1:54321"
 *   await api.close();                                 // optional; db.worker closes it in afterAll
 *
 * Options: startTestApi({ config: { …ApiConfigOverwrite } }) is applied with updateApiConfig
 * after packages/api/test/fixtures/site-config/culturemap.js (applied by default, as in production; `culturemapConfig: false` skips it).
 * The GraphQL rate limits are 1000 per minute in the test API (TEST_GRAPHQL_RATE_LIMIT, set between the two);
 * `startTestApi({ rateLimits: "production" })` leaves the config's own values (10 per minute) for the tests of the limits.
 * Docs (`doc`) may be a DocumentNode (e.g. from @culturemap/core) or a query string.
 */
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { print, type DocumentNode } from "graphql";
import { expectFound } from "./graphql-result";
import { getBaseline, onFileTeardown, testDb } from "./db";
import type { Role } from "./baseline";
import { REPO_ROOT } from "./paths";
import type { ApiConfigOverwrite } from "../../src/config";
import { TEST_GRAPHQL_RATE_LIMIT } from "./rate-limits";

export interface Session {
  accessToken: string;
  /** "refreshToken=<jwt>" – ready for a Cookie header. */
  refreshCookie: string;
  user: { id: number; email: string };
}

export interface RequestOptions {
  /** Sends `Authorization: Bearer <accessToken>` and the refresh cookie of this session. */
  as?: Session;
  token?: string;
  cookie?: string;
  headers?: Record<string, string>;
}

// biome-ignore lint/suspicious/noExplicitAny: the default is the untyped answer most tests read directly; a test that wants a typed answer names it (api.gql<T>, expectData<T>)
export interface GqlResult<T = any> {
  status: number;
  data: T | null | undefined;
  errors?: {
    message: string;
    extensions?: { code?: string; [k: string]: unknown };
    path?: (string | number)[];
  }[];
  headers: Headers;
  /** Raw Set-Cookie headers of the response. */
  setCookie: string[];
}

export interface RestResult {
  status: number;
  headers: Headers;
  body: Buffer;
  text(): string;
  // biome-ignore lint/suspicious/noExplicitAny: the default is the untyped body; a test that wants a typed body names it
  json<T = any>(): T;
}

export type UploadOrder = "fields-first" | "file-first";

export interface UploadFile {
  /** Read from disk … */
  path?: string;
  /** … or given inline. */
  content?: string | Buffer;
  filename?: string;
  type?: string;
}

export interface TestApi {
  url: string;
  // biome-ignore lint/suspicious/noExplicitAny: the default is the untyped answer most tests read directly; a test that wants a typed answer names it
  gql<T = any>(
    doc: DocumentNode | string,
    variables?: Record<string, unknown>,
    opts?: RequestOptions
  ): Promise<GqlResult<T>>;
  login(email: string, password: string): Promise<Session>;
  loginAs(role: Role): Promise<Session>;
  rest: {
    get(path: string, opts?: RequestOptions): Promise<RestResult>;
    post(
      path: string,
      body: { form?: Record<string, string>; json?: unknown } & RequestOptions
    ): Promise<RestResult>;
    /** `order`: "fields-first" (default, the helper's own order) or "file-first" (the admin app's order: the file part, then the fields). */
    upload(
      path: string,
      o: {
        field?: string;
        file: UploadFile;
        fields?: Record<string, unknown>;
        order?: UploadOrder;
      } & RequestOptions
    ): Promise<RestResult>;
    /** POST /import the way the SPA does it (file, ownerId, connectWith.dataImports.connect.id). */
    importCsv(
      o: {
        importId: number;
        ownerId?: number;
        csvPath?: string;
        content?: string;
        filename?: string;
        order?: UploadOrder;
      } & RequestOptions
    ): Promise<RestResult>;
  };
  close(): Promise<void>;
}

const LOGIN_MUTATION = /* GraphQL */ `
  mutation authLogin($scope: String!, $email: EmailAddress!, $password: String!) {
    authLogin(scope: $scope, email: $email, password: $password) {
      tokens { access { token expires } refresh { expires } preview { token expires } }
    }
  }
`;

const g = globalThis as { __cmTestApi?: Promise<TestApi> };

const buildHeaders = (
  opts: RequestOptions = {},
  extra: Record<string, string> = {}
) => {
  const h: Record<string, string> = { ...extra, ...(opts.headers ?? {}) };
  const token = opts.token ?? opts.as?.accessToken;
  if (token) h.authorization = `Bearer ${token}`;
  const cookie = [opts.as?.refreshCookie, opts.cookie]
    .filter(Boolean)
    .join("; ");
  if (cookie) h.cookie = cookie;
  return h;
};

const toRest = async (res: Response): Promise<RestResult> => {
  const body = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    headers: res.headers,
    body,
    text: () => body.toString("utf8"),
    json: () => JSON.parse(body.toString("utf8")),
  };
};

export interface StartTestApiOptions {
  config?: Record<string, unknown>;
  culturemapConfig?: boolean;
  rateLimits?: "production";
}

export function startTestApi(opts: StartTestApiOptions = {}): Promise<TestApi> {
  if (!g.__cmTestApi) g.__cmTestApi = boot(opts);
  return g.__cmTestApi;
}

async function boot(opts: StartTestApiOptions): Promise<TestApi> {
  const config = await import("../../src/config");
  if (opts.culturemapConfig !== false) {
    const cm = await import(
      resolve(REPO_ROOT, "packages/api/test/fixtures/site-config/culturemap.js")
    );
    config.updateApiConfig(cm.default);
  }
  if (opts.rateLimits !== "production")
    config.updateApiConfig({
      graphqlRateLimit: TEST_GRAPHQL_RATE_LIMIT,
    } as ApiConfigOverwrite);
  if (opts.config)
    config.updateApiConfig(opts.config as unknown as ApiConfigOverwrite);

  const appMod = await import("../../src/app");
  const serverMod = await import("../../src/server");
  const dbClient = await import("../../src/db/client");

  appMod.initializeExpressApp();
  appMod.app.get("/", (_req, res) => res.send("ok"));
  const graphql = await serverMod.mountGraphQL(appMod.app);
  appMod.addTerminatingErrorHandlingToApp();

  const http: Server = await new Promise((ok, fail) => {
    const s = appMod.app.listen(0, "127.0.0.1", (listenError?: Error) =>
      listenError ? fail(listenError) : ok(s)
    );
  });
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    http.closeAllConnections?.();
    await new Promise<void>((ok) => http.close(() => ok()));
    await graphql.stop();
    await dbClient.prismaDisconnect();
    g.__cmTestApi = undefined;
  };
  onFileTeardown(close);

  const gql = async <T>(
    doc: DocumentNode | string,
    variables?: Record<string, unknown>,
    o?: RequestOptions
  ): Promise<GqlResult<T>> => {
    const query = typeof doc === "string" ? doc : print(doc);
    const res = await fetch(`${url}/graphql`, {
      method: "POST",
      headers: buildHeaders(o, { "content-type": "application/json" }),
      body: JSON.stringify({ query, variables: variables ?? {} }),
    });
    const text = await res.text();
    let json: { data?: unknown; errors?: GqlResult["errors"] } = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = {
        errors: [
          {
            message: `non-JSON response (${res.status}): ${text.slice(0, 200)}`,
          },
        ],
      };
    }
    return {
      status: res.status,
      data: json.data as T | null | undefined,
      errors: json.errors,
      headers: res.headers,
      setCookie: res.headers.getSetCookie(),
    };
  };

  const login = async (email: string, password: string): Promise<Session> => {
    const res = await gql<{
      authLogin?: { tokens?: { access?: { token?: string } } };
    }>(LOGIN_MUTATION, {
      scope: "backend",
      email,
      password,
    });
    const accessToken = res.data?.authLogin?.tokens?.access?.token;
    const raw = res.setCookie.find((c) => c.startsWith("refreshToken="));
    if (!accessToken || !raw)
      throw new Error(
        `login failed for ${email}: ${JSON.stringify(res.errors ?? res.data)}`
      );
    const user = await testDb().user.findUnique({
      where: { email },
      select: { id: true },
    });
    return {
      accessToken,
      refreshCookie: raw.split(";")[0],
      user: { id: expectFound(user, `user ${email}`).id, email },
    };
  };

  const upload: TestApi["rest"]["upload"] = async (path, o) => {
    const form = new FormData();
    const appendFields = () => {
      for (const [k, v] of Object.entries(o.fields ?? {})) {
        if (v === undefined) continue;
        form.append(
          k,
          typeof v === "string"
            ? v
            : typeof v === "number"
              ? String(v)
              : JSON.stringify(v)
        );
      }
    };
    const content = o.file.path
      ? await readFile(o.file.path)
      : (o.file.content ?? "");
    const filename =
      o.file.filename ?? (o.file.path ? basename(o.file.path) : "upload.bin");
    const appendFile = () =>
      form.append(
        o.field ?? "file",
        new Blob([content as BlobPart], {
          type: o.file.type ?? "application/octet-stream",
        }),
        filename
      );
    if (o.order === "file-first") {
      appendFile();
      appendFields();
    } else {
      appendFields();
      appendFile();
    }
    return toRest(
      await fetch(`${url}${path}`, {
        method: "POST",
        headers: buildHeaders(o),
        body: form,
      })
    );
  };

  const api: TestApi = {
    url,
    gql,
    login,
    loginAs: (role) => {
      const u = getBaseline().users[role];
      return login(u.email, u.password);
    },
    rest: {
      get: async (path, o) =>
        toRest(await fetch(`${url}${path}`, { headers: buildHeaders(o) })),
      post: async (path, o) => {
        const headers = buildHeaders(
          o,
          o.json !== undefined ? { "content-type": "application/json" } : {}
        );
        const body =
          o.json !== undefined
            ? JSON.stringify(o.json)
            : o.form
              ? new URLSearchParams(o.form)
              : undefined;
        return toRest(
          await fetch(`${url}${path}`, { method: "POST", headers, body })
        );
      },
      upload,
      importCsv: (o) =>
        upload("/import", {
          ...o,
          file: {
            path: o.csvPath,
            content: o.content,
            filename:
              o.filename ?? (o.csvPath ? basename(o.csvPath) : "import.csv"),
            type: "text/csv",
          },
          fields: {
            ownerId: o.ownerId ?? o.as?.user.id,
            connectWith: { dataImports: { connect: { id: o.importId } } },
          },
        }),
    },
    close,
  };
  return api;
}
