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
import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { Observable } from "rxjs";
import { print } from "graphql";

/**
 * The variables of an operation. The tests and handlers read nested variables of every operation
 * (`variables.data.dates[0].start`), so they are not typed per operation.
 */
// biome-ignore lint/suspicious/noExplicitAny: a type per operation would copy the schema into the tests
export type GqlVariables = Record<string, any>;

export interface RecordedCall {
  operationName: string;
  variables: GqlVariables;
  query: string;
}

export type GqlHandlerResult = {
  data?: unknown;
  errors?: { message: string; extensions?: Record<string, unknown> }[];
};
export type GqlHandler =
  | GqlHandlerResult
  | ((
      variables: GqlVariables,
      operation: ApolloLink.Operation
    ) => GqlHandlerResult | Promise<GqlHandlerResult>);
export type GqlHandlers = Record<string, GqlHandler>;

export interface TestApollo {
  client: ApolloClient;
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
      new Observable<ApolloLink.Result>((observer) => {
        const name = operation.operationName ?? "";
        const call: RecordedCall = {
          operationName: name,
          variables: JSON.parse(JSON.stringify(operation.variables ?? {})),
          query: print(operation.query),
        };
        calls.push(call);
        const h = handlers[name];
        let cancelled = false;
        Promise.resolve()
          .then(() => {
            if (!h) {
              console.warn(`[test apollo] no handler for operation "${name}"`);
              return {
                errors: [{ message: `No test handler for ${name}` }],
              } as GqlHandlerResult;
            }
            return typeof h === "function" ? h(call.variables, operation) : h;
          })
          .then((result) => {
            if (cancelled) return;
            observer.next(result as ApolloLink.Result);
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
    cache: new InMemoryCache(),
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
    lastCall: (name) =>
      [...calls].reverse().find((c) => c.operationName === name),
    setHandlers: (h) => Object.assign(handlers, h),
  };
}
