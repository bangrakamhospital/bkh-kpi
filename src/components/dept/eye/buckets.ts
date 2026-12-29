import { formatThaiDate, formatThaiMonthShort } from "@/components/kpi/format";

/** Axis label of a bucket key ("YYYY-MM-DD" -> day, "YYYY-MM" -> ต.ค. 69). */
export const bucketLabel = (key: string) =>
  key.length === 10 ? String(Number(key.slice(8, 10))) : formatThaiMonthShort(key);

/** Full bucket name (tooltip / table row). */
export const bucketTitle = (key: string) =>
  key.length === 10 ? formatThaiDate(key) : formatThaiMonthShort(key);
