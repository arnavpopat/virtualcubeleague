"use client";

import { useEffect, useState } from "react";

/** false during SSR and the first client render; true once event handlers are attached. */
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return hydrated;
}
