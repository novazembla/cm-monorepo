/**
 * Targets:
 * - packages/api/src/schema/user.ts › Mutation (`userProfileUpdate`, `userProfilePasswordUpdate`)
 * - packages/api/src/services/serviceUser.ts › userProfileUpdate, userProfilePasswordUpdate, userUpdate
 * - packages/api/src/dao/user.ts › daoUserUpdate, daoUserCheckIsEmailTaken
 * - packages/api/src/services/serviceToken.ts › tokenClearRefreshToken
 *
 * The signed-in user's own profile: name and e-mail changes, the refusals, and the password change.
 * Tokens are issued with `makeToken` instead of a login where a test looks at the stored refresh
 * rows, so the background token delete of a login cannot change the result.
 *
 * Own file: an e-mail change sends a verification mail, so the first startTestApi of the file
 * passes the Mailpit config.
 */
import type { OneData, UsersData } from "./types";
import type { ProfileReadData } from "../auth/types";
import { expectData } from "../../support/graphql-result";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { apiModule, holdCall } from "../../support/interleave";
import { startMailCapture, type MailCapture } from "../../support/mail";
import { refreshWithCookie, settlesWithin } from "../auth/documents";
import {
  USERS_LIST,
  USER_PROFILE_PASSWORD_UPDATE,
  USER_PROFILE_READ,
  USER_PROFILE_UPDATE,
  accessFor,
  firstError,
  isDenied,
  isRefused,
  refreshCookieFor,
} from "./documents";

const SCOPE = "backend";
const FALLBACK_MS = 5_000;
let mail: MailCapture;

