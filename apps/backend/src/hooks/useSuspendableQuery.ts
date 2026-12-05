// fallow-ignore-file unused-file
import type { ApolloClient, DocumentNode } from "@apollo/client";
import { useApolloClient } from ".";

const suspend = <TData = unknown>(
  promise: Promise<ApolloClient.QueryResult<TData>>
) => {
  let status = "pending";
  let response: ApolloClient.QueryResult<TData>;

  const suspender = promise.then(
    (res) => {
      status = "success";
      response = res;
    },
    (err) => {
      status = "error";
      response = err;
    }
  );

  const read = () => {
    switch (status) {
      case "pending":
        throw suspender;
      case "error":
        throw response;
      default:
        return response;
    }
  };
  return { read };
};

export const useSuspendableQuery = <TData = unknown>({
  query,
  options,
}: {
  query: DocumentNode;
  options?: Omit<ApolloClient.QueryOptions<TData>, "query">;
}) => {
  const client = useApolloClient();
  const gqlQuery = client.query<TData>({ query, ...options });

  return suspend<TData>(gqlQuery).read().data;
};
