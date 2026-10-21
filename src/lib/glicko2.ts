// Reference Glicko-2 (Glickman 2013, steps 2–8). Used only by tests to cross-check
// glicko2_update() in supabase/schema.sql; production rating updates happen in SQL.
// Supports several games per period so it can reproduce the paper's worked example.

export const TAU = 0.5;
export const SCALE = 173.7178;
const EPS = 1e-6;

export interface Rating {
  r: number;
  rd: number;
  sigma: number;
}
export interface Game {
  r: number; // opponent rating
  rd: number; // opponent RD
  s: number; // 1 win, 0.5 draw, 0 loss
}

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

export function update(player: Rating, games: readonly Game[], tau = TAU): Rating {
  const mu = (player.r - 1500) / SCALE;
  const phi = player.rd / SCALE;
  if (games.length === 0) {
    const phiStar = Math.sqrt(phi * phi + player.sigma * player.sigma);
    return { r: player.r, rd: phiStar * SCALE, sigma: player.sigma };
  }

  let vInv = 0;
  let sum = 0;
  for (const o of games) {
    const muj = (o.r - 1500) / SCALE;
    const phij = o.rd / SCALE;
    const e = E(mu, muj, phij);
    vInv += g(phij) ** 2 * e * (1 - e);
    sum += g(phij) * (o.s - e);
  }
  const v = 1 / vInv;
  const delta = v * sum;

  // Step 5: new volatility (Illinois algorithm).
  const a = Math.log(player.sigma ** 2);
  const f = (x: number) =>
    (Math.exp(x) * (delta ** 2 - phi ** 2 - v - Math.exp(x))) / (2 * (phi ** 2 + v + Math.exp(x)) ** 2) -
    (x - a) / (tau * tau);
  let A = a;
  let B: number;
  if (delta ** 2 > phi ** 2 + v) {
    B = Math.log(delta ** 2 - phi ** 2 - v);
  } else {
    let k = 1;
    while (f(a - k * tau) < 0) k++;
    B = a - k * tau;
  }
  let fA = f(A);
  let fB = f(B);
  while (Math.abs(B - A) > EPS) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA /= 2;
    }
    B = C;
    fB = fC;
  }
  const sigma = Math.exp(A / 2);

  const phiStar = Math.sqrt(phi * phi + sigma * sigma);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * sum;
  return { r: muNew * SCALE + 1500, rd: phiNew * SCALE, sigma };
}

/** One game, clamped like the SQL (RD in [30, 350]). Mirrors glicko2_update(). */
export function updateOneGame(player: Rating, opponent: { r: number; rd: number }, s: number): Rating {
  const out = update(player, [{ ...opponent, s }]);
  return { ...out, rd: Math.min(350, Math.max(30, out.rd)) };
}
