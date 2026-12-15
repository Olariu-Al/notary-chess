import { test } from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { pickMove, rng } from "../src/engine.ts";
import { headHash, moveText, result, turnOf, verifyGame, type Game } from "../src/record.ts";

// Throwaway local keys stand in for 1Claw's signer here.
const keys = { white: privateKeyToAccount(generatePrivateKey()), black: privateKeyToAccount(generatePrivateKey()) };
async function play(sans: string[], signAs = turnOf): Promise<Game> {
  const g: Game = { header: { id: "t", white: keys.white.address, black: keys.black.address, startedAt: "2026-12-15T00:00:00Z" }, moves: [] };
  const b = new Chess();
  for (const san of sans) {
    b.move(san);
    const ply = g.moves.length + 1;
    const sig = await keys[signAs(ply)].signMessage({ message: moveText(g.header, ply, san, b.fen(), headHash(g)) });
    g.moves.push({ san, fen: b.fen(), sig });
  }
  return g;
}
const mate = ["f3", "e5", "g4", "Qh4#"];
const bad = async (g: Game) => (await verifyGame(g)).filter((c) => !c.ok);

test("an honest game verifies and has a result", async () => {
  const g = await play(mate);
  assert.deepEqual(await bad(g), []);
  assert.equal(result(g), "0-1");
});

test("editing one move breaks that move and every later signature", async () => {
  const g = await play(mate);
  const fen = new Chess(); fen.move("e3");
  g.moves[0] = { ...g.moves[0], san: "e3", fen: fen.fen() };
  assert.deepEqual((await bad(g)).map((c) => c.ply), [1, 2, 3, 4]);
});

test("swapping a signature, dropping a move or moving to another game is caught", async () => {
  const g = await play(mate);
  assert.ok((await bad({ ...g, moves: g.moves.with(2, { ...g.moves[2], sig: g.moves[0].sig }) })).length);
  assert.ok((await bad({ ...g, moves: g.moves.slice(1) })).length);
  assert.equal((await bad({ ...g, header: { ...g.header, id: "other" } })).length, 4);
});

test("a move signed by the wrong player is rejected even though it is legal", async () => {
  const [c] = await bad(await play(["e4", "e5"], () => "white"));
  assert.equal(c.ply, 2);
  assert.match(c.why!, /not signed by black/);
});

test("a correctly signed illegal move or false position is rejected", async () => {
  const g = await play(["e4"]);
  const fen = g.moves[0].fen;
  const forge = async (san: string, f: string) => ({ san, fen: f, sig: await keys.black.signMessage({ message: moveText(g.header, 2, san, f, headHash(g)) }) });
  assert.match((await bad({ ...g, moves: [...g.moves, await forge("Ke4", fen)] }))[0].why!, /illegal/);
  assert.match((await bad({ ...g, moves: [...g.moves, await forge("e5", fen)] }))[0].why!, /position/);
});

test("garbage signatures fail instead of throwing", async () => {
  const g = await play(["e4"]);
  assert.equal((await bad({ ...g, moves: [{ ...g.moves[0], sig: "0x1234" }] })).length, 1);
});

test("the engine takes a mate in one and is deterministic per seed", () => {
  const b = new Chess();
  for (const m of mate.slice(0, 3)) b.move(m);
  assert.equal(pickMove(b.fen(), 2, rng(1)), "Qh4#");
  const start = new Chess().fen();
  assert.equal(pickMove(start, 2, rng(7)), pickMove(start, 2, rng(7)));
});
