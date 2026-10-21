// Fill the ranked scramble pool from the command line (dev / first deploy).
//   pnpm scrambles:refill          → top up to 500 unused
//   pnpm scrambles:refill 1000     → top up to 1000 unused
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (node --env-file=.env.local).
import { createClient } from "@supabase/supabase-js";
import { randomScrambleForEvent } from "cubing/scramble";

const target = Number(process.argv[2] ?? 500);
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { count, error } = await admin.from("scrambles").select("id", { count: "exact", head: true }).eq("used", false);
if (error) throw error;
const need = Math.max(0, target - (count ?? 0));
console.log(`unused: ${count}, target: ${target}, generating: ${need}`);

for (let done = 0; done < need; ) {
  const batch = [];
  for (let i = 0; i < Math.min(100, need - done); i++) {
    batch.push({ scramble: (await randomScrambleForEvent("333")).toString() });
  }
  const { error: e } = await admin.from("scrambles").insert(batch);
  if (e) throw e;
  done += batch.length;
  console.log(`inserted ${done}/${need}`);
}
process.exit(0); // cubing.js keeps a worker alive
