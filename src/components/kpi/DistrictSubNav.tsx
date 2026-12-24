"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: readonly { href: string; label: string; exact?: boolean }[] = [
  { href: "/district", label: "ภาพรวมตัวชี้วัด", exact: true },
  { href: "/district/pp", label: "รายได้ PP" },
  { href: "/district/center/vaccine", label: "วัคซีนเด็ก" },
  { href: "/district/center/ncd", label: "คัดกรองโรคเรื้อรัง" },
  { href: "/district/center/child-development", label: "พัฒนาการเด็ก" },
  { href: "/district/center/elderly", label: "ผู้สูงอายุ" },
  { href: "/district/center/map", label: "แผนที่กลุ่มเปราะบาง" },
  { href: "/district/center", label: "สารบัญตรวจรับ (TOR)", exact: true },
];

/** One-level sub-navigation shared by /district, /district/pp and /district/center/*. */
export function DistrictSubNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="หมวดย่อยระดับอำเภอ" className="overflow-x-auto">
      <ul className="flex min-w-max gap-2">
        {LINKS.map(({ href, label, exact }) => {
          const active = exact
            ? pathname === href
            : pathname === href || pathname.startsWith(`${href}/`);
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
