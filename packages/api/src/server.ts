import { ApolloServer } from "apollo-server-express";

import {
  ApolloServerPluginLandingPageProductionDefault,
  ApolloServerPluginLandingPageGraphQLPlayground,
} from "apollo-server-core";

import type { Application } from "express";
import { GraphQLSchema } from "graphql/type/schema";
import { schema, context } from "./nexus-graphql";
import { ApolloLogPlugin } from "./utils/ApolloLogPlugin";
import { logger } from "./services/serviceLogging";
import { formatClientError } from "./errors";

// eslint-disable-next-line import/no-mutable-exports
export let server: ApolloServer | null = null;

export const initializeApolloServer = (
  customSchema?: GraphQLSchema | undefined
) => {
  server = new ApolloServer({
    cache: "bounded",
    schema: customSchema || schema,
    context,
    formatError: (err) =>
      formatClientError(err, {
        development: process.env.NODE_ENV === "development",
      }),
    plugins: [
      // Install a landing page plugin based on NODE_ENV
      process.env.NODE_ENV === "production"
        ? ApolloServerPluginLandingPageProductionDefault({
            footer: false,
          })
        : ApolloServerPluginLandingPageGraphQLPlayground(),
      ApolloLogPlugin({
        logger,
      }),
    ],
    debug: process.env.NODE_ENV === "development",
  });
};

export interface GraphQLMount {
  /** Path the GraphQL endpoint is served under ("/graphql"). */
  path: string;
  /** Stops the GraphQL server (not the HTTP listener). Safe to call more than once. */
  stop: () => Promise<void>;
}

/**
 * Creates the GraphQL server, starts it and attaches it to the express app.
 * CORS is applied by the Express app, not by Apollo.
 * Error handling (404/error middleware), listening and cron jobs stay with the caller.
 */
export const mountGraphQL = async (app: Application): Promise<GraphQLMount> => {
  initializeApolloServer();
  const instance = server!;
  await instance.start();
  instance.applyMiddleware({ app, cors: false });
  let stopping: Promise<void> | undefined;
  return {
    path: instance.graphqlPath,
    stop: () => {
      stopping ??= instance.stop();
      return stopping;
    },
  };
};

export default server;
