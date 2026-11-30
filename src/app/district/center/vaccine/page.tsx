import { CenterCoverageDashboard } from "@/components/kpi/district-center/CenterCoverageDashboard";
import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";

export const metadata = {
  title: "วัคซีนเด็ก 0–5 ปี | ศูนย์ข้อมูลอำเภอ | โรงพยาบาลบางระกำ KPI",
};

export default function CenterVaccinePage(props: PageProps<"/district/center/vaccine">) {
  return (
    <CenterPageShell href="/district/center/vaccine" searchParams={props.searchParams}>
      <CenterCoverageDashboard kind="vaccine" searchParams={props.searchParams} />
    </CenterPageShell>
  );
}
