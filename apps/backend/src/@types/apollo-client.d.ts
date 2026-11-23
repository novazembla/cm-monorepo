import "@apollo/client";

// Apollo 4.2+ rejects `errorPolicy: "all"` in `defaultOptions` unless it is declared here. Declared as
// optional, the hooks keep their v3-like types (a data type argument such as `useQuery<any>` is accepted).
declare module "@apollo/client" {
  namespace ApolloClient {
    namespace DeclareDefaultOptions {
      interface WatchQuery {
        errorPolicy?: "all";
      }
      interface Query {
        errorPolicy?: "all";
      }
      interface Mutate {
        errorPolicy?: "all";
      }
    }
  }
}
