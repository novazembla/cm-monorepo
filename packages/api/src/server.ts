import { createYoga } from "graphql-yoga";
import type { Application, Request, Response } from "express";
import type { GraphQLSchema } from "graphql";

import { schema } from "./schema/schema.js";
import { context } from "./schema/context.js";
import type { ResolverContext } from "./schema/context.js";
import { getApiConfig } from "./config/index.js";
import { logger } from "./services/serviceLogging.js";
import { requireJsonPost } from "./middlewares/requireJsonPost.js";
import { maskError } from "./yoga/maskError.js";
import {
  httpStatusPlugin,
  authBeforeExecutionPlugin,
  introspectionOffPlugin,
  requestLogPlugin,
} from "./yoga/plugins.js";
import { fieldRateLimitsPlugin } from "./yoga/rateLimits.js";

/** What the Express integration hands to the GraphQL server for every request. */
export interface GraphQLServerContext {
  req: Request;
  res: Response;
}

/** Where the GraphQL endpoint is served. */
export const GRAPHQL_PATH = "/graphql";

/** Today's limit of the JSON body parser: a larger operation is refused with 413. */
const MAX_BODY_BYTES = 100 * 1024;

/**
 * Builds the GraphQL server (not yet attached to anything). Reads the site
 * config (`graphqlRateLimit`) and NODE_ENV when it is created.
 */
export const createGraphQLServer = (customSchema?: GraphQLSchema) => {
  const production = process.env.NODE_ENV === "production";
  const development = process.env.NODE_ENV === "development";

  return createYoga<GraphQLServerContext, ResolverContext>({
    schema: customSchema ?? schema,
    graphqlEndpoint: GRAPHQL_PATH,
    context,
    // the Express cors middleware with the configured origins is the only CORS layer
    cors: false,
    graphiql: false,
    landingPage: false,
    multipart: false,
    batching: false,
    requestId: false,
    maxRequestBodySize: MAX_BODY_BYTES,
    // the request log plugin writes to the API's own logger
    logging: false,
    maskedErrors: { maskError, isDev: development },
    plugins: [
      // first: a bad token is refused before anything counts or runs
      authBeforeExecutionPlugin(),
      fieldRateLimitsPlugin(getApiConfig().graphqlRateLimit),
      introspectionOffPlugin(production),
      httpStatusPlugin(),
      requestLogPlugin(logger),
    ],
  });
};

export interface GraphQLMount {
  /** Path the GraphQL endpoint is served under ("/graphql"). */
  path: string;
  /** Stops the GraphQL server (not the HTTP listener). Safe to call more than once. */
  stop: () => Promise<void>;
}

/**
 * Creates the GraphQL server and attaches it to the express app.
 * CORS is applied by the Express app, not by the GraphQL server.
 * Error handling (404/error middleware), listening and cron jobs stay with the caller.
 */
export const mountGraphQL = async (app: Application): Promise<GraphQLMount> => {
  const yoga = createGraphQLServer();
  // a POST that is not JSON never reaches the server (the global urlencoded parser has read it already)
  app.post(yoga.graphqlEndpoint, requireJsonPost);
  app.use(yoga.graphqlEndpoint, (req, res, next) => {
    yoga(req, res).catch(next);
  });

  let stopping: Promise<void> | undefined;
  return {
    path: yoga.graphqlEndpoint,
    stop: () => {
      stopping ??= Promise.resolve(yoga.dispose()).then(() => undefined);
      return stopping;
    },
  };
};
