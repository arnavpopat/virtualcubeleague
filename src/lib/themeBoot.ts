// Theme constants shared by the server (layout's boot script) and the client store.
// No "use client": the root layout imports THEME_BOOT as a plain string.
export type ThemePref = "dark" | "light" | "system";
export const THEMES: ThemePref[] = ["dark", "light", "system"];
export const DEFAULT_THEME: ThemePref = "dark";
export const THEME_KEY = "vcl.theme";
export const THEME_EVENT = "vcl:theme";

export const isThemePref = (v: unknown): v is ThemePref => v === "dark" || v === "light" || v === "system";

/** Inline <head> script: apply the saved theme before the page paints. */
export const THEME_BOOT = `(function(){try{var p=localStorage.getItem("${THEME_KEY}");if(p!=="light"&&p!=="system"&&p!=="dark")p="${DEFAULT_THEME}";var m=window.matchMedia("(prefers-color-scheme: dark)");var a=function(){var d=document.documentElement;var t=p==="system"?(m.matches?"dark":"light"):p;d.dataset.themePref=p;d.dataset.theme=t;d.style.colorScheme=t;};a();m.addEventListener("change",function(){if(p==="system")a();});window.addEventListener("${THEME_EVENT}",function(e){p=e.detail;a();});}catch(e){}})();`;
