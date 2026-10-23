// Demo players for the DEV database, so pages that compare you with other players (Stats
// percentiles) have someone to compare with. Never runs against production.
//   pnpm demo:players            → create 20 demo accounts with solo solves (skips existing)
//   pnpm demo:players --remove   → delete them and their solves
// Accounts are demo-NN@vcl-demo.test, usernames demo_<name>. Solves are inserted directly
// (service role), so they skip verification: dev data only.
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (node --env-file=.env.local).
import { createClient } from "@supabase/supabase-js";

const DEV_REF = "hasubfdvcnxmlkdmstud";
if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(DEV_REF)) {
  console.error(`refusing: NEXT_PUBLIC_SUPABASE_URL is not the dev project (${DEV_REF})`);
  process.exit(1);
}
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const NAMES = [
  "ada", "bjorn", "chen", "dana", "eli", "farah", "gus", "hana", "ivan", "jules",
  "kofi", "lena", "milo", "noor", "oscar", "priya", "quinn", "rosa", "sami", "tomas",
];
const email = (i) => `demo-${String(i + 1).padStart(2, "0")}@vcl-demo.test`;

async function demoUsers() {
  const out = [];
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    out.push(...data.users.filter((u) => u.email?.endsWith("@vcl-demo.test")));
    if (data.users.length < 1000) return out;
  }
}

if (process.argv.includes("--remove")) {
  const users = await demoUsers();
  for (const u of users) {
    const { error } = await admin.from("solves").delete().eq("user_id", u.id);
    if (error) throw error;
    await admin.auth.admin.deleteUser(u.id);
  }
  console.log(`removed ${users.length} demo players`);
  process.exit(0);
}

// Deterministic, so re-running gives the same players.
let seed = 20261022;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());

const existing = new Set((await demoUsers()).map((u) => u.email));
const DAY = 86_400_000;
let created = 0;
for (const [i, name] of NAMES.entries()) {
  // Skill from ~8s to ~60s mean (log-spread), activity from a handful of solves to a few hundred.
  const mean = Math.exp(Math.log(8000) + rnd() * Math.log(60000 / 8000));
  const count = Math.round(5 + rnd() ** 2 * 400);
  if (existing.has(email(i))) continue;
  const { data, error } = await admin.auth.admin.createUser({ email: email(i), email_confirm: true });
  if (error) throw error;
  const id = data.user.id;
  await admin.from("profiles").update({ username: `demo_${name}` }).eq("id", id);
  const start = Date.now() - 60 * DAY;
  const solves = Array.from({ length: count }, (_, k) => {
    const dnf = rnd() < 0.03;
    const t = Math.max(3000, Math.round(mean * (1 + 0.13 * gauss()) * (1 - 0.1 * (k / count))));
    return {
      user_id: id, scramble: "demo", mode: "solo", dnf, time_ms: dnf ? null : t,
      qtm: 50 + Math.round(rnd() * 20), created_at: new Date(start + (k / count) * 59 * DAY).toISOString(),
    };
  });
  for (let k = 0; k < solves.length; k += 500) {
    const { error: e } = await admin.from("solves").insert(solves.slice(k, k + 500));
    if (e) throw e;
  }
  created++;
  console.log(`demo_${name}: ${count} solves, mean ~${(mean / 1000).toFixed(1)}s`);
}
console.log(`created ${created} demo players (${NAMES.length - created} already there)`);
