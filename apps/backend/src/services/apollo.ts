import {
  ApolloClient,
  InMemoryCache,
  ApolloLink,
  CombinedGraphQLErrors,
  CombinedProtocolErrors,
  Observable,
  HttpLink,
  ServerError,
  ServerParseError,
} from "@apollo/client";
import { authRefreshMutationGQL } from "@culturemap/core";
import { ErrorLink } from "@apollo/client/link/error";
import { RetryLink } from "@apollo/client/link/retry";
import { OperationTypeNode } from "graphql";

import { authentication, user } from ".";

import { getAppConfig, AppConfig } from "~/config";

const config = getAppConfig();

export let client: ApolloClient | null = null;

const authLink = new ApolloLink((operation, forward) => {
  // retrieve access token from memory
  const accessToken = authentication.getAuthToken();

  if (accessToken) {
    operation.setContext(({ headers = {} }) => ({
      headers: {
        ...headers,
        authorization: `Bearer ${accessToken.token}`,
      },
    }));
  }

  // Call the next link in the middleware chain.
  return forward(operation);
});

/**
 * The refresh that is running, if any. Every operation answered "Authentication
 * failed (maybe refresh)" while it runs waits for this one promise instead of
 * starting its own refresh: parallel refreshes would use up the single refresh
 * token and log the user out.
 */
let refreshing: Promise<string> | null = null;

/** Gets new tokens with the refresh cookie; resolves with the new access token. A failed refresh logs the user out (once). */
export const refreshSession = (): Promise<string> => {
  if (refreshing) return refreshing;

  const run = async (): Promise<string> => {
    try {
      user.setAllowRefresh(false);
      user.setRefreshing(true);

      if (!client) throw new Error("Can't refresh session");

      const { data, error }: any = await client.mutate({
        fetchPolicy: "no-cache",
        mutation: authRefreshMutationGQL,
        variables: {
          scope: config.scope,
        },
      });

      // a network or HTTP failure of the refresh ends the session like a thrown error;
      // a GraphQL error leaves no tokens and is caught below
      if (error && !CombinedGraphQLErrors.is(error)) throw error;

      if (
        data?.authRefresh?.tokens?.access &&
        data?.authRefresh?.tokens?.preview &&
        data?.authRefresh?.tokens?.refresh
      ) {
        const payload = authentication.getTokenPayload(
          data.authRefresh.tokens.access
        );
        const payloadPreview = authentication.getTokenPayload(
          data.authRefresh.tokens.preview
        );

        if (payload && payloadPreview) {
          authentication.setAuthToken(data.authRefresh.tokens.access);
          authentication.setPreviewToken(data.authRefresh.tokens.preview);
          authentication.setRefreshCookie(data.authRefresh.tokens.refresh);

          user.setAllowRefresh(true);
          user.login(payload.user);

          return data.authRefresh.tokens.access.token as string;
        }
        throw new Error("Unable to fetch new access token (1)");
      }
      throw new Error("Unable to fetch new access token (2)");
    } catch (error) {
      await user.logout();
      throw error;
    }
  };

  refreshing = run().finally(() => {
    refreshing = null;
  });
  return refreshing;
};

const isRefreshAnswer = (error: {
  message: string;
  extensions?: Record<string, unknown>;
}) =>
  // an "Access Denied" (FORBIDDEN) answer reaches the screen that asked:
  // the session is kept, only a failed refresh ends it
  error.message === "Authentication failed (maybe refresh)" &&
  error.extensions?.code === "UNAUTHENTICATED";

const retryWithRefreshTokenLink = new ErrorLink(
  ({ error, operation, forward }) => {
    // the refresh itself never waits for a refresh
    if (operation.operationName === "authRefresh") return;

    if (!CombinedGraphQLErrors.is(error) || !error.errors.some(isRefreshAnswer))
      return;

    return new Observable<ApolloLink.Result>((observer) => {
      const sent = operation.getContext().headers?.authorization;
      const current = authentication.getAuthToken();

      const repeat = (token: string) => {
        operation.setContext(({ headers = {} }) => ({
          headers: {
            ...headers,
            authorization: `Bearer ${token}`,
          },
        }));

        forward(operation).subscribe(observer);
      };

      // another operation's refresh finished after this one was sent:
      // its new token is the answer, no second refresh
      if (current && sent !== `Bearer ${current.token}`) {
        repeat(current.token);
        return;
      }

      refreshSession().then(repeat, (refreshError) =>
        observer.error(refreshError)
      );
    });
  }
);

