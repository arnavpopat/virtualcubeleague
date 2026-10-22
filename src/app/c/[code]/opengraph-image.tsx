// Link-preview image for a challenge link: names only the creator, who chose to share it.
import { ImageResponse } from "next/og";
import { formatTime } from "@/lib/format";
import { ogLogo } from "@/lib/ogLogo";
import { createAdminClient } from "@/lib/supabase/admin";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A challenge on VirtualCubeLeague";

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [{ data }, logo] = await Promise.all([
    /^[A-Za-z0-9]{8}$/.test(code) ? createAdminClient().rpc("challenge_info", { p_code: code }) : Promise.resolve({ data: null }),
    ogLogo(),
  ]);
  const c = Array.isArray(data) ? data[0] : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#262624", color: "#f1efe7", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 30, color: "#a7a399" }}>VirtualCubeLeague · challenge</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ fontSize: 54, fontWeight: 700 }}>{c ? `${c.creator_username ?? "A player"} challenges you` : "A cube challenge"}</div>
            {c && <div style={{ fontSize: 120, fontWeight: 700, letterSpacing: -2 }}>{`Beat ${formatTime(c.creator_time_ms)}`}</div>}
          </div>
          <div style={{ fontSize: 28, color: "#a7a399" }}>
            {c ? `Same scramble, one attempt · ${c.attempts} tried so far` : "virtualcubeleague.com"}
          </div>
        </div>
        <img src={logo} width={260} height={260} alt="" style={{ alignSelf: "center" }} />
      </div>
    ),
    size,
  );
}
