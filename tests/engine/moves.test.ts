import { describe, expect, it } from "vitest";
import {
  ALL_MOVES, STICKER_NORMALS, STICKER_POSITIONS, apply, applyAll, applyInPlace, fromFacelets, htm,
  invertMove, isMove, isRotation, isSolved, moveGeometry, normalizeMove, parseAlg, permOf, qtm, solved, toFacelets,
} from "@/engine";

const state = (alg: string) => applyAll(solved(), parseAlg(alg));
const same = (a: string, b: string) => expect(toFacelets(state(a))).toBe(toFacelets(state(b)));
const repeat = (alg: string, n: number) => Array(n).fill(alg).join(" ");

describe("notation", () => {
  it("parses algs into canonical tokens", () => {
    expect(parseAlg("  R U R' U'  ")).toEqual(["R", "U", "R'", "U'"]);
    expect(parseAlg("Rw Uw' Fw2 R2' x2'")).toEqual(["r", "u'", "f2", "R2", "x2"]);
    expect(parseAlg("")).toEqual([]);
    expect(parseAlg("   ")).toEqual([]);
  });

  it("rejects invalid tokens", () => {
    for (const bad of ["Q", "R3", "rw", "Mw", "xw", "R''", "(R", "r'2", "RU"]) {
      expect(() => normalizeMove(bad)).toThrow(/invalid move/);
    }
    expect(() => parseAlg("R U Q")).toThrow();
  });

  it("knows every canonical move", () => {
    expect(ALL_MOVES).toHaveLength(18 * 3);
    for (const m of ALL_MOVES) expect(isMove(m)).toBe(true);
    expect(isMove("Rw")).toBe(false);
  });

  it("recognizes whole-cube rotations", () => {
    for (const m of ["x", "y'", "z2"]) expect(isRotation(m)).toBe(true);
    for (const m of ["R", "r", "M", "Uw'"]) expect(isRotation(m)).toBe(false);
  });

  it("inverts moves", () => {
    expect(invertMove("R")).toBe("R'");
    expect(invertMove("Rw'")).toBe("r");
    expect(invertMove("U2'")).toBe("U2");
  });

  it("accepts non-canonical tokens in lookups", () => {
    expect(permOf("Rw")).toBe(permOf("r"));
    expect(qtm("Rw'")).toBe(1);
    expect(htm("Mw".replace("w", ""))).toBe(2);
    expect(htm("Uw2")).toBe(1);
  });
});

describe("metrics (docs/CUBE_ENGINE.md § 2)", () => {
  it.each([
    ["x", 0, 0], ["y'", 0, 0], ["z2", 0, 0],
    ["R", 1, 1], ["U'", 1, 1], ["F2", 2, 1],
    ["r", 1, 1], ["d2", 2, 1],
    ["M", 2, 2], ["E'", 2, 2], ["S2", 4, 2],
  ])("%s → qtm %i, htm %i", (m, q, h) => {
    expect(qtm(m)).toBe(q);
    expect(htm(m)).toBe(h);
  });
});

describe("identities", () => {
  it("every quarter move has order 4, every double order 2, every move undoes with its inverse", () => {
    for (const m of ALL_MOVES) {
      const order = m.endsWith("2") ? 2 : 4;
      expect(isSolved(state(repeat(m, order))), m).toBe(true);
      expect(toFacelets(state(`${m} ${invertMove(m)}`)), m).toBe(toFacelets(solved()));
    }
  });

  it("non-rotation moves change the cube", () => {
    for (const m of ALL_MOVES) {
      if (/^[xyz]/.test(m)) continue;
      expect(isSolved(state(m)), m).toBe(false);
    }
  });

  it("rotations keep a solved cube solved but move the faces", () => {
    for (const m of ["x", "y", "z", "x'", "y2", "z'"]) {
      expect(isSolved(state(m))).toBe(true);
      expect(toFacelets(state(m))).not.toBe(toFacelets(solved()));
    }
  });

  it("classic sequences return to solved", () => {
    expect(isSolved(state("R R R R"))).toBe(true);
    expect(isSolved(state(repeat("R U R' U'", 6)))).toBe(true);
    expect(isSolved(state(repeat("M2 E2 S2", 2)))).toBe(true);
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    expect(isSolved(state(tPerm))).toBe(false);
    expect(isSolved(state(repeat(tPerm, 2)))).toBe(true);
  });

  it("wide turns and rotations are compositions of face and slice turns", () => {
    same("r", "R M'");
    same("l", "L M");
    same("u", "U E'");
    same("d", "D E");
    same("f", "F S");
    same("b", "B S'");
    same("x", "R M' L'");
    same("y", "U E' D'");
    same("z", "F S B'");
  });
});

describe("move geometry (for renderers)", () => {
  it.each([
    ["R", { axis: 0, sign: 1, depths: [1], turns: 1 }],
    ["L'", { axis: 0, sign: -1, depths: [1], turns: -1 }],
    ["r2", { axis: 0, sign: 1, depths: [0, 1], turns: 2 }],
    ["M", { axis: 0, sign: -1, depths: [0], turns: 1 }],
    ["Uw'", { axis: 1, sign: 1, depths: [0, 1], turns: -1 }],
    ["z", { axis: 2, sign: 1, depths: [-1, 0, 1], turns: 1 }],
  ])("%s", (m, g) => {
    expect(moveGeometry(m)).toEqual(g);
  });

  it("matches each move's permutation: exactly the stickers in its layers move", () => {
    for (const m of ALL_MOVES) {
      const g = moveGeometry(m);
      const perm = permOf(m);
      for (let i = 0; i < 54; i++) {
        const inLayers = g.depths.includes(g.sign * STICKER_POSITIONS[i][g.axis]);
        const centerOfTurningFace = STICKER_POSITIONS[i].filter((c) => c === 0).length === 2 && STICKER_NORMALS[i][g.axis] !== 0;
        if (!inLayers) expect(perm[i], `${m} moved sticker ${i}`).toBe(i);
        else if (!centerOfTurningFace) expect(perm[i], `${m} left sticker ${i}`).not.toBe(i);
      }
    }
  });
});

describe("state helpers", () => {
  it("applyInPlace matches apply without allocating a new state", () => {
    const s = state("R U F' D2 l M");
    const scratch = new Uint8Array(54);
    const inPlace = s.slice();
    for (const m of parseAlg("x r' E S2 B")) applyInPlace(inPlace, m, scratch);
    expect(toFacelets(inPlace)).toBe(toFacelets(applyAll(s, parseAlg("x r' E S2 B"))));
    expect(toFacelets(apply(s, "R"))).toBe(toFacelets(applyAll(s, ["R"])));
  });

  it("applyAll with no moves returns an equal copy", () => {
    const s = state("R");
    const out = applyAll(s, []);
    expect(out).not.toBe(s);
    expect(toFacelets(out)).toBe(toFacelets(s));
  });

  it("round-trips facelet strings and rejects bad ones", () => {
    const f = toFacelets(state("R U2 F'"));
    expect(toFacelets(fromFacelets(f))).toBe(f);
    expect(() => fromFacelets("UUU")).toThrow();
    expect(() => fromFacelets("X".repeat(54))).toThrow();
  });

  it("solved has each face filled with its own id", () => {
    expect(toFacelets(solved())).toBe("U".repeat(9) + "R".repeat(9) + "F".repeat(9) + "D".repeat(9) + "L".repeat(9) + "B".repeat(9));
  });
});