beforeAll(async () => {
  mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

beforeEach(async () => {
  await mail.clear();
});

type TokenDao = typeof import("../../../src/dao/token");

describe("userProfileUpdate", () => {
  it("a name change is stored and the admin search finds the new name (U-B14)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({
      role: "contributor",
      firstName: "Alt",
      lastName: "Name",
    });
    const own = await accessFor(u.id);
    const res = await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: u.id,
        data: {
          firstName: "Neuvorname",
          lastName: "Neunachname",
          email: u.email,
        },
      },
      own
    );
    const resData = expectData<OneData<"userProfileUpdate">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfileUpdate).toMatchObject({
      id: u.id,
      firstName: "Neuvorname",
      lastName: "Neunachname",
      email: u.email,
    });
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({ firstName: "Neuvorname", lastName: "Neunachname" });

    const admin = await api.loginAs("administrator");
    const find = async (word: string) =>
      expectData<UsersData>(
        await api.gql(
          USERS_LIST,
          { where: { fullText: { contains: word, mode: "insensitive" } } },
          { as: admin }
        )
      ).users.users.map((x: { id: number }) => x.id);
    expect(await find("Neunachname")).toEqual([u.id]);
    expect(await find("Neuvorname")).toEqual([u.id]);
    expect(await find(u.email)).toEqual([u.id]);
    expect(await find("Alt Name")).toEqual([]);
  });

  it("a new e-mail address makes the user unverified and sends a verification mail to it (U-B15)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "editor" });
    const next = "changed.address@example.test";
    const res = await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: u.id,
        data: { firstName: "Same", lastName: "Name", email: next },
      },
      await accessFor(u.id)
    );
    const resData = expectData<OneData<"userProfileUpdate">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfileUpdate).toMatchObject({
      email: next,
      emailVerified: false,
    });
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({ email: next, emailVerified: false });
    const [msg] = await mail.waitFor(next);
    expect(msg.to).toEqual([next]);
    expect(msg.text).toMatch(/token=[\w.-]+/);
    expect(await mail.messages(u.email)).toEqual([]);
  });

  it("a change of letter case only keeps the user verified and sends no mail (U-B15)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const u = await f.user({
      role: "editor",
      email: "case.change@example.test",
    });
    const control = await f.user({
      role: "editor",
      email: "control.before@example.test",
    });
    const res = await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: u.id,
        data: {
          firstName: "Same",
          lastName: "Name",
          email: "Case.Change@example.test",
        },
      },
      await accessFor(u.id)
    );
    const resData = expectData<OneData<"userProfileUpdate">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfileUpdate.emailVerified).toBe(true);
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({ emailVerified: true });

    // mails leave in order: once the control mail has arrived, a mail for the case change would have too
    await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: control.id,
        data: {
          firstName: "Same",
          lastName: "Name",
          email: "control.after@example.test",
        },
      },
      await accessFor(control.id)
    );
    await mail.waitFor("control.after@example.test");
    expect(await mail.messages("case.change@example.test")).toEqual([]);
    expect(await mail.messages("Case.Change@example.test")).toEqual([]);
  });

  it("an e-mail address taken by another user is refused and nothing changes (U-B16)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const u = await f.user({
      role: "contributor",
      firstName: "Bleibt",
      lastName: "Gleich",
    });
    const other = await f.user({ role: "contributor" });
    const res = await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: u.id,
        data: { firstName: "Anders", lastName: "Anders", email: other.email },
      },
      await accessFor(u.id)
    );
    expect(firstError(res)).toBe("Email already taken");
    expect(res.data ?? null).toBeNull();
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({
      firstName: "Bleibt",
      lastName: "Gleich",
      email: u.email,
      emailVerified: true,
    });
    expect(await mail.messages(other.email)).toEqual([]);
  });

  it("a foreign id is refused for every role and nothing changes (U-B17)", async () => {
    const api = await startTestApi();
    const base = getBaseline().users;
    const victim = await getFactories().user({
      role: "user",
      firstName: "Opfer",
      lastName: "Unberührt",
    });
    for (const role of [
      "administrator",
      "editor",
      "contributor",
      "user",
    ] as const) {
      const s = await api.loginAs(role);
      const res = await api.gql(
        USER_PROFILE_UPDATE,
        {
          scope: SCOPE,
          id: victim.id,
          data: {
            firstName: "Gehackt",
            lastName: "Gehackt",
            email: victim.email,
          },
        },
        { as: s }
      );
      expect(isDenied(res, "userProfileUpdate")).toBe(true);
    }
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).toMatchObject({ firstName: "Opfer", lastName: "Unberührt" });
    expect(
      await testDb().user.findUnique({ where: { id: base.editor.id } })
    ).toMatchObject({ firstName: "Editor" });
  });

  it("an anonymous caller is refused (U-B17)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "user" });
    const res = await api.gql(USER_PROFILE_UPDATE, {
      scope: SCOPE,
      id: u.id,
      data: { firstName: "X", lastName: "Y", email: u.email },
    });
    expect(isRefused(res, "userProfileUpdate")).toBe(true);
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({ firstName: expect.stringMatching(/^First/) });
  });

  it("the fields role and userBanned are not part of the input and fail GraphQL validation (U-B17)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "user" });
    const own = await accessFor(u.id);
    for (const extra of [{ role: "administrator" }, { userBanned: true }]) {
      const res = await api.gql(
        USER_PROFILE_UPDATE,
        {
          scope: SCOPE,
          id: u.id,
          data: { firstName: "X", lastName: "Y", email: u.email, ...extra },
        },
        own
      );
      expect(res.data ?? null).toBeNull();
      expect(res.errors?.[0]?.message).toMatch(
        /^Variable "\$data" has invalid value: Expected value of type "UserProfileUpdateInput" not to include unknown field "(role|userBanned)"/
      );
    }
    expect(
      await testDb().user.findUnique({ where: { id: u.id } })
    ).toMatchObject({ role: "user", userBanned: false });
  });
});

