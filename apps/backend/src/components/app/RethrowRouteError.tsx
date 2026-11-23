import { useRouteError } from "react-router";

/** Hands a render error on to React instead of the router's own error screen */
export const RethrowRouteError = (): never => {
  throw useRouteError();
};
