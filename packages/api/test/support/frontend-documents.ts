/**
 * The GraphQL documents of the public frontend, as recorded in
 * packages/api/test/fixtures/frontend/documents.json. This is the only reader of the fixture.
 * Tests never read ../frontend; re-record with `npm run fixtures:frontend:record`.
 *
 *   loadFrontendDocuments()   every recorded document
 *   previewDocuments()        the ones the frontend sends with the preview token
 *   previewRootFields()       sorted union of their root fields
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FIXTURES } from "./paths";

export interface FrontendDocument {
  name: string;
  file: string;
  operation: "query" | "mutation" | "subscription";
  operationName: string | null;
  rootFields: string[];
  variables: { name: string; type: string }[];
  interpolations: string[];
  preview: boolean;
  previewSentFrom: string[];
  /** the printed document, interpolations resolved */
  source: string;
}

export interface FrontendFixture {
  about: string;
  frontendCommit: string | null;
  frontendDocumentFilesDirty: boolean;
  interpolations: Record<string, string>;
  documents: FrontendDocument[];
}

export const FRONTEND_FIXTURE = resolve(FIXTURES, "frontend/documents.json");

export const loadFrontendFixture = (): FrontendFixture =>
  JSON.parse(readFileSync(FRONTEND_FIXTURE, "utf8"));

export const loadFrontendDocuments = (): FrontendDocument[] =>
  loadFrontendFixture().documents;

export const previewDocuments = (): FrontendDocument[] =>
  loadFrontendDocuments().filter((d) => d.preview);

export const previewRootFields = (): string[] =>
  [...new Set(previewDocuments().flatMap((d) => d.rootFields))].sort();
