// npm run cheat -- <game.json>   three ways to cheat a finished game, and what stops each one. Two live calls, one signature.
import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { ApiError, Player } from "./player.ts";
import { headHash, moveText, turnOf, verifyGame, type Game } from "./record.ts";

if (!process.argv[2]) throw new Error("usage: npm run cheat -- <game.json>");
const g = JSON.parse(readFileSync(process.argv[2], "utf8")) as Game;
let held = true;
const firstBad = async (game: Game) => (await verifyGame(game)).find((c) => !c.ok);
const report = (stopped: boolean, text: string) => { held &&= stopped; console.log(`   ${stopped ? "BLOCKED" : "IT WORKED (bad)"}  ${text}\n`); };

// Cut the game just before a white move, then offer a different white move in its place.
const at = Math.min(10, g.moves.length - 1) & ~1;
const cut: Game = { ...g, moves: g.moves.slice(0, at) };
const board = new Chess(cut.moves.at(-1)?.fen);
const san = board.moves().find((m) => m !== g.moves[at].san)!;
board.move(san);
const fake = { san, fen: board.fen() };
const text = moveText(g.header, at + 1, san, fake.fen, headHash(cut));

console.log(`1. Rewrite history: ply ${at + 1} becomes ${san} instead of ${g.moves[at].san}, keeping the old signature`);
const edited = await firstBad({ ...g, moves: g.moves.with(at, { ...fake, sig: g.moves[at].sig }) });
report(!!edited, `verifier: ply ${edited?.ply} ${edited?.why}`);

const black = await Player.join("black");
console.log(`2. Black signs ${san} for white, with black's own key`);
const forged = await firstBad({ ...cut, moves: [...cut.moves, { ...fake, sig: await black.sign(text) }] });
report(!!forged, `verifier: ply ${forged?.ply} ${forged?.why} (signer ${forged?.signer?.slice(0, 10)}…)`);

console.log(`3. Black asks 1Claw to sign ${san} as the ${turnOf(at + 1)} agent`);
const whiteId = process.env.WHITE_AGENT_ID;
if (!whiteId) throw new Error("WHITE_AGENT_ID is missing from .env");
try {
  await black.sign(text, whiteId);
  report(false, "1Claw signed for the wrong agent");
} catch (e) {
  if (!(e instanceof ApiError)) throw e;
  report(e.status === 403, e.message);
}
process.exit(held ? 0 : 1);
