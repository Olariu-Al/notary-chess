// npm run setup   one-off, human key: creates the two agents and their signing keys, then writes their agent keys to .env
import { createClient } from "@1claw/sdk";
import { appendFileSync } from "node:fs";

const { ONECLAW_API_KEY, WHITE_AGENT_ID, BLACK_AGENT_ID } = process.env;
if (!ONECLAW_API_KEY?.startsWith("1ck_")) throw new Error("Set ONECLAW_API_KEY (your human 1ck_ key) in .env first");
if (WHITE_AGENT_ID || BLACK_AGENT_ID) throw new Error(".env already has players. Remove them to set up again");
const c = createClient({ baseUrl: process.env.ONECLAW_BASE_URL ?? "https://api.1claw.co", apiKey: ONECLAW_API_KEY });

function must<T>(r: { data: T | null; error: { message: string; detail?: string } | null; meta?: { status: number } }, what: string): T {
  if (r.error || !r.data) throw new Error(`${what}: HTTP ${r.meta?.status} ${r.error?.detail ?? r.error?.message}`);
  return r.data;
}

for (const color of ["white", "black"] as const) {
  // No vault policy at all: a player can sign messages and use its own memory, nothing else.
  const { agent, api_key } = must(await c.agents.create({ name: `chess-${color}`, description: "notary-chess player", intents_api_enabled: true, memory_enabled: true, skip_default_policy: true, token_ttl_seconds: 900 } as never), `create ${color}`);
  if (!api_key) throw new Error(`create ${color}: no agent key returned`);
  // Save the key first: 1Claw shows it once.
  appendFileSync(".env", `\n${color.toUpperCase()}_AGENT_ID=${agent.id}\n${color.toUpperCase()}_AGENT_API_KEY=${api_key}\n`, { mode: 0o600 });
  must(await c.agents.update(agent.id, { message_signing_enabled: true } as never), `enable message signing for ${color}`);
  const key = must(await c.signingKeys.create(agent.id, { chain: "ethereum" }), `signing key for ${color}`);
  console.log(`${color}: agent created, signing key ${key.address}`);
}
