/**
 * Data contract for the "ยุทธศาสตร์ & HA" tab (/strategy): hospital
 * strategic KPIs (one block per fiscal year, quarterly results) and HA
 * Part I–IV quality indicators (one value per fiscal year). Fiscal years
 * are Buddhist-era strings ("2569") and come from the data: importing a
 * new year (2570, 2571, …) adds it, re-importing a year replaces it.
 * Aggregates only, no patient-identifying data. Produced by
 * getStrategyDashboard() (src/lib/kpi/strategy.ts); the UI only receives
 * it via props.
 */

/** A table cell from the source sheets: number, free text, or "" (empty). */
export type Cell = number | string;

/** A fiscal year, Buddhist era, 4 digits ("2569"). */
export type FiscalYear = string;

export interface Kpi {
  idx: number;
  code: string;
  name: string;
  /** Index into KpiYear.groups (strategy or goal of that year). */
  groupIdx: number;
  groupName: string;
  groupShort: string;
  /** Objective text — goal-format years only. */
  objective?: string;
  target: string;
  /** Q1..Q4 results. */
  q: [Cell, Cell, Cell, Cell];
  /** 1 = pass, 0 = fail. */
  status: 0 | 1;
  owner: string;
}

/** The summary table at the bottom of a KPI sheet: [label, total, pass, fail, percent]. Last row "รวม". */
export type KpiSummaryRow = [string, number, number, number, number];

/** All strategic KPIs of one fiscal year (one KPI sheet). */
export interface KpiYear {
  year: FiscalYear;
  /**
   * Sheet layout: "strategy" = "ยุทธศาสตร์ที่ …" rows (2569 style),
   * "goal" = Goal / objective (O…) rows (2568 style).
   */
  format: "strategy" | "goal";
  /** Strategy names ("strategy") or goal names ("goal"); index = Kpi.groupIdx. */
  groups: string[];
  kpis: Kpi[];
  /** The hospital's own summary table of this sheet (may be empty). */
  summary: KpiSummaryRow[];
  /** Optional "รหัส HA / เชื่อมโยง HA" column: KPI code -> HA reference text. */
  haLinks: Record<string, string>;
}

export interface HaSection {
  id: number;
  partIdx: number;
  partName: string;
  secName: string;
}

export interface HaItem {
  idx: number;
  secId: number;
  partIdx: number;
  partName: string;
  secName: string;
  name: string;
  target: string;
  /** Result per fiscal year (keys are in StrategyDashboardData.haYears; a missing key = no value). */
  values: Record<FiscalYear, Cell>;
}

export interface StrategyDashboardData {
  /** KPI blocks, ascending by year (e.g. 2568, 2569, 2570). May be empty. */
  kpiYears: KpiYear[];
  /** HA part names (index = partIdx). */
  partNames: string[];
  /** Every fiscal year that has an HA column, ascending. The UI shows the last HA_VISIBLE_YEARS. */
  haYears: FiscalYear[];
  haSections: HaSection[];
  haItems: HaItem[];
  /** Where this dataset came from (static file or an imported version). */
  source: {
    kind: "static" | "import";
    versionId?: number;
    createdAt?: string;
    createdBy?: string;
  };
}

/** Number of HA years shown in the table, chart and cards (newest last). */
export const HA_VISIBLE_YEARS = 5;
