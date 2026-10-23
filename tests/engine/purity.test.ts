// CLAUDE.md hard rule: src/engine has zero dependencies and no DOM access,
// so the same code runs in the browser and in server verification.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(__dirname, "../../src/engine");
// Every .ts file under src/engine, including subfolders (cases/).
const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(".ts"));

describe("src/engine purity", () => {
  it.each(files)("%s imports only from src/engine", (file) => {
    const src = readFileSync(path.join(dir, file), "utf8");
    const specifiers = [...src.matchAll(/\bfrom\s+["']([^"']+)["']/g)].map((m) => m[1]);
    for (const s of specifiers) {
      // relative, and resolving inside src/engine
      expect(s, `${file} imports ${s}`).toMatch(/^\.\.?\//);
      const target = path.resolve(path.dirname(path.join(dir, file)), s);
      expect(target.startsWith(dir + path.sep), `${file} imports ${s} (outside src/engine)`).toBe(true);
    }
  });

  it.each(files)("%s does not touch the DOM or browser globals", (file) => {
    const code = readFileSync(path.join(dir, file), "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
    expect(code).not.toMatch(/\b(window|document|navigator|localStorage|requestAnimationFrame|HTMLElement|KeyboardEvent)\b/);
  });
});
