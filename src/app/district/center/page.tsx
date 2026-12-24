import Link from "next/link";
import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { HDC_MIN_FISCAL_YEAR } from "@/lib/kpi/district-areas";
import { CENTER_HOME, CENTER_PAGES } from "@/lib/kpi/district-center-items";

export const metadata = {
  title: "ศูนย์ข้อมูลอำเภอบางระกำ | โรงพยาบาลบางระกำ KPI",
};

const linkClass =
  "inline-flex items-center rounded-full px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600";

/** Append a query param to an href that may already have a query string. */
function withParam(href: string, key: string, value: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}${key}=${value}`;
}

export default function CenterIndexPage(
  props: PageProps<"/district/center">,
) {
  return (
    <CenterPageShell href={CENTER_HOME} searchParams={props.searchParams}>
      <div className="space-y-4">
        <div className="space-y-1 rounded-xl border border-zinc-200 bg-surface p-4 text-sm text-zinc-700 shadow-sm dark:border-zinc-800 dark:text-zinc-300">
          <p>
            แหล่งข้อมูล: ฐาน HDC อำเภอ (43 แฟ้ม) เท่านั้น ตัวเลขอาจต่างจากหน้าโรงพยาบาล (HOSxP)
          </p>
          <p>
            ข้อมูลปีงบประมาณปัจจุบันใน HDC อาจยังส่งเข้ามาไม่ครบ ดูผลงานย้อนหลังได้จากปุ่มปีงบ{" "}
            {HDC_MIN_FISCAL_YEAR}
          </p>
        </div>
        <ol className="grid gap-4 sm:grid-cols-2">
          {CENTER_PAGES.map((p) => (
            <li
              key={p.href}
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-zinc-200 bg-surface p-5 shadow-sm dark:border-zinc-800"
            >
              <span className="text-sm font-semibold text-brand-800 dark:text-brand-200">
                ข้อ {p.no}
              </span>
              <h2 className="text-base font-bold">{p.title}</h2>
              <p className="text-sm text-zinc-700 dark:text-zinc-300">
                {p.description}
              </p>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Link
                  href={p.href}
                  aria-label={`เปิดข้อ ${p.no} ปีงบประมาณปัจจุบัน`}
                  className={`${linkClass} bg-brand-700 text-white hover:bg-brand-800`}
                >
                  เปิดปีงบปัจจุบัน
                </Link>
                <Link
                  href={withParam(p.href, "fy", String(HDC_MIN_FISCAL_YEAR))}
                  aria-label={`เปิดข้อ ${p.no} ปีงบประมาณ ${HDC_MIN_FISCAL_YEAR}`}
                  className={`${linkClass} border border-brand-200 bg-brand-50 text-brand-800 hover:bg-brand-100 dark:border-brand-700 dark:bg-brand-900 dark:text-brand-100 dark:hover:bg-brand-800`}
                >
                  เปิดปีงบ {HDC_MIN_FISCAL_YEAR}
                </Link>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </CenterPageShell>
  );
}