describe("userProfilePasswordUpdate", () => {
  it("the new password logs in, the old one fails, and the cookie is cleared; no current password is asked (U-B18)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({
      role: "contributor",
      password: "old-password-123",
    });
    const res = await api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "new-password-456" },
      await accessFor(u.id)
    );
    const resData = expectData<OneData<"userProfilePasswordUpdate">>(res);
    expect(res.errors).toBeUndefined();
    expect(resData.userProfilePasswordUpdate).toEqual({ id: u.id });
    const cookie = res.setCookie.find((c) => c.startsWith("refreshToken="));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/refreshToken=;|Expires=Thu, 01 Jan 1970/);

    await expect(api.login(u.email, "old-password-123")).rejects.toThrow(
      /login failed/
    );
    const session = await api.login(u.email, "new-password-456");
    expect(session.user.id).toBe(u.id);
  });

  it("old refresh cookies stop refreshing once the token delete has run (U-B18)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "contributor" });
    const probe = await refreshCookieFor(u.id);
    expect(await refreshWithCookie(api, probe)).toBeTruthy(); // a cookie of this kind works before the change

    const stale = await refreshCookieFor(u.id);
    const hold = holdCall(
      await apiModule<TokenDao>("dao/token"),
      "daoTokenDeleteMany"
    );
    const change = api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "new-password-456" },
      await accessFor(u.id)
    );
    await hold.reached;
    hold.release();
    await Promise.all([change, hold.settled]);
    expect(
      await testDb().token.count({
        where: {
          userId: u.id,
          type: { in: ["access", "refresh", "resetPassword"] },
        },
      })
    ).toBe(0);
    expect(await refreshWithCookie(api, stale)).toBeUndefined();
  });

  it("the old refresh cookie no longer refreshes by the time the password change answers (U-B19)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "contributor" });
    const old = await refreshCookieFor(u.id);
    const hold = holdCall(
      await apiModule<TokenDao>("dao/token"),
      "daoTokenDeleteMany"
    );
    const change = api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "new-password-456" },
      await accessFor(u.id)
    );
    await hold.reached;
    // after a fix the change waits for the held delete; release it after a bounded wait instead of timing out
    if (!(await settlesWithin(change, FALLBACK_MS))) {
      hold.release();
      await hold.settled;
    }
    expect((await change).errors).toBeUndefined();
    const oldSessionRefreshes = await refreshWithCookie(api, old);
    hold.release();
    await hold.settled;
    expect(oldSessionRefreshes).toBeUndefined();
  });

  it("after a password change the access token of the user's other session is refused", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({ role: "contributor" });
    const changing = await accessFor(u.id);
    const other = await accessFor(u.id);
    const read = (token: string) =>
      api.gql<ProfileReadData>(
        USER_PROFILE_READ,
        { scope: SCOPE, id: u.id },
        { token }
      );
    expect((await read(other.token)).data?.userProfileRead?.id).toBe(u.id); // premise: the token works before the change

    const change = await api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "new-password-456" },
      changing
    );
    expect(change.errors).toBeUndefined();

    expect((await read(other.token)).data?.userProfileRead ?? null).toBeNull();
    const fresh = await api.login(u.email, "new-password-456");
    expect((await read(fresh.accessToken)).data?.userProfileRead?.id).toBe(
      u.id
    );
  });

  it("a password of 9 characters is refused (U-B20)", async () => {
    const api = await startTestApi();
    const u = await getFactories().user({
      role: "contributor",
      password: "old-password-123",
    });
    const res = await api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: u.id, password: "123456789" },
      await accessFor(u.id)
    );
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    await expect(api.login(u.email, "123456789")).rejects.toThrow(
      /login failed/
    );
  });

  it("a foreign id and an anonymous caller are refused and the password stays (U-B17)", async () => {
    const api = await startTestApi();
    const victim = await getFactories().user({
      role: "user",
      password: "victim-password-1",
    });
    const s = await api.loginAs("administrator");
    const foreign = await api.gql(
      USER_PROFILE_PASSWORD_UPDATE,
      { scope: SCOPE, id: victim.id, password: "hijacked-password-1" },
      { as: s }
    );
    expect(isDenied(foreign, "userProfilePasswordUpdate")).toBe(true);
    const anon = await api.gql(USER_PROFILE_PASSWORD_UPDATE, {
      scope: SCOPE,
      id: victim.id,
      password: "hijacked-password-1",
    });
    expect(isRefused(anon, "userProfilePasswordUpdate")).toBe(true);
    const session = await api.login(victim.email, "victim-password-1");
    expect(session.user.id).toBe(victim.id);
  });
});
