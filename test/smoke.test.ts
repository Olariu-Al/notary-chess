// The one live test (ONECLAW_SMOKE=1, players in .env): two moves, two signatures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Player } from "../src/player.ts";
import { verifyGame, type Game } from "../src/record.ts";

test("live: both agents sign one move each and the record verifies", { skip: process.env.ONECLAW_SMOKE !== "1" }, async () => {
  const white = await Player.join("white"), black = await Player.join("black");
  const g: Game = { header: { id: "smoke", white: white.address, black: black.address, startedAt: new Date().toISOString() }, moves: [] };
  g.moves.push(await white.reply(g, Math.random));
  g.moves.push(await black.reply(g, Math.random));
  assert.deepEqual((await verifyGame(g)).map((c) => c.ok), [true, true]);
});
