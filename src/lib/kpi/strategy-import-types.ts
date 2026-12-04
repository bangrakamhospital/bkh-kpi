/**
 * Contract for importing the strategy & HA dataset (/strategy) from the
 * hospital's Excel / CSV sheets. Shared by:
 *  - the parser   (src/lib/kpi/strategy-import/*)  sheets -> ImportParseResult
 *  - the store    (src/lib/kpi/strategy-store.ts)  versions in PostgreSQL
 *  - the API      (src/app/api/kpi/strategy/*)     admin only
 *  - the UI       (src/components/strategy/Import*.tsx)
 *
 * An import replaces whole blocks only: the KPI sheet of 2569, the KPI
 * sheet of 2568, and/or whole HA parts (Part I..IV). Blocks that are not
 * in the uploaded files keep the values of the current dataset.
 * Aggregates only: no patient-identifying data is ever read or stored.
 */

import type { Cell, HaItem, HaSection, Kpi, StrategyDashboardData } from "./strategy-types";

/** One sheet as a grid of cleaned cells ("" = empty). Row 0 = first row of the sheet. */
export interface SheetGrid {
  fileName: string;
  sheetName: string;
  rows: Cell[][];
}

/** The summary table at the bottom of a KPI sheet: [label, total, pass, fail, percent]. */
export type KpiSummaryRow = [string, number, number, number, number];

export interface ParsedKpi2569 {
  strat69: string[];
  kpis: Kpi[];
  summary: KpiSummaryRow[];
  /** KPI codes with a filled "รหัส HA / เชื่อมโยง HA" column (optional column). */
  haLinks: Record<string, string>;
}

export interface ParsedKpi2568 {
  goals68: string[];
  kpis: Kpi[];
  summary: KpiSummaryRow[];
}

export interface ParsedHaPart {
  /** 0..3 = Part I..IV */
  partIdx: number;
  /** Section names in sheet order (secName only; ids are assigned on merge). */
  sections: string[];
  /** Items; `secId` here is the index into `sections` above. */
  items: Omit<HaItem, "idx" | "partIdx" | "partName" | "secName">[];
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
  kpi2569?: ParsedKpi2569;
  kpi2568?: ParsedKpi2568;
  haParts: ParsedHaPart[];
  issues: ImportIssue[];
  /** Sheets that matched no known layout (name only). */
  skippedSheets: { fileName: string; sheetName: string }[];
}

/** What the admin sees before confirming: per block, old vs new counts and changed values. */
export interface ImportBlockSummary {
  block: "kpi2569" | "kpi2568" | "haPart";
  /** Thai label, e.g. "KPI ยุทธศาสตร์ ปี 2569" or "มาตรฐาน HA Part II". */
  label: string;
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
  /** Short Thai summary, e.g. "HA Part I–IV (388 รายการ)". */
  note: string;
  /** "import" | "restore" */
  kind: "import" | "restore";
  /** Version this one restored, for kind = "restore". */
  restoredFrom?: number;
  active: boolean;
}

/** Where the dataset on the page came from. */
export interface StrategySourceInfo {
  kind: "static" | "import";
  versionId?: number;
  createdAt?: string;
  createdBy?: string;
}

export type { HaSection, StrategyDashboardData };
