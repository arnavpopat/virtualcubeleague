"use client";

// three.js loads after the page paints; the placeholder keeps the layout from jumping.
import dynamic from "next/dynamic";

export const DemoCubeLazy = dynamic(() => import("./DemoCube"), {
  ssr: false,
  loading: () => <div className="aspect-square w-full max-w-[520px]" aria-hidden />,
});
