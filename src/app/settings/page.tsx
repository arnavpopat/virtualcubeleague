import type { Metadata } from "next";
import { SettingsClient } from "./SettingsClient";

export const metadata: Metadata = { title: "Settings · VirtualCubeLeague" };

export default function SettingsPage() {
  return <SettingsClient />;
}
