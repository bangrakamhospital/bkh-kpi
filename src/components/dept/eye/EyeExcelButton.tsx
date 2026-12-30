import { DeptExcelButton } from "../DeptExcelButton";

/**
 * Downloads /dept/eye of the selected period as .xlsx. The server decides
 * the sheets from the session (counts for everyone, finance for a login,
 * per-person expenses for the department right), see
 * src/app/api/dept/eye/export/route.ts.
 */
export function EyeExcelButton({ fiscalYear, month }: { fiscalYear: number; month: string | null }) {
  return <DeptExcelButton url={`/api/dept/eye/export?fy=${fiscalYear}&m=${month ?? "all"}`} fallbackName="eye-clinic.xlsx" />;
}
