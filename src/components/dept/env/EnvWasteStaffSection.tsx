import Link from "next/link";
import { CheckCircle2, Lock, LogIn } from "lucide-react";
import { ClinicAlert } from "@/components/kpi/clinic/FiscalYearBar";
import { ClinicPanel } from "@/components/kpi/clinic/ClinicPanel";
import { ClinicTable, type ClinicColumn } from "@/components/kpi/clinic/ClinicTable";
import { formatNumber } from "@/components/kpi/format";
import { periodClass, tableClass, tdClass, theadClass, thClass, trClass } from "@/components/kpi/overview/table-styles";
import { hasApprovedSession } from "@/lib/auth/guard";
import { loginRedirectPath } from "@/lib/auth/protected-paths";
import { listEnvRecordsWithNames } from "@/lib/dept/env";
import { ENV_FORM_LABELS, ENV_PATH, type EnvRecordWithNames } from "@/lib/dept/env-types";
import { listWasteDisposals } from "@/lib/dept/env-waste";
import { SITE_TYPE_LABELS, type WasteDisposal } from "@/lib/dept/env-waste-types";
import type { EnvWasteView, SiteTotal } from "@/lib/dept/env-waste-view";
import type { DeptPeriod } from "@/lib/dept/period";
import { deptPeriodHref } from "../DeptPeriodBar";
import { bucketTitle } from "../eye/buckets";
import { periodLabel } from "../period";

/**
 * Login-only part of the waste section: disposal register with slip
 * numbers, contractor, baht and cost per kg; kg per external site (site
 * names are entered on the server); who recorded / verified each form.
 * Without an approved session only a login prompt is rendered and nothing
 * of the above is read. Must sit inside its own <Suspense>.
 */

const baht = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n: number) => Math.round(n * 100) / 100;

function Verified({ name }: { name: string | null }) {
  return name ? (
    <span className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-300">
      <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
      {name}
    </span>
  ) : (
    <>-</>
  );
}

