import { redirect } from "next/navigation";

/** Merged into /district/pp (Basic tab); kept so old links keep working. */
export default async function CenterPpWorkloadRedirect(
  props: PageProps<"/district/center/pp-workload">,
) {
  const { fy } = await props.searchParams;
  const q = new URLSearchParams({ view: "basic" });
  if (typeof fy === "string" && /^\d{4}$/.test(fy)) q.set("fy", fy);
  redirect(`/district/pp?${q.toString()}`);
}
