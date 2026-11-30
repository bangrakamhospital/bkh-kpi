import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { DistrictPpDashboard } from "@/components/kpi/district-pp/DistrictPpDashboard";
import { centerPage } from "@/lib/kpi/district-center-items";

const HREF = "/district/center/ppfs";

export const metadata = {
  title: `ข้อ ${centerPage(HREF).no} PPFS ระดับอำเภอ | โรงพยาบาลบางระกำ KPI`,
};

export default function CenterPpfsPage(
  props: PageProps<"/district/center/ppfs">,
) {
  return (
    <CenterPageShell href={HREF} searchParams={props.searchParams}>
      <DistrictPpDashboard searchParams={props.searchParams} fixedView="ppfs" />
    </CenterPageShell>
  );
}
