// /admin: today's Daily Comp top 20 with their flags, and results removed from it.
// Reads with the service role (flags are hidden from users).
import { dailyDay } from "@/lib/daily/day";
import { FLAG_INFO } from "@/lib/flags";
import { formatTime } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { RemovalButton } from "./RemovalButton";

export async function DailyReview() {
  const admin = createAdminClient();
  const today = dailyDay();
  const { data: e } = await admin.from("daily_events").select("id, number").eq("kind", "comp").eq("day", today).maybeSingle();
  if (!e) return null;
  const [{ data: board }, { data: solves }, { data: removed }] = await Promise.all([
    admin.rpc("daily_leaderboard", { p_kind: "comp", p_limit: 20 }),
    admin.from("solves").select("user_id, flags").eq("daily_event_id", e.id),
    admin.from("daily_removals").select("user_id, reason").eq("event_id", e.id),
  ]);
  const { data: names } = removed?.length
    ? await admin.from("profiles").select("id, username").in("id", removed.map((r) => r.user_id))
    : { data: [] };
  const flagsOf = (uid: string) => [...new Set((solves ?? []).filter((s) => s.user_id === uid).flatMap((s) => s.flags))];
  return (
    <section className="flex flex-col gap-3" data-testid="admin-daily">
      <h2 className="text-xl">Daily Comp #{e.number}: top 20</h2>
      {!board?.length ? (
        <p className="text-sm text-muted">Nobody has played yet.</p>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <tbody>
            {board.map((r) => (
              <tr key={r.user_id} className="border-t border-line" data-user={r.user_id}>
                <td className="py-2 pr-2 text-muted">{r.rank}</td>
                <td className="font-mono">{r.name}</td>
                <td className="text-right font-mono">{r.complete ? (r.ao5_ms === null ? "DNF" : formatTime(r.ao5_ms)) : `${r.attempts}/5`}</td>
                <td className="pl-4">
                  {flagsOf(r.user_id).map((f) => (
                    <span key={f} title={FLAG_INFO[f]?.label ?? f}
                      className={`mr-1 rounded border px-1.5 py-0.5 font-mono text-xs ${FLAG_INFO[f]?.suspicious ? "border-danger/40 text-danger" : "border-line-strong text-muted"}`}>
                      {f}
                    </span>
                  ))}
                </td>
                <td className="text-right"><RemovalButton eventId={e.id} userId={r.user_id} remove /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {removed && removed.length > 0 && (
        <div className="flex flex-col gap-1 text-sm" data-testid="admin-daily-removed">
          <p className="text-muted">Removed today:</p>
          {removed.map((r) => (
            <p key={r.user_id} className="flex items-center gap-3">
              <span className="font-mono">{names?.find((n) => n.id === r.user_id)?.username ?? "guest"}</span>
              {r.reason && <span className="text-muted">{r.reason}</span>}
              <RemovalButton eventId={e.id} userId={r.user_id} remove={false} />
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
