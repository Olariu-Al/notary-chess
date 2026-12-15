// npm run verify -- <game.json> [--white 0x..] [--black 0x..]   offline check, needs no account. Exit 1 if anything is wrong.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { isAddressEqual, type Address } from "viem";
import { headHash, result, verifyGame, type Game } from "./record.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { white: { type: "string" }, black: { type: "string" } } });
if (!positionals[0]) throw new Error("usage: npm run verify -- <game.json> [--white 0x..] [--black 0x..]");
const g = JSON.parse(readFileSync(positionals[0], "utf8")) as Game;

let ok = g.moves.length > 0;
for (const side of ["white", "black"] as const)
  if (values[side] && !isAddressEqual(values[side] as Address, g.header[side])) {
    console.log(`${side} is ${g.header[side]}, expected ${values[side]}`);
    ok = false;
  }
const bad = (await verifyGame(g)).filter((c) => !c.ok);
for (const c of bad) console.log(`ply ${String(c.ply).padEnd(3)} ${c.san.padEnd(7)} REJECTED  ${c.why}`);
console.log(`${g.moves.length - bad.length}/${g.moves.length} moves valid, result ${result(g)}, hash ${headHash(g).slice(0, 18)}…`);
process.exit(ok && bad.length === 0 ? 0 : 1);
