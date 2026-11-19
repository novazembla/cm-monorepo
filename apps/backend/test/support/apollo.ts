/**
 * Recording Apollo link + client for browser tests (test plan §5).
 * Every operation is recorded as { operationName, variables, query } and answered
 * from per-test handlers keyed by operation name. The client uses the same
 * `defaultOptions` as apps/backend/src/services/apollo.ts (network-only,
 * errorPolicy "all"), so screens see GraphQL errors exactly as in production.
 *
 *   const { client, calls, callsOf, lastCall } = createTestApollo({
 *     event: { data: { event: {...}, moduleTaxonomies: [], adminUsers: [] } },        // static result
 *     eventUpdate: (vars) => ({ data: { eventUpdate: { id: vars.id } } }),            // function of variables
 *     eventCreate: () => ({ errors: [{ message: "Slug is not unique in [de]" }] }),   // GraphQL error
 *     events: () => new Promise((ok) => setTimeout(() => ok({ data: { events: { totalCount: 0, events: [] } } }), 50)),
 *   });
 *   lastCall("eventUpdate")?.variables      // exact mutation variables
 *
 * Unhandled operations answer with a GraphQL error "No test handler for <name>"
 * and are recorded too (check `calls` when a screen shows a read error).
 * Normally used through renderWithProviders(ui, { handlers }).
 */
import { ApolloClient, ApolloLink, InMemoryCache, Observable, type FetchResult, type Operation } from "@apollo/client";
import { print } from "graphql";

export interface RecordedCall {
  operationName: string;
  variables: Record<string, any>;
  query: string;
}

export type GqlHandlerResult = { data?: any; errors?: { message: string; extensions?: Record<string, unknown> }[] };
export type GqlHandler =
  | GqlHandlerResult
  | ((variables: Record<string, any>, operation: Operation) => GqlHandlerResult | Promise<GqlHandlerResult>);
export type GqlHandlers = Record<string, GqlHandler>;

export interface TestApollo {
  client: ApolloClient<any>;
  calls: RecordedCall[];
  callsOf(operationName: string): RecordedCall[];
  lastCall(operationName: string): RecordedCall | undefined;
  /** Add or replace handlers during a test. */
  setHandlers(h: GqlHandlers): void;
}

export function createTestApollo(initial: GqlHandlers = {}): TestApollo {
  const handlers: GqlHandlers = { ...initial };
  const calls: RecordedCall[] = [];

  const link = new ApolloLink(
    (operation) =>
      new Observable<FetchResult>((observer) => {
        const call: RecordedCall = {
          operationName: operation.operationName,
          variables: JSON.parse(JSON.stringify(operation.variables ?? {})),
          query: print(operation.query),
        };
        calls.push(call);
        const h = handlers[operation.operationName];
        let cancelled = false;
        Promise.resolve()
          .then(() => {
            if (!h) {
              console.warn(`[test apollo] no handler for operation "${operation.operationName}"`);
              return { errors: [{ message: `No test handler for ${operation.operationName}` }] } as GqlHandlerResult;
            }
            return typeof h === "function" ? h(call.variables, operation) : h;
          })
          .then((result) => {
            if (cancelled) return;
            observer.next(result as FetchResult);
            observer.complete();
          })
          .catch((err) => {
            if (!cancelled) observer.error(err);
          });
        return () => {
          cancelled = true;
        };
      })
  );

  const client = new ApolloClient({
    link,
    cache: new InMemoryCache({ addTypename: false }),
    defaultOptions: {
      watchQuery: { fetchPolicy: "network-only", errorPolicy: "all" },
      query: { fetchPolicy: "network-only", errorPolicy: "all" },
      mutate: { errorPolicy: "all" },
    },
  });

  return {
    client,
    calls,
    callsOf: (name) => calls.filter((c) => c.operationName === name),
    lastCall: (name) => [...calls].reverse().find((c) => c.operationName === name),
    setHandlers: (h) => Object.assign(handlers, h),
  };
}
