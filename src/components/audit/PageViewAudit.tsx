import { connection } from "next/server";
import { Suspense } from "react";

import { recordPageView } from "@/lib/audit/page-view";

type SearchParams = Record<string, string | string[] | undefined>;

async function Recorder({
  path,
  searchParams,
  dedupeMs,
}: {
  path: string;
  searchParams?: Promise<SearchParams>;
  dedupeMs?: number;
}) {
  // Request time only: auth() / crypto must not run during prerender.
  await connection();
  await recordPageView(
    path,
    searchParams ? await searchParams : undefined,
    dedupeMs,
  );
  return null;
}

/**
 * Server-only page-view audit (renders nothing). A request-time hole in
 * its own <Suspense>: the static shell stays prerendered and prefetches
 * never run it. `dedupeMs`: longer repeat window for a page that
 * auto-refreshes (see LIVE_PAGE_DEDUPE_MS). See src/lib/audit/page-view.ts.
 */
export function PageViewAudit(props: {
  path: string;
  searchParams?: Promise<SearchParams>;
  dedupeMs?: number;
}) {
  return (
    <Suspense fallback={null}>
      <Recorder {...props} />
    </Suspense>
  );
}
