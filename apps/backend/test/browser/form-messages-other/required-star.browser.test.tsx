/**
 * The required star of a field label against the schema, seen from the screen. `validation/yupIsFieldRequired.ts`
 * reads the form's yup schema and decides which label gets a star; this test does not look at the schema at all:
 * it renders each form that uses the function, submits it empty and asserts that a field label carries the star
 * exactly when the empty submit shows a message at that field.
 *
 * - The star is the "*" at the end of the label's text (the marker is a child of the label, hidden from assistive
 *   technology); a message is the live-region text in the field's form control (Chakra `role="group"`).
 * - A field that already holds a value when the form opens (a default) is not part of an *empty* submit and is
 *   left out ("prefilled" below).
 * - A field where star and message may disagree is listed per form as an exception (`conditional`): the test only
 *   asserts that the field is on the form and whether a message shows. No form needs one today.
 * - Green twin of `test/unit/users/validation-schemas.test.ts › yupIsFieldRequired`, which reads yup internals.
 *
 * The Settings screen is covered in form-messages-other/settings-dashboard.browser.test.tsx.
 */
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { Login } from "~/pages/Login/Login";
import { Signup } from "~/pages/Signup/Signup";
import { PasswordRequest } from "~/pages/ChangePassword/PasswordRequest";
import { PasswordReset } from "~/pages/ChangePassword/PasswordReset";
import { EventsCreate } from "~/modules/Events/Create";
import { LocationsCreate } from "~/modules/Locations/Create";
import { ToursCreate } from "~/modules/Tours/Create";
import { CreateTourStop } from "~/modules/Tours/CreateTourStop";
import { PagesCreate } from "~/modules/Pages/Create";
import { UsersCreate } from "~/modules/Users/Create";
import { ProfileUpdate } from "~/modules/Profile/Update";
import { ProfilePassword } from "~/modules/Profile/Password";
import { TaxonomiesCreate } from "~/modules/Taxonomies/Create";
import { CreateTerm as TaxonomiesCreateTerm } from "~/modules/Taxonomies/CreateTerm";
import { present } from "../../support/narrow";
import { renderWithProviders } from "../../support/render";
import {
  LOCATION_CREATE_ROUTE,
  TOUR_CREATE_ROUTE,
  locationHandlers,
  tourHandlers,
  tourStopCreateRoute,
  userHandlers,
} from "../../support/data";
import { eventTypeTaxonomy } from "../events/fixtures";

const never = () => new Promise<never>(() => undefined);

type Field = {
  label: string;
  star: boolean;
  message: string;
  prefilled: boolean;
};

/** Every labelled form control on the screen: its label text (without the star), star, message and whether it holds a value. */
const scan = (): Field[] => {
  const fields: Field[] = [];
  for (const group of document.querySelectorAll('[role="group"]')) {
    const own = (el: Element) => el.closest('[role="group"]') === group;
    const label = [...group.querySelectorAll("label")].find(own);
    if (!label) continue;
    const text = (label.textContent ?? "").trim();
    const control = [
      ...group.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]), textarea, [role="textbox"]'
      ),
    ].find(own);
    const value =
      control instanceof HTMLInputElement ||
      control instanceof HTMLTextAreaElement
        ? control.value
        : (control?.textContent ?? "");
    fields.push({
      label: text.replace(/\s*\*$/, ""),
      star: /\*$/.test(text),
      message: [...group.querySelectorAll("[aria-live]")]
        .filter(own)
        .map((n) => n.textContent ?? "")
        .join(" ")
        .trim(),
      prefilled: value.trim() !== "",
    });
  }
  return fields;
};

type FormCase = {
  name: string;
  element: ReactElement;
  options: Parameters<typeof renderWithProviders>[1];
  /** a control that is on screen once the form has loaded */
  loaded: () => ReturnType<typeof page.getByRole>;
  /** fields with a known star/message disagreement: label → whether the empty submit shows a message (the star is not asserted) */
  conditional?: Record<string, boolean>;
  /** labels that are not field labels: label → why */
  ignore?: Record<string, string>;
};

const submit = () =>
  page.elementLocator(
    document.querySelector('form button[type="submit"]') as HTMLElement
  );

