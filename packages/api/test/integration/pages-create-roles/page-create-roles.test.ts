/**
 * `pageCreate` as a contributor: the new page is owned by the caller, is not PUBLISHED, and the
 * `owner` JSON input cannot create or change user records (the same rules as the other content
 * create mutations).
 */
import { describe, expect, it } from "vitest";
import { pageCreateMutationGQL } from "@culturemap/core";
import { startTestApi } from "../../support/api";
import { getBaseline, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";

const { DRAFT, PUBLISHED } = PublishStatus;

const ml = (s: string) => ({ de: s, en: s });

/** The minimal valid `PageUpsertInput`: required title, slug, intro, content, owner and status. */
const pagePayload = (slug: string, owner: unknown, status: number = DRAFT) => ({
  title: ml(`Seite ${slug}`),
  slug: { de: slug, en: `${slug}-en` },
  intro: ml(""),
  content: ml(""),
  owner,
  status,
});

describe("pageCreate as a contributor", () => {
  it("a contributor creates a DRAFT page owned by themselves", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<{ pageCreate: { id: number } }>(
      pageCreateMutationGQL,
      {
        data: pagePayload("eigene-seite", {
          connect: { id: contributor.user.id },
        }),
      },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().page.findUnique({
      where: { id: res.data?.pageCreate?.id },
    });
    expect(row).toMatchObject({
      ownerId: contributor.user.id,
      status: DRAFT,
      slug_de: "eigene-seite",
      title_de: "Seite eigene-seite",
    });
  });

  it("KB-10405 a contributor's pageCreate with owner.connect of another user creates no page owned by that user", async () => {
    const api = await startTestApi();
    const other = getBaseline().users.editor.id;
    const contributor = await api.loginAs("contributor");

    await api.gql(
      pageCreateMutationGQL,
      { data: pagePayload("geschenk-seite", { connect: { id: other } }) },
      { as: contributor }
    );
    expect(
      await testDb().page.count({
        where: { slug_de: "geschenk-seite", ownerId: other },
      })
    ).toBe(0);
  });

  it("KB-10406 a contributor's pageCreate with status PUBLISHED creates no PUBLISHED page", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");

    await api.gql(
      pageCreateMutationGQL,
      {
        data: pagePayload(
          "sofort-seite",
          { connect: { id: contributor.user.id } },
          PUBLISHED
        ),
      },
      { as: contributor }
    );
    expect(
      await testDb().page.count({
        where: { slug_de: "sofort-seite", status: PUBLISHED },
      })
    ).toBe(0);
  });

  it("KB-10407 a contributor cannot create an administrator via pageCreate owner.create (rejected, no new user)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const usersBefore = await testDb().user.count();
    const adminsBefore = await testDb().user.count({
      where: { role: "administrator" },
    });

    // complete, valid nested create (all required User columns), so only a real guard can stop it
    const owner = {
      create: {
        email: "page-evil-admin@test.local",
        firstName: "Evil",
        lastName: "Admin",
        password: "not-a-hash",
        role: "administrator",
        emailVerified: true,
        acceptedTerms: true,
      },
    };
    const res = await api.gql(
      pageCreateMutationGQL,
      { data: pagePayload("admin-seite", owner) },
      { as: contributor }
    );
    expect(await testDb().user.count()).toBe(usersBefore);
    expect(
      await testDb().user.count({ where: { role: "administrator" } })
    ).toBe(adminsBefore);
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().page.count({ where: { slug_de: "admin-seite" } })
    ).toBe(0);
  });
});
