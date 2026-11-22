import {
  from,
  ApolloClient,
  InMemoryCache,
  ApolloLink,
  Observable,
  HttpLink,
} from "@apollo/client";
import { authRefreshMutationGQL } from "@culturemap/core";
import { onError } from "@apollo/client/link/error";
import { RetryLink } from "@apollo/client/link/retry";

import { authentication, user } from ".";

import { getAppConfig, AppConfig } from "~/config";

const config = getAppConfig();

export let client: ApolloClient<any> | null = null;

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

      const { data }: any = await client.mutate({
        fetchPolicy: "no-cache",
        mutation: authRefreshMutationGQL,
        variables: {
          scope: config.scope,
        },
      });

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

// Log any GraphQL errors or network error that occurred
const retryWithRefreshTokenLink = onError(
  ({ graphQLErrors, /* networkError, */ operation, forward }) => {
    // the refresh itself never waits for a refresh
    if (operation.operationName === "authRefresh") return;

    if (graphQLErrors) {
      const observables: Observable<any>[] = graphQLErrors.reduce(
        (observables, graphQLError) => {
          const { message, extensions } = graphQLError;
          // an "Access Denied" (FORBIDDEN) answer reaches the screen that asked:
          // the session is kept, only a failed refresh ends it
          if (
            message === "Authentication failed (maybe refresh)" &&
            extensions?.code === "UNAUTHENTICATED"
          ) {
            const observable = new Observable((observer) => {
              const sent = operation.getContext().headers?.authorization;
              const current = authentication.getAuthToken();

              const repeat = (token: string) => {
                operation.setContext(({ headers = {} }) => ({
                  headers: {
                    ...headers,
                    authorization: `Bearer ${token}`,
                  },
                }));

                forward(operation).subscribe({
                  next: observer.next.bind(observer),
                  error: observer.error.bind(observer),
                  complete: observer.complete.bind(observer),
                });
              };

              // another operation's refresh finished after this one was sent:
              // its new token is the answer, no second refresh
              if (current && sent !== `Bearer ${current.token}`) {
                repeat(current.token);
                return;
              }

              refreshSession().then(repeat, (error) => observer.error(error));
            });
            observables.push(observable);
          }
          return observables;
        },
        [] as Observable<any>[]
      );

      if (observables.length) return observables.shift();
    }
  }
);

const errorLink = onError(({ graphQLErrors, networkError }) => {
  if (graphQLErrors) {
    graphQLErrors.forEach((err) =>
      console.log(
        err,
        `[GQLError error]: ${err.message} ${err?.extensions?.code ?? ""}`
      )
    );
  }

  if (networkError) console.log(`[Network error]: ${networkError}`);
});

const createApolloClient = (settings: AppConfig) => {
  return new ApolloClient({
    ssrMode: typeof window === "undefined",
    link: from([
      authLink,
      retryWithRefreshTokenLink,
      new RetryLink({
        delay: {
          initial: 500,
          max: 20000,
          jitter: true,
        },
        attempts: {
          max: 3,
          retryIf: (error /*, _operation */) => {
            console.log(
              error,
              `Will retry C:${parseInt(error.statusCode, 10)} ${
                !!error &&
                ![400, 403, 404].includes(parseInt(error.statusCode, 10))
              }`
            );
            return (
              !!error &&
              ![400, 403, 404].includes(parseInt(error.statusCode, 10))
            );
          },
        },
      }),
      errorLink,
      new HttpLink({
        uri: settings.apiGraphQLUrl, // Server URL (must be absolute)
        credentials: "include", // Additional fetch() options like `credentials` or `headers`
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
