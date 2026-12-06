import {
  ApolloClient,
  ApolloLink,
  CombinedGraphQLErrors,
  HttpLink,
  InMemoryCache,
  Observable,
} from "@apollo/client";
import { ErrorLink } from "@apollo/client/link/error";

import type { AppConfig } from "~/config";
import type { ShareSession } from "./shareSession";

// The message text is a contract with the API (AUTH_MESSAGES.refresh in
// packages/api/src/errors/index.ts). Change both sides together.
const isRefreshAnswer = (error: {
  message: string;
  extensions?: Record<string, unknown>;
}) =>
  error.message === "Authentication failed (maybe refresh)" &&
  error.extensions?.code === "UNAUTHENTICATED";

/**
 * The Apollo client of the share page: it sends the share access token and, when the API says the
 * token is spent, renews it once through the share session and repeats the operation. It has its own
 * cache and shares nothing with the admin client.
 */
export const createShareClient = (config: AppConfig, session: ShareSession) => {
  const authLink = new ApolloLink((operation, forward) => {
    const access = session.getToken();
    if (access)
      operation.setContext(({ headers = {} }) => ({
        headers: { ...headers, authorization: `Bearer ${access.token}` },
      }));
    return forward(operation);
  });

  const renewLink = new ErrorLink(({ error, operation, forward }) => {
    if (!CombinedGraphQLErrors.is(error) || !error.errors.some(isRefreshAnswer))
      return;

    return new Observable<ApolloLink.Result>((observer) => {
      const sent = operation.getContext().headers?.authorization;
      const repeat = () => {
        const access = session.getToken();
        if (!access) {
          observer.error(error);
          return;
        }
        operation.setContext(({ headers = {} }) => ({
          headers: { ...headers, authorization: `Bearer ${access.token}` },
        }));
        forward(operation).subscribe(observer);
      };

      const current = session.getToken();
      // another operation renewed the token after this one was sent
      if (current && sent !== `Bearer ${current.token}`) {
        repeat();
        return;
      }
      void session.refresh().then((renewed) => {
        if (renewed) repeat();
        else observer.error(error);
      });
    });
  });

  return new ApolloClient({
    link: ApolloLink.from([
      authLink,
      renewLink,
      new HttpLink({
        uri: config.apiGraphQLUrl,
        credentials: "include",
        headers: { accept: "*/*" },
      }),
    ]),
    cache: new InMemoryCache(),
    defaultOptions: {
      watchQuery: { fetchPolicy: "network-only", errorPolicy: "all" },
      query: { fetchPolicy: "network-only", errorPolicy: "all" },
      mutate: { errorPolicy: "all" },
    },
  });
};
