"use client";

// The part of a solve page that must fit the window without scrolling: whatever sits around
// the cube (scramble, Start button, hints) plus the SolveSurface, which takes the height that's
// left. Its height runs from where it starts on the page to the bottom of the window; anything
// after it (session stats, results) is below the fold.
import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Below this the cube gets too small to use; the page scrolls instead. */
const MIN_HEIGHT = 360;
const BOTTOM_GAP = 16;

export function CubeStage({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `${Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM_GAP))}px`;
    };
    fit();
    // Content above the stage can change height (header wrapping, a row of attempts appearing).
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <div ref={ref} data-cube-stage className={`flex h-[calc(100dvh-6rem)] w-full flex-col items-center gap-3 ${className}`}>
      {children}
    </div>
  );
}
