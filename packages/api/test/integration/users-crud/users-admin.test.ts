/**
 * Targets:
 * - packages/api/src/schema/user.ts › Mutation (`userCreate`, `userUpdate`)
 * - packages/api/src/services/serviceUser.ts › userCreate, userUpdate
 * - packages/api/src/dao/user.ts › daoUserCreate, daoUserUpdate, daoUserCheckIsEmailTaken
 * - packages/api/src/services/serviceToken.ts › tokenGenerateAuthTokens (role in a refreshed access token)
 *
 * What an administrator does to other users: create, update (name, role, flags, e-mail), ban and
 * unban, change the role; and what the input check lets through. Tokens are issued with
 * `makeToken` instead of a login where a test looks at stored rows.
 *
 * Own file: creating a user and changing an address send a verification mail, so the first
 * startTestApi of the file passes the Mailpit config.
 */
import type { OneData } from "./types";
import type { ProfileReadData } from "../auth/types";
import { expectData } from "../../support/graphql-result";
import bcrypt from "bcrypt";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { refreshWithCookie } from "../auth/documents";
import {
  USER_CREATE,
  USER_PROFILE_READ,
  USER_PROFILE_PASSWORD_UPDATE,
  USER_UPDATE,
  accessFor,
  createInput,
  firstError,
  isDenied,
  isRefused,
  refreshCookieFor,
  updateInput,
} from "./documents";
import { expectFound } from "../../support/graphql-result";

const SCOPE = "backend";
let mail: MailCapture;

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
});

const rolePayload = (jwt: string): string =>
  JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).user.role;

describe("userCreate", () => {
  it("creates a user per role with a hashed password, unverified, with a verification mail, able to log in (U-B21)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const roles = ["administrator", "editor", "contributor", "user"] as const;
    for (const [i, role] of roles.entries()) {
      const email = `created.${role}@example.test`;
      const res = await api.gql(
        USER_CREATE,
        {
          scope: SCOPE,
          data: createInput({
            email,
            role,
            password: `password-for-${role}`,
            ownsEventImports: i === 1,
            ownsContentOnDelete: i === 2,
            ownsSubmittedSuggestions: i === 3,
            userBanned: false,
          }),
        },
        { as: admin }
      );
      const resData = expectData<OneData<"userCreate">>(res);
      expect(res.errors).toBeUndefined();
      expect(resData.userCreate).toMatchObject({
        email,
        role,
        emailVerified: false,
        userBanned: false,
        ownsEventImports: i === 1,
        ownsContentOnDelete: i === 2,
        ownsSubmittedSuggestions: i === 3,
      });
      const row = expectFound(
        await testDb().user.findUnique({ where: { email } }),
        "user"
      );
      expect(row?.password).not.toBe(`password-for-${role}`);
      expect(await bcrypt.compare(`password-for-${role}`, row.password)).toBe(
        true
      );
      expect(row).toMatchObject({ emailVerified: false, acceptedTerms: true });
      expect(row?.fullText).toContain(email);

      const [msg] = await mail.waitFor(email);
      expect(msg.text).toMatch(/token=[\w.-]+/);

      const session = await api.login(email, `password-for-${role}`);
      expect(session.user.id).toBe(row.id);
    }
  });

  it("a stored flag is stored as given, also when it is set on a banned user (U-B21)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_CREATE,
      {
        scope: SCOPE,
        data: createInput({
          email: "banned.from.start@example.test",
          userBanned: true,
          ownsEventImports: true,
        }),
      },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    expect(
      await testDb().user.findUnique({
        where: { email: "banned.from.start@example.test" },
      })
    ).toMatchObject({
      userBanned: true,
      ownsEventImports: true,
    });
  });

  it("refuses acceptedTerms false and a duplicate e-mail, and creates nothing (U-B22)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const before = await testDb().user.count();
    const noTerms = await api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ acceptedTerms: false }) },
      { as: admin }
    );
    expect(firstError(noTerms)).toBe("Please accept our terms and conditions");
    const dup = await api.gql(
      USER_CREATE,
      {
        scope: SCOPE,
        data: createInput({ email: getBaseline().users.editor.email }),
      },
      { as: admin }
    );
    expect(firstError(dup)).toBe("Email already taken");
    expect(await testDb().user.count()).toBe(before);
  });

  it("editor, contributor, user and anonymous callers are refused (U-B22)", async () => {
    const api = await startTestApi();
    const before = await testDb().user.count();
    for (const role of ["editor", "contributor", "user"] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        USER_CREATE,
        { scope: SCOPE, data: createInput() },
        { as: s }
      );
      expect(isDenied(res, "userCreate")).toBe(true);
    }
    const anon = await api.gql(USER_CREATE, {
      scope: SCOPE,
      data: createInput(),
    });
    expect(isRefused(anon, "userCreate")).toBe(true);
    expect(await testDb().user.count()).toBe(before);
  });

  it("a role that is not one of the user roles is refused (U-B31)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const outcome: Record<string, string> = {};
    for (const role of ["bogus", "refresh", "api"]) {
      const email = `role.${role}@example.test`;
      const res = await api.gql(
        USER_CREATE,
        { scope: SCOPE, data: createInput({ email, role }) },
        { as: admin }
      );
      outcome[role] = res.errors?.length ? "refused" : "created";
    }
    expect(outcome).toEqual({
      bogus: "refused",
      refresh: "refused",
      api: "refused",
    });
  });

  it("an e-mail address that is not an address is refused (U-B31)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ email: "not-an-email" }) },
      { as: admin }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().user.count({ where: { email: "not-an-email" } })
    ).toBe(0);
  });

  it("userUpdate refuses a role that is not one of the user roles and an e-mail that is not an address (U-B31)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "contributor" });
    const badRole = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: target.email, role: "bogus" }),
      },
      { as: admin }
    );
    const badMail = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: "not-an-email", role: "contributor" }),
      },
      { as: admin }
    );
    expect({
      role: badRole.errors?.length ? "refused" : "accepted",
      email: badMail.errors?.length ? "refused" : "accepted",
    }).toEqual({
      role: "refused",
      email: "refused",
    });
  });

  it("userCreate with a password of 9 characters is refused (U-B22)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_CREATE,
      {
        scope: SCOPE,
        data: createInput({
          email: "short.password@example.test",
          password: "123456789",
        }),
      },
      { as: admin }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().user.count({
        where: { email: "short.password@example.test" },
      })
    ).toBe(0);
  });
});

