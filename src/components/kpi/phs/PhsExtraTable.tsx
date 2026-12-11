import { STATUS_LABELS } from "@/lib/kpi/phs/rate";
import { VillageDetailButton } from "../VillageDetailButton";
import {
  chipClass,
  mutedClass,
  subClass,
  tableClass,
  tdClass,
  tdRightClass,
  theadClass,
  thClass,
  thRightClass,
  trClass,
} from "../overview/table-styles";
import { formatCount, STATUS_CHIP } from "./phs-format";
import type { PhsExtraRow } from "./screening-links";

const rateFormat = new Intl.NumberFormat("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Hospital KPIs that are not PHS-KPIs (screening DM / HT / CX / BR), same
 * columns as the PHS table. Not counted in the PHS-KPI cards. The village
 * dialog loads its data only when opened.
 */
export function PhsExtraTable({ rows }: { rows: PhsExtraRow[] }) {
  return (
    <section
      aria-labelledby="phs-extra-table"
      className="rounded-xl border border-zinc-200 bg-surface p-4 shadow-sm dark:border-zinc-800"
    >
      <h2 id="phs-extra-table" className="text-base font-semibold">
        ตัวชี้วัดเพิ่มเติมของโรงพยาบาล (ไม่อยู่ใน PHS-KPI)
      </h2>
      <p className={`mt-1 text-xs ${mutedClass}`}>
        ผลคัดกรองจาก HOSxP แบบเรียลไทม์ ประชากรเขตรับผิดชอบ รพ. ไม่นับรวมในการ์ดสรุปและ Excellence ของ PHS-KPI ด้านบน
        · ปุ่มแว่นขยายเปิดข้อมูลรายหมู่บ้าน
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className={`${tableClass} min-w-[48rem]`}>
          <thead className={theadClass}>
            <tr>
              <th scope="col" className={thClass}>ข้อ</th>
              <th scope="col" className={thClass}>ตัวชี้วัด</th>
              <th scope="col" className={thClass}>เกณฑ์</th>
              <th scope="col" className={thRightClass}>ผล รพ. (เรียลไทม์)</th>
              <th scope="col" className={thClass}>สถานะ</th>
              <th scope="col" className={thClass}>รายหมู่บ้าน</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code} className={`${trClass} align-top`}>
                <td className={`${tdClass} whitespace-nowrap font-semibold text-brand-700 dark:text-brand-300`}>
                  รพ.{r.no}
                </td>
                <td className={`${tdClass} max-w-[24rem]`}>
                  {r.title}
                  <span className={subClass}>
                    {r.subtitle}
                    {r.periodLabel ? ` · ${r.periodLabel}` : ""}
                  </span>
                  {r.note && <span className={subClass}>{r.note}</span>}
                </td>
                <td className={`${tdClass} whitespace-nowrap`}>{r.criteria}</td>
                <td className={tdRightClass}>
                  {r.error ? (
                    <span className="text-red-700 dark:text-red-400">{r.error}</span>
                  ) : (
                    <>
                      <span className="font-semibold">{r.rate === null ? "-" : rateFormat.format(r.rate)}</span>
                      <span className={subClass}>
                        {formatCount(r.a)} / {formatCount(r.b)}
                      </span>
                    </>
                  )}
                </td>
                <td className={tdClass}>
                  <span className={`${chipClass} ${STATUS_CHIP[r.status]}`}>{STATUS_LABELS[r.status]}</span>
                  <span className={subClass}>ตามผล รพ.</span>
                </td>
                <td className={tdClass}>
                  {r.village ? (
                    <VillageDetailButton {...r.village} />
                  ) : (
                    <span className={mutedClass}>-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
