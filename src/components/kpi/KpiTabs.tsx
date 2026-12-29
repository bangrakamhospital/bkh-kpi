"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWaitHref } from "./wait-links";
import { BedDouble, Building2, Clock, FileCheck2, FlaskConical, HandCoins, HeartPulse, LayoutGrid, MapPinned, Target, Truck, Users } from "lucide-react";

const TABS = [
  { href: "/", label: "ผู้รับบริการ", Icon: Users },
  { href: "/hospital", label: "ตัวชี้วัดในโรงพยาบาล", Icon: Building2 },
  { href: "/pp", label: "PP / รายได้ สปสช.", Icon: HandCoins },
  { href: "/delivery", label: "ค่าส่งยาที่บ้าน", Icon: Truck },
  { href: "/clinic", label: "ประมาณการรายได้แยกคลินิก", Icon: HeartPulse },
  { href: "/dept", label: "Dashboard แผนก", Icon: LayoutGrid },
  { href: "/district", label: "ตัวชี้วัดทั้งอำเภอ / PP รายได้อำเภอ", Icon: MapPinned },
  { href: "/strategy", label: "ยุทธศาสตร์ & HA", Icon: Target },
  { href: "/f43", label: "ตรวจ 43 แฟ้ม", Icon: FileCheck2 },
] as const;

const tabClass =
  "-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const idleClass = "border-transparent text-brand-100 hover:border-white/50 hover:text-white";

export function KpiTabs() {
  const pathname = usePathname();
  const waitHref = useWaitHref("opd");
  const bedsHref = useWaitHref("beds");
  const labHref = useWaitHref("lab");

  return (
    <nav aria-label="หมวดตัวชี้วัด">
      <ul className="flex flex-wrap gap-x-1 border-b border-white/20">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`${tabClass} ${active ? "border-white text-white" : idleClass}`}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {label}
              </Link>
            </li>
          );
        })}
        {waitHref && (
          <li>
            <a href={waitHref} className={`${tabClass} ${idleClass}`}>
              <Clock aria-hidden="true" className="h-4 w-4 shrink-0" />
              การรอคอย
            </a>
          </li>
        )}
        {bedsHref && (
          <li>
            <a href={bedsHref} className={`${tabClass} ${idleClass}`}>
              <BedDouble aria-hidden="true" className="h-4 w-4 shrink-0" />
              เตียงผู้ป่วย
            </a>
          </li>
        )}
        {labHref && (
          <li>
            <a href={labHref} className={`${tabClass} ${idleClass}`}>
              <FlaskConical aria-hidden="true" className="h-4 w-4 shrink-0" />
              ห้องปฏิบัติการ Lab
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}
