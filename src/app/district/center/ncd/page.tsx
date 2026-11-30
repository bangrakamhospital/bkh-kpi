import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { NcdScreeningDashboard } from "@/components/kpi/district-center/NcdScreeningDashboard";

export const metadata = {
  title: "คัดกรองโรคเรื้อรังระดับอำเภอ | โรงพยาบาลบางระกำ KPI",
};

export default function CenterNcdPage(props: PageProps<"/district/center/ncd">) {
  return (
    <CenterPageShell href="/district/center/ncd" searchParams={props.searchParams}>
      <NcdScreeningDashboard searchParams={props.searchParams} />
    </CenterPageShell>
  );
}
