import { EYE_MIN_FISCAL_YEAR } from "@/lib/kpi/dept-eye";
import type { EyePeriod } from "@/lib/kpi/dept-eye-types";
import { DeptPeriodBar, deptPeriodHref } from "../DeptPeriodBar";
import { EyeExcelButton } from "./EyeExcelButton";

export const EYE_PATH = "/dept/eye";

export const eyeHref = (fy: number, month: string | null) => deptPeriodHref(EYE_PATH, fy, month);

/** Fiscal year selector + month chips of /dept/eye, with the Excel button. */
export function EyePeriodBar({
  period,
  maxYear,
  today,
}: {
  period: EyePeriod;
  maxYear: number;
  today: string;
}) {
  return (
    <DeptPeriodBar
      basePath={EYE_PATH}
      period={period}
      minYear={EYE_MIN_FISCAL_YEAR}
      maxYear={maxYear}
      today={today}
      actions={<EyeExcelButton fiscalYear={period.fiscalYear} month={period.month} />}
    />
  );
}
