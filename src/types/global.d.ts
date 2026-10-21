import type { SolveSession } from "@/lib/solve/session";

declare global {
  interface Window {
    /** Dev/test hook: the mounted solve session (never set in production builds). */
    __vcl?: SolveSession;
  }
}

export {};
