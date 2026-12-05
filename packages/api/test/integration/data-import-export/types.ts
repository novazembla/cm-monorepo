/**
 * The answer shapes the data import and export tests read (several suites
 * import them). Each type names only the fields the tests look at; it is the
 * tests' own statement, not the schema.
 */
interface ImportNode {
  id: number;
  status: number;
  mapping: unknown;
  file: { id: number } | null;
}

interface ExportNode {
  id: number;
  status: number;
  file: {
    id: number;
    meta: { originalFileName: string; originalFileUrl: string };
  };
}

interface Deleted {
  result: boolean;
}

/** The answer of any data import or export query or mutation the tests send. */
export interface ImportExportData {
  dataImportCreate: ImportNode;
  dataImportRead: ImportNode;
  dataImportUpdate: ImportNode;
  dataImportFileDelete: Deleted;
  dataImportDelete: Deleted;
  dataImports: { totalCount?: number; dataImports: ImportNode[] };
  dataExportCreate: ExportNode;
  dataExportRead: ExportNode;
  dataExportDelete: Deleted;
  dataExports: { totalCount?: number; dataExports: ExportNode[] };
}

/** The JSON body of the CSV upload route. */
export interface ImportUploadBody {
  file: { id: number } | null;
  initialParseResult: {
    errors: unknown[];
    warnings: unknown[];
    missingRequiredHeadersCounter: number;
    unknownHeadersCounter: number;
  };
}
