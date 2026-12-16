import type { Metadata } from "next";
import { GoogleLanding } from "./GoogleLanding";

export const metadata: Metadata = { title: "Signing in · VirtualCubeLeague", robots: { index: false } };

/** Google sends the browser back here with an ID token in the URL fragment (see GoogleLanding). */
export default function GoogleReturnPage() {
  return <GoogleLanding />;
}
