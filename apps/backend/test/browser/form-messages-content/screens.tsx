/**
 * Renderers of the content screens (Events, Locations, Tours, tour stops) shared by the message
 * test files and their `test.each` tables. Not a test file: the browser project collects only
 * *.browser.test.tsx.
 */
import { expect, vi } from "vitest";
import { page } from "vitest/browser";
import { EventsCreate } from "~/modules/Events/Create";
import { EventsUpdate } from "~/modules/Events/Update";
import { LocationsCreate } from "~/modules/Locations/Create";
import { LocationsUpdate } from "~/modules/Locations/Update";
import { ToursCreate } from "~/modules/Tours/Create";
import { ToursUpdate } from "~/modules/Tours/Update";
import { CreateTourStop } from "~/modules/Tours/CreateTourStop";
import { UpdateTourStop } from "~/modules/Tours/UpdateTourStop";
import { mockWindowFetch, renderWithProviders } from "../../support/render";
import type { GqlHandler, GqlHandlers } from "../../support/apollo";
import {
  LOCATION_CREATE_ROUTE,
  TOUR_CREATE_ROUTE,
  locationFixture,
  locationHandlers,
  tourHandlers,
  tourStopCreateRoute,
  tourStopUpdateRoute,
  tourUpdateRoute,
  tourWithoutStopsFixture,
  locationUpdateRoute,
} from "../../support/data";
import {
  eventFixture,
  eventTypeTaxonomy,
  updateQueryResult,
  updateRoute,
} from "../events/fixtures";
import { NO_MAP, textbox } from "./helpers";

/* ------------------------------------------------------------------ locations ---- */

export const renderLocationCreate = (
  o: { taxonomies?: unknown[]; locationCreate?: GqlHandler } = {}
) => {
  const handlers = locationHandlers({ taxonomies: o.taxonomies });
  return renderWithProviders(<LocationsCreate />, {
    ...LOCATION_CREATE_ROUTE,
    user: "editor",
    handlers: o.locationCreate
      ? { ...handlers, locationCreate: o.locationCreate }
      : handlers,
    config: NO_MAP,
  });
};

export const renderLocationUpdate = (
  location: Record<string, unknown> = locationFixture(),
  taxonomies?: unknown[]
) => {
  // saving a published location fires cache-warming fetches; keep them off the network
  if (!vi.isMockFunction(window.fetch)) mockWindowFetch();
  return renderWithProviders(<LocationsUpdate />, {
    ...locationUpdateRoute(),
    user: "editor",
    handlers: locationHandlers({ location, taxonomies }),
    config: NO_MAP,
  });
};

export const locationCreateLoaded = () =>
  expect
    .element(page.getByRole("checkbox", { name: "Children" }))
    .toBeVisible();
export const locationUpdateLoaded = () =>
  expect.element(textbox("Title (de)")).toHaveValue("Haus am See");

/* --------------------------------------------------------------------- events ---- */

export const renderEventCreate = (
  o: { required?: boolean; eventCreate?: GqlHandler } = {}
) =>
  renderWithProviders(<EventsCreate />, {
    route: "/events/create",
    path: "/events/create",
    user: "editor",
    // Create's taxonomy query is also named `event`
    handlers: {
      event: {
        data: {
          moduleTaxonomies: [eventTypeTaxonomy({ isRequired: !!o.required })],
        },
      },
      eventCreate: o.eventCreate ?? { data: { eventCreate: { id: 77 } } },
    },
  });

export const renderEventUpdate = (
  o: {
    event?: Record<string, unknown>;
    required?: boolean;
    eventUpdate?: GqlHandler;
  } = {}
) => {
  // saving a published event fires cache-warming fetches; keep them off the network
  mockWindowFetch();
  return renderWithProviders(<EventsUpdate />, {
    ...updateRoute(),
    user: "editor",
    handlers: {
      event: updateQueryResult(o.event ?? eventFixture(), [
        eventTypeTaxonomy({ isRequired: !!o.required }),
      ]),
      eventUpdate:
        o.eventUpdate ?? ((v) => ({ data: { eventUpdate: { id: v.id } } })),
    },
  });
};

export const eventCreateLoaded = () =>
  expect.element(page.getByRole("checkbox", { name: "Concert" })).toBeVisible();
export const eventUpdateLoaded = () =>
  expect.element(textbox("Title (de)")).toHaveValue("Jazzabend");

/* ---------------------------------------------------------------------- tours ---- */

export const renderTourCreate = (extra: GqlHandlers = {}) =>
  renderWithProviders(<ToursCreate />, {
    ...TOUR_CREATE_ROUTE,
    user: "editor",
    handlers: { ...tourHandlers(), ...extra },
  });

export const renderTourUpdate = (tour = tourWithoutStopsFixture()) => {
  // saving a published tour fires cache-warming fetches; keep them off the network
  mockWindowFetch();
  // a tour without stops: the path editor has nothing to draw
  return renderWithProviders(<ToursUpdate />, {
    ...tourUpdateRoute(Number(tour.id)),
    user: "editor",
    handlers: tourHandlers({ tour }),
  });
};

export const renderTourStopCreate = () =>
  renderWithProviders(<CreateTourStop />, {
    ...tourStopCreateRoute(),
    user: "editor",
    handlers: tourHandlers(),
  });

export const renderTourStopUpdate = (tourStop: Record<string, unknown>) =>
  renderWithProviders(<UpdateTourStop />, {
    ...tourStopUpdateRoute(),
    user: "editor",
    handlers: tourHandlers({ tourStop }),
  });
