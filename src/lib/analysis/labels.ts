// Names for what the analysis finds: cube colors, stages, cases, and where to drill a case.
import type { Stage } from "@/engine/analysis";
import { OLL_CASES } from "@/engine/cases/oll";
import { PLL_CASES } from "@/engine/cases/pll";

/** By color id (the solved cube's face order, URFDLB), in the default color scheme. */
export const COLOR_NAMES = ["white", "red", "green", "yellow", "orange", "blue"];

export const STAGE_LABEL: Record<Stage, string> = {
  cross: "Cross", f2l1: "Pair 1", f2l2: "Pair 2", f2l3: "Pair 3", f2l4: "Pair 4", oll: "OLL", pll: "PLL",
};

const CASE_NAME = new Map([...OLL_CASES, ...PLL_CASES].map((c) => [c.id, c.name]));

/** `OLL-27` → "OLL 27", `PLL-T` → "T perm", `skip` → "skip", null → "–". */
export function caseLabel(id: string | null): string {
  if (id === null) return "–";
  if (id === "skip") return "skip";
  return CASE_NAME.get(id) ?? id;
}

/** The trainer drill for one case, or null for a skip or an unknown id. */
export function drillHref(id: string | null): string | null {
  if (!id || !CASE_NAME.has(id)) return null;
  return `/trainer/${id.startsWith("OLL-") ? "oll" : "pll"}/drill?cases=${encodeURIComponent(id)}`;
}
