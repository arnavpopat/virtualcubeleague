// GET /api/time → { now } (server ms). Clients estimate their clock offset from
// the request midpoint to sync the live-room countdown.
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
