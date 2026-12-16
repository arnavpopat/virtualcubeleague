// Shared class builders: one look for buttons, inputs, cards and notices everywhere.
// Plain strings, so server components and links can use them too.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "ranked" | "accent" | "friend" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

const BASE =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium tracking-[-0.01em] " +
  "transition-[background-color,border-color,color,box-shadow,transform,opacity] duration-200 ease-fluid " +
  // pressed: shrinks a touch; disabled: faded and inert
  "active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-fg text-bg hover:bg-fg/88 active:bg-fg/80",
  accent: "bg-accent text-accent-fg hover:bg-accent-hover",
  friend: "bg-friend text-friend-fg hover:bg-friend-hover",
  secondary: "border border-line-strong bg-surface text-fg shadow-sm hover:border-muted/50 hover:bg-surface-2 active:bg-line",
  ghost: "text-muted hover:bg-surface-2 hover:text-fg active:bg-line",
  // The one call to compete: solid accent with a soft glow that lifts on hover.
  ranked:
    "bg-accent text-accent-fg font-semibold hover:bg-accent-hover " +
    "shadow-[0_0_0_1px_color-mix(in_srgb,var(--accent)_60%,transparent),0_8px_24px_-8px_color-mix(in_srgb,var(--accent)_70%,transparent)] " +
    "hover:shadow-[0_0_0_1px_var(--accent-hover),0_12px_32px_-8px_color-mix(in_srgb,var(--accent)_85%,transparent)]",
  danger: "bg-danger text-white hover:bg-danger/90 active:bg-danger/80",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-4 text-sm",
  lg: "h-11 px-5 text-[15px]",
  xl: "h-13 px-8 text-base",
};

export function btn(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra = ""): string {
  return `${BASE} ${VARIANT[variant]} ${SIZE[size]} ${extra}`.trim();
}

/** Segmented / pill toggles (tabs, speed, theme). */
export function pill(active: boolean, extra = ""): string {
  return (
    "inline-flex h-8 select-none items-center rounded-full px-3.5 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-200 ease-fluid active:scale-[0.96] " +
    (active ? "border border-fg bg-fg text-bg" : "border border-line text-muted hover:border-line-strong hover:text-fg") +
    ` ${extra}`
  ).trim();
}

export const input =
  "h-9 rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-muted/70 shadow-sm " +
  "transition-[border-color,box-shadow] duration-200 ease-fluid hover:border-muted/50 " +
  "focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15";

export const select = `${input} pr-8`;

export const card = "rounded-xl border border-line bg-surface shadow-sm";

export function notice(kind: "info" | "success" | "error" = "info"): string {
  const tone = kind === "error" ? "border-danger/40 text-danger" : kind === "success" ? "border-success/40" : "border-line";
  return `rounded-lg border bg-surface px-4 py-3 text-sm ${tone}`;
}

export const kbd = "rounded-[5px] border border-line-strong bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-fg shadow-[0_1px_0_var(--line-strong)]";
