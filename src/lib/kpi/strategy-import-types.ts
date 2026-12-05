/**
 * Contract for importing the strategy & HA dataset (/strategy) from the
 * hospital's Excel / CSV sheets. Shared by:
 *  - the parser   (src/lib/kpi/strategy-import/*)  sheets -> ImportParseResult
 *  - the store    (src/lib/kpi/strategy-store.ts)  versions in PostgreSQL
 *  - the API      (src/app/api/kpi/strategy/*)     admin only
 *  - the UI       (src/components/strategy/Import*.tsx)
 *
 * Fiscal years come from the sheets (sheet name "… ปี 2570", a year cell in
 * the Goal row, or the "ปี 2566 … ปี 2570" header of an HA table), never
 * from column positions. A sheet whose year cannot be read is refused with
 * an "error" issue.
 *
 * What an import replaces:
 *  - KPI: the whole block of each fiscal year found (other years stay).
 *  - HA: each part found. The part's sections and items come from the
 *    file; for every item, the years present in the file's header take
 *    the file's values (an empty cell clears the value), and years not in
 *    the file keep the current values of the same item (matched by
 *    part + name + target, duplicates consumed in order). Items that are
 *    no longer in the file are removed. haYears = union of all years.
 *  - Blocks that are not in the uploaded files keep the current dataset.
 * Aggregates only: no patient-identifying data is ever read or stored.
 */

import type {
  Cell,
  FiscalYear,
  HaItem,
  HaSection,
  KpiSummaryRow,
  KpiYear,
  StrategyDashboardData,
} from "./strategy-types";

/** One sheet as a grid of cleaned cells ("" = empty). Row 0 = first row of the sheet. */
export interface SheetGrid {
  fileName: string;
  sheetName: string;
  rows: Cell[][];
}

export type { KpiSummaryRow };

/** One KPI sheet: a whole fiscal year (Kpi.idx / groupName / groupShort already filled). */
export type ParsedKpiYear = KpiYear;

export interface ParsedHaPart {
  /** 0..3 = Part I..IV */
  partIdx: number;
  /** Fiscal years of this sheet's value columns, in column order (from the header row). */
  years: FiscalYear[];
  /** Section names in sheet order (secName only; ids are assigned on merge). */
  sections: string[];
  /**
   * Items; `secId` here is the index into `sections` above. `values` holds
   * exactly the years in `years` ("" = empty cell in the file).
   */
  items: (Omit<HaItem, "idx" | "partIdx" | "partName" | "secName" | "values"> & {
    values: Record<FiscalYear, Cell>;
  })[];
}

/** A problem found while reading; never blocks the other blocks. */
export interface ImportIssue {
  level: "error" | "warning";
  fileName: string;
  sheetName?: string;
  /** 1-based sheet row, when known. */
  row?: number;
  message: string;
}

export interface ImportParseResult {
  /** One block per fiscal year found (a year found twice: the last sheet wins, with a warning). */
  kpiYears: ParsedKpiYear[];
  haParts: ParsedHaPart[];
  issues: ImportIssue[];
  /** Sheets that matched no known layout (name only). */
  skippedSheets: { fileName: string; sheetName: string }[];
}

/** What the admin sees before confirming: per block, old vs new counts and changed values. */
export interface ImportBlockSummary {
  block: "kpi" | "haPart";
  /**
   * Thai label, e.g. "KPI ยุทธศาสตร์ ปี 2570 (ปีใหม่)", "KPI ยุทธศาสตร์ ปี 2569 (แทนข้อมูลเดิม)"
   * or "มาตรฐาน HA Part II (ปี 2566–2570)".
   */
  label: string;
  /** KPI block: its fiscal year. */
  year?: FiscalYear;
  /** HA block: the years in the file. */
  years?: FiscalYear[];
  partIdx?: number;
  oldCount: number;
  newCount: number;
  /** Rows whose values differ from the current dataset (same name), rows added, rows no longer present. */
  changed: number;
  added: number;
  removed: number;
  /** Up to 20 examples "name: old -> new" for the preview. */
  examples: string[];
}

export interface ImportPreview {
  blocks: ImportBlockSummary[];
  issues: ImportIssue[];
  skippedSheets: { fileName: string; sheetName: string }[];
  /** False when nothing usable was found or a block has an "error" issue. */
  canCommit: boolean;
}

/** One stored dataset version (the newest active one is shown on /strategy). */
export interface StrategyVersionInfo {
  id: number;
  createdAt: string;
  /** Display name of the admin who imported / restored. */
  createdBy: string;
  /** Uploaded file names. */
  fileNames: string[];
  /** Short Thai summary, e.g. "KPI ปี 2570 (40 ข้อ), HA Part I–IV ปี 2566–2570 (388 รายการ)". */
  note: string;
  /**
   * "import" = uploaded files; "restore" = copy of an older version;
   * "baseline" = back to the original verified dataset (static file).
   */
  kind: "import" | "restore" | "baseline";
  /** Version this one restored, for kind = "restore". */
  restoredFrom?: number;
  active: boolean;
  /**
   * Original uploaded files kept for this version (kind "import"), or for
   * the version it restored (kind "restore"). Empty for "baseline" and for
   * versions saved before files were kept. Download: GET
   * /api/kpi/strategy/files/{id} (admin only — files may contain staff names).
   */
  files: StrategyStoredFile[];
}

/** One original uploaded file kept in the database. */
export interface StrategyStoredFile {
  id: number;
  name: string;
  /** Bytes. */
  size: number;
}

/** Where the dataset on the page came from. */
export interface StrategySourceInfo {
  kind: "static" | "import";
  versionId?: number;
  createdAt?: string;
  createdBy?: string;
}

export type { HaSection, StrategyDashboardData };
