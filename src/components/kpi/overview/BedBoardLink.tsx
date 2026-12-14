"use client";

import { BedDouble } from "lucide-react";
import { useWaitHref } from "../wait-links";
import { toolbarButtonClass } from "./table-styles";

/** Toolbar link from the ward card to the live bed board on bkh-wait (:84). */
export function BedBoardLink() {
  const href = useWaitHref("beds");
  if (!href) return null;
  return (
    <a href={href} className={toolbarButtonClass} title="สถานะเตียงรายแผนกและหอผู้ป่วย (เรียลไทม์)">
      <BedDouble aria-hidden="true" className="h-4 w-4" />
      เตียงผู้ป่วย
    </a>
  );
}
