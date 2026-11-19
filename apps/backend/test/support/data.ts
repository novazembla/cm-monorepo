/**
 * Test data for browser/unit tests of the admin SPA (mirrors the API baseline,
 * packages/api/test/support/baseline.ts, so ids line up with integration/e2e).
 *
 *   appUser("contributor")                 -> AuthenticatedAppUserData as in the access token
 *                                             ({ id: 3, role, roles, permissions, scope: "backend", firstName, lastName })
 *   appUser("editor", { id: 12 })          -> override fields
 *   BASELINE_USERS.editor                  -> { id: 2, email: "editor@test.local", firstName: "Editor", lastName: "Test" }
 *   defaultModules                         -> Redux `modules` slice content (location, event, tour, page, users, settings)
 *   EVENT_TYPE                             -> { taxonomyId: 1, terms: [{ id: 1, name: { de: "Konzert", en: "Concert" } }, …] }
 *   settingsState({ taxMapping: { eventType: "1" } })  -> Redux `settings` slice content
 */
import { roles, type AuthenticatedAppUserData, type RoleNames } from "@culturemap/core";

export type Role = "administrator" | "editor" | "contributor" | "user";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const BASELINE_USERS: Record<Role, { id: number; email: string; firstName: string; lastName: string }> = {
  administrator: { id: 1, email: "administrator@test.local", firstName: "Administrator", lastName: "Test" },
  editor: { id: 2, email: "editor@test.local", firstName: "Editor", lastName: "Test" },
  contributor: { id: 3, email: "contributor@test.local", firstName: "Contributor", lastName: "Test" },
  user: { id: 4, email: "user@test.local", firstName: "User", lastName: "Test" },
};

/** The user object the SPA keeps in Redux after login (token payload `user`). */
export function appUser(role: Role, overrides: Partial<AuthenticatedAppUserData> = {}): AuthenticatedAppUserData {
  const b = BASELINE_USERS[role];
  return {
    id: b.id,
    firstName: b.firstName ?? cap(role),
    lastName: b.lastName,
    role: role as RoleNames,
    roles: roles.getExtendedRoles(role as RoleNames),
    permissions: roles.getExtendedPermissions(role as RoleNames),
    scope: "backend",
    ...overrides,
  };
}

export const defaultModules = {
  location: { id: 1, key: "location", name: { de: "Kartenpunkte", en: "Locations" }, withTaxonomies: true },
  event: { id: 2, key: "event", name: { de: "Veranstaltungen", en: "Events" }, withTaxonomies: true },
  tour: { id: 3, key: "tour", name: { de: "Touren", en: "Tours" }, withTaxonomies: false },
  page: { id: 4, key: "page", name: { de: "Seiten", en: "Pages" }, withTaxonomies: false },
  users: { id: 5, key: "users", name: { de: "Nutzer", en: "Users" }, withTaxonomies: false },
  settings: { id: 6, key: "settings", name: { de: "Einstellungen", en: "Settings" }, withTaxonomies: false },
};

export const EVENT_TYPE = {
  taxonomyId: 1,
  terms: [
    { id: 1, name: { de: "Konzert", en: "Concert" } },
    { id: 2, name: { de: "Theater", en: "Theatre" } },
    { id: 3, name: { de: "Ausstellung", en: "Exhibition" } },
  ],
};

/** Redux `settings.settings` from a plain { key: value } map. */
export function settingsState(values: Record<string, unknown> = {}): Record<string, { key: string; value: unknown }> {
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { key, value }]));
}
