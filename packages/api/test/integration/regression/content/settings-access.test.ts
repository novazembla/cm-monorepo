/**
 * Writing settings needs an administrator: `settingsUpdate` from an editor is refused and
 * leaves every stored setting as it was. The administrator sending the same document is the
 * control that the document itself is valid.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { testDb } from "../../../support/db";

const SETTINGS_UPDATE = /* GraphQL */ `
  mutation settingsUpdate($data: [SettingsUpdateInput!]) {
    settingsUpdate(data: $data) { result }
  }
`;

const DATA = [
  { scope: "settings", key: "taxMapping", value: { eventType: "999999" } },
  { scope: "settings", key: "contactEmail", value: "attacker@test.local" },
];

const snapshot = async () =>
  (await testDb().setting.findMany({ orderBy: { id: "asc" } })).map((s) => ({
    id: s.id,
    scope: s.scope,
    key: s.key,
    value: s.value,
  }));

describe("settingsUpdate access", () => {
  it("an editor's settingsUpdate is rejected and no setting changes", async () => {
    const api = await startTestApi();
    const before = await snapshot();
    expect(before.map((s) => s.key)).toContain("taxMapping");

    const editor = await api.loginAs("editor");
    const res = await api.gql<{ settingsUpdate: { result: boolean } }>(
      SETTINGS_UPDATE,
      { data: DATA },
      { as: editor }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data?.settingsUpdate?.result).not.toBe(true);
    expect(await snapshot()).toEqual(before);
  });

  it("an administrator's settingsUpdate with the same data is saved", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql<{ settingsUpdate: { result: boolean } }>(
      SETTINGS_UPDATE,
      { data: DATA },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.settingsUpdate?.result).toBe(true);

    const rows = await testDb().setting.findMany({
      where: { key: { in: ["taxMapping", "contactEmail"] } },
    });
    const byKey = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(byKey).toEqual({
      taxMapping: { json: { eventType: "999999" } },
      contactEmail: { json: "attacker@test.local" },
    });
  });
});
