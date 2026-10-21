// GET /api/solo/scramble → { scramble, token } for a signed-in solo solve.
import { NextResponse } from "next/server";
import { randomStateScramble } from "@/lib/scramble/generate";
import { signScramble } from "@/lib/solo/token";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const scramble = await randomStateScramble();
  const token = signScramble(process.env.SUPABASE_SERVICE_ROLE_KEY!, user.id, scramble);
  return NextResponse.json({ scramble, token }, { headers: { "Cache-Control": "no-store" } });
}
