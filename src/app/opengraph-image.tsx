// Default link-preview image for the site.
import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "VirtualCubeLeague: head-to-head speedcubing on your keyboard";

const STICKERS = ["#ffffff", "#ffffff", "#1d5bd8", "#1fa64a", "#e8221f", "#ffffff", "#ffd400", "#1fa64a", "#1fa64a"];

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, background: "#1f2228", color: "#e6e7ea", padding: 80, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexWrap: "wrap", width: 330, height: 330, gap: 10 }}>
          {STICKERS.map((c, i) => (
            <div key={i} style={{ width: 100, height: 100, background: c, borderRadius: 10, border: "3px solid #111" }} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20, flex: 1 }}>
          <div style={{ fontSize: 68, fontWeight: 700 }}>VirtualCubeLeague</div>
          <div style={{ fontSize: 36, color: "#b6b8bd" }}>Head-to-head speedcubing on your keyboard. Ranked matches, live rooms, leaderboards.</div>
        </div>
      </div>
    ),
    size,
  );
}
