import type { Metadata } from "next";
import { SoloClient } from "./SoloClient";

export const metadata: Metadata = { title: "Solo · VirtualCubeLeague" };

export default function SoloPage() {
  return <SoloClient />;
}
