// The signed game record. Pure code shared by the agents, the CLI verifier and the web page: no network, no keys.
import { Chess } from "chess.js";
import { isAddressEqual, recoverMessageAddress, sha256, toBytes, type Address, type Hex } from "viem";

export type Header = { id: string; white: Address; black: Address; startedAt: string };
export type SignedMove = { san: string; fen: string; sig: Hex };
export type Game = { header: Header; moves: SignedMove[] };
export type Check = { ply: number; san: string; ok: boolean; why?: string; signer?: Address };

const hash = (s: string): Hex => sha256(toBytes(s));
const genesis = (h: Header) => hash(["notary-chess v1", h.id, h.white, h.black, h.startedAt].join("\n"));

/** Exactly what a player signs. `prev` covers the previous text and signature, so every move seals all moves before it. */
export const moveText = (h: Header, ply: number, san: string, fen: string, prev: Hex) =>
  ["notary-chess v1", `game ${h.id}`, `ply ${ply}`, `move ${san}`, `position ${fen}`, `prev ${prev}`].join("\n");

export function headHash(g: Game): Hex {
  return g.moves.reduce((prev, m, i) => hash(moveText(g.header, i + 1, m.san, m.fen, prev) + m.sig), genesis(g.header));
}

export const turnOf = (ply: number): "white" | "black" => (ply % 2 ? "white" : "black");

/** Replay the game: each move must be legal, reach the stated position, and be signed by the side to move. */
export async function verifyGame(g: Game): Promise<Check[]> {
  const board = new Chess();
  const out: Check[] = [];
  let prev = genesis(g.header);
  let legal = true;
  for (const [i, m] of g.moves.entries()) {
    const ply = i + 1;
    const text = moveText(g.header, ply, m.san, m.fen, prev);
    const signer = await recoverMessageAddress({ message: text, signature: m.sig }).catch(() => undefined);
    const problems: string[] = [];
    if (!signer || !isAddressEqual(signer, g.header[turnOf(ply)])) problems.push(`not signed by ${turnOf(ply)}`);
    if (legal) {
      try {
        board.move(m.san);
        if (board.fen() !== m.fen) problems.push("position does not match the move");
      } catch {
        problems.push("illegal move");
        legal = false; // later moves have no board to be judged on
      }
    }
    out.push({ ply, san: m.san, ok: problems.length === 0, why: problems.join(", ") || undefined, signer });
    prev = hash(text + m.sig);
  }
  return out;
}

export function result(g: Game): string {
  const b = new Chess(g.moves.at(-1)?.fen);
  if (b.isCheckmate()) return b.turn() === "w" ? "0-1" : "1-0";
  return b.isDraw() ? "1/2-1/2" : "*";
}
