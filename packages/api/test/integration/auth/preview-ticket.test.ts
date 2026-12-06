/**
 * `previewTicket(path)`: the sealed ticket the admin app posts to the website's preview route.
 * The ticket is opened with the test key by an opener written apart from the seal. A ticket
 * is answered only to a contributor, editor or administrator with an accepted access token;
 * its token is a fresh read-only preview token with the caller's token version.
 */
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { previewDocuments } from "../../support/frontend-documents";
import { apiModule } from "../../support/interleave";
import { makeToken } from "../../support/tokens";
import {
  TEST_PREVIEW_KEY,
  openPreviewTicket,
} from "../../support/preview-ticket";
import { expectFound } from "../../support/graphql-result";

const PREVIEW_TICKET = /* GraphQL */ `
  mutation previewTicket($path: String!) {
    previewTicket(path: $path) { ticket expires }
  }
`;

interface TicketData {
  previewTicket?: { ticket: string; expires: string } | null;
}

const TICKET_ROLES = ["contributor", "editor", "administrator"] as const;

const askAs = async (
  role: "contributor" | "editor" | "administrator" | "user",
  path: string
) => {
  const api = await startTestApi();
  const session = await api.loginAs(role);
  const res = await api.gql<TicketData>(
    PREVIEW_TICKET,
    { path },
    { as: session }
  );
  return { api, session, res };
};

const decode = (token: string) =>
  jwt.decode(token) as {
    type: string;
    tv?: number;
    exp: number;
    iat: number;
    user: { id: number; permissions: string[]; roles: string[] };
  };

