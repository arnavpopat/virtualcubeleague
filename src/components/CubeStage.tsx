"use client";

// The solve screen, the same in every mode (Solo, Ranked, Daily, challenge links, live rooms,
// trainer): one line of context, the scramble, the cube with the timer under it, then the
// actions. Each slot has a fixed minimum height, so the cube is the same size everywhere. The
// stage runs from where it starts on the page to the bottom of the window; SolveSurface takes the
// height that's left. Anything after the stage (stats, results, leaderboards) is below the fold.
import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Below this the cube gets too small to use; the page scrolls instead. */
const MIN_HEIGHT = 360;
const BOTTOM_GAP = 16;

interface Props {
  /** One line: mode, opponent, attempt number, toggles. */
  top?: ReactNode;
  /** The scramble (in the trainer, the algorithm). */
  scramble?: ReactNode;
  /** The SolveSurface (timer below). */
  children: ReactNode;
  /** Start / Ready / Next, the phase line, hints. */
  below?: ReactNode;
}

/**
 * The element's top in the page, from layout alone. getBoundingClientRect() would include
 * transforms, such as the route's fade-up (.page-enter starts 6px low): a fit during it would size
 * the stage short, and nothing resizes when the animation ends to fit it again.
 */
function layoutTop(el: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
    y += n.offsetTop + (n.offsetParent?.clientTop ?? 0);
  }
  return y;
}

export function CubeStage({ top, scramble, children, below }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      const y = layoutTop(el);
      el.style.height = `${Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - y - BOTTOM_GAP))}px`;
    };
    fit();
    // Content above the stage can change height (the site header wrapping).
    const ro = new ResizeObserver(fit);
    ro.observe(document.body);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <div ref={ref} data-cube-stage className="flex h-[calc(100dvh-6rem)] w-full flex-col items-center gap-3">
      <div className="flex min-h-8 w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-sm text-muted">{top}</div>
      <div className="flex min-h-6 w-full justify-center">{scramble}</div>
      {children}
      <div className="flex min-h-28 w-full flex-col items-center gap-2 text-center">{below}</div>
    </div>
  );
}
