// Shared layout for /privacy and /terms: readable prose without a typography plugin.
export const CONTACT_EMAIL = "support@virtualcubeleague.com";
export const LEGAL_UPDATED = "October 22, 2026";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-12 leading-relaxed [&_a]:link [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1">
      <h1 className="text-3xl">{title}</h1>
      <p className="text-sm text-muted">Last updated {LEGAL_UPDATED}</p>
      {children}
    </article>
  );
}