describe("previewTicket", () => {
  it.each(TICKET_ROLES)(
    "a %s gets a ticket with a read-only preview token, the path and a lifetime of 120 seconds",
    async (role) => {
      const path = "/de/event/some-slug?x=1";
      const { session, res } = await askAs(role, path);
      expect(res.errors).toBeUndefined();
      const answer = expectFound(res.data?.previewTicket, "ticket answer");

      const opened = expectFound(
        openPreviewTicket(answer.ticket, TEST_PREVIEW_KEY),
        "opened ticket"
      );
      expect(opened.path).toBe(path);
      expect(Number.isInteger(opened.exp)).toBe(true);
      expect(
        Math.abs(opened.exp - Date.now() / 1000 - 120)
      ).toBeLessThanOrEqual(2);
      expect(new Date(answer.expires).getTime()).toBe(opened.exp * 1000);

      const token = decode(opened.token);
      expect(token.type).toBe("preview");
      expect(token.user.id).toBe(session.user.id);
      expect(token.tv).toBe(0);
      expect(token.user.permissions.length).toBeGreaterThan(0);
      for (const p of token.user.permissions) expect(p).toMatch(/Read/);
      // the same lifetime as the preview token of a login, read from the config
      const { getApiConfig } =
        await apiModule<typeof import("../../../src/config")>("config");
      expect(token.exp - token.iat).toBeCloseTo(
        getApiConfig().jwt.expiration.preview * 60,
        0
      );
    }
  );

  it("the ticket's token reads the caller's draft through the website's event document", async () => {
    const api = await startTestApi();
    const editor = getBaseline().users.editor;
    const draft = await getFactories().event({
      status: PublishStatus.DRAFT,
      ownerId: editor.id,
    });
    const doc = expectFound(
      previewDocuments().find((d) => d.name === "eventQuery"),
      "eventQuery document"
    );
    const slug = draft.slug.de;

    const session = await api.loginAs("editor");
    const res = await api.gql<TicketData>(
      PREVIEW_TICKET,
      { path: `/event/${slug}` },
      { as: session }
    );
    const opened = expectFound(
      openPreviewTicket(
        expectFound(res.data?.previewTicket, "ticket answer").ticket,
        TEST_PREVIEW_KEY
      ),
      "opened ticket"
    );

    const anonymous = await api.gql<{ event?: { id: number } | null }>(
      doc.source,
      { slug }
    );
    expect(anonymous.data?.event ?? null).toBeNull();
    const preview = await api.gql<{ event?: { id: number } | null }>(
      doc.source,
      { slug },
      { token: opened.token }
    );
    expect(preview.errors).toBeUndefined();
    expect(preview.data?.event?.id).toBe(draft.id);
  });

  it("after a password change (a higher token version) a new ticket still reads the draft", async () => {
    const api = await startTestApi();
    const editor = await getFactories().user({ role: "editor" });
    await testDb().user.update({
      where: { id: editor.id },
      data: { tokenVersion: { increment: 1 } },
    });
    const draft = await getFactories().event({
      status: PublishStatus.DRAFT,
      ownerId: editor.id,
    });
    const doc = expectFound(
      previewDocuments().find((d) => d.name === "eventQuery"),
      "eventQuery document"
    );
    const session = await api.login(editor.email, editor.password);

    const res = await api.gql<TicketData>(
      PREVIEW_TICKET,
      { path: "/event/x" },
      { as: session }
    );
    expect(res.errors).toBeUndefined();
    const opened = expectFound(
      openPreviewTicket(
        expectFound(res.data?.previewTicket, "ticket answer").ticket,
        TEST_PREVIEW_KEY
      ),
      "opened ticket"
    );
    expect(decode(opened.token).tv).toBe(1);
    const preview = await api.gql<{ event?: { id: number } | null }>(
      doc.source,
      { slug: draft.slug.de },
      { token: opened.token }
    );
    expect(preview.data?.event?.id).toBe(draft.id);
  });

  // The holder of an edit link also gets a ticket; that case, with what the ticket's token may
  // read, is in `share/preview.test.ts`.
  describe("who is refused", () => {
    it("an anonymous caller gets FORBIDDEN", async () => {
      const api = await startTestApi();
      const res = await api.gql<TicketData>(PREVIEW_TICKET, { path: "/" });
      expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
      expect(res.errors?.[0]?.message).toBe("Access Denied");
      expect(res.data?.previewTicket ?? null).toBeNull();
    });

    it("a caller with only a refresh cookie gets the refresh answer", async () => {
      const api = await startTestApi();
      const session = await api.loginAs("editor");
      const res = await api.gql<TicketData>(
        PREVIEW_TICKET,
        { path: "/" },
        { cookie: session.refreshCookie }
      );
      expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
      expect(res.errors?.[0]?.message).toBe(
        "Authentication failed (maybe refresh)"
      );
    });

    it("an expired access token with a valid refresh cookie gets the refresh answer", async () => {
      const api = await startTestApi();
      const session = await api.loginAs("editor");
      const expired = await makeToken({
        userId: session.user.id,
        type: "access",
        expired: true,
      });
      const res = await api.gql<TicketData>(
        PREVIEW_TICKET,
        { path: "/" },
        { token: expired, cookie: session.refreshCookie }
      );
      expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
      expect(res.errors?.[0]?.message).toBe(
        "Authentication failed (maybe refresh)"
      );
    });

    it.each([
      ["a preview token", "preview", false],
      ["a refresh token", "refresh", true],
      ["an expired access token", "access", false],
    ] as const)(
      "%s as Bearer is refused before execution",
      async (_name, type, row) => {
        const api = await startTestApi();
        const editor = getBaseline().users.editor;
        const token = await makeToken({
          userId: editor.id,
          type,
          row,
          expired: type === "access",
        });
        const res = await api.gql<TicketData>(
          PREVIEW_TICKET,
          { path: "/" },
          { token }
        );
        expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
        expect(res.errors?.[0]?.message).toBe(
          "Authentication failed (maybe refresh)"
        );
        expect(res.data?.previewTicket ?? null).toBeNull();
      }
    );

    it("a malformed Bearer is refused before execution", async () => {
      const api = await startTestApi();
      const res = await api.gql<TicketData>(
        PREVIEW_TICKET,
        { path: "/" },
        { token: "not-a-token" }
      );
      expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    });

    it("a revoked access token is refused", async () => {
      const api = await startTestApi();
      const editor = await getFactories().user({ role: "editor" });
      const token = await makeToken({ userId: editor.id, type: "access" });
      await testDb().user.update({
        where: { id: editor.id },
        data: { tokenVersion: { increment: 1 } },
      });
      const res = await api.gql<TicketData>(
        PREVIEW_TICKET,
        { path: "/" },
        { token }
      );
      expect(res.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
    });

    it("the role user gets FORBIDDEN", async () => {
      const { res } = await askAs("user", "/");
      expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
      expect(res.errors?.[0]?.message).toBe("Access Denied");
      expect(res.data?.previewTicket ?? null).toBeNull();
    });
  });

  describe("paths", () => {
    it.each([
      ["an empty path", ""],
      ["a relative path", "foo"],
      ["a path to another host", "//evil.com"],
      ["a backslash path", "/\\evil"],
      ["a path with a newline", "/a\nb"],
      ["a path with a NUL", "/a\u0000"],
      ["a path of 513 characters", `/${"a".repeat(512)}`],
    ])("%s gives BAD_USER_INPUT", async (_name, path) => {
      const { res } = await askAs("editor", path);
      expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
      expect(res.errors?.[0]?.message).toBe("Invalid preview path");
      expect(res.data?.previewTicket ?? null).toBeNull();
    });

    it("an anonymous caller with a bad path gets FORBIDDEN, not the path answer", async () => {
      const api = await startTestApi();
      const res = await api.gql<TicketData>(PREVIEW_TICKET, {
        path: "//evil.com",
      });
      expect(res.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    });

    it("a path of exactly 512 characters is accepted", async () => {
      const { res } = await askAs("editor", `/${"a".repeat(511)}`);
      expect(res.errors).toBeUndefined();
    });
  });
});
