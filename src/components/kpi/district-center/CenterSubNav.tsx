"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CENTER_HOME, CENTER_PAGES } from "@/lib/kpi/district-center-items";

function NavLinks({ fy }: { fy: string }) {
  const pathname = usePathname();
  const query = fy ? `?fy=${fy}` : "";
  const items = [
    { href: CENTER_HOME, text: "สารบัญ", title: "สารบัญศูนย์ข้อมูลอำเภอ" },
    ...CENTER_PAGES.map((p) => ({
      href: p.href as string,
      text: `${p.no} ${p.label}`,
      title: p.title,
    })),
  ];

  return (
    <nav aria-label="รายการตรวจรับศูนย์ข้อมูลอำเภอ">
      <ul className="flex flex-wrap gap-2">
        {items.map(({ href, text, title }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={`${href}${query}`}
                title={title}
                aria-current={active ? "page" : undefined}
                className={`inline-flex items-center rounded-full px-3 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  active
                    ? "bg-white text-brand-800"
                    : "bg-white/10 text-brand-100 hover:bg-white/20 hover:text-white"
                }`}
              >
                {text}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Reads ?fy= (needs its own Suspense boundary to keep the shell static). */
function NavWithFiscalYear() {
  const raw = useSearchParams().get("fy") ?? "";
  return <NavLinks fy={/^\d{4}$/.test(raw) ? raw : ""} />;
}

/** Numbered links to every page of the district data center. */
export function CenterSubNav() {
  return (
    <Suspense fallback={<NavLinks fy="" />}>
      <NavWithFiscalYear />
    </Suspense>
  );
}
