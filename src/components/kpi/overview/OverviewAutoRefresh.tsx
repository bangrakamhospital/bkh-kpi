"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toolbarButtonClass } from "./table-styles";

/** Same as LIVE_SLOT_MS in src/lib/kpi/overview.ts (5-minute HOSxP read slots). */
const SLOT_MS = 5 * 60 * 1000;
/** Refresh this long after a slot boundary so the server is surely in the new slot. */
const SLOT_OFFSET_MS = 15_000;
/** Shortest wait between automatic refreshes (clock skew: the refresh still got the old slot). */
const MIN_DELAY_MS = 30_000;

/**
 * Manual "รีเฟรช" button + "รีเฟรชอัตโนมัติทุก 5 นาที" checkbox of the service
 * overview ("/"). Re-renders the server page with router.refresh().
 *
 * Auto refresh runs only when `asOf` is set — the server sets it only for a
 * range that includes today (past ranges never change). It fires just after
 * the next 5-minute slot boundary of `asOf` (server clock), when
 * getServiceOverview reads HOSxP again; a refresh that still gets the same
 * slot (client clock ahead) retries after MIN_DELAY_MS. Paused while the tab
 * is hidden; on return, refreshes at once if the due time has passed.
 */
export function OverviewAutoRefresh({ asOf }: { asOf: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [enabled, setEnabled] = useState(true);
  // Bumped with every refresh so the schedule re-runs even when asOf is unchanged.
  const [round, setRound] = useState(0);
  const dueAt = useRef(0);

  const live = asOf !== null;

  function refresh() {
    startTransition(() => {
      router.refresh();
      setRound((r) => r + 1);
    });
  }

  useEffect(() => {
    if (!live || !enabled) return;
    const read = Date.parse(asOf);
    const nextSlot = Math.floor(read / SLOT_MS) * SLOT_MS + SLOT_MS + SLOT_OFFSET_MS;
    dueAt.current = Math.max(nextSlot, Date.now() + MIN_DELAY_MS);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const doRefresh = () =>
      startTransition(() => {
        router.refresh();
        setRound((r) => r + 1);
      });
    const schedule = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      const wait = dueAt.current - Date.now();
      if (wait <= 0) doRefresh();
      else timer = setTimeout(doRefresh, wait);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") clearTimeout(timer);
      else schedule();
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [asOf, live, enabled, round, router]);

  return (
    <div className="flex flex-wrap items-center gap-3 text-xs sm:ml-auto">
      <label
        className={`inline-flex items-center gap-1.5 ${live ? "" : "text-zinc-500 dark:text-zinc-500"}`}
        title={live ? undefined : "รีเฟรชอัตโนมัติเฉพาะช่วงเวลาที่รวมวันนี้"}
      >
        <input
          type="checkbox"
          checked={live && enabled}
          disabled={!live}
          onChange={(e) => setEnabled(e.target.checked)}
          className="h-3.5 w-3.5 accent-brand-700"
        />
        รีเฟรชอัตโนมัติทุก 5 นาที
      </label>
      <button
        type="button"
        onClick={refresh}
        disabled={pending}
        className={toolbarButtonClass}
      >
        <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
        รีเฟรช
      </button>
    </div>
  );
}
