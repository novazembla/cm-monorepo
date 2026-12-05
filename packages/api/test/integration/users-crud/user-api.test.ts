/**
 * Characterisation of the user API (`users`, `adminUsers`, `userRead`, `userProfileRead`, `userCreate`,
 * `userUpdate`, `userProfileUpdate`, `userDelete`, `userSignup`) through GraphQL: the whole answer of each
 * field with every output field selected, who is refused and with what, and that a refused caller changes
 * nothing (join tables included). Written against the Nexus schema and kept unchanged across the move to
 * Pothos: the answers must not change.
 *
 * What the other files of this directory pin (access per role, paging, filters, e-mail rules, passwords)
 * is not repeated here.
 */
import type { OneData } from "./types";
import { expectData } from "../../support/graphql-result";
import type { SignupData } from "../auth/types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { setPublicRegistration } from "../../support/public-registration";
import {
  ADMIN_USERS,
  USER_DELETE,
  USER_SIGNUP,
  USER_UPDATE,
  createInput,
  updateInput,
} from "./documents";

// the first call of a file decides the site config: a page size of 2 for every test of this file
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const SCOPE = "backend";
const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];
const NOT_AUTHORIZED = [
  { message: "Not authorized", extensions: { code: "UNAUTHENTICATED" } },
];

const USER_FIELDS = `__typename id profileImageId firstName lastName email emailVerified role userBanned
  ownsEventImports ownsContentOnDelete ownsSubmittedSuggestions createdAt updatedAt`;
const USERS = `query ($pageIndex: Int, $pageSize: Int, $where: JSON, $orderBy: JSON) {
  users(pageIndex: $pageIndex, pageSize: $pageSize, where: $where, orderBy: $orderBy) { totalCount users { ${USER_FIELDS} } }
}`;
const USER_READ_ALL = `query ($scope: String!, $id: Int!) { userRead(scope: $scope, id: $id) { ${USER_FIELDS} } }`;
const PROFILE_READ_ALL = `query ($scope: String!, $id: Int!) {
  userProfileRead(scope: $scope, id: $id) { __typename id profileImageId firstName lastName email emailVerified
    profileImage { id ownerId nanoid status cropPosition meta orderNumber alt credits createdAt updatedAt } }
}`;
const SIGNUP_ALL = `mutation ($scope: String!, $data: UserSignupInput!) {
  userSignup(scope: $scope, data: $data) { __typename user { __typename id } tokens { __typename access { __typename expires } preview { expires } } }
}`;
const CREATE_ALL = `mutation ($scope: String!, $data: UserCreateInput!) { userCreate(scope: $scope, data: $data) { ${USER_FIELDS} } }`;
const PROFILE_UPDATE_ALL = `mutation ($scope: String!, $id: Int!, $data: UserProfileUpdateInput!) {
  userProfileUpdate(scope: $scope, id: $id, data: $data) { ${USER_FIELDS} }
}`;

/** Every row of the module's tables and of all implicit join tables (names start with an underscore). */
const snapshot = async () => {
  const db = testDb();
  const joins = await db.$queryRaw<{ table_name: string }[]>`
    select table_name from information_schema.tables where table_schema = current_schema() and table_name like '\\_%' escape '\\' order by table_name`;
  const out: Record<string, unknown> = {
    users: await db.user.findMany({ orderBy: { id: "asc" } }),
    images: await db.image.findMany({ orderBy: { id: "asc" } }),
  };
  for (const { table_name } of joins)
    out[table_name] = await db.$queryRawUnsafe(
      `select to_jsonb(t) as r from "${table_name}" t order by 1`
    );
  return out;
};

const iso = (d: Date) => d.toISOString();

