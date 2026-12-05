import { useMemo } from "react";
import type { ApolloClient } from "@apollo/client";
import { initializeClient } from "~/services/apollo";
import { useConfig } from ".";

export function useApolloClient(): ApolloClient {
  const config = useConfig();
  const client = useMemo(() => initializeClient(config), [config]);
  return client;
}

export default useApolloClient;
