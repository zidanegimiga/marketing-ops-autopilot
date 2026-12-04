import { parse } from "csv-parse/sync";
import { ExportProblem } from "./export-problem.ts";

export interface CsvRow {
  // The line in the file, for error messages.
  readonly line: number;
  text(column: string): string;
  // A count or an amount. Platforms write thousands separators and some write
  // "--" for zero; anything else that is not a number is refused.
  number(column: string): number;
}

export interface CsvTable {
  // The records before the header, such as a report title and its dates.
  readonly preamble: readonly (readonly string[])[];
  readonly rows: readonly CsvRow[];
}

interface ParsedRecord {
  readonly record: string[];
  readonly info: { readonly lines: number };
}

// Finds the header by the columns the adapter needs, so title lines above it
// and extra columns are ignored. Lines starting with # are comments.
export function readCsvTable(contents: string, requiredColumns: readonly string[]): CsvTable {
  let records: ParsedRecord[];
  try {
    records = parse(contents, {
      bom: true,
      comment: "#",
      comment_no_infix: true,
      info: true,
      relax_column_count: true,
      skip_empty_lines: true,
      trim: true,
    }) as unknown as ParsedRecord[];
  } catch (error) {
    throw new ExportProblem(`the file is not readable CSV: ${(error as Error).message}`);
  }
  const headerIndex = records.findIndex(({ record }) =>
    requiredColumns.every((column) => record.includes(column)),
  );
  if (headerIndex === -1) {
    throw new ExportProblem(`no header row with the columns ${requiredColumns.join(", ")}`);
  }
  const header = records[headerIndex]?.record ?? [];
  return {
    preamble: records.slice(0, headerIndex).map(({ record }) => record),
    rows: records
      .slice(headerIndex + 1)
      .map(({ record, info }) => toRow(header, record, info.lines)),
  };
}

function toRow(header: readonly string[], record: readonly string[], line: number): CsvRow {
  const text = (column: string) => {
    const index = header.indexOf(column);
    return index === -1 ? "" : (record[index] ?? "");
  };
  return {
    line,
    text,
    number(column) {
      const raw = text(column);
      if (raw === "--") {
        return 0;
      }
      const cleaned = raw.replaceAll(",", "");
      if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
        throw new ExportProblem(`line ${line}: "${column}" is "${raw}", not a number`);
      }
      return Number(cleaned);
    },
  };
}
