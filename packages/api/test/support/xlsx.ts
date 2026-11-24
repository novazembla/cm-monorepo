/**
 * Read an .xlsx written by the export script (exceljs).
 *
 *   const book = await readXlsx(join(sandboxDir(), "public/exports", file));
 *   book.sheetNames            -> ["Export"]
 *   book.sheet("Export").rows  -> [["Title (DE)", …], ["Jazz", …]]   (row 1 = header; cell values as exceljs returns them)
 *   book.sheet("Export").header / .data
 */
import Excel from "exceljs";

export interface XlsxSheet {
  name: string;
  rows: unknown[][];
  header: unknown[];
  data: unknown[][];
}

export async function readXlsx(path: string): Promise<{
  sheetNames: string[];
  sheets: XlsxSheet[];
  sheet(name: string): XlsxSheet;
}> {
  const wb = new Excel.Workbook();
  await wb.xlsx.readFile(path);
  const sheets: XlsxSheet[] = wb.worksheets.map((ws) => {
    const rows: unknown[][] = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const values = Array.isArray(row.values)
        ? (row.values as unknown[]).slice(1)
        : [];
      rows.push(values.map((v) => (v === undefined ? null : v)));
    });
    return { name: ws.name, rows, header: rows[0] ?? [], data: rows.slice(1) };
  });
  return {
    sheetNames: sheets.map((s) => s.name),
    sheets,
    sheet: (name: string) => {
      const s = sheets.find((x) => x.name === name);
      if (!s)
        throw new Error(
          `readXlsx: no sheet "${name}" (have ${sheets.map((x) => x.name).join(", ")})`
        );
      return s;
    },
  };
}
