// Link-preview image for a shared match result (Discord, iMessage, X...).
import { ImageResponse } from "next/og";
import { formatTime } from "@/lib/format";
import { ogLogo } from "@/lib/ogLogo";
import { headline, loadSharedResult } from "@/lib/share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Match result on VirtualCubeLeague";

export default async function Image({ params }: { params: Promise<{ match: string; username: string }> }) {
  const { match, username } = await params;
  const [r, logo] = await Promise.all([loadSharedResult(match, username), ogLogo()]);
  const delta = r ? Math.round(r.ratingAfter) - Math.round(r.ratingBefore) : 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#262624", color: "#f1efe7", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 30, color: "#a7a399" }}>VirtualCubeLeague · ranked</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ fontSize: 54, fontWeight: 700 }}>{r ? headline(r) : "Head-to-head speedcubing"}</div>
            {r && <div style={{ fontSize: 120, fontWeight: 700, letterSpacing: -2 }}>{r.timeMs != null ? formatTime(r.timeMs) : "DNF"}</div>}
            {r && (
              <div style={{ display: "flex", gap: 24, fontSize: 36 }}>
                <span>{Math.round(r.ratingBefore)} → {Math.round(r.ratingAfter)}</span>
                <span style={{ color: delta >= 0 ? "#22c55e" : "#ef4444" }}>{delta >= 0 ? `+${delta}` : `−${-delta}`}</span>
              </div>
            )}
          </div>
          <div style={{ fontSize: 28, color: "#a7a399" }}>
            {r ? `vs a ${Math.round(r.opponentRating)}-rated ${r.vsGhost ? "ghost" : "opponent"} · virtualcubeleague.com` : "virtualcubeleague.com"}
          </div>
        </div>
        <img src={logo} width={300} height={300} alt="" style={{ alignSelf: "center" }} />
      </div>
    ),
    size,
  );
}
