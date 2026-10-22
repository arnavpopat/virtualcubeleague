// Default link-preview image for the site.
import { ImageResponse } from "next/og";
import { ogLogo } from "@/lib/ogLogo";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "VirtualCubeLeague: head-to-head speedcubing on your keyboard";

export default async function Image() {
  const logo = await ogLogo();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, background: "#262624", color: "#f1efe7", padding: 80, fontFamily: "sans-serif" }}>
        <img src={logo} width={330} height={330} alt="" />
        <div style={{ display: "flex", flexDirection: "column", gap: 20, flex: 1 }}>
          <div style={{ fontSize: 68, fontWeight: 700 }}>VirtualCubeLeague</div>
          <div style={{ fontSize: 36, color: "#a7a399" }}>Head-to-head speedcubing on your keyboard. Ranked matches, live rooms, leaderboards.</div>
        </div>
      </div>
    ),
    size,
  );
}
