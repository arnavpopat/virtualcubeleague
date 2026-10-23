// The 21 PLL cases, standard letter names. Algorithms written from common cubing knowledge.
import type { Case } from "./types";

const PLL: [string, string, string[]][] = [
  ["Aa", "Adjacent corner swap", ["x R' U R' D2 R U' R' D2 R2 x'"]],
  ["Ab", "Adjacent corner swap", ["x R2 D2 R U R' D2 R U' R x'"]],
  ["E", "Diagonal corner swap", ["x' R U' R' D R U R' D' R U R' D R U' R' D' x"]],
  ["F", "Adjacent corner swap", ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"]],
  ["Ga", "G perms", ["R2 U R' U R' U' R U' R2 U' D R' U R D'"]],
  ["Gb", "G perms", ["R' U' R U D' R2 U R' U R U' R U' R2 D"]],
  ["Gc", "G perms", ["R2 U' R U' R U R' U R2 U D' R U' R' D"]],
  ["Gd", "G perms", ["R U R' U' D R2 U' R U' R' U R' U R2 D'"]],
  ["H", "Edges only", ["M2 U M2 U2 M2 U M2"]],
  ["Ja", "Adjacent corner swap", ["x R2 F R F' R U2 r' U r U2 x'"]],
  ["Jb", "Adjacent corner swap", ["R U R' F' R U R' U' R' F R2 U' R'"]],
  ["Na", "Diagonal corner swap", ["R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'"]],
  ["Nb", "Diagonal corner swap", ["R' U R U' R' F' U' F R U R' F R' F' R U' R"]],
  ["Ra", "Adjacent corner swap", ["R U' R' U' R U R D R' U' R D' R' U2 R'"]],
  ["Rb", "Adjacent corner swap", ["R2 F R U R U' R' F' R U2 R' U2 R"]],
  ["T", "Adjacent corner swap", ["R U R' U' R' F R2 U' R' U' R U R' F'"]],
  ["Ua", "Edges only", ["M2 U M U2 M' U M2"]],
  ["Ub", "Edges only", ["M2 U' M U2 M' U' M2"]],
  ["V", "Diagonal corner swap", ["R' U R' U' y R' F' R2 U' R' U R' F R F"]],
  ["Y", "Diagonal corner swap", ["F R U' R' U' R U R' F' R U R' U' R' F R F'"]],
  ["Z", "Edges only", ["M' U M2 U M2 U M' U2 M2"]],
];

export const PLL_CASES: readonly Case[] = PLL.map(([n, group, algs]) => ({ id: `PLL-${n}`, name: `${n} perm`, group, algs }));
