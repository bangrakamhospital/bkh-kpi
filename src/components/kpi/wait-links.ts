"use client";

import { useSyncExternalStore } from "react";

/** bkh-wait (waiting time, bed board, lab dashboard) runs on the same host as this app, port 84. */
const WAIT_PORT = 84;

/** Pages on bkh-wait that this app links to. */
export const WAIT_PATHS = {
  opd: "/opd",
  beds: "/beds",
  lab: "/lab",
} as const;

export type WaitPage = keyof typeof WAIT_PATHS;

const noSubscribe = () => () => {};

/**
 * Link to a bkh-wait page on the host name the user opened this app with (IP
 * or name), so it works on every address. Browser only: null on the server.
 */
export function useWaitHref(page: WaitPage): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => `https://${window.location.hostname}:${WAIT_PORT}${WAIT_PATHS[page]}`,
    () => null,
  );
}
