"use client";

// "Your ranked match resolved" toasts anywhere on the site (docs/SPEC.md § 2.2).
// Polls the user's own rating_history every 15s while the tab is visible; the
// first poll only sets a baseline so old results never toast.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RatingDelta } from "@/components/RatingDelta";
import { createClient } from "@/lib/supabase/client";
import { useUser } from "@/lib/useUser";

interface Toast {
  id: number;
  match_id: string | null;
  outcome: string | null;
  before: number;
  after: number;
}

export function ResultToasts() {
  const user = useUser();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const baseline = useRef<string | null>(null);

  useEffect(() => {
    if (!user || user.is_anonymous) return;
    const supabase = createClient();
    let alive = true;
    baseline.current = null;

    const poll = async () => {
      if (document.hidden) return;
      let q = supabase
        .from("rating_history")
        .select("id, match_id, outcome, rating_before, rating_after, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (baseline.current) q = q.gt("created_at", baseline.current);
      const { data } = await q;
      if (!alive || !data) return;
      if (baseline.current === null) {
        baseline.current = data[0]?.created_at ?? new Date(0).toISOString();
        return;
      }
      if (data.length === 0) return;
      baseline.current = data[0].created_at;
      const fresh = data.map((r) => ({ id: r.id, match_id: r.match_id, outcome: r.outcome, before: r.rating_before, after: r.rating_after }));
      setToasts((t) => [...t, ...fresh]);
      for (const f of fresh) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== f.id)), 8000);
    };

    void poll();
    const id = setInterval(poll, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [user]);

  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2" data-testid="toasts">
      {toasts.map((t) => (
        <Link
          key={t.id}
          href={t.match_id ? `/ranked/m/${t.match_id}` : "/ranked"}
          className="rounded-xl border border-line bg-surface px-4 py-3 text-sm shadow-lg transition-transform hover:-translate-y-0.5 active:translate-y-0"
        >
          Ranked match resolved: <strong>{t.outcome ?? "result"}</strong> <RatingDelta before={t.before} after={t.after} />
        </Link>
      ))}
    </div>
  );
}
