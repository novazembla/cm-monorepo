/**
 * WP0 unit smoke: env isolation, sandbox cwd, module imports,
 * seams A1–A4 import without exiting, network guard, time helpers.
 */
import { describe, expect, it } from "vitest";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "../../support/paths";
import { DUMMY_DATABASE_URL, TEST_ENV } from "../../support/env";
import { sandboxDir } from "../../support/sandbox";
import { berlin, toBerlinDay, useTimeZone } from "../../support/time";

const schemaFile = resolve(REPO_ROOT, "packages/api/graphql/schema.graphql");
const mtimes = () => [statSync(schemaFile).mtimeMs];

describe("WP0 smoke: environment", () => {
  it("runs with TEST_ENV and the dummy DATABASE_URL", () => {
    expect(process.env.DATABASE_URL).toBe(DUMMY_DATABASE_URL);
    expect(process.env.NODE_ENV).toBe("test");
    expect(process.env.JWT_SECRET).toBe(TEST_ENV.JWT_SECRET);
    expect(process.env.TZ).toBe("Europe/Berlin");
  });

  it("runs in a sandbox cwd outside the repo without a .env", () => {
    expect(process.cwd()).toBe(sandboxDir());
    expect(process.cwd().startsWith(REPO_ROOT)).toBe(false);
    expect(existsSync(resolve(process.cwd(), ".env"))).toBe(false);
    expect(existsSync(resolve(process.cwd(), "public"))).toBe(true);
    expect(existsSync(resolve(process.cwd(), "csv"))).toBe(true);
  });
});

describe("WP0 smoke: imports", () => {
  it("imports core, the schema and the whole API barrel without writing into the repo", async () => {
    const before = mtimes();
    const core = await import("@culturemap/core");
    expect(core.roles.getExtendedPermissions("editor")).toContain(
      "eventUpdate"
    );

    const { schema } = await import("../../../src/schema/schema");
    expect(schema.getQueryType()?.getFields().events).toBeDefined();

    const api = await import("@culturemap/api");
    expect(typeof api.initializeExpressApp).toBe("function");
    expect(typeof api.createGraphQLServer).toBe("function");
    const config = api.config.getApiConfig();
    expect(config.baseDir).toBe(sandboxDir());
    expect(config.db.url).toBe(DUMMY_DATABASE_URL);

    expect(mtimes()).toEqual(before);
    // the first heavy import of the file; under load beside the integration forks it can pass 5 s
  }, 20_000);

  it.each([
    "import.berlin.de.calendar",
    "processEventDataImportFile",
    "processEventDataExportFile",
  ])(
    "script %s can be imported without running (seams A1–A4)",
    async (name) => {
      const mod = await import(`../../../src/scripts/${name}.ts`);
      expect(typeof mod.run).toBe("function");
    }
  );

  it("isMainModule is false for an imported module (A1)", async () => {
    const { isMainModule } = await import("../../../src/utils/isMainModule");
    expect(isMainModule(import.meta.url)).toBe(false);
    expect(isMainModule("file:///does/not/exist.js")).toBe(false);
  });
});

describe("WP0 smoke: network guard", () => {
  // the guard sends every outside request to the proxy address where nothing listens
  const refusedAtProxy = {
    cause: { code: "ECONNREFUSED", address: "127.0.0.1", port: 9 },
  };

  it("axios GET https://www.berlin.de is refused at the blocked proxy address 127.0.0.1:9", async () => {
    const axios = (await import("axios")).default;
    await expect(
      axios.get("https://www.berlin.de/", { timeout: 5000 })
    ).rejects.toMatchObject({ code: "ECONNREFUSED", ...refusedAtProxy });
  });

  it("fetch https://www.berlin.de is refused at the blocked proxy address 127.0.0.1:9", async () => {
    await expect(
      fetch("https://www.berlin.de/", { signal: AbortSignal.timeout(5000) })
    ).rejects.toMatchObject(refusedAtProxy);
  });
});

describe("WP0 smoke: time helpers", () => {
  it("berlin() converts wall time independent of TZ", () => {
    expect(berlin("2030-05-01 10:00").toISOString()).toBe(
      "2030-05-01T08:00:00.000Z"
    );
    expect(berlin("2030-01-15 10:00").toISOString()).toBe(
      "2030-01-15T09:00:00.000Z"
    );
    expect(toBerlinDay(new Date("2030-04-30T23:30:00Z"))).toBe("2030-05-01");
  });

  describe("under UTC", () => {
    useTimeZone("UTC");
    it("switches process TZ and berlin() still gives Berlin time", () => {
      expect(new Date("2030-07-01T12:00:00Z").getHours()).toBe(12);
      expect(berlin("2030-07-01 11:00").toISOString()).toBe(
        "2030-07-01T09:00:00.000Z"
      );
    });
  });

  it("restores Europe/Berlin after the UTC suite", () => {
    expect(new Date("2030-07-01T12:00:00Z").getHours()).toBe(14);
  });
});

describe("smoke: GraphQL mount seam", () => {
  it("mountGraphQL serves /graphql on a fresh Express app and returns a stop handle that can be called twice", async () => {
    const api = await import("@culturemap/api");
    expect(typeof api.mountGraphQL).toBe("function");

    const { default: express } = await import("express");
    const app = express();
    const mount = await api.mountGraphQL(app);
    const http = await new Promise<import("node:http").Server>((ok) => {
      const s = app.listen(0, "127.0.0.1", () => ok(s));
    });
    try {
      const { port } = http.address() as import("node:net").AddressInfo;
      const res = await fetch(`http://127.0.0.1:${port}/graphql`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "{ __typename }" }),
      });
      const json = (await res.json()) as { data?: { __typename?: string } };
      expect(json.data?.__typename).toBe("Query");
      expect(mount.path).toBe("/graphql");
    } finally {
      http.closeAllConnections?.();
      await new Promise<void>((ok) => http.close(() => ok()));
    }
    await mount.stop();
    await expect(mount.stop()).resolves.toBeUndefined();
  });
});
