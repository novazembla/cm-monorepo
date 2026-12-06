// fallow-ignore-file duplicate-export -- the tests name the share cookie and the share login on their own, so a change in the API shows up as a failing test
/**
 * Edit links and share sessions for tests.
 *
 *   const link = await createShareLink("Location", loc.id);                    // { id, token, recordId, subject, createdById }
 *   const link2 = await createShareLink("Event", ev.id, { createdById: base.users.administrator.id, expiresAt, note: "x", revoked: true });
 *   const session = await shareLogin(api, link.token);                         // { accessToken, cookie, linkId, sessionId, subject, recordId, linkExpiresAt }
 *   await api.gql(doc, vars, { token: session.accessToken });                  // a request as the link holder
 *   await api.gql(refreshDoc, {}, { cookie: session.cookie });                // the share cookie alone
 *   await shareLogin(api, "not a link");                                       // throws with the answer; use `shareLoginRaw` to look at it
 *
 * `createShareLink` writes through the API's own DAO (`daoShareLinkCreate`), like the link operations do. The token is random
 * and only its hash is stored; `token` gives a test the value the editor would have been shown. Defaults: created by the
 * baseline editor, expires in 14 days, no note.
 */
import { addDays } from "date-fns";
import { getBaseline, testDb } from "./db";
import { apiModule } from "./interleave";
import type { GqlResult, TestApi } from "./api";

export const SHARE_COOKIE = "shareRefreshToken";

export const SHARE_LOGIN = /* GraphQL */ `
  mutation authShareLogin($token: String!) {
    authShareLogin(token: $token) {
      access { token expires }
      subject
      recordId
      linkExpiresAt
    }
  }
`;

export const SHARE_REFRESH = /* GraphQL */ `
  mutation authShareRefresh {
    authShareRefresh {
      access { token expires }
      subject
      recordId
      linkExpiresAt
    }
  }
`;

export const SHARE_LOGOUT = /* GraphQL */ `
  mutation authShareLogout {
    authShareLogout { result }
  }
`;

export interface ShareSessionData {
  access: { token: string; expires: string };
  subject: "Location" | "Event";
  recordId: number;
  linkExpiresAt: string;
}

export interface CreatedShareLink {
  id: number;
  token: string;
  subject: "Location" | "Event";
  recordId: number;
  createdById: number;
  expiresAt: Date;
}

export interface CreateShareLinkOptions {
  createdById?: number;
  expiresAt?: Date;
  note?: string;
  /** the token to hash; default: a random one */
  token?: string;
  /** end the link at once (sets `revokedAt`) */
  revoked?: boolean;
}

export async function createShareLink(
  subject: "Location" | "Event",
  recordId: number,
  o: CreateShareLinkOptions = {}
): Promise<CreatedShareLink> {
  const service = await apiModule<
    typeof import("../../src/services/serviceShareLink")
  >("services/serviceShareLink");
  const dao =
    await apiModule<typeof import("../../src/dao/shareLink")>("dao/shareLink");

  const token = o.token ?? service.shareSecretNew();
  const createdById = o.createdById ?? getBaseline().users.editor.id;
  const expiresAt = o.expiresAt ?? addDays(new Date(), 14);
  const row = await dao.daoShareLinkCreate({
    tokenHash: service.shareSecretHash(token),
    subject,
    recordId,
    createdById,
    expiresAt,
    note: o.note,
  });
  if (o.revoked)
    await testDb().shareLink.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });

  return { id: row.id, token, subject, recordId, createdById, expiresAt };
}

export interface ShareLoginResult {
  res: GqlResult<{ authShareLogin?: ShareSessionData | null }>;
  /** `shareRefreshToken=<value>`, ready for a Cookie header; undefined when the answer set none */
  cookie: string | undefined;
}

/** The raw answer of `authShareLogin`, with the share cookie it set. */
export async function shareLoginRaw(
  api: TestApi,
  token: string,
  opts: { cookie?: string } = {}
): Promise<ShareLoginResult> {
  const res = await api.gql<{ authShareLogin?: ShareSessionData | null }>(
    SHARE_LOGIN,
    { token },
    opts
  );
  return { res, cookie: shareCookieOf(res.setCookie) };
}

/** The `name=value` pair of the share cookie in a response, when it carries a value. */
export function shareCookieOf(setCookie: string[]): string | undefined {
  const raw = setCookie.find((c) => c.startsWith(`${SHARE_COOKIE}=`));
  const pair = raw?.split(";")[0];
  return pair && pair !== `${SHARE_COOKIE}=` ? pair : undefined;
}

export interface ShareSession {
  accessToken: string;
  /** `shareRefreshToken=<value>` */
  cookie: string;
  linkId: number;
  sessionId: number;
  subject: "Location" | "Event";
  recordId: number;
  linkExpiresAt: string;
  /** when the access token ends, as the API answered */
  expires: string;
}

/** Opens the link like the share page does, and gives the access token and the cookie of the session. */
export async function shareLogin(
  api: TestApi,
  token: string
): Promise<ShareSession> {
  const { res, cookie } = await shareLoginRaw(api, token);
  const data = res.data?.authShareLogin;
  if (!data || !cookie)
    throw new Error(
      `share login failed: ${JSON.stringify(res.errors ?? res.data)}`
    );

  const session = await testDb().shareSession.findFirst({
    where: { shareLink: { tokenHash: await hashOf(token) } },
    orderBy: { id: "desc" },
    select: { id: true, shareLinkId: true },
  });
  if (!session) throw new Error("share login stored no session");

  return {
    accessToken: data.access.token,
    cookie,
    linkId: session.shareLinkId,
    sessionId: session.id,
    subject: data.subject,
    recordId: data.recordId,
    linkExpiresAt: data.linkExpiresAt,
    expires: data.access.expires,
  };
}

const hashOf = async (token: string): Promise<string> =>
  (
    await apiModule<typeof import("../../src/services/serviceShareLink")>(
      "services/serviceShareLink"
    )
  ).shareSecretHash(token);
