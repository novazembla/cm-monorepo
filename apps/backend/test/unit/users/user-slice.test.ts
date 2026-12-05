/**
 * Every reducer of the user slice of the admin app's Redux store.
 *
 * Targets:
 * - apps/backend/src/redux/slices/user.ts › userLogin
 * - apps/backend/src/redux/slices/user.ts › userLogout
 * - apps/backend/src/redux/slices/user.ts › userProfileUpdate
 * - apps/backend/src/redux/slices/user.ts › userEmailVerificationState
 * - apps/backend/src/redux/slices/user.ts › authRefreshing
 * - apps/backend/src/redux/slices/user.ts › authAllowRefresh
 */
import { describe, expect, it } from "vitest";
import reducer, {
  authAllowRefresh,
  authRefreshing,
  userEmailVerificationState,
  userLogin,
  userLogout,
  userProfileUpdate,
} from "~/redux/slices/user";

const appUserData = {
  id: 5,
  role: "editor",
  roles: ["editor"],
  permissions: ["userRead"],
  scope: "backend",
  firstName: "Ada",
  lastName: "Lovelace",
} as unknown as Parameters<typeof userLogin>[0]["appUserData"];
const initial = () => reducer(undefined, { type: "@@init" });
const loggedIn = () =>
  reducer(
    initial(),
    userLogin({ appUserData, expires: "2030-01-01T00:00:00.000Z" })
  );

describe("user slice", () => {
  it("starts logged out, with the e-mail verification unknown and refreshing allowed (U-UN12)", () => {
    expect(initial()).toEqual({
      authenticated: false,
      appUserData: null,
      emailVerified: "unknown",
      refreshing: false,
      allowRefresh: true,
      expires: new Date("1970-01-01").toISOString(),
    });
  });

  it("userLogin sets authenticated, the user and the expiry and clears refreshing (U-UN12)", () => {
    const refreshing = reducer(
      reducer(initial(), authRefreshing(true)),
      authAllowRefresh(false)
    );
    const state = reducer(
      refreshing,
      userLogin({ appUserData, expires: "2030-01-01T00:00:00.000Z" })
    );
    expect(state).toMatchObject({
      authenticated: true,
      appUserData,
      expires: "2030-01-01T00:00:00.000Z",
      refreshing: false,
      allowRefresh: true,
    });
  });

  it("userLogin keeps the e-mail verification state (U-UN12)", () => {
    const state = reducer(
      reducer(initial(), userEmailVerificationState("yes")),
      userLogin({ appUserData, expires: "x" })
    );
    expect(state.emailVerified).toBe("yes");
  });

  it("userLogout resets the session, including the e-mail verification state back to unknown (U-UN12)", () => {
    const state = reducer(
      reducer(
        reducer(loggedIn(), userEmailVerificationState("no")),
        authRefreshing(true)
      ),
      userLogout()
    );
    expect(state).toMatchObject({
      authenticated: false,
      appUserData: null,
      emailVerified: "unknown",
      refreshing: false,
      allowRefresh: true,
    });
    expect(Number.isNaN(Date.parse(state.expires))).toBe(false);
    expect(state.expires).not.toBe(new Date("1970-01-01").toISOString());
  });

  it("userProfileUpdate merges the names and keeps the other user data (U-UN12)", () => {
    const state = reducer(
      loggedIn(),
      userProfileUpdate({
        firstName: "Grace",
        lastName: "Hopper",
        emailVerified: undefined,
      })
    );
    expect(state.appUserData).toEqual({
      ...appUserData,
      firstName: "Grace",
      lastName: "Hopper",
    });
  });

  it("userProfileUpdate keeps the e-mail verification state unless one is given (U-UN12)", () => {
    const verified = reducer(loggedIn(), userEmailVerificationState("yes"));
    expect(
      reducer(
        verified,
        userProfileUpdate({
          firstName: "G",
          lastName: "H",
          emailVerified: undefined,
        })
      ).emailVerified
    ).toBe("yes");
    expect(
      reducer(
        verified,
        userProfileUpdate({
          firstName: "G",
          lastName: "H",
          emailVerified: "no",
        })
      ).emailVerified
    ).toBe("no");
  });

  it("userProfileUpdate without a logged-in user changes no names and still takes the verification state (U-UN12)", () => {
    const state = reducer(
      initial(),
      userProfileUpdate({ firstName: "G", lastName: "H", emailVerified: "yes" })
    );
    expect(state.appUserData).toBeNull();
    expect(state.emailVerified).toBe("yes");
  });

  it("userEmailVerificationState sets each of its three states (U-UN12)", () => {
    for (const value of ["yes", "no", "unknown"] as const) {
      expect(
        reducer(initial(), userEmailVerificationState(value)).emailVerified
      ).toBe(value);
    }
  });

  it("authRefreshing and authAllowRefresh set their flags (U-UN12)", () => {
    expect(reducer(initial(), authRefreshing(true)).refreshing).toBe(true);
    expect(
      reducer(reducer(initial(), authRefreshing(true)), authRefreshing(false))
        .refreshing
    ).toBe(false);
    expect(reducer(initial(), authAllowRefresh(false)).allowRefresh).toBe(
      false
    );
    expect(
      reducer(
        reducer(initial(), authAllowRefresh(false)),
        authAllowRefresh(true)
      ).allowRefresh
    ).toBe(true);
  });
});
