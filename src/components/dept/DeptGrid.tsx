import Link from "next/link";
import { Baby, BedDouble, ChevronRight, Droplets, Eye, FlaskConical, Heart, IdCard, Siren, type LucideIcon } from "lucide-react";
import { DEPARTMENTS, type DeptIcon } from "@/lib/dept/registry";
import { WaitDeptLink } from "./WaitDeptLink";

const ICONS: Record<DeptIcon, LucideIcon> = {
  eye: Eye,
  siren: Siren,
  baby: Baby,
  heart: Heart,
  bed: BedDouble,
  "id-card": IdCard,
  flask: FlaskConical,
  droplets: Droplets,
};

const cardClass =
  "flex h-full min-w-0 items-start gap-3 rounded-xl border p-4 shadow-sm";
const activeCardClass = `${cardClass} border-zinc-200 bg-surface hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:border-zinc-800 dark:hover:border-brand-600 dark:hover:bg-brand-900/40`;

/**
 * Card grid of /dept, built from the department registry. A card links to
 * its page here (`href`) or to a dashboard on bkh-wait port 84 (`waitPage`).
 */
export function DeptGrid() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {DEPARTMENTS.map((d) => {
        const Icon = ICONS[d.icon];
        const active = Boolean(d.href || d.waitPage);
        const body = (
          <>
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                active
                  ? "bg-brand-100 text-brand-700 dark:bg-brand-900 dark:text-brand-200"
                  : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
              }`}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">{d.label}</span>
              <span className="mt-1 block text-xs text-zinc-600 dark:text-zinc-400">
                {active ? d.description : "ยังไม่มี Dashboard"}
              </span>
            </span>
            {active && (
              <ChevronRight aria-hidden="true" className="mt-2 h-4 w-4 shrink-0 text-brand-700 dark:text-brand-300" />
            )}
          </>
        );
        return (
          <li key={d.slug}>
            {d.waitPage ? (
              <WaitDeptLink page={d.waitPage} className={activeCardClass}>
                {body}
              </WaitDeptLink>
            ) : d.href ? (
              <Link href={d.href} className={activeCardClass}>
                {body}
              </Link>
            ) : (
              <div
                aria-disabled="true"
                className={`${cardClass} border-dashed border-zinc-300 bg-surface opacity-70 dark:border-zinc-700`}
              >
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
