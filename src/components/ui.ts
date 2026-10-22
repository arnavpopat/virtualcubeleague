// Shared class builders: one look for buttons, inputs, cards and notices everywhere.
// Plain strings, so server components and links can use them too.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "ranked" | "accent" | "friend" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "xl";

const BASE =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-medium " +
  "transition-[background-color,border-color,color,box-shadow,transform] duration-150 ease-out " +
  // pressed: dips and shrinks a touch; disabled: faded and inert
  "active:translate-y-px active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-fg text-bg shadow-sm hover:bg-fg/85 active:bg-fg/75",
  accent: "bg-accent text-accent-fg shadow-sm hover:bg-accent-hover active:brightness-95",
  friend: "bg-friend text-friend-fg shadow-sm hover:bg-friend-hover active:brightness-95",
  secondary: "border border-line-strong bg-surface text-fg shadow-sm hover:bg-surface-2 hover:border-muted/60 active:bg-line",
  ghost: "text-muted hover:bg-surface-2 hover:text-fg active:bg-line",
  ranked:
    "border-2 border-accent bg-accent/5 text-accent shadow-sm hover:bg-accent/12 hover:shadow-md active:bg-accent/20 " +
    "font-semibold",
  danger: "bg-danger text-white shadow-sm hover:bg-danger/90 active:bg-danger/80",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
  xl: "h-14 px-9 text-lg",
};

export function btn(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra = ""): string {
  return `${BASE} ${VARIANT[variant]} ${SIZE[size]} ${extra}`.trim();
}

/** Segmented / pill toggles (tabs, speed, theme). */
export function pill(active: boolean, extra = ""): string {
  return (
    "inline-flex select-none items-center rounded-full px-4 py-1.5 text-sm transition-[background-color,color,transform] duration-150 active:scale-[0.96] " +
    (active ? "bg-fg text-bg" : "border border-line text-muted hover:bg-surface-2 hover:text-fg") +
    ` ${extra}`
  ).trim();
}

export const input =
  "h-10 rounded-xl border border-line-strong bg-surface px-3 text-fg placeholder:text-muted/70 shadow-sm " +
  "transition-[border-color,box-shadow] duration-150 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

export const select = `${input} pr-8`;

export const card = "rounded-2xl border border-line bg-surface shadow-sm";

export function notice(kind: "info" | "success" | "error" = "info"): string {
  const tone = kind === "error" ? "border-danger/40 text-danger" : kind === "success" ? "border-success/40" : "border-line";
  return `rounded-xl border bg-surface px-4 py-3 text-sm ${tone}`;
}

export const kbd = "rounded-md border border-line-strong bg-surface px-1.5 py-0.5 font-mono text-xs shadow-[0_1px_0_var(--line-strong)]";
