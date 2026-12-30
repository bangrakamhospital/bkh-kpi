import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { RequireLogin } from "@/components/auth/RequireLogin";
import { DeptHeader } from "@/components/dept/DeptHeader";
import { EnvWasteSettings } from "@/components/dept/env/entry/EnvWasteSettings";
import { LoadingCard } from "@/components/erp/ui";
import { ENV_ENTRY_PATH } from "@/lib/dept/env-types";
import { ENV_WASTE_SETTINGS_PATH } from "@/lib/dept/env-waste-types";

export const metadata = {
  title: "ตั้งค่ารายการขยะ | Dashboard แผนก | โรงพยาบาลบางระกำ KPI",
  robots: { index: false, follow: false },
};

/**
 * /dept/env/entry/settings: item lists of the waste section (hospital
 * units, hazardous items, external sites of the Tuesday round, disposal
 * contractors). Login required (under /dept/env/entry: LOGIN_REQUIRED_PAGES
 * + proxy, RequireLogin here); editing = web-app admin / erp_admin,
 * enforced by /api/dept/env/items.
 */
export default function DeptEnvWasteSettingsPage(props: PageProps<"/dept/env/entry/settings">) {
  return (
    <>
      <DeptHeader
        title="Dashboard แผนก — ตั้งค่ารายการขยะ"
        note="รายชื่อหน่วยงาน รายการขยะอันตราย หน่วยบริการภายนอก และผู้รับกำจัด (ผู้ดูแล ERP)"
      />
      <main className="mx-auto -mt-8 w-full max-w-3xl flex-1 space-y-4 px-4 pb-8 sm:px-6">
        <PageViewAudit path={ENV_WASTE_SETTINGS_PATH} searchParams={props.searchParams} />
        <Link
          href={`${ENV_ENTRY_PATH}?section=waste`}
          className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium text-brand-800 shadow-sm hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 dark:text-brand-100 dark:hover:bg-brand-900/40"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          บันทึกข้อมูลขยะ
        </Link>
        <Suspense fallback={<LoadingCard />}>
          <RequireLogin path={ENV_WASTE_SETTINGS_PATH} searchParams={props.searchParams}>
            <EnvWasteSettings />
          </RequireLogin>
        </Suspense>
      </main>
    </>
  );
}
