import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hexToString, type Hex } from "viem";
import { Player } from "../src/player.ts";
import { verifyGame, type Game } from "../src/record.ts";

// In-memory 1Claw: two agents, a signing key each, and the "only as yourself" rule.
const accounts = { W: privateKeyToAccount(generatePrivateKey()), B: privateKeyToAccount(generatePrivateKey()) };
let signs = 0, force = 0;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname;
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  if (path === "/v1/auth/agent-token") return json(200, { access_token: `jwt-${body.agent_id}`, expires_in: 3600, agent_id: body.agent_id });
  const me = /jwt-(\w)/.exec(new Headers(init?.headers).get("authorization") ?? "")?.[1];
  const [, id, what] = /^\/v1\/agents\/(\w)\/(.+)$/.exec(path) ?? [];
  if (id !== me) return json(403, { detail: "Cannot sign on behalf of another agent" });
  const account = accounts[id as "W" | "B"];
  if (what === "signing-keys") return json(200, { keys: [{ chain: "ethereum", is_active: true, address: account.address }] });
  if (what === "sign") {
    signs++;
    if (force) return json(force, { detail: "forced" });
    return json(200, { signature: await account.signMessage({ message: hexToString(body.message as Hex) }), from: account.address });
  }
  return json(500, { detail: `unmocked ${path}` });
}) as typeof fetch;

const env = { ONECLAW_BASE_URL: "http://mock.local", WHITE_AGENT_ID: "W", WHITE_AGENT_API_KEY: "test-w", BLACK_AGENT_ID: "B", BLACK_AGENT_API_KEY: "test-b" };
const white = await Player.join("white", env), black = await Player.join("black", env);
const fresh = (): Game => ({ header: { id: "g", white: white.address, black: black.address, startedAt: "now" }, moves: [] });

test("two players alternate and the record verifies", async () => {
  const g = fresh();
  for (let i = 0; i < 4; i++) g.moves.push(await (i % 2 ? black : white).reply(g, () => 0.5));
  assert.ok((await verifyGame(g)).every((c) => c.ok));
});

test("a player refuses to answer a tampered game and asks for no signature", async () => {
  const g = fresh();
  g.moves.push(await white.reply(g, () => 0.5));
  g.moves[0] = { ...g.moves[0], sig: `0x${"11".repeat(64)}1b` };
  const before = signs;
  await assert.rejects(black.reply(g, () => 0.5), /refuses to play on: ply 1/);
  assert.equal(signs, before);
});

test("nobody moves out of turn, signs as the other agent, or retries a 402", async () => {
  await assert.rejects(black.reply(fresh(), () => 0.5), /not black's turn/);
  await assert.rejects(black.sign("x", "W"), /HTTP 403/);
  force = 402;
  const before = signs;
  await assert.rejects(white.sign("x"), /402 quota/);
  assert.equal(signs, before + 1);
  force = 0;
});