export async function EnvWasteStaffSection({ period, view }: { period: DeptPeriod; view: EnvWasteView }) {
  if (!(await hasApprovedSession())) {
    return (
      <section
        aria-label="ทะเบียนส่งกำจัด รายหน่วยบริการ และผู้บันทึก"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-zinc-300 bg-surface p-4 dark:border-zinc-700"
      >
        <div>
          <h2 className="text-base font-semibold">ทะเบียนส่งกำจัด รายหน่วยบริการ และผู้บันทึก (ขยะ)</h2>
          <p className={periodClass}>{periodLabel(period)}</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            เลขที่ใบส่งของ ผู้รับกำจัด ค่ากำจัด (บาท) รายชื่อหน่วยบริการ และรายชื่อเจ้าหน้าที่ แสดงเฉพาะผู้ที่เข้าสู่ระบบ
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

  let disposals: WasteDisposal[];
  let records: EnvRecordWithNames[];
  try {
    [disposals, records] = await Promise.all([
      listWasteDisposals(period.start, period.end, null),
      period.month === null ? Promise.resolve([]) : listEnvRecordsWithNames("waste", period.start, period.end, null),
    ]);
  } catch {
    return <ClinicAlert>ไม่สามารถโหลดทะเบียนส่งกำจัดได้ในขณะนี้ กรุณาลองใหม่ภายหลัง</ClinicAlert>;
  }
  const label = periodLabel(period);
  const lockNote = (
    <span className="inline-flex items-center gap-1 font-medium text-brand-800 dark:text-brand-200">
      <Lock aria-hidden="true" className="h-3 w-3" />
      เฉพาะผู้เข้าสู่ระบบ
    </span>
  );
  const priced = disposals.filter((d) => d.amount !== null);
  const pricedKg = priced.reduce((s, d) => s + d.weightKg, 0);
  const pricedBaht = round2(priced.reduce((s, d) => s + (d.amount ?? 0), 0));
  const costPerKg = pricedKg > 0 ? round2(pricedBaht / pricedKg) : null;
  const siteCols: ClinicColumn<SiteTotal>[] = [
    { header: "ประเภท", cell: (s) => (s.item.siteType ? SITE_TYPE_LABELS[s.item.siteType] : "-") },
    { header: "น้ำหนัก (กก.)", cell: (s) => formatNumber(s.kg) },
    { header: "จำนวนครั้ง", cell: (s) => formatNumber(s.rounds) },
  ];

  return (
    <div className="space-y-4">
      <ClinicPanel
        title="ทะเบียนส่งขยะติดเชื้อไปกำจัด"
        period={label}
        note={
          <>
            {lockNote} · ค่ากำจัดรวม {baht.format(pricedBaht)} บาท
            {costPerKg !== null && ` · เฉลี่ย ${baht.format(costPerKg)} บาท/กก. (เฉพาะรายการที่กรอกจำนวนเงิน)`}
          </>
        }
      >
        {disposals.length === 0 ? (
          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">ยังไม่มีการบันทึกส่งกำจัดในช่วงนี้</p>
        ) : (
          <div className="mt-3 max-h-96 overflow-auto">
            <table className={`${tableClass} min-w-[48rem]`}>
              <thead className={theadClass}>
                <tr>
                  <th scope="col" className={thClass}>วันที่</th>
                  <th scope="col" className={thClass}>เล่มที่/เลขที่</th>
                  <th scope="col" className={thClass}>ผู้รับกำจัด</th>
                  <th scope="col" className={thClass}>น้ำหนัก (กก.)</th>
                  <th scope="col" className={thClass}>จำนวนเงิน (บาท)</th>
                  <th scope="col" className={thClass}>บาท/กก.</th>
                  <th scope="col" className={thClass}>ผู้ส่ง (ผู้บันทึก)</th>
                  <th scope="col" className={thClass}>ผู้ควบคุม</th>
                </tr>
              </thead>
              <tbody>
                {disposals.map((d) => (
                  <tr key={d.id} className={trClass}>
                    <td className={tdClass}>{bucketTitle(d.day)}</td>
                    <td className={tdClass}>{d.bookNo ? `${d.bookNo}/${d.docNo}` : d.docNo}</td>
                    <td className={tdClass}>{d.contractor || "-"}</td>
                    <td className={`${tdClass} tabular-nums`}>{formatNumber(d.weightKg)}</td>
                    <td className={`${tdClass} tabular-nums`}>{d.amount === null ? "-" : baht.format(d.amount)}</td>
                    <td className={`${tdClass} tabular-nums`}>
                      {d.amount === null ? "-" : baht.format(round2(d.amount / d.weightKg))}
                    </td>
                    <td className={tdClass}>
                      {d.createdByName}
                      {d.enteredByName !== d.createdByName && (
                        <span className="block text-zinc-600 dark:text-zinc-400">แก้ไขล่าสุด: {d.enteredByName}</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <Verified name={d.verifiedByName} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ClinicPanel>
      <div className="grid gap-4 lg:grid-cols-2">
        <ClinicPanel title="ขยะติดเชื้อจาก รพ.สต./คลินิก รายหน่วยบริการ" period={label} note={lockNote}>
          {view.infectious.sites.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">
              ยังไม่มีรายชื่อหน่วยบริการ (ผู้ดูแล ERP เพิ่มได้ที่หน้าตั้งค่ารายการขยะ)
            </p>
          ) : (
            <div className="mt-3">
              <ClinicTable
                rowHeader="หน่วยบริการ"
                columns={siteCols}
                rows={view.infectious.sites.map((s) => ({
                  key: s.item.code,
                  label: s.item.active ? s.item.label : `${s.item.label} (ปิดใช้งาน)`,
                  row: s,
                }))}
                minWidthClass="min-w-[24rem]"
              />
            </div>
          )}
        </ClinicPanel>
        <ClinicPanel title="ผู้บันทึกและผู้ควบคุม (ขยะ)" period={label} note={lockNote}>
          {period.month === null ? (
            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">เลือกเดือนด้านบนเพื่อดูรายชื่อผู้บันทึกรายวัน</p>
          ) : records.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-400">ยังไม่มีการบันทึกในช่วงนี้</p>
          ) : (
            <div className="mt-3 max-h-96 overflow-auto">
              <table className={`${tableClass} min-w-[28rem]`}>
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
                        <Verified name={r.verifiedByName} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ClinicPanel>
      </div>
    </div>
  );
}