describe("userUpdate", () => {
  it("an administrator changes another user's name, role and flags; the search text is rebuilt (U-B23)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({
      role: "user",
      firstName: "Vorher",
      lastName: "Nachher",
    });
    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({
          firstName: "Nachname",
          lastName: "Vorname",
          email: target.email,
          role: "editor",
          ownsEventImports: true,
          ownsContentOnDelete: true,
          ownsSubmittedSuggestions: true,
        }),
      },
      { as: admin }
    );
    const resData = expectData<OneData<"userUpdate">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userUpdate).toEqual({ result: true });
    const row = await testDb().user.findUnique({ where: { id: target.id } });
    expect(row).toMatchObject({
      firstName: "Nachname",
      lastName: "Vorname",
      role: "editor",
      ownsEventImports: true,
      ownsContentOnDelete: true,
      ownsSubmittedSuggestions: true,
      emailVerified: true,
    });
    expect(row?.fullText).toContain("Nachname");
    expect(row?.fullText).toContain("Vorname");
    expect(row?.fullText).toContain(target.email);
    expect(row?.fullText).not.toContain("Vorher");
  });

  it("banning deletes all of the user's tokens, the refresh cookie stops working and login fails; unbanning allows login again (U-B24)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const f = getFactories();
    const target = await f.user({
      role: "contributor",
      password: "target-password-1",
    });
    const cookie = await refreshCookieFor(target.id);
    await f.token({ userId: target.id, type: "access" });
    expect(await refreshWithCookie(api, cookie)).toBeTruthy(); // premise: the cookie works before the ban
    const cookieBeforeBan = await refreshCookieFor(target.id);
    expect(
      await testDb().token.count({ where: { userId: target.id } })
    ).toBeGreaterThan(0);

    const ban = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: target.email, userBanned: true }),
      },
      { as: admin }
    );
    expect(ban.errors).toBeUndefined();
    expect(
      await testDb().user.findUnique({ where: { id: target.id } })
    ).toMatchObject({ userBanned: true });
    expect(await testDb().token.count({ where: { userId: target.id } })).toBe(
      0
    );
    expect(await refreshWithCookie(api, cookieBeforeBan)).toBeUndefined();
    await expect(api.login(target.email, "target-password-1")).rejects.toThrow(
      /login failed/
    );

    const unban = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: target.email, userBanned: false }),
      },
      { as: admin }
    );
    expect(unban.errors).toBeUndefined();
    const session = await api.login(target.email, "target-password-1");
    expect(session.user.id).toBe(target.id);
  });

  it("after a ban through userUpdate the banned user's access token is refused", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "contributor" });
    const token = (await accessFor(target.id)).token;
    const read = () =>
      api.gql<ProfileReadData>(
        USER_PROFILE_READ,
        { scope: SCOPE, id: target.id },
        { token }
      );
    expect((await read()).data?.userProfileRead?.id).toBe(target.id); // premise: the token works before the ban

    const ban = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: target.email, userBanned: true }),
      },
      { as: admin }
    );
    expect(ban.errors).toBeUndefined();

    expect((await read()).data?.userProfileRead ?? null).toBeNull();
  });

  it("a new e-mail address makes the user unverified and sends a mail; a case-only change does neither; a taken address is refused (U-B25)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const f = getFactories();
    const target = await f.user({
      role: "contributor",
      email: "stay.same@example.test",
    });
    const other = await f.user({ role: "contributor" });

    const changed = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: "moved.to@example.test" }),
      },
      { as: admin }
    );
    expect(changed.errors).toBeUndefined();
    expect(
      await testDb().user.findUnique({ where: { id: target.id } })
    ).toMatchObject({ email: "moved.to@example.test", emailVerified: false });
    const [msg] = await mail.waitFor("moved.to@example.test");
    expect(msg.text).toMatch(/token=[\w.-]+/);

    await testDb().user.update({
      where: { id: target.id },
      data: { emailVerified: true },
    });
    const caseOnly = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: "Moved.To@example.test" }),
      },
      { as: admin }
    );
    expect(caseOnly.errors).toBeUndefined();
    expect(
      await testDb().user.findUnique({ where: { id: target.id } })
    ).toMatchObject({ emailVerified: true });

    const taken = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: other.email }),
      },
      { as: admin }
    );
    expect(firstError(taken)).toBe("Email already taken");
    expect(
      (
        await testDb().user.findUnique({ where: { id: target.id } })
      )?.email.toLowerCase()
    ).toBe("moved.to@example.test");

    // the case-only change and the refused change sent nothing: only the first mail exists
    const control = await f.user({
      role: "contributor",
      email: "control.before@example.test",
    });
    await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: control.id,
        data: updateInput({ email: "control.after@example.test" }),
      },
      { as: admin }
    );
    await mail.waitFor("control.after@example.test");
    // earlier tests of the file may still have mails on their way: look only at the addresses this test used
    const mine = new Set([
      "moved.to@example.test",
      "control.after@example.test",
      other.email.toLowerCase(),
      "control.before@example.test",
    ]);
    const seen = (await mail.messages())
      .map((m) => m.to[0].toLowerCase())
      .filter((to) => mine.has(to));
    expect(seen.sort()).toEqual([
      "control.after@example.test",
      "moved.to@example.test",
    ]);
  });

  it("after a role change the next refresh carries the new role (U-B26)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "contributor" });
    const cookie = await refreshCookieFor(target.id);
    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: target.email, role: "editor" }),
      },
      { as: admin }
    );
    expect(res.errors).toBeUndefined();
    const access = expectFound(
      await refreshWithCookie(api, cookie),
      "refreshed access"
    );
    expect(access).toBeTruthy();
    expect(rolePayload(access)).toBe("editor");
  });

  it("editor, contributor, user and anonymous callers are refused and nothing changes (U-B27)", async () => {
    const api = await startTestApi();
    const target = await getFactories().user({
      role: "user",
      firstName: "Unverändert",
      lastName: "Bleibt",
    });
    for (const role of ["editor", "contributor", "user"] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        USER_UPDATE,
        {
          scope: SCOPE,
          id: target.id,
          data: updateInput({ email: target.email, role: "administrator" }),
        },
        { as: s }
      );
      expect(isDenied(res, "userUpdate")).toBe(true);
    }
    const anon = await api.gql(USER_UPDATE, {
      scope: SCOPE,
      id: target.id,
      data: updateInput({ email: target.email, role: "administrator" }),
    });
    expect(isRefused(anon, "userUpdate")).toBe(true);
    expect(
      await testDb().user.findUnique({ where: { id: target.id } })
    ).toMatchObject({ role: "user", firstName: "Unverändert" });
  });

  it("an unknown id gives a not-found error (U-B27)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_UPDATE,
      { scope: SCOPE, id: 99999, data: updateInput() },
      { as: admin }
    );
    expect(res.errors).toHaveLength(1);
    expect(res.errors?.[0]).toMatchObject({
      message: "Not found",
      path: ["userUpdate"],
    });
  });

  it("an unknown id is answered with code NOT_FOUND, not INTERNAL_SERVER_ERROR (U-B27)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_UPDATE,
      { scope: SCOPE, id: 99999, data: updateInput() },
      { as: admin }
    );
    expect(res.errors?.[0]?.extensions?.code).toBe("NOT_FOUND");
  });

  it("an administrator cannot ban themselves (U-B32)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const me = getBaseline().users.administrator;
    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: me.id,
        data: updateInput({
          email: me.email,
          role: "administrator",
          userBanned: true,
        }),
      },
      { as: admin }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().user.findUnique({ where: { id: me.id } })
    ).toMatchObject({ userBanned: false, role: "administrator" });
  });

  it("an administrator cannot demote themselves (U-B32)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const me = getBaseline().users.administrator;
    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: me.id,
        data: updateInput({ email: me.email, role: "editor" }),
      },
      { as: admin }
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      await testDb().user.findUnique({ where: { id: me.id } })
    ).toMatchObject({ userBanned: false, role: "administrator" });
  });
});