/** The answer of every `User` field for a stored row. */
const userAnswer = (row: Awaited<ReturnType<typeof rowOf>>) => ({
  __typename: "User",
  id: row.id,
  profileImageId: row.profileImageId,
  firstName: row.firstName,
  lastName: row.lastName,
  email: row.email,
  emailVerified: row.emailVerified,
  role: row.role,
  userBanned: row.userBanned,
  ownsEventImports: row.ownsEventImports,
  ownsContentOnDelete: row.ownsContentOnDelete,
  ownsSubmittedSuggestions: row.ownsSubmittedSuggestions,
  createdAt: iso(row.createdAt),
  updatedAt: iso(row.updatedAt),
});
const rowOf = async (id: number) =>
  await testDb().user.findUniqueOrThrow({ where: { id } });

describe("reading users", () => {
  it("users answers the page with every User field and uses the configured page size", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const rows = await testDb().user.findMany({ orderBy: { id: "asc" } });

    const res = await api.gql(USERS, { orderBy: { id: "asc" } }, { as: admin });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      users: {
        totalCount: rows.length,
        users: await Promise.all(rows.slice(0, 2).map((r) => userAnswer(r))),
      },
    });
  });

  it("users answers the total only when only the total is selected", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");

    const res = await api.gql(
      "query { users { totalCount } }",
      {},
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ users: { totalCount: 4 } });
  });

  it("userRead answers every field of a user, as User", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const { contributor } = getBaseline().users;

    const res = await api.gql(
      USER_READ_ALL,
      { scope: SCOPE, id: contributor.id },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      userRead: userAnswer(await rowOf(contributor.id)),
    });
  });

  it("userProfileRead answers as ProfileUser with the profile image and every Image field", async () => {
    const api = await startApi();
    const { contributor } = getBaseline().users;
    const image = await getFactories().image({
      ownerId: contributor.id,
      type: "profile",
      withFiles: true,
      alt: { de: "Foto", en: "Photo" },
      credits: { de: "Quelle", en: "Source" },
      cropPosition: 3,
      orderNumber: 7,
    });
    await testDb().user.update({
      where: { id: contributor.id },
      data: { profileImageId: image.id },
    });
    const session = await api.loginAs("contributor");
    const row = await testDb().image.findUniqueOrThrow({
      where: { id: image.id },
    });

    const res = await api.gql(
      PROFILE_READ_ALL,
      { scope: SCOPE, id: contributor.id },
      { as: session }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      userProfileRead: {
        __typename: "ProfileUser",
        id: contributor.id,
        profileImageId: image.id,
        firstName: contributor.firstName,
        lastName: contributor.lastName,
        email: contributor.email,
        emailVerified: true,
        profileImage: {
          id: image.id,
          ownerId: contributor.id,
          nanoid: image.nanoid,
          status: row.status,
          cropPosition: 3,
          // only the public keys of the stored meta: no file paths, no upload folder
          meta: {
            availableSizes: (row.meta as { availableSizes: unknown })
              .availableSizes,
            imageType: "normal",
            mimeType: "image/jpeg",
            size: (row.meta as { size: unknown }).size,
          },
          orderNumber: 7,
          alt: { de: "Foto", en: "Photo" },
          credits: { de: "Quelle", en: "Source" },
          createdAt: iso(row.createdAt),
          updatedAt: iso(row.updatedAt),
        },
      },
    });
  });

  it("adminUsers answers exactly id and names for an editor", async () => {
    const api = await startApi();
    const editor = await api.loginAs("editor");
    const rows = await testDb().user.findMany({
      where: { role: { in: ["editor", "administrator"] } },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    const res = await api.gql(
      ADMIN_USERS,
      { roles: ["editor", "administrator"] },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      adminUsers: rows.map((r) => ({
        id: r.id,
        firstName: r.firstName,
        lastName: r.lastName,
      })),
    });
  });

  it("a caller with only a refresh cookie is told to refresh on users, adminUsers, userRead and userProfileRead", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const { administrator } = getBaseline().users;
    const docs = [
      ["users", "query { users { totalCount } }"],
      ["adminUsers", 'query { adminUsers(roles: ["editor"]) { id } }'],
      [
        "userRead",
        `query { userRead(scope: "${SCOPE}", id: ${administrator.id}) { id } }`,
      ],
      [
        "userProfileRead",
        `query { userProfileRead(scope: "${SCOPE}", id: ${administrator.id}) { id } }`,
      ],
    ];

    for (const [name, doc] of docs) {
      const res = await api.gql(doc, {}, { cookie: admin.refreshCookie });
      expect(res.errors, name).toEqual(REFRESH);
      // the nullable fields answer null, the non-null ones null the whole data
      expect(res.data, name).toEqual(
        name === "users" || name === "adminUsers" ? { [name]: null } : null
      );
    }
  });
});

