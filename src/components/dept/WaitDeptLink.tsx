"use client";

import type { ReactNode } from "react";
import { useWaitHref, type WaitPage } from "@/components/kpi/wait-links";

/**
 * Card link of a department whose dashboard runs on bkh-wait (port 84). The
 * address depends on the host name the user opened this app with, so it is
 * known only in the browser; before that the card renders without a link.
 */
export function WaitDeptLink({
  page,
  className,
  children,
}: {
  page: WaitPage;
  className: string;
  children: ReactNode;
}) {
  const href = useWaitHref(page);
  if (!href) return <div className={className}>{children}</div>;
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
