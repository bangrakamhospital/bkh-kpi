import { PageViewAudit } from "@/components/audit/PageViewAudit";
import { DeptGrid } from "@/components/dept/DeptGrid";
import { DeptHeader } from "@/components/dept/DeptHeader";

export const metadata = {
  title: "Dashboard แผนก | โรงพยาบาลบางระกำ KPI",
};

/** /dept: one card per department of the registry (src/lib/dept/registry.ts). */
export default function DeptIndexPage() {
  return (
    <>
      <DeptHeader title="Dashboard แผนก" note="รายงานและตัวชี้วัดของแต่ละแผนก เลือกแผนกเพื่อดู Dashboard" />
      <main className="mx-auto -mt-8 w-full max-w-6xl flex-1 px-4 pb-8 sm:px-6">
        <PageViewAudit path="/dept" />
        <DeptGrid />
      </main>
    </>
  );
}
