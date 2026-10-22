// The logo mark (white lines, transparent) as a data URL for next/og link-preview images.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function ogLogo(): Promise<string> {
  const png = await readFile(join(process.cwd(), "public/logo-mark.png"));
  return `data:image/png;base64,${png.toString("base64")}`;
}