describe("writing users", () => {
  it("userCreate answers the new user with every field and stores it", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");

    const res = await api.gql(
      CREATE_ALL,
      {
        scope: SCOPE,
        data: createInput({
          email: "char.create@example.test",
          role: "editor",
          ownsEventImports: true,
        }),
      },
      { as: admin }
    );
    const resData = expectData<OneData<"userCreate", { id: number }>>(res);

    expect(res.errors).toBeUndefined();
    const id = resData.userCreate.id;
    expect(res.data).toEqual({ userCreate: userAnswer(await rowOf(id)) });
    expect(resData.userCreate).toMatchObject({
      __typename: "User",
      email: "char.create@example.test",
      role: "editor",
      ownsEventImports: true,
      emailVerified: false,
    });
  });

  it("userUpdate answers result true and stores the change", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const { contributor } = getBaseline().users;

    const res = await api.gql(
      USER_UPDATE,
      {
        scope: SCOPE,
        id: contributor.id,
        data: updateInput({
          email: contributor.email,
          firstName: "Geaendert",
          lastName: "Name",
          role: "editor",
          userBanned: true,
        }),
      },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ userUpdate: { result: true } });
    expect(await rowOf(contributor.id)).toMatchObject({
      firstName: "Geaendert",
      lastName: "Name",
      role: "editor",
      userBanned: true,
    });
  });

  it("userProfileUpdate answers the user with every field and stores the change", async () => {
    const api = await startApi();
    const { contributor } = getBaseline().users;
    const session = await api.loginAs("contributor");

    const res = await api.gql(
      PROFILE_UPDATE_ALL,
      {
        scope: SCOPE,
        id: contributor.id,
        data: {
          firstName: "Neuer",
          lastName: "Profilname",
          email: contributor.email,
        },
      },
      { as: session }
    );
    const resData = expectData<OneData<"userProfileUpdate">>(res);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      userProfileUpdate: userAnswer(await rowOf(contributor.id)),
    });
    expect(resData.userProfileUpdate).toMatchObject({
      firstName: "Neuer",
      lastName: "Profilname",
    });
  });

  it("userDelete answers result true and removes the user", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const victim = await getFactories().user({ role: "user" });

    const res = await api.gql(
      USER_DELETE,
      { scope: SCOPE, id: victim.id },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ userDelete: { result: true } });
    expect(
      await testDb().user.findUnique({ where: { id: victim.id } })
    ).toBeNull();
  });

  it("a caller with only a refresh cookie is told to refresh on every write and nothing is written", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const contributor = await api.loginAs("contributor");
    const { contributor: c } = getBaseline().users;
    const victim = await getFactories().user({ role: "user" });
    const before = await snapshot();
    const cases: [string, string, Record<string, unknown>, string][] = [
      [
        "userCreate",
        CREATE_ALL,
        {
          scope: SCOPE,
          data: createInput({ email: "refresh.only@example.test" }),
        },
        admin.refreshCookie,
      ],
      [
        "userUpdate",
        USER_UPDATE,
        {
          scope: SCOPE,
          id: victim.id,
          data: updateInput({ email: victim.email, firstName: "X" }),
        },
        admin.refreshCookie,
      ],
      [
        "userDelete",
        USER_DELETE,
        { scope: SCOPE, id: victim.id },
        admin.refreshCookie,
      ],
      [
        "userProfileUpdate",
        PROFILE_UPDATE_ALL,
        {
          scope: SCOPE,
          id: c.id,
          data: { firstName: "X", lastName: "Y", email: c.email },
        },
        contributor.refreshCookie,
      ],
    ];

    for (const [name, doc, vars, cookie] of cases) {
      const res = await api.gql(doc, vars, { cookie });
      expect(res.errors, name).toEqual(REFRESH);
      expect(res.data, name).toBeNull();
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("userSignup", () => {
  it("answers the AuthPayload of the new user and stores it", async () => {
    const api = await startApi();
    await setPublicRegistration(true);

    const res = await api.gql(SIGNUP_ALL, {
      scope: SCOPE,
      data: {
        firstName: "Sign",
        lastName: "Up",
        email: "char.signup@example.test",
        password: "a-long-password-1",
        acceptedTerms: true,
      },
    });

    expect(res.errors).toBeUndefined();
    const stored = await testDb().user.findUniqueOrThrow({
      where: { email: "char.signup@example.test" },
    });
    expect(res.data).toEqual({
      userSignup: {
        __typename: "AuthPayload",
        user: { __typename: "AuthUser", id: stored.id },
        tokens: {
          __typename: "AuthPayloadTokens",
          access: {
            __typename: "AuthPayloadToken",
            expires: expect.any(String),
          },
          preview: { expires: expect.any(String) },
        },
      },
    });
  });

  it("with registration off a logged-in caller is forbidden and an anonymous one is not authorized; nothing is written", async () => {
    const api = await startApi();
    await setPublicRegistration(false);
    const editor = await api.loginAs("editor");
    const before = await snapshot();
    const vars = {
      scope: SCOPE,
      data: {
        firstName: "No",
        lastName: "Signup",
        email: "no.signup@example.test",
        password: "a-long-password-1",
        acceptedTerms: true,
      },
    };

    const loggedIn = await api.gql<SignupData>(USER_SIGNUP, vars, {
      as: editor,
    });
    const anonymous = await api.gql<SignupData>(USER_SIGNUP, vars);

    expect(loggedIn.errors).toEqual(FORBIDDEN);
    expect(loggedIn.data).toBeNull();
    expect(anonymous.errors).toEqual(NOT_AUTHORIZED);
    expect(anonymous.data).toBeNull();
    expect(await snapshot()).toEqual(before);
  });
});

describe("the type of the read fields", () => {
  it("userProfileRead names ProfileUser and userRead names User in a typed fragment", async () => {
    const api = await startApi();
    const admin = await api.loginAs("administrator");
    const { administrator } = getBaseline().users;

    const res = await api.gql(
      `query ($scope: String!, $id: Int!) {
         userRead(scope: $scope, id: $id) { ... on User { id role } }
         userProfileRead(scope: $scope, id: $id) { ... on ProfileUser { id profileImage { id } } }
       }`,
      { scope: SCOPE, id: administrator.id },
      { as: admin }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      userRead: { id: administrator.id, role: "administrator" },
      userProfileRead: { id: administrator.id, profileImage: null },
    });
    // a user's read of the type behind the shared fields
    const base = await api.gql(
      `query { __type(name: "UserBaseNode") { kind possibleTypes { name } } }`
    );
    const baseData = expectData<{
      __type: { kind: string; possibleTypes: { name: string }[] };
    }>(base);
    expect({
      kind: baseData.__type.kind,
      types: baseData.__type.possibleTypes
        .map((t: { name: string }) => t.name)
        .sort(),
    }).toEqual({ kind: "INTERFACE", types: ["ProfileUser", "User"] });
  });
});
