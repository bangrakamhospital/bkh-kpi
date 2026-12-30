import Link from "next/link";
import { CheckCircle2, Lock, LogIn } from "lucide-react";
import { ClinicAlert } from "@/components/kpi/clinic/FiscalYearBar";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { periodClass, tableClass, tdClass, theadClass, thClass, trClass } from "@/components/kpi/overview/table-styles";
import { hasApprovedSession } from "@/lib/auth/guard";
import { loginRedirectPath } from "@/lib/auth/protected-paths";
import { listEnvRecordsWithNames } from "@/lib/dept/env";
import { ENV_FORM_LABELS, ENV_PATH, type EnvRecordWithNames, type WastewaterData } from "@/lib/dept/env-types";
import type { DeptPeriod } from "@/lib/dept/period";
import { deptPeriodHref } from "../DeptPeriodBar";
import { bucketTitle } from "../eye/buckets";
import { periodLabel } from "../period";

/**
 * Login-only part of /dept/env: who recorded / verified each form
 * (ผู้บันทึก / ผู้ควบคุม) and the problems text of the wastewater log.
 * Without an approved session only a login prompt is rendered and no name
 * is read. Must sit inside its own <Suspense> (reads the session cookie).
 */
export async function EnvStaffSection({ period }: { period: DeptPeriod }) {
  if (!(await hasApprovedSession())) {
    return (
      <section
        aria-label="ผู้บันทึกและปัญหาอุปสรรค"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300 bg-surface p-4 dark:border-zinc-700"
      >
        <div>
          <h2 className="text-base font-semibold">ผู้บันทึก ผู้ควบคุม และปัญหาอุปสรรค</h2>
          <p className={periodClass}>{periodLabel(period)}</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            รายชื่อเจ้าหน้าที่และข้อความปัญหาอุปสรรคแสดงเฉพาะผู้ที่เข้าสู่ระบบ
          </p>
        </div>
        <Link
          href={loginRedirectPath(deptPeriodHref(ENV_PATH, period.fiscalYear, period.month))}
          className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          <LogIn aria-hidden="true" className="h-4 w-4" />
          เข้าสู่ระบบ
        </Link>
      </section>
    );
  }

  let records: EnvRecordWithNames[];
  try {
    records = await listEnvRecordsWithNames("water", period.start, period.end, null);
  } catch {
    return <ClinicAlert>ไม่สามารถโหลดรายชื่อผู้บันทึกได้ในขณะนี้ กรุณาลองใหม่ภายหลัง</ClinicAlert>;
  }
  const problems = records.flatMap((r) =>
    r.form === "wastewater" && (r.data as WastewaterData).problems
      ? [{ day: r.day, text: (r.data as WastewaterData).problems }]
      : [],
  );
  const label = periodLabel(period);
  const lockNote = (
    <span className="inline-flex items-center gap-1 font-medium text-brand-800 dark:text-brand-200">
      <Lock aria-hidden="true" className="h-3 w-3" />
      เฉพาะผู้เข้าสู่ระบบ
    </span>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ClinicPanel title="ผู้บันทึกและผู้ควบคุม" period={label} note={lockNote}>
        {period.month === null ? (
          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">เลือกเดือนด้านบนเพื่อดูรายชื่อผู้บันทึกรายวัน</p>
        ) : records.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">ยังไม่มีการบันทึกในช่วงนี้</p>
        ) : (
          <div className="mt-3 max-h-96 overflow-auto">
            <table className={`${tableClass} min-w-[32rem]`}>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>วันที่</th>
                  <th scope="col" className={thClass}>แบบฟอร์ม</th>
                  <th scope="col" className={thClass}>ผู้บันทึก</th>
                  <th scope="col" className={thClass}>ผู้ควบคุม</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} className={trClass}>
                    <td className={tdClass}>{bucketTitle(r.day)}</td>
                    <td className={tdClass}>{ENV_FORM_LABELS[r.form]}</td>
                    <td className={tdClass}>
                      {r.createdByName}
                      {r.enteredByName !== r.createdByName && (
                        <span className="block text-zinc-600 dark:text-zinc-400">แก้ไขล่าสุด: {r.enteredByName}</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      {r.verifiedByName ? (
                        <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                          {r.verifiedByName}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ClinicPanel>
      <ClinicPanel title="ปัญหาอุปสรรคและแนวทางแก้ไข" period={label} note={lockNote}>
        {problems.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">ไม่มีบันทึกปัญหาในช่วงนี้</p>
        ) : (
          <ul className="mt-3 max-h-96 space-y-2 overflow-auto text-xs">
            {problems.map((p) => (
              <li key={p.day} className="rounded-lg bg-amber-50 p-2 dark:bg-amber-950/40">
                <span className="font-medium">{bucketTitle(p.day)}:</span>{" "}
                <span className="whitespace-pre-line">{p.text}</span>
              </li>
            ))}
          </ul>
        )}
      </ClinicPanel>
    </div>
  );
}

/** Suspense fallback of EnvStaffSection. */
export function EnvStaffSkeleton() {
  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800">
      <p className="text-xs font-medium text-brand-800 dark:text-brand-100">กำลังโหลดผู้บันทึก…</p>
      <div className="mt-3 h-24 animate-pulse rounded-lg bg-brand-50 dark:bg-brand-900/40" />
    </div>
  );
}
