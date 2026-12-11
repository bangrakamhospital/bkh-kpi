/**
 * Rate / status rules of the provincial KPIs. Pure, server and client safe.
 */
import type { PhsCondition, PhsFormula, PhsStatus } from "./types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Rate by the province formula (2 decimals); null when it is undefined. */
export function computeRate(formula: PhsFormula, a: number, b: number): number | null {
  switch (formula) {
    case "A/B*100":
      return b > 0 ? round2((a / b) * 100) : null;
    case "A/B*1000":
      return b > 0 ? round2((a / b) * 1000) : null;
    case "A/B*100000":
      return b > 0 ? round2((a / b) * 100000) : null;
    case "(B-A)/B*100":
      return b > 0 ? round2(((b - a) / b) * 100) : null;
    case "(A-B)/B*100":
      return b > 0 ? round2(((a - b) / b) * 100) : null;
    case "B/A":
      return a > 0 ? round2(b / a) : null;
  }
}

/** Pass / fail of a rate against the criterion; pending when unknown. */
export function evaluateStatus(
  condition: PhsCondition | null,
  target: number | null,
  rate: number | null,
): PhsStatus {
  if (condition === null || target === null || rate === null) return "pending";
  switch (condition) {
    case ">=":
      return rate >= target ? "pass" : "fail";
    case ">":
      return rate > target ? "pass" : "fail";
    case "<":
      return rate < target ? "pass" : "fail";
    case "<=":
      return rate <= target ? "pass" : "fail";
  }
}

/** Unit suffix shown after a rate. */
export function rateUnit(formula: PhsFormula): string {
  switch (formula) {
    case "A/B*1000":
      return "ต่อพัน";
    case "A/B*100000":
      return "ต่อแสน";
    case "B/A":
      return "";
    default:
      return "%";
  }
}

export function formulaLabel(formula: PhsFormula): string {
  switch (formula) {
    case "A/B*100":
      return "(A / B) × 100";
    case "A/B*1000":
      return "(A / B) × 1,000";
    case "A/B*100000":
      return "(A / B) × 100,000";
    case "(B-A)/B*100":
      return "((B − A) / B) × 100";
    case "(A-B)/B*100":
      return "((A − B) / B) × 100";
    case "B/A":
      return "B / A";
  }
}

export const STATUS_LABELS: Record<PhsStatus, string> = {
  pass: "ผ่าน",
  fail: "ไม่ผ่าน",
  pending: "รอประเมิน",
};
