/**
 * A render error inside a route reaches React's error handling (an error boundary above the router), not the router's
 * own default error screen ("Unexpected Application Error!").
 *
 * Targets:
 * - apps/backend/src/components/app/RethrowRouteError.tsx › RethrowRouteError
 * - apps/backend/src/app/appRoutes.tsx › createAppRoutes (the root route's errorElement)
 *
 * The data router gives the root route its default error screen when the route has no errorElement of its own; that
 * screen sits inside the router, so a boundary above the router would never see the error. The router under test is
 * therefore its own memory router, rendered through the `besides` option (inside the test providers, outside the
 * helper's router) and wrapped in a recording error boundary, as the app would be.
 */
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { createMemoryRouter, Outlet, type RouteObject } from "react-router";
import { RouterProvider } from "react-router/dom";
import { RethrowRouteError } from "~/components/app";
import { createAppRoutes } from "~/app/appRoutes";
import { renderWithProviders } from "../../support/render";

const MESSAGE = "route render failed on purpose";
const ROUTER_DEFAULT = "Unexpected Application Error!";

class RecordingBoundary extends Component<
  { onError: (error: unknown) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  render() {
    return this.state.failed ? (
      <p>The boundary above the router caught it</p>
    ) : (
      this.props.children
    );
  }
}

const Thrower = (): never => {
  throw new Error(MESSAGE);
};

/** Renders `routes` under a memory router inside a recording boundary; returns what the boundary caught. */
function renderInBoundary(routes: RouteObject[], route: string) {
  const caught: unknown[] = [];
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  renderWithProviders(<></>, {
    besides: (
      <RecordingBoundary onError={(e) => caught.push(e)}>
        <RouterProvider router={router} useTransitions={false} />
      </RecordingBoundary>
    ),
  });
  return caught;
}

describe("RethrowRouteError", () => {
  beforeEach(() => {
    // React and the router log every caught render error; the test reads the boundary instead
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("as the root route's errorElement it hands a child's render error to the boundary above the router", async () => {
    const caught = renderInBoundary(
      [
        {
          path: "/",
          element: <Outlet />,
          errorElement: <RethrowRouteError />,
          children: [{ path: "boom", element: <Thrower /> }],
        },
      ],
      "/boom"
    );

    await expect
      .element(page.getByText("The boundary above the router caught it"))
      .toBeVisible();
    expect(caught).toHaveLength(1);
    expect(caught[0]).toBeInstanceOf(Error);
    expect((caught[0] as Error).message).toBe(MESSAGE);
    expect(page.getByText(ROUTER_DEFAULT).elements()).toHaveLength(0);
  });

  it("the app's real route tree hands a render error of a route to the boundary above the router", async () => {
    const routes = createAppRoutes({
      sessionGate: false,
      scrollOnNavigate: false,
    });
    // a throwing route next to the app's own routes, below the real root route and its errorElement
    routes[0].children?.push({
      path: "/route-error-probe",
      element: <Thrower />,
    });

    const caught = renderInBoundary(routes, "/route-error-probe");

    await expect
      .element(page.getByText("The boundary above the router caught it"))
      .toBeVisible();
    expect(caught).toHaveLength(1);
    expect((caught[0] as Error).message).toBe(MESSAGE);
    expect(page.getByText(ROUTER_DEFAULT).elements()).toHaveLength(0);
  });
});
