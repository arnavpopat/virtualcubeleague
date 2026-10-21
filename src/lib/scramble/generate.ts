// Random-state scrambles via cubing.js. Server only: never in the browser bundle.
import "server-only";

export async function randomStateScramble(): Promise<string> {
  const { randomScrambleForEvent } = await import("cubing/scramble");
  return (await randomScrambleForEvent("333")).toString();
}
