/**
 * A read of a record that does not exist, through the public website's own documents (the
 * recorded frontend fixture) and with the Accept header the website sends (`*\/*`): the answer is
 * HTTP 200 with `data: null` and one error with the code NOT_FOUND. The website shows its own
 * "not found" page for that answer and treats any non-2xx answer as a failure, so a change of this
 * status breaks it. Rule "GraphQL transport" in `docs/rules/contract.md`.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import {
  type FrontendDocument,
  loadFrontendDocuments,
} from "../../support/frontend-documents";

const READS = [
  ["event", "eventQuery"],
  ["location", "locationQuery"],
  ["tour", "tourQuery"],
  ["page", "pageQuery"],
] as const;

const doc = (name: string): FrontendDocument => {
  const d = loadFrontendDocuments().find((x) => x.name === name);
  if (!d) throw new Error(`no document ${name} in the frontend fixture`);
  return d;
};

describe("a read of a missing record through the website's documents", () => {
  it.each(READS)(
    "%s by an unknown slug answers HTTP 200, data null and the code NOT_FOUND",
    async (field, name) => {
      const api = await startTestApi();

      const res = await api.gql(
        doc(name).source,
        { slug: "there-is-no-such-slug" },
        { headers: { accept: "*/*" } }
      );

      // the fields are non-null in the schema, so the null of the field makes `data` null
      expect({
        status: res.status,
        data: res.data,
        errors: res.errors,
      }).toEqual({
        status: 200,
        data: null,
        errors: [
          expect.objectContaining({
            message: "Not found",
            path: [field],
            extensions: { code: "NOT_FOUND" },
          }),
        ],
      });
    }
  );
});
