// Admin API routes: the service role key as a Bearer token (cron jobs, scripts) or a signed-in
// admin's session. (Admin pages use requireAdmin in ./admin.)
import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export function isServiceBearer(request: Request): boolean {
  const given = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  const expected = Buffer.from(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
  return expected.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
}

/** Null when allowed, else the error response to return. */
export async function requireAdminRoute(request: Request): Promise<NextResponse | null> {
  if (isServiceBearer(request)) return null;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const { data: p } = await createAdminClient().from("profiles").select("is_admin").eq("id", user.id).single();
  return p?.is_admin ? null : NextResponse.json({ error: "admins only" }, { status: 403 });
}
