// Link-preview image for a shared match result (Discord, iMessage, X...).
import { ImageResponse } from "next/og";
import { formatTime } from "@/lib/format";
import { headline, loadSharedResult } from "@/lib/share";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Match result on VirtualCubeLeague";

const STICKERS = ["#ffffff", "#1fa64a", "#e8221f", "#ffd400", "#1d5bd8", "#ff8a00", "#1fa64a", "#ffffff", "#e8221f"];

export default async function Image({ params }: { params: Promise<{ match: string; username: string }> }) {
  const { match, username } = await params;
  const r = await loadSharedResult(match, username);
  const delta = r ? Math.round(r.ratingAfter) - Math.round(r.ratingBefore) : 0;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#1f2228", color: "#e6e7ea", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 30, color: "#9a9ca3" }}>VirtualCubeLeague · ranked</div>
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
          <div style={{ fontSize: 28, color: "#9a9ca3" }}>
            {r ? `vs a ${Math.round(r.opponentRating)}-rated opponent · virtualcubeleague.com` : "virtualcubeleague.com"}
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", width: 330, height: 330, gap: 10, alignSelf: "center" }}>
          {STICKERS.map((c, i) => (
            <div key={i} style={{ width: 100, height: 100, background: c, borderRadius: 10, border: "3px solid #111" }} />
          ))}
        </div>
      </div>
    ),
    size,
  );
}
