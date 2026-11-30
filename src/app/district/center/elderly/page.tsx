import { CenterCoverageDashboard } from "@/components/kpi/district-center/CenterCoverageDashboard";
import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";

export const metadata = {
  title: "คัดกรองผู้สูงอายุ | ศูนย์ข้อมูลอำเภอ | โรงพยาบาลบางระกำ KPI",
};

export default function CenterElderlyPage(props: PageProps<"/district/center/elderly">) {
  return (
    <CenterPageShell href="/district/center/elderly" searchParams={props.searchParams}>
      <CenterCoverageDashboard kind="elderly" searchParams={props.searchParams} />
    </CenterPageShell>
  );
}
