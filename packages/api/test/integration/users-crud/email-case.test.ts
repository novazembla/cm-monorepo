/**
 * Targets:
 * - packages/api/src/dao/user.ts › daoUserCheckIsEmailTaken, daoUserCreate
 * - packages/api/src/services/serviceUser.ts › userRegister, userCreate, userUpdate, userProfileUpdate
 *
 * E-mail addresses that differ only in letter case. Login and password reset look a user up
 * without regard to case, so two accounts that differ only in case make the lookup ambiguous;
 * every way of getting an address into the user table has to refuse a case variant of an
 * address that is already taken.
 *
 * Own file: the three operations send a verification mail, so the first startTestApi of the
 * file passes the Mailpit config.
 */
import type { AuthTokensData, SignupData } from "../auth/types";
import { beforeAll, describe, expect, it } from "vitest";
import { apiModule, holdCall } from "../../support/interleave";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startMailCapture } from "../../support/mail";
import { setPublicRegistration } from "../../support/public-registration";
import { AUTH_LOGIN } from "../auth/documents";
import {
  USER_CREATE,
  USER_PROFILE_UPDATE,
  USER_SIGNUP,
  USER_UPDATE,
  accessFor,
  createInput,
  updateInput,
} from "./documents";

const SCOPE = "backend";

beforeAll(async () => {
  const mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

/** How many user rows have this address, ignoring letter case. */
const countIgnoringCase = async (email: string) =>
  (await testDb().user.findMany({ select: { email: true } })).filter(
    (u) => u.email.toLowerCase() === email.toLowerCase()
  ).length;

describe("e-mail addresses that differ only in case", () => {
  it("a signup with the upper-case variant of a taken address is refused as taken (U-B1)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const res = await api.gql<SignupData>(USER_SIGNUP, {
      scope: SCOPE,
      data: {
        firstName: "Zwei",
        lastName: "Konto",
        email: "Editor@test.local",
        password: "a-long-password-1",
        acceptedTerms: true,
      },
    });
    expect(res.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
  });

  it("userCreate with the upper-case variant of a taken address is refused as taken (U-B1)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ email: "Editor@test.local" }) },
      { as: admin }
    );
    expect(res.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
  });

  it("changing an address to the upper-case variant of another user's address is refused, in the profile and in userUpdate (U-B1)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const admin = await api.loginAs("administrator");
    const own = await f.user({ role: "contributor" });
    const managed = await f.user({ role: "contributor" });
    const viaProfile = await api.gql(
      USER_PROFILE_UPDATE,
      {
        scope: SCOPE,
        id: own.id,
        data: { firstName: "A", lastName: "B", email: "EDITOR@test.local" },
      },
      await accessFor(own.id)
    );
    const viaAdmin = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: managed.id,
        data: updateInput({ email: "Editor@Test.local", role: "contributor" }),
      },
      { as: admin }
    );
    expect({
      profile: viaProfile.errors?.[0]?.message ?? "accepted",
      userUpdate: viaAdmin.errors?.[0]?.message ?? "accepted",
    }).toEqual({
      profile: "Email already taken",
      userUpdate: "Email already taken",
    });
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
    expect(getBaseline().users.editor.email).toBe("editor@test.local");
  });

  it("an address with % or _ in it is not taken because it matches the pattern of a stored address", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const res = await api.gql<SignupData>(USER_SIGNUP, {
      scope: SCOPE,
      data: {
        firstName: "Muster",
        lastName: "Konto",
        email: "e_itor@test.local",
        password: "a-long-password-1",
        acceptedTerms: true,
      },
    });
    expect(res.errors).toBeUndefined();
    expect(await countIgnoringCase("e_itor@test.local")).toBe(1);

    const admin = await api.loginAs("administrator");
    const wildcard = await api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ email: "%@test.local" }) },
      { as: admin }
    );
    expect(wildcard.errors).toBeUndefined();
  });

  it("a login with an address that only matches a stored address as a pattern is refused", async () => {
    const api = await startTestApi();
    const res = await api.gql<AuthTokensData>(AUTH_LOGIN, {
      scope: SCOPE,
      email: "e_itor@test.local",
      password: "pw-editor",
    });
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(res.data?.authLogin ?? null).toBeNull();
  });

  it("the database refuses a second user whose address differs from a stored one only in letter case", async () => {
    const base = getBaseline().users.editor;
    const row = {
      firstName: "Zwei",
      lastName: "Konto",
      email: "Editor@test.local",
      password: "x",
      role: "contributor",
      acceptedTerms: true,
    };
    expect(base.email).toBe("editor@test.local");
    await expect(testDb().user.create({ data: row })).rejects.toThrow();
  });

  it("two userCreate calls that differ only in case and pass the check together: the second to write is answered as taken", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const userDao =
      await apiModule<typeof import("../../../src/dao/user")>("dao/user");
    // the first call has passed the read of the address and waits to write
    const hold = holdCall(userDao.daoUser, "create");

    const first = api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ email: "Wettlauf@test.local" }) },
      { as: admin }
    );
    await hold.reached;
    const second = await api.gql(
      USER_CREATE,
      { scope: SCOPE, data: createInput({ email: "wettlauf@test.local" }) },
      { as: admin }
    );
    hold.release();
    const firstRes = await first;

    expect(second.errors).toBeUndefined();
    expect(firstRes.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("wettlauf@test.local")).toBe(1);
  });

  it("two userUpdate calls that change an address to variants of one address and pass the check together: the second to write is answered as taken", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const admin = await api.loginAs("administrator");
    const one = await f.user({ role: "contributor" });
    const two = await f.user({ role: "contributor" });
    const userDao =
      await apiModule<typeof import("../../../src/dao/user")>("dao/user");
    const hold = holdCall(userDao.daoUser, "update");

    const first = api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: one.id,
        data: updateInput({ email: "Gleich@test.local", role: "contributor" }),
      },
      { as: admin }
    );
    await hold.reached;
    const second = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: two.id,
        data: updateInput({ email: "gleich@test.local", role: "contributor" }),
      },
      { as: admin }
    );
    hold.release();
    const firstRes = await first;

    expect(second.errors).toBeUndefined();
    expect(firstRes.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("gleich@test.local")).toBe(1);
  });
});
