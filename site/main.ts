// The whole page: replay a signed game and check every signature in the browser. No 1Claw account, no backend.
import { Chess } from "chess.js";
import example from "../games/example.json" with { type: "json" };
import { headHash, result, turnOf, verifyGame, type Check, type Game } from "../src/record.ts";
import { PIECES } from "./pieces.ts";

const original = example as Game;
const $ = (id: string) => document.getElementById(id)!;
let game = original, checks: Check[] = [], at = 0, timer: number | undefined;

function drawBoard() {
  const b = new Chess(at ? game.moves[at - 1].fen : undefined);
  const before = new Chess(at > 1 ? game.moves[at - 2].fen : undefined);
  const last = at ? before.moves({ verbose: true }).find((m) => m.san === game.moves[at - 1].san) : undefined;
  const bad = at > 0 && checks[at - 1] && !checks[at - 1].ok;
  $("board").innerHTML = b.board().flatMap((row, r) => row.map((p, f) => {
    const square = "abcdefgh"[f] + (8 - r);
    const cls = [(r + f) % 2 ? "dark" : "light", last && (last.from === square || last.to === square) ? (bad ? "bad" : "last") : ""].join(" ");
    return `<div class="${cls}">${p ? `<svg viewBox="0 0 100 100" class="${p.color}"><path d="${PIECES[p.type]}"/></svg>` : ""}</div>`;
  })).join("");
  $("board").setAttribute("aria-label", at ? `Position after move ${at}, ${game.moves[at - 1].san}` : "Starting position");
}

function drawSheet() {
  $("moves").replaceChildren(...game.moves.map((m, i) => {
    const c = checks[i], row = document.createElement("button");
    row.className = [turnOf(i + 1), i + 1 === at ? "current" : "", c?.ok ? "ok" : "broken"].join(" ");
    row.innerHTML = "<b></b><code></code>";
    row.children[0].textContent = `${turnOf(i + 1) === "white" ? `${i / 2 + 1}. ` : ""}${m.san}`;
    row.children[1].textContent = c?.ok ? `${m.sig.slice(0, 10)}…${m.sig.slice(-4)}` : c?.why ?? "";
    row.onclick = () => { stop(); go(i + 1); };
    return row;
  }));
  // Scroll the list only, never the page.
  const list = $("moves"), row = list.children[Math.max(0, at - 1)] as HTMLElement;
  list.scrollTop = row.offsetTop - list.clientHeight / 2;
}

function go(n: number) {
  at = Math.max(0, Math.min(game.moves.length, n));
  if (at === game.moves.length) stop();
  drawBoard();
  drawSheet();
  ($("forge") as HTMLButtonElement).disabled = at === 0;
}

async function load(g: Game) {
  game = g;
  checks = await verifyGame(g);
  const bad = checks.filter((c) => !c.ok).length;
  $("verdict").className = bad ? "broken" : "ok";
  $("verdict").textContent = bad
    ? `${bad} of ${checks.length} signatures no longer match. The forgery starts at move ${checks.find((c) => !c.ok)!.ply}.`
    : `All ${checks.length} signatures valid. Result ${result(g)}.`;
  $("hash").textContent = headHash(g);
  $("restore").hidden = g === original;
  go(at);
}

function stop() {
  clearInterval(timer);
  timer = undefined;
  $("play").textContent = "Play";
}

$("prev").onclick = () => { stop(); go(at - 1); };
$("next").onclick = () => { stop(); go(at + 1); };
$("play").onclick = () => {
  if (timer) return stop();
  if (at === game.moves.length) at = 0;
  $("play").textContent = "Pause";
  timer = window.setInterval(() => go(at + 1), 900);
};
// Replace the selected move with another legal one and keep the old signature: exactly what a cheater would try.
$("forge").onclick = () => {
  stop();
  const b = new Chess(at > 1 ? original.moves[at - 2].fen : undefined);
  const others = b.moves().filter((m) => m !== original.moves[at - 1].san);
  if (!others.length) return;
  b.move(others[Math.floor(Math.random() * others.length)]);
  void load({ ...original, moves: original.moves.with(at - 1, { san: b.history()[0], fen: b.fen(), sig: original.moves[at - 1].sig }) });
};
$("restore").onclick = () => void load(original);
document.onkeydown = (e) => {
  if (e.key === "ArrowLeft") $("prev").click();
  if (e.key === "ArrowRight") $("next").click();
};

$("white").textContent = original.header.white;
$("black").textContent = original.header.black;
at = original.moves.length;
void load(original);
