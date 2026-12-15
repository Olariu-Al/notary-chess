// A deliberately small chess engine: alpha-beta, material plus a centre bonus. The signatures are the point, not the Elo.
import { Chess, type Move } from "chess.js";

const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 } as const;
const MATE = 100_000;

/** Deterministic PRNG (mulberry32), so a seed replays the same choices. */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function evaluate(b: Chess): number {
  let score = 0;
  for (const row of b.board())
    for (const p of row) {
      if (!p) continue;
      const file = p.square.charCodeAt(0) - 97, rank = Number(p.square[1]) - 1;
      const centre = p.type === "k" ? 0 : 12 - 3 * (Math.abs(file - 3.5) + Math.abs(rank - 3.5));
      const advance = p.type === "p" ? 4 * (p.color === "w" ? rank : 7 - rank) : 0;
      score += (p.color === b.turn() ? 1 : -1) * (VALUE[p.type] + centre + advance);
    }
  return score;
}

const ordered = (moves: Move[]) => moves.sort((a, b) => Number(!!b.captured) - Number(!!a.captured));

function search(b: Chess, depth: number, alpha: number, beta: number): number {
  if (depth === 0) return evaluate(b);
  const moves = b.moves({ verbose: true });
  if (moves.length === 0) return b.isCheck() ? -MATE - depth : 0;
  for (const m of ordered(moves)) {
    b.move(m);
    const s = -search(b, depth - 1, -beta, -alpha);
    b.undo();
    if (s >= beta) return beta;
    if (s > alpha) alpha = s;
  }
  return alpha;
}

export function pickMove(fen: string, depth: number, random: () => number): string {
  const b = new Chess(fen);
  let best = { san: "", score: -Infinity };
  for (const m of ordered(b.moves({ verbose: true }))) {
    b.move(m);
    const score = -search(b, depth - 1, -Infinity, Infinity) + random() * 30; // noise keeps games different
    b.undo();
    if (score > best.score) best = { san: m.san, score };
  }
  return best.san;
}
