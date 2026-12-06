import { NoSchemaIntrospectionCustomRule, Kind } from "graphql";
import type { DefinitionNode } from "graphql";
import type { Plugin } from "graphql-yoga";
import { customAlphabet } from "nanoid";
import type winston from "winston";

import {
  refusesShareOperation,
  shouldRefuseBearer,
} from "../auth/bearerRefusal.js";
import { authorizationRejected, refreshRequired } from "../errors/index.js";
import type { ResolverContext } from "../schema/context.js";

/**
 * A Bearer token that is not accepted is refused before the operation runs:
 * nothing is counted, validated by Zod, authorized or resolved, and no write
 * happens. The caller gets the hint to refresh the session. The holder of an edit link
 * is refused on every operation outside its list the same way.
 */
export const authBeforeExecutionPlugin = (): Plugin<ResolverContext> => ({
  onExecute({ args, setResultAndStopExecution }) {
    const { auth } = args.contextValue;
    if (!auth) return;

    if (shouldRefuseBearer(auth, args.document, args.operationName))
      setResultAndStopExecution({ errors: [refreshRequired()], data: null });
    else if (refusesShareOperation(auth, args.document, args.operationName))
      setResultAndStopExecution({
        errors: [authorizationRejected()],
        data: null,
      });
  },
});

/**
 * Turns introspection off (the schema is not published in production).
 * `__typename` stays allowed.
 */
export const introspectionOffPlugin = (enabled: boolean): Plugin => ({
  onValidate({ addValidationRule }) {
    if (enabled) addValidationRule(NoSchemaIntrospectionCustomRule);
  },
});

/**
 * Keeps the HTTP status the clients know: an answer that has errors and no data
 * (parse, validation and variable errors) is 400, and a validation error is 400
 * whatever the Accept header says. A status an error asks for itself (405, 413,
 * 429) wins.
 */
export const httpStatusPlugin = (): Plugin => ({
  onValidate() {
    return ({ valid, result }) => {
      if (valid) return;
      result.forEach((error) => {
        Object.assign(error.extensions, {
          http: {
            ...(error.extensions.http as object | undefined),
            spec: false,
            status: 400,
          },
        });
      });
    };
  },
  onResultProcess({ result, setResult }) {
    if (Array.isArray(result) || !result || Symbol.asyncIterator in result)
      return;

    if (result.errors?.length && !("data" in result)) {
      const http = (result.extensions?.http ?? {}) as { status?: number };
      setResult({
        ...result,
        extensions: {
          ...result.extensions,
          http: { ...http, status: http.status ?? 400 },
        },
      });
    }
  },
});

const nanoid = customAlphabet("1234567890abcdef", 6);

/** One log line per executed operation and one per error in its answer. */
export const requestLogPlugin = (
  logger: winston.Logger
): Plugin<ResolverContext> => ({
  onExecute({ args }) {
    const id = nanoid();
    const operation = args.document.definitions.find(
      (d: DefinitionNode) => d.kind === Kind.OPERATION_DEFINITION
    );
    const operationName =
      args.operationName ??
      (operation?.kind === Kind.OPERATION_DEFINITION &&
      operation.operation === "mutation"
        ? "[mutation]"
        : "[query]");
    const queryStartsWith = args.contextValue?.queryStartsWith;

    if (operationName === "IntrospectionQuery") return undefined;

    logger.info(
      `GRAPHQL #${id} - OP: ${operationName} ${
        queryStartsWith ? `- Q: "${queryStartsWith} ..."` : ""
      }`
    );

    return {
      onExecuteDone({ result }) {
        if (Array.isArray(result) || Symbol.asyncIterator in result) return;
        result.errors?.forEach((err) => {
          logger.warn(
            `GRAPHQL #${id} - E: [${err.name}: ${err.message}] OP: ${operationName}`
          );
        });
      },
    };
  },
});
