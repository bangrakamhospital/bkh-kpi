import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { VulnerableMapDashboard } from "@/components/kpi/district-center/map/VulnerableMapDashboard";

export const metadata = {
  title: "แผนที่กลุ่มเปราะบางในพื้นที่ | โรงพยาบาลบางระกำ KPI",
};

export default function VulnerableMapPage(props: PageProps<"/district/center/map">) {
  return (
    <CenterPageShell href="/district/center/map" searchParams={props.searchParams}>
      <VulnerableMapDashboard searchParams={props.searchParams} />
    </CenterPageShell>
  );
}