describe("the input rules of the user operations: one answer for every operation", () => {
  const code = (res: {
    errors?: Array<{ message: string; extensions?: { code?: string } }>;
  }) => [res.errors?.[0]?.message, res.errors?.[0]?.extensions?.code];
  const refusedAs = (field: string) => [
    `Invalid ${field} input`,
    "BAD_USER_INPUT",
  ];

  it("a password under ten characters (nine characters, empty) gets the same answer from userCreate and userProfilePasswordUpdate; ten characters are accepted by both", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const u = await getFactories().user({
      role: "contributor",
      password: "old-password-123",
    });
    const own = await accessFor(u.id);

    const answers: unknown[] = [];
    for (const password of ["123456789", ""]) {
      answers.push(
        code(
          await api.gql(
            USER_CREATE,
            {
              scope: SCOPE,
              data: createInput({ email: "short@example.test", password }),
            },
            { as: admin }
          )
        )
      );
      answers.push(
        code(
          await api.gql(
            USER_PROFILE_PASSWORD_UPDATE,
            { scope: SCOPE, id: u.id, password },
            own
          )
        )
      );
    }
    expect(answers).toEqual([
      refusedAs("password"),
      refusedAs("password"),
      refusedAs("password"),
      refusedAs("password"),
    ]);
    expect(
      await testDb().user.count({ where: { email: "short@example.test" } })
    ).toBe(0);
    await expect(api.login(u.email, "")).rejects.toThrow(/login failed/);
    expect((await api.login(u.email, "old-password-123")).user.id).toBe(u.id);

    const created = await api.gql(
      USER_CREATE,
      {
        scope: SCOPE,
        data: createInput({
          email: "ten@example.test",
          password: "1234567890",
        }),
      },
      { as: admin }
    );
    const changed = await api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "abcdefghij" },
      own
    );
    expect([created.errors, changed.errors]).toEqual([undefined, undefined]);
    expect((await api.login("ten@example.test", "1234567890")).user.email).toBe(
      "ten@example.test"
    );
  });

  it("the role is one of administrator, editor, contributor and user, in exactly that spelling", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "user" });
    const seen: Record<string, string> = {};
    for (const role of [
      "administrator",
      "editor",
      "contributor",
      "user",
      "Administrator",
      "preview",
      "test",
      "",
    ]) {
      const res = await api.gql(
        USER_UPDATE,
        {
          scope: SCOPE,
          id: target.id,
          data: updateInput({ email: target.email, role }),
        },
        { as: admin }
      );
      seen[role] = res.errors?.length ? (code(res)[0] as string) : "accepted";
    }
    expect(seen).toEqual({
      administrator: "accepted",
      editor: "accepted",
      contributor: "accepted",
      user: "accepted",
      Administrator: "Invalid role input",
      preview: "Invalid role input",
      test: "Invalid role input",
      "": "Invalid role input",
    });
  });

  it("an address that is not one is refused by userUpdate; the stored address stays", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "contributor" });
    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: target.id,
        data: updateInput({ email: "a b@c", role: "contributor" }),
      },
      { as: admin }
    );
    expect(code(res)).toEqual(refusedAs("email"));
    expect(
      (await testDb().user.findUnique({ where: { id: target.id } }))?.email
    ).toBe(target.email);
  });

  it("an unknown scope refuses userCreate before the user is stored, and userUpdate before the new address is stored; both send no mail", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const target = await getFactories().user({ role: "contributor" });
    const created = await api.gql(
      USER_CREATE,
      { scope: "bogus", data: createInput({ email: "scope@example.test" }) },
      { as: admin }
    );
    const moved = await api.gql(
      USER_UPDATE,
      {
        scope: "bogus",
        id: target.id,
        data: updateInput({ email: "moved@example.test", role: "contributor" }),
      },
      { as: admin }
    );
    expect([code(created), code(moved)]).toEqual([
      refusedAs("scope"),
      refusedAs("scope"),
    ]);
    expect(
      await testDb().user.count({
        where: { email: { in: ["scope@example.test", "moved@example.test"] } },
      })
    ).toBe(0);
    expect(await mail.messages("scope@example.test")).toEqual([]);
    expect(await mail.messages("moved@example.test")).toEqual([]);
  });
});
