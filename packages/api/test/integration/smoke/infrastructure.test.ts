/**
 * WP0 integration smoke: container DB + URL guard, baseline, in-process API
 * with loginAs over HTTP, multipart POST /import.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, inject, it } from "vitest";
import { assertTestDatabaseUrl } from "../../support/env";
import {
  getBaseline,
  getFactories,
  sql,
  testDb,
  testDbUrl,
} from "../../support/db";
import { DataImportStatus } from "../../support/factories";
import { startTestApi } from "../../support/api";
import { listSandboxFiles } from "../../support/sandbox";

describe("WP0 smoke: database", () => {
  it("uses the per-worker container database", () => {
    expect(process.env.DATABASE_URL).toBe(testDbUrl());
    expect(new URL(testDbUrl()).pathname).toMatch(/^\/cm_test_\d+$/);
  });

  it("URL guard rejects anything that is not the test container", () => {
    const admin = inject("dbAdminUrl");
    const c = new URL(admin);
    expect(() =>
      assertTestDatabaseUrl(
        "postgresql://dev:dev@127.0.0.1:5432/culturemap",
        admin
      )
    ).toThrow(/test container/);
    expect(() =>
      assertTestDatabaseUrl(
        `postgresql://cm:cm@${c.hostname}:${c.port}/culturemap`,
        admin
      )
    ).toThrow(/database name/);
    expect(() => assertTestDatabaseUrl(undefined, admin)).toThrow(/missing/);
    expect(() =>
      assertTestDatabaseUrl(
        `postgresql://cm:cm@${c.hostname}:${c.port}/cm_test_3`,
        admin
      )
    ).not.toThrow();
  });

  it("seeds the baseline before every test (ids restart at 1)", async () => {
    const base = getBaseline();
    expect(base.users.administrator.id).toBe(1);
    expect(base.users.user.id).toBe(4);
    expect(await testDb().module.count()).toBe(6);
    expect(base.eventType.terms.map((t) => t.name_de)).toEqual([
      "Konzert",
      "Theater",
      "Ausstellung",
    ]);
    const [{ n }] = await sql<{ n: number }>(
      'SELECT count(*)::int AS n FROM "User"'
    );
    expect(n).toBe(4);
    await getFactories().event({ dates: 2 });
  });

  it("starts from a clean DB again (previous test's event is gone)", async () => {
    expect(await testDb().event.count()).toBe(0);
    const ev = await getFactories().event();
    expect(ev.id).toBe(1);
    expect(ev.slug).toEqual({ de: "event-1", en: "event-1-en" });
  });
});

interface EventsTotal {
  events: { totalCount: number };
}

describe("WP0 smoke: in-process API", () => {
  it("loginAs('administrator') works over HTTP and the token authorises a query", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    expect(admin.user.id).toBe(getBaseline().users.administrator.id);
    expect(admin.refreshCookie).toMatch(/^refreshToken=/);

    await getFactories().event({ title: "Smoke Event", status: 1 });
    const anon = await api.gql("query { events { totalCount } }");
    expect(anon.errors).toBeUndefined();
    expect(expectData<EventsTotal>(anon).events.totalCount).toBe(0);

    const res = await api.gql(
      "query { events { totalCount events { id title } } }",
      {},
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    expect(expectData<EventsTotal>(res).events.totalCount).toBe(1);

    const root = await api.rest.get("/");
    expect(root.text()).toBe("ok");
  });

  it("POST /import accepts a multipart CSV upload", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const imp = await getFactories().dataImport({
      type: "event",
      status: DataImportStatus.CREATED,
      ownerId: editor.user.id,
    });
    const csv =
      "Event ID;Title (DE);Title (EN);Slug (DE);Slug (EN);Dates\n1;A;A;a;a;2030-05-01 10:00 - 2030-05-01 12:00\n";
    const res = await api.rest.importCsv({
      importId: imp.id,
      content: csv,
      filename: "smoke.csv",
      as: editor,
    });
    expect(res.status).toBe(200);
    const body = res.json<{
      initialParseResult: { errors: unknown };
      file?: unknown;
    }>();
    expect(body).toHaveProperty("initialParseResult");
    // either accepted (file row) or rejected with parse errors – the transport works either way
    expect(Array.isArray(body.initialParseResult.errors)).toBe(true);
    if (body.file) expect(listSandboxFiles("csv").length).toBeGreaterThan(0);
  });
});
