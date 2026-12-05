import "server-only";

import type { ImportParseResult } from "@/lib/kpi/strategy-import-types";

import { parseSheets } from "./parse";
import { readUploadedFiles, type UploadedFile } from "./read";

/**
 * Server-side import of the strategy & HA dataset from .xlsx / .csv:
 * readUploadedFiles -> parseSheets -> previewImport / applyImport.
 */

export {
  MAX_COLS,
  MAX_FILE_BYTES,
  MAX_FILES,
  MAX_ROWS_PER_SHEET,
  MAX_SHEETS,
  readUploadedFiles,
} from "./read";
export type { UploadedFile } from "./read";
export { formatYears, parseSheets } from "./parse";
export { applyImport, previewImport } from "./apply";

/**
 * Reads and parses uploaded files in one step; issues from reading come
 * first, then the parser's issues.
 */
export async function parseUploadedFiles(files: UploadedFile[]): Promise<ImportParseResult> {
  const { sheets, issues } = await readUploadedFiles(files);
  const parsed = parseSheets(sheets);
  return { ...parsed, issues: [...issues, ...parsed.issues] };
}
