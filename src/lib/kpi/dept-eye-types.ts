/**
 * Types of the eye clinic dashboard (/dept/eye). Pure module (no
 * server-only), shared by the loaders (./dept-eye.ts) and the UI.
 * Aggregates only, no patient-level data. Counts are small-cell
 * suppressed on the server (null = hidden, see suppressSeries).
 * Definitions: docs/kpi/dept-eye.md.
 */

/** Period of the page: a whole fiscal year or one month of it. */
export interface EyePeriod {
  fiscalYear: number;
  /** "YYYY-MM" or null = the whole fiscal year. */
  month: string | null;
  start: string;
  /** Last day (inclusive), capped at today for the running period. */
  end: string;
  closed: boolean;
}

/** One bucket of the visit chart: a day (month view) or a month (year view). */
export interface EyeBucket {
  /** "YYYY-MM-DD" or "YYYY-MM". */
  key: string;
  visits: number | null;
}

/**
 * Operations of one bucket. Public: months only (year view, suppressed).
 * Login only: days of a month (EyeDailyOps, exact counts).
 */
export interface EyeOpsBucket {
  /** "YYYY-MM-DD" or "YYYY-MM". */
  key: string;
  pterygium: number | null;
  cataract: number | null;
}

export interface EyeDxRow {
  code: string;
  nameTh: string;
  nameEn: string;
  /** Visits with the code in any position. */
  visits: number | null;
}

export interface EyeDxTrend {
  /** The TREND_DX first codes of the period's list (same measure as `dx`). */
  codes: { code: string; name: string }[];
  /** Same bucket keys as `buckets`; values in `codes` order. */
  rows: { key: string; values: (number | null)[] }[];
}

export interface EyeCounts {
  period: EyePeriod;
  /** "day" when a month is selected, "month" for the whole year. */
  granularity: "day" | "month";
  visits: number | null;
  persons: number | null;
  clinicDays: number;
  pterygium: number | null;
  cataract: number | null;
  buckets: EyeBucket[];
  /**
   * Operations per month (year view, suppressed). null in the month view:
   * operations per day are login only (getEyeDailyOps) and never part of
   * the public counts.
   */
  opsBuckets: EyeOpsBucket[] | null;
  dx: EyeDxRow[];
  dxTrend: EyeDxTrend;
  updatedAt: string;
}

/**
 * Operations per day of one month (login only, exact counts, NOT
 * suppressed). Loaded by getEyeDailyOps only after the session check.
 */
export interface EyeDailyOps {
  period: EyePeriod;
  /** Every day of the month up to the period end. */
  buckets: { key: string; pterygium: number; cataract: number }[];
  pterygium: number;
  cataract: number;
  updatedAt: string;
}

/** Eye-ward admission types of the revenue split. */
export type EyeWardType = "CATARACT" | "PTERYGIUM" | "OTHER";

/** Charges of a set of eye-ward admissions (an_stat). */
export interface EyeWardMoney {
  admissions: number;
  baht: number;
  /** inc06 procedure / anaesthesia. */
  procedureBaht: number;
  /** inc08 prosthesis / devices (IOL). */
  deviceBaht: number;
  /** inc12 drugs. */
  drugBaht: number;
  /** inc16 room. */
  roomBaht: number;
  /** baht minus the four groups above. */
  otherBaht: number;
}

/** One finance bucket: a day (discharge date) or a month. */
export interface EyeFinanceBucket {
  key: string;
  /** OPD clinic charges (months only; 0 in day buckets). */
  opdVisits: number;
  opdBaht: number;
  ward: Record<EyeWardType, EyeWardMoney>;
  /** opdBaht + every eye-ward type. */
  revenueBaht: number;
}

export interface EyeFinance {
  fiscalYear: number;
  /** Twelve months Oct–Sep. */
  months: EyeFinanceBucket[];
  /** Eye-ward admissions / not coded yet per month (regdate). */
  wardCoding: EyeWardCoding[];
  /** Days of the fiscal year with eye-ward discharges (ward part only). */
  days: EyeFinanceBucket[];
  updatedAt: string;
}

/** Eye-ward admissions of a month (regdate) and those without an operation code. */
export interface EyeWardCoding {
  month: string;
  admissions: number;
  withoutCode: number;
}
