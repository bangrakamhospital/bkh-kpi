import { redirect } from "next/navigation";

/** Merged into /district/pp (PPFS tab); kept so old links keep working. */
export default async function CenterPpfsRedirect(
  props: PageProps<"/district/center/ppfs">,
) {
  const { fy } = await props.searchParams;
  const q = new URLSearchParams({ view: "ppfs" });
  if (typeof fy === "string" && /^\d{4}$/.test(fy)) q.set("fy", fy);
  redirect(`/district/pp?${q.toString()}`);
}
