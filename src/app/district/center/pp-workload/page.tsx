import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { DistrictPpDashboard } from "@/components/kpi/district-pp/DistrictPpDashboard";
import { centerPage } from "@/lib/kpi/district-center-items";

const HREF = "/district/center/pp-workload";

export const metadata = {
  title: `ข้อ ${centerPage(HREF).no} PP workload ระดับอำเภอ | โรงพยาบาลบางระกำ KPI`,
};

export default function CenterPpWorkloadPage(
  props: PageProps<"/district/center/pp-workload">,
) {
  return (
    <CenterPageShell href={HREF} searchParams={props.searchParams}>
      <DistrictPpDashboard searchParams={props.searchParams} fixedView="basic" />
    </CenterPageShell>
  );
}
