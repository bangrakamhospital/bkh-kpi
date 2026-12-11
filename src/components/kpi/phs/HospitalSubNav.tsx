"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/hospital", label: "ตัวชี้วัดจังหวัด (PHS-KPI)", exact: true },
  { href: "/hospital/screening", label: "คัดกรองและตัวชี้วัดเดิม", exact: false },
] as const;

/** Sub-navigation of the /hospital pages (same look as ClinicSubNav). */
export function HospitalSubNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="ตัวชี้วัดในโรงพยาบาล">
      <ul className="flex flex-wrap gap-2">
        {ITEMS.map(({ href, label, exact }) => {
          const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  active
                    ? "bg-white text-brand-800"
                    : "bg-white/10 text-brand-100 hover:bg-white/20 hover:text-white"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
