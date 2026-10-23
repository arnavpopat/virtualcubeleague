// The 41 F2L cases for the front-right slot (cross on D), in the common grouping: 1-24 corner
// and edge in the top layer, 25-30 corner in the slot, 31-36 edge in the slot, 37-41 both in the
// slot. Algorithms use R, U, F (plus the occasional D) so they read without rotations. Cases
// 29, 40 and 41 were found by computer search (shortest in <R, U, F>); within a group the order
// may differ from other sites.
import type { Case } from "./types";

const F2L: [number, string, string[]][] = [
  [1, "Basic inserts", ["U R U' R'"]],
  [2, "Basic inserts", ["U' F' U F"]],
  [3, "Basic inserts", ["F' U' F"]],
  [4, "Basic inserts", ["R U R'"]],
  [5, "Corner and edge in top, split", ["U' R U R' U2 R U' R'"]],
  [6, "Corner and edge in top, split", ["U F' U' F U2 F' U F"]],
  [7, "Corner and edge in top, split", ["U' R U2 R' U2 R U' R'"]],
  [8, "Corner and edge in top, split", ["U F' U2 F U2 F' U F"]],
  [9, "Corner and edge in top, split", ["U' R U' R' U F' U' F"]],
  [10, "Corner and edge in top, split", ["U' R U R' U R U R'"]],
  [11, "Corner and edge in top, split", ["U' R U2 R' U F' U' F"]],
  [12, "Corner and edge in top, split", ["R U' R' U R U' R' U2 R U' R'"]],
  [13, "Corner and edge in top, split", ["U F' U F U' F' U' F"]],
  [14, "Corner and edge in top, split", ["U' R U' R' U R U R'"]],
  [15, "Corner and edge in top, paired", ["R' D' R U' R' D R U R U' R'"]],
  [16, "Corner and edge in top, paired", ["R U' R' U2 F' U' F"]],
  [17, "Corner and edge in top, paired", ["R U2 R' U' R U R'"]],
  [18, "Corner and edge in top, paired", ["F' U2 F U F' U' F"]],
  [19, "Corner up, edge in top", ["U R U2 R' U R U' R'"]],
  [20, "Corner up, edge in top", ["U' F' U2 F U' F' U F"]],
  [21, "Corner up, edge in top", ["U2 R U R' U R U' R'"]],
  [22, "Corner up, edge in top", ["U2 F' U' F U' F' U F", "R U2 R' U' R U2 R' U F' U' F"]],
  [23, "Corner up, edge in top", ["U R U' R' U' R U' R' U R U' R'"]],
  [24, "Corner up, edge in top", ["F U R U' R' F' R U' R'"]],
  [25, "Corner in slot, edge in top", ["U' R' F R F' R U R'"]],
  [26, "Corner in slot, edge in top", ["U R U' R' U' F' U F"]],
  [27, "Corner in slot, edge in top", ["R U' R' U R U' R'"]],
  [28, "Corner in slot, edge in top", ["F' U F U' F' U F"]],
  [29, "Corner in slot, edge in top", ["R U' R' F' U' F"]],
  [30, "Corner in slot, edge in top", ["R U R' U' R U R'"]],
  [31, "Edge in slot, corner in top", ["U' R' F R F' R U' R'"]],
  [32, "Edge in slot, corner in top", ["R U R' U' R U R' U' R U R'"]],
  [33, "Edge in slot, corner in top", ["U' R U' R' U2 R U' R'"]],
  [34, "Edge in slot, corner in top", ["U R U R' U2 R U R'"]],
  [35, "Edge in slot, corner in top", ["U' R U R' U F' U' F"]],
  [36, "Edge in slot, corner in top", ["U F' U' F U' R U R'"]],
  [37, "Corner and edge in slot", ["R U' R' U F' U2 F U2 F' U F", "R' F R F' R U' R' U R U' R' U2 R U' R'"]],
  [38, "Corner and edge in slot", ["R U' R' U' R U R' U2 R U' R'", "R U' R' U' R U R' U' R U2 R'"]],
  [39, "Corner and edge in slot", ["R U' R' U R U2 R' U R U' R'"]],
  [40, "Corner and edge in slot", ["R U F R U R' U' F' R'"]],
  [41, "Corner and edge in slot", ["R F U R U' R' F' U' R'"]],
];

export const F2L_CASES: readonly Case[] = F2L.map(([n, group, algs]) => ({ id: `F2L-${n}`, name: `F2L ${n}`, group, algs }));
