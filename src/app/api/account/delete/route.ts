// POST /api/account/delete { confirm }: self-serve account deletion. `confirm` must be
// the account's username (or email, if it has none). delete_account() does it all in
// one transaction: finished ranked matches stay for opponents, credited to the "deleted
// player" placeholder; everything else, including the login, is deleted.
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const Body = z.object({ confirm: z.string().min(1).max(320) });

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  const { data: profile } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
  const expected = (profile?.username ?? user.email ?? "").toLowerCase();
  if (!expected || parsed.data.confirm.trim().toLowerCase() !== expected) {
    return NextResponse.json({ error: "confirmation doesn't match" }, { status: 400 });
  }

  const { error } = await createAdminClient().rpc("delete_account", { p_user: user.id });
  if (error) {
    console.error("delete_account failed", { user: user.id, error: error.message });
    return NextResponse.json({ error: "could not delete" }, { status: 500 });
  }
  console.info("account deleted", { user: user.id });
  await supabase.auth.signOut().catch(() => undefined); // clear this browser's session cookies
  return NextResponse.json({ ok: true });
}
