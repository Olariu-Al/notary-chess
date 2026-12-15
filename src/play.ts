// npm run play -- [--seed n] [--max-plies n]   two agents play one signed game; saves games/<id>.json
import { mkdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { rng } from "./engine.ts";
import { Player } from "./player.ts";
import { headHash, result, turnOf, type Game } from "./record.ts";

const { values } = parseArgs({ options: { seed: { type: "string", default: String(Date.now() % 1e6) }, "max-plies": { type: "string", default: "80" } } });
const seed = Number(values.seed), maxPlies = Number(values["max-plies"]);
if (!Number.isInteger(seed) || !Number.isInteger(maxPlies) || maxPlies < 1) throw new Error("--seed and --max-plies must be whole numbers");

const [white, black] = await Promise.all([Player.join("white"), Player.join("black")]);
console.log(`white  ${white.address}\nblack  ${black.address}\nBoth keys are held by 1Claw. Neither agent has one.\n`);

const startedAt = new Date().toISOString();
const g: Game = { header: { id: `${startedAt.slice(0, 19).replace(/\D/g, "")}-${seed}`, white: white.address, black: black.address, startedAt }, moves: [] };
const random = rng(seed);
while (result(g) === "*" && g.moves.length < maxPlies) {
  const ply = g.moves.length + 1, isWhite = turnOf(ply) === "white";
  const m = await (isWhite ? white : black).reply(g, random);
  g.moves.push(m);
  console.log(`${isWhite ? `${String((ply + 1) / 2).padStart(3)}.` : "    "} ${turnOf(ply)}  ${m.san.padEnd(7)} ${m.sig.slice(0, 14)}…${m.sig.slice(-6)}`);
}
mkdirSync("games", { recursive: true });
const file = `games/${g.header.id}.json`;
writeFileSync(file, JSON.stringify(g, null, 1) + "\n");
await Promise.all([white.fileScoresheet(g), black.fileScoresheet(g)]);
console.log(`\n${result(g)} after ${g.moves.length} signed moves\nsealed as ${headHash(g)}\nsaved ${file}, hash filed in each agent's private memory`);
