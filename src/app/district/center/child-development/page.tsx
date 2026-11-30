import { CenterPageShell } from "@/components/kpi/district-center/CenterPageShell";
import { ChildDevelopmentDashboard } from "@/components/kpi/district-center/ChildDevelopmentDashboard";

export const metadata = {
  title: "คัดกรองพัฒนาการเด็กระดับอำเภอ | โรงพยาบาลบางระกำ KPI",
};

export default function CenterChildDevelopmentPage(
  props: PageProps<"/district/center/child-development">,
) {
  return (
    <CenterPageShell
      href="/district/center/child-development"
      searchParams={props.searchParams}
    >
      <ChildDevelopmentDashboard searchParams={props.searchParams} />
    </CenterPageShell>
  );
}
