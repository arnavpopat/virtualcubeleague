// Link-preview image for a shared Daily result: only the sharer is named.
import { ImageResponse } from "next/og";
import { DAILY_TITLE } from "@/lib/daily/data";
import { ordinal, showAttempt, topPercent, wcaList } from "@/lib/daily/results";
import { loadSharedDaily } from "@/lib/daily/share";
import { formatTime } from "@/lib/format";
import { ogLogo } from "@/lib/ogLogo";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Daily result on VirtualCubeLeague";

export default async function Image({ params }: { params: Promise<{ kind: string; number: string; user: string }> }) {
  const { kind, number, user } = await params;
  const [r, logo] = await Promise.all([loadSharedDaily(kind, number, user), ogLogo()]);
  const big = !r ? "" : r.kind === "comp" ? (r.average === "DNF" ? "DNF" : formatTime(r.average as number)) : showAttempt(r.times[0]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#262624", color: "#f1efe7", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ fontSize: 30, color: "#a7a399" }}>{r ? `VirtualCubeLeague · ${DAILY_TITLE[r.kind]} #${r.number}` : "VirtualCubeLeague"}</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ fontSize: 54, fontWeight: 700 }}>{r ? `${r.name} placed ${ordinal(r.rank)} of ${r.total}` : "The daily cube challenge"}</div>
            {r && <div style={{ fontSize: 120, fontWeight: 700, letterSpacing: -2 }}>{r.kind === "comp" ? `Ao5 ${big}` : big}</div>}
            {r && r.kind === "comp" && <div style={{ fontSize: 34, color: "#a7a399" }}>{wcaList(r.times).map((t) => t.text).join("   ")}</div>}
          </div>
          <div style={{ fontSize: 28, color: "#a7a399" }}>{r ? `Top ${topPercent(r.rank, r.total)}% · virtualcubeleague.com/daily` : "virtualcubeleague.com/daily"}</div>
        </div>
        <img src={logo} width={260} height={260} alt="" style={{ alignSelf: "center" }} />
      </div>
    ),
    size,
  );
}
