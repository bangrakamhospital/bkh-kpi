import { redirect } from "next/navigation";

/** The TOR index duplicated the sub-navigation; kept so old links keep working. */
export default async function CenterIndexRedirect(
  props: PageProps<"/district/center">,
) {
  const { fy } = await props.searchParams;
  redirect(
    typeof fy === "string" && /^\d{4}$/.test(fy) ? `/district?fy=${fy}` : "/district",
  );
}