// Log any GraphQL errors or network error that occurred
const errorLink = new ErrorLink(({ error }) => {
  if (CombinedGraphQLErrors.is(error)) {
    error.errors.forEach((err) =>
      console.log(
        err,
        `[GQLError error]: ${err.message} ${err?.extensions?.code ?? ""}`
      )
    );
  } else {
    console.log(`[Network error]: ${error}`);
  }
});

const statusOf = (error: unknown) =>
  ServerError.is(error) || ServerParseError.is(error)
    ? error.statusCode
    : undefined;

/** Sends of one operation, the first one included. */
const MAX_SENDS = 3;
/** A server asking for a longer wait than this gets no retry: the error reaches the screen instead. */
const RETRY_AFTER_LIMIT_MS = 20000;
const TRANSIENT_STATUSES = [408, 429, 502, 503, 504];

/** A failure without any HTTP answer (the request did not get through): no status, no GraphQL or protocol error. */
const isNetworkError = (error: unknown) =>
  !ServerError.is(error) &&
  !ServerParseError.is(error) &&
  !CombinedGraphQLErrors.is(error) &&
  !CombinedProtocolErrors.is(error);

const HTTP_DATE = /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/** The wait the server asked for with `Retry-After`, in ms (seconds or an HTTP date); undefined if absent or unreadable. */
export const retryAfterOf = (error: unknown): number | undefined => {
  if (!ServerError.is(error) && !ServerParseError.is(error)) return undefined;
  const value = error.response?.headers?.get("Retry-After")?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  // only the HTTP date format: Date.parse alone also accepts values such as "1.5" or "-1" as dates in the past
  if (!HTTP_DATE.test(value)) return undefined;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now());
};

const createApolloClient = (settings: AppConfig) => {
  return new ApolloClient({
    link: ApolloLink.from([
      authLink,
      retryWithRefreshTokenLink,
      new RetryLink({
        // a retry waits as long as the server asked; otherwise the back-off (initial 500 ms, at most 20 s, full jitter)
        delay: (count, _operation, error) =>
          retryAfterOf(error) ?? Math.random() * Math.min(RETRY_AFTER_LIMIT_MS, 500 * 2 ** count),
        // only transient failures of queries are retried: a mutation may have been done by the API
        // even if its answer was lost
        attempts: (count, operation, error) => {
          if (count >= MAX_SENDS) return false;
          if (operation.operationType !== OperationTypeNode.QUERY) return false;
          const status = statusOf(error);
          const transient =
            status === undefined ? isNetworkError(error) : TRANSIENT_STATUSES.includes(status);
          if (!transient) return false;
          const wait = retryAfterOf(error);
          return wait === undefined || wait <= RETRY_AFTER_LIMIT_MS;
        },
      }),
      errorLink,
      new HttpLink({
        uri: settings.apiGraphQLUrl, // Server URL (must be absolute)
        credentials: "include", // Additional fetch() options like `credentials` or `headers`
        // "*/*" makes the API answer "application/json", so HTTP error answers stay network
        // errors that the retry link can see; the default of this client makes the API answer
        // in a content type that turns them into GraphQL results and changes which are retried
        headers: { accept: "*/*" },
      }),
    ]),
    cache: new InMemoryCache({
      // TODO: add caching info ... 
    }),
    defaultOptions: {
      watchQuery: {
        fetchPolicy: "network-only",
        errorPolicy: "all",
      },
      query: {
        // TODO: revist better caching at some point
        fetchPolicy: "network-only",
        errorPolicy: "all",
      },
      mutate: {
        errorPolicy: "all",
      },
    },
  });
};

export const initializeClient = (settings: AppConfig) => {
  const aClient = client ?? createApolloClient(settings);

  // For SSG and SSR always create a new Apollo Client
  if (typeof window === "undefined") return aClient;
  // Create the Apollo Client once in the client
  if (!client) client = aClient;

  return aClient;
};

const defaults = {
  client,
  initializeClient,
};

export default defaults;
