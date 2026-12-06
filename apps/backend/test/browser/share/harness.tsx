/**
 * Shared pieces of the share-mode browser tests (not a test file: the browser project collects only
 * *.browser.test.tsx). The share page is rendered inside session mode (support/session.tsx), so the
 * admin store and client exist next to it, as they would in one browser; the share page brings its own
 * client, store and session, and the tests check that none of them meets the other.
 */
import type { Mock } from "vitest";
import { ApolloProvider } from "@apollo/client/react";
import { parse, Kind } from "graphql";

import { ShareRoot } from "~/share/ShareApp";
import { createShareClient } from "~/share/shareClient";
import { createShareSession } from "~/share/shareSession";
import { getAppConfig } from "~/config";

import type { SessionMode } from "../../support/session";

export const SHARE_TOKEN = "T0kenOfTheLink_abcdefghijklmnopqrstuvwxyz0";

const inMinutes = (minutes: number) =>
  new Date(Date.now() + minutes * 60_000).toISOString();

/** What `authShareLogin` and `authShareRefresh` answer. */
export const shareSessionAnswer = (
  name: "authShareLogin" | "authShareRefresh",
  o: {
    access?: string;
    expiresInMinutes?: number;
    subject?: "Location" | "Event";
    recordId?: number;
  } = {}
) => ({
  data: {
    [name]: {
      access: {
        token: o.access ?? "share-access-1",
        expires: inMinutes(o.expiresInMinutes ?? 5),
      },
      subject: o.subject ?? "Location",
      recordId: o.recordId ?? 21,
      linkExpiresAt: inMinutes(60 * 24 * 7),
    },
  },
});

export const SHARE_INVALID = {
  errors: [
    {
      message: "Invalid share link",
      extensions: { code: "UNAUTHENTICATED" },
    },
  ],
  data: null,
};

export const SHARE_ENDED = {
  errors: [
    {
      message: "Share session ended",
      extensions: { code: "UNAUTHENTICATED" },
    },
  ],
  data: null,
};

export const NEEDS_REFRESH = {
  errors: [
    {
      message: "Authentication failed (maybe refresh)",
      extensions: { code: "UNAUTHENTICATED" },
    },
  ],
  data: null,
};

/** Puts `#<hash>` into the address of the test page (the page of the browser test, not the router's). */
export const setAddressHash = (hash: string) => {
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}${hash ? `#${hash}` : ""}`
  );
};

/** Renders the share page the way the app starts it: its own session and client. */
export const renderSharePage = (session: SessionMode) => {
  const config = getAppConfig();
  const shareSession = createShareSession(config.apiGraphQLUrl as string);
  const client = createShareClient(config, shareSession);
  const rendered = session.render({
    route: "/share",
    ui: (
      <ApolloProvider client={client}>
        <ShareRoot session={shareSession} />
      </ApolloProvider>
    ),
  });
  return { shareSession, client, rendered };
};

/** The GraphQL requests the page sent (query text parsed): operation and root fields. */
export const sentOperations = () => {
  const spy = window.fetch as unknown as Mock;
  return spy.mock.calls.flatMap(([, init]) => {
    const raw = (init as RequestInit | undefined)?.body;
    if (typeof raw !== "string") return [];
    const body = JSON.parse(raw) as { query?: string };
    if (!body.query) return [];
    const operation = parse(body.query).definitions.find(
      (d) => d.kind === Kind.OPERATION_DEFINITION
    );
    if (!operation || operation.kind !== Kind.OPERATION_DEFINITION) return [];
    return [
      {
        kind: operation.operation,
        name: operation.name?.value ?? "",
        rootFields: operation.selectionSet.selections.flatMap((s) =>
          s.kind === Kind.FIELD ? [s.name.value] : []
        ),
      },
    ];
  });
};

/** The root fields a share token may run (the API refuses everything else before it runs). */
export const SHARE_ROOT_FIELDS = {
  query: [
    "location",
    "event",
    "locations",
    "taxonomies",
    "moduleTaxonomies",
    "settings",
    "modules",
    "geocode",
    "imageStatus",
  ],
  mutation: [
    "locationUpdate",
    "eventUpdate",
    "imageDelete",
    "previewTicket",
    "authShareRefresh",
    "authShareLogout",
    // the exchange itself is public
    "authShareLogin",
  ],
};
