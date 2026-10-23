// Analyze every finished solve that has no solve_analysis yet, through the app's admin route.
//   pnpm analysis:backfill                                  → the local dev server (port 3100)
//   BASE_URL=https://virtualcubeleague.com node --env-file=.env.prod.local scripts/backfill-analysis.mjs
// Reads SUPABASE_SERVICE_ROLE_KEY for the Bearer token (it must match the target's database).
const base = process.env.BASE_URL ?? "http://localhost:3100";
let total = 0;
for (;;) {
  const res = await fetch(`${base}/api/admin/analysis/backfill`, {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ limit: 500 }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body)}`);
  total += body.analyzed;
  console.log(`analyzed ${body.analyzed} (${body.cfop} CFOP); total ${total}`);
  if (!body.more) break;
}
