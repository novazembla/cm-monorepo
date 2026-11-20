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
import { beforeAll, describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startMailCapture } from "../../support/mail";
import { setPublicRegistration } from "../../support/public-registration";
import { USER_CREATE, USER_PROFILE_UPDATE, USER_SIGNUP, USER_UPDATE, accessFor, createInput, updateInput } from "./documents";

const SCOPE = "backend";

beforeAll(async () => {
  const mail = await startMailCapture();
  await startTestApi({ config: mail.apiConfig }); // first startTestApi of the file
}, 120_000);

/** How many user rows have this address, ignoring letter case. */
const countIgnoringCase = async (email: string) =>
  (await testDb().user.findMany({ select: { email: true } })).filter((u) => u.email.toLowerCase() === email.toLowerCase()).length;

describe("e-mail addresses that differ only in case", () => {
  it("[BUG] KB-10801 a signup with the upper-case variant of a taken address is refused as taken (U-B1)", async () => {
    const api = await startTestApi();
    await setPublicRegistration(true);
    const res = await api.gql(USER_SIGNUP, {
      scope: SCOPE,
      data: { firstName: "Zwei", lastName: "Konto", email: "Editor@test.local", password: "a-long-password-1", acceptedTerms: true },
    });
    expect(res.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
  });

  it("[BUG] KB-10801 userCreate with the upper-case variant of a taken address is refused as taken (U-B1)", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const res = await api.gql(USER_CREATE, { scope: SCOPE, data: createInput({ email: "Editor@test.local" }) }, { as: admin });
    expect(res.errors?.[0]?.message).toBe("Email already taken");
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
  });

  it("[BUG] KB-10801 changing an address to the upper-case variant of another user's address is refused, in the profile and in userUpdate (U-B1)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const admin = await api.loginAs("administrator");
    const own = await f.user({ role: "contributor" });
    const managed = await f.user({ role: "contributor" });
    const viaProfile = await api.gql(
      USER_PROFILE_UPDATE,
      { scope: SCOPE, id: own.id, data: { firstName: "A", lastName: "B", email: "EDITOR@test.local" } },
      await accessFor(own.id)
    );
    const viaAdmin = await api.gql(
      USER_UPDATE,
      { scope: SCOPE, id: managed.id, data: updateInput({ email: "Editor@Test.local", role: "contributor" }) },
      { as: admin }
    );
    expect({
      profile: viaProfile.errors?.[0]?.message ?? "accepted",
      userUpdate: viaAdmin.errors?.[0]?.message ?? "accepted",
    }).toEqual({ profile: "Email already taken", userUpdate: "Email already taken" });
    expect(await countIgnoringCase("editor@test.local")).toBe(1);
    expect(getBaseline().users.editor.email).toBe("editor@test.local");
  });
});