const FORMS: FormCase[] = [
  {
    name: "Login",
    element: <Login />,
    options: { route: "/login", path: "/login", user: null, handlers: {} },
    loaded: () =>
      page.getByRole("textbox", { name: "Email Address", exact: true }),
  },
  {
    name: "Signup",
    element: <Signup />,
    options: {
      route: "/signup",
      path: "/signup",
      user: null,
      handlers: { userSignup: never },
    },
    loaded: () =>
      page.getByRole("textbox", { name: "First Name", exact: true }),
  },
  {
    name: "Password request",
    element: <PasswordRequest />,
    options: {
      route: "/forgot-password",
      user: null,
      handlers: userHandlers(),
    },
    loaded: () =>
      page.getByRole("textbox", { name: "Email Address", exact: true }),
  },
  {
    name: "Password reset",
    element: <PasswordReset />,
    options: {
      route: "/reset-password?token=reset-token",
      path: "/reset-password",
      user: null,
      handlers: { authPasswordReset: never },
    },
    loaded: () =>
      page.elementLocator(
        document.getElementById("confirmPassword") as HTMLElement
      ),
  },
  {
    name: "Profile",
    element: <ProfileUpdate />,
    options: {
      route: "/profile/update",
      path: "/profile/update",
      user: "editor",
      handlers: {
        userProfileRead: {
          data: {
            userProfileRead: {
              id: 2,
              firstName: "",
              lastName: "",
              email: "",
              emailVerified: true,
              profileImageId: null,
              profileImage: null,
            },
          },
        },
        userProfileUpdate: never,
      },
    },
    loaded: () =>
      page.getByRole("textbox", { name: "First Name", exact: true }),
  },
  {
    name: "Profile password",
    element: <ProfilePassword />,
    options: {
      route: "/profile/password",
      path: "/profile/password",
      user: "editor",
      handlers: { userProfilePasswordUpdate: never },
    },
    loaded: () =>
      page.elementLocator(
        document.getElementById("confirmPassword") as HTMLElement
      ),
  },
  {
    name: "Users Create",
    element: <UsersCreate />,
    options: {
      route: "/users/create",
      path: "/users/create",
      user: "administrator",
      handlers: { userCreate: never },
    },
    loaded: () =>
      page.elementLocator(
        document.getElementById("confirmPassword") as HTMLElement
      ),
  },
  {
    name: "Events Create",
    element: <EventsCreate />,
    options: {
      route: "/events/create",
      path: "/events/create",
      user: "editor",
      handlers: {
        event: { data: { moduleTaxonomies: [eventTypeTaxonomy()] } },
        eventCreate: never,
      },
    },
    loaded: () => page.getByRole("checkbox", { name: "Concert" }),
  },
  {
    name: "Locations Create",
    element: <LocationsCreate />,
    options: {
      ...LOCATION_CREATE_ROUTE,
      user: "editor",
      handlers: locationHandlers(),
      config: { mapStyleUrl: "" },
    },
    loaded: () => page.getByRole("checkbox", { name: "Children" }),
  },
  {
    name: "Tours Create",
    element: <ToursCreate />,
    options: { ...TOUR_CREATE_ROUTE, user: "editor", handlers: tourHandlers() },
    loaded: () =>
      page.getByRole("textbox", { name: "Title (de)", exact: true }),
  },
  {
    name: "Tour stop Create",
    element: <CreateTourStop />,
    options: {
      ...tourStopCreateRoute(),
      user: "editor",
      handlers: tourHandlers(),
    },
    loaded: () =>
      page.getByRole("textbox", { name: "Title (de)", exact: true }),
  },
  {
    name: "Pages Create",
    element: <PagesCreate />,
    options: {
      route: "/pages/create",
      path: "/pages/create",
      user: "editor",
      handlers: { pageCreate: never },
    },
    loaded: () =>
      page.getByRole("textbox", { name: "Title (de)", exact: true }),
  },
  {
    name: "Taxonomies Create",
    element: <TaxonomiesCreate />,
    options: {
      route: "/taxonomies/create",
      path: "/taxonomies/create",
      user: "administrator",
      handlers: { taxonomyCreate: never },
    },
    loaded: () => page.getByRole("textbox", { name: "Name (de)", exact: true }),
    // the label of the only module checkbox inside the module list; the list's own label ("Active for the following
    // Modules") carries the star
    ignore: { Locations: "an option of the module list, not a field" },
  },
  {
    name: "Taxonomies CreateTerm",
    element: <TaxonomiesCreateTerm />,
    options: {
      route: "/taxonomies/5/create",
      path: "/taxonomies/:taxId/create",
      user: "administrator",
      handlers: {
        taxonomy: {
          data: {
            taxonomy: {
              id: 5,
              name: { de: "Sparte", en: "Genre" },
              slug: { de: "sparte", en: "genre" },
              hasIcons: true,
              hasReducedVisibility: false,
              hasColor: true,
              isRequired: false,
              collectPrimaryTerm: false,
              termCount: 1,
              modules: [{ id: 1, key: "location" }],
              createdAt: "2030-01-01T00:00:00.000Z",
              updatedAt: "2030-01-01T00:00:00.000Z",
            },
          },
        },
        termCreate: never,
      },
    },
    loaded: () => page.getByRole("textbox", { name: "Name (de)", exact: true }),
  },
];

describe("required star: a label has the star exactly when an empty submit shows a message at the field", () => {
  for (const form of FORMS) {
    it(`${form.name}`, async () => {
      renderWithProviders(form.element, form.options);
      await expect.element(form.loaded()).toBeVisible();

      await submit().click();
      await expect.poll(() => scan().some((f) => f.message !== "")).toBe(true);

      const fields = scan().filter(
        (f) => !f.prefilled && !(f.label in (form.ignore ?? {}))
      );
      const mismatches = fields
        .filter((f) => !(f.label in (form.conditional ?? {})))
        .filter((f) => f.star !== (f.message !== ""))
        .map((f) => `${f.label}: star ${f.star}, message "${f.message}"`);
      expect(mismatches).toEqual([]);
      // the star is not decoration only: the form has fields with the star at all
      expect(fields.some((f) => f.star)).toBe(true);
      for (const [label, message] of Object.entries(form.conditional ?? {})) {
        const field = fields.find((f) => f.label === label);
        expect(field, `${label} is on the form`).toBeDefined();
        expect(
          present(field, `${label} on the form`).message !== "",
          label
        ).toBe(message);
      }
    });
  }
});
