import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ROOM_CODE_RE } from "@/lib/live/code";
import { RoomClient } from "./RoomClient";

export const metadata: Metadata = { title: "Live room · VirtualCubeLeague" };

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!ROOM_CODE_RE.test(code)) notFound();
  return <RoomClient code={code} />;
}
