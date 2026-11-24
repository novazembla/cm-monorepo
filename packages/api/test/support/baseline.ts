/**
 * Baseline seed (test plan §4) – written through Prisma, imports nothing from
 * packages/api/src and nothing from vitest, so it also loads in Playwright/tsx.
 *
 *   const base = await seedBaseline(prisma);   // after a TRUNCATE … RESTART IDENTITY
 *   base.users.editor        -> { id: 2, email: "editor@test.local", password: "pw-editor" }
 *   base.modules.event.id    -> 2
 *   base.eventType           -> { taxonomyId: 1, terms: [{ id: 1, name_de: "Konzert" }, …] }
 *
 * Contents (every test, after the reset):
 * - Modules location, event (withTaxonomies), tour, page, users, settings (ids 1–6).
 * - Users administrator / editor / contributor / user @test.local, ids 1–4 in that
 *   order, password `pw-<role>`, emailVerified true, all owns* flags false.
 * - Taxonomy "Veranstaltungsart" (module event, not required) with terms
 *   Konzert, Theater, Ausstellung (ids 1–3).
 * - Setting `taxMapping` (scope settings) = { json: { eventType: "<taxonomyId>" } }
 *   (string id, as the admin settings form stores it).
 */
import type { PrismaClient } from "../../src/generated/prisma/client";
import { hashPassword } from "./passwords";

export type Role = "administrator" | "editor" | "contributor" | "user";
export const ROLES: Role[] = ["administrator", "editor", "contributor", "user"];

export type ModuleKey =
  | "location"
  | "event"
  | "tour"
  | "page"
  | "users"
  | "settings";

export interface BaselineUser {
  id: number;
  email: string;
  password: string;
  role: Role;
  firstName: string;
  lastName: string;
}

export interface Baseline {
  users: Record<Role, BaselineUser>;
  modules: Record<ModuleKey, { id: number }>;
  eventType: {
    taxonomyId: number;
    terms: { id: number; name_de: string; name_en: string }[];
  };
}

const MODULES: {
  key: ModuleKey;
  de: string;
  en: string;
  withTaxonomies: boolean;
}[] = [
  {
    key: "location",
    de: "Kartenpunkte",
    en: "Locations",
    withTaxonomies: true,
  },
  { key: "event", de: "Veranstaltungen", en: "Events", withTaxonomies: true },
  { key: "tour", de: "Touren", en: "Tours", withTaxonomies: false },
  { key: "page", de: "Seiten", en: "Pages", withTaxonomies: false },
  { key: "users", de: "Nutzer", en: "Users", withTaxonomies: false },
  {
    key: "settings",
    de: "Einstellungen",
    en: "Settings",
    withTaxonomies: false,
  },
];

export const EVENT_TYPE_TERMS = [
  { de: "Konzert", en: "Concert" },
  { de: "Theater", en: "Theatre" },
  { de: "Ausstellung", en: "Exhibition" },
];

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export async function seedBaseline(db: PrismaClient): Promise<Baseline> {
  const modules = {} as Baseline["modules"];
  for (const m of MODULES) {
    const row = await db.module.create({
      data: {
        key: m.key,
        name: { de: m.de, en: m.en },
        withTaxonomies: m.withTaxonomies,
      },
    });
    modules[m.key] = { id: row.id };
  }

  const users = {} as Baseline["users"];
  for (const role of ROLES) {
    const email = `${role}@test.local`;
    const password = `pw-${role}`;
    const firstName = capitalise(role);
    const lastName = "Test";
    const row = await db.user.create({
      data: {
        email,
        password: await hashPassword(password),
        role,
        firstName,
        lastName,
        emailVerified: true,
        acceptedTerms: true,
        ownsEventImports: false,
        ownsContentOnDelete: false,
        ownsSubmittedSuggestions: false,
        fullText: ` ${firstName} ${lastName} ${email}`,
      },
    });
    users[role] = { id: row.id, email, password, role, firstName, lastName };
  }

  const taxonomy = await db.taxonomy.create({
    data: {
      name_de: "Veranstaltungsart",
      name_en: "Event type",
      slug_de: "veranstaltungsart",
      slug_en: "event-type",
      isRequired: false,
      multiTerm: true,
      fullText: " Veranstaltungsart Event type veranstaltungsart event-type",
      modules: { connect: [{ id: modules.event.id }] },
    },
  });
  const terms: Baseline["eventType"]["terms"] = [];
  for (const t of EVENT_TYPE_TERMS) {
    const slugDe = t.de.toLowerCase();
    const slugEn = t.en.toLowerCase();
    const term = await db.term.create({
      data: {
        name_de: t.de,
        name_en: t.en,
        slug_de: slugDe,
        slug_en: slugEn,
        fullText: ` ${t.de} ${t.en} ${slugDe} ${slugEn}`,
        taxonomy: { connect: { id: taxonomy.id } },
      },
    });
    terms.push({ id: term.id, name_de: t.de, name_en: t.en });
  }

  await db.setting.create({
    data: {
      scope: "settings",
      key: "taxMapping",
      value: { json: { eventType: String(taxonomy.id) } },
    },
  });

  return { users, modules, eventType: { taxonomyId: taxonomy.id, terms } };
}
