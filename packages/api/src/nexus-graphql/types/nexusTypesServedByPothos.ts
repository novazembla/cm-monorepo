/// <reference path="../../types/nexus-typegen.ts" />
import { objectType } from "nexus";

// These types are served by the Pothos schema (`src/schema/`). Nexus still needs a
// type of the same name because Nexus types refer to it; the Pothos type replaces
// it when the two schemas are merged, so the fields here are never served. A type
// leaves this file when the last Nexus type that names it has moved to Pothos.

export const Taxonomy = objectType({
  name: "Taxonomy",
  definition(t) {
    t.nonNull.int("id");
  },
});

export const Term = objectType({
  name: "Term",
  definition(t) {
    t.nonNull.int("id");
  },
});

export const EventDate = objectType({
  name: "EventDate",
  definition(t) {
    t.nonNull.int("id");
  },
});

export const Location = objectType({
  name: "Location",
  definition(t) {
    t.nonNull.int("id");
  },
});
