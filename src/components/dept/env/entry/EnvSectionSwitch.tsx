import Link from "next/link";
import { ENV_ENTRY_PATH, ENV_SECTIONS, ENV_SECTION_KEYS, type EnvSection } from "@/lib/dept/env-types";

/** Links between the sections of /dept/env/entry (water = เจ้าหน้าที่ประปา, waste = เจ้าหน้าที่รักษาความสะอาด). */
export function EnvSectionSwitch({ active, month }: { active: EnvSection; month: string }) {
  return (
    <nav aria-label="กลุ่มข้อมูล" className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1 shadow-sm">
      {ENV_SECTION_KEYS.map((s) => (
        <Link
          key={s}
          href={`${ENV_ENTRY_PATH}?section=${s}&m=${month}`}
          aria-current={s === active ? "page" : undefined}
          className={`rounded-lg px-3 py-2 text-center text-xs font-medium focus-visible:outline-2 focus-visible:outline-brand-600 ${
            s === active ? "bg-brand-700 text-white" : "text-brand-800 hover:bg-brand-50 dark:text-brand-100 dark:hover:bg-brand-900/40"
          }`}
        >
          {ENV_SECTIONS[s].label}
          <span className="block text-xs font-normal opacity-80">{ENV_SECTIONS[s].editorGroup}</span>
        </Link>
      ))}
    </nav>
  );
}
