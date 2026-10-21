import { DEFAULT_KEYMAP, invertMove, parseAlg } from "../../src/engine";

/** First default key (KeyboardEvent.code) for each move. */
export const KEY_FOR: Record<string, string> = {};
for (const [code, move] of Object.entries(DEFAULT_KEYMAP)) KEY_FOR[move] ??= code;

/** Key presses that perform `moves` (double turns = the quarter key twice). */
export function keysFor(moves: string[]): string[] {
  return moves.flatMap((m) => (m.endsWith("2") ? [KEY_FOR[m[0]], KEY_FOR[m[0]]] : [KEY_FOR[m]]));
}

export function inverseOf(scramble: string): string[] {
  return parseAlg(scramble).reverse().map(invertMove);
}
