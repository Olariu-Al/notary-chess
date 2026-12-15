// One player = one 1Claw agent identity. It can ask 1Claw to sign, but never holds the private key.
import { createClient } from "@1claw/sdk";
import { Chess } from "chess.js";
import { getAddress, toHex, type Address, type Hex } from "viem";
import { pickMove } from "./engine.ts";
import { headHash, moveText, turnOf, verifyGame, type Game, type SignedMove } from "./record.ts";

type Client = ReturnType<typeof createClient>;
type Envelope<T> = { data: T | null; error: { message: string; detail?: string } | null; meta?: { status: number } };

export class ApiError extends Error {
  status: number;
  constructor(what: string, status: number, detail: string) {
    super(status === 402 ? `${what}: 402 quota or payment required. Stopping (not retrying).` : `${what}: HTTP ${status} ${detail}`);
    this.status = status;
  }
}

function must<T>(res: Envelope<T>, what: string): T {
  if (res.error || !res.data) throw new ApiError(what, res.meta?.status ?? 0, res.error?.detail ?? res.error?.message ?? "empty response");
  return res.data;
}

export class Player {
  readonly color: "white" | "black";
  readonly agentId: string;
  readonly address: Address;
  private client: Client;

  private constructor(color: "white" | "black", agentId: string, address: Address, client: Client) {
    this.color = color;
    this.agentId = agentId;
    this.address = address;
    this.client = client;
  }

  static async join(color: "white" | "black", env = process.env): Promise<Player> {
    const apiKey = env[`${color.toUpperCase()}_AGENT_API_KEY`], agentId = env[`${color.toUpperCase()}_AGENT_ID`];
    if (!apiKey || !agentId) throw new Error(`No ${color} agent in .env. Run: npm run setup`);
    const client = createClient({ baseUrl: env.ONECLAW_BASE_URL ?? "https://api.1claw.co", apiKey, agentId });
    // The address comes from 1Claw's own key list, not from anything the opponent or the courier says.
    const { keys } = must(await client.signingKeys.list(agentId), `${color} signing keys`);
    const key = keys.find((k) => k.chain === "ethereum" && k.is_active && k.address);
    if (!key?.address) throw new Error(`The ${color} agent has no active signing key. Run: npm run setup`);
    return new Player(color, agentId, getAddress(key.address), client);
  }

  /** Ask 1Claw for a signature. `asAgent` exists so the cheat demo can try to sign as somebody else. */
  async sign(text: string, asAgent = this.agentId): Promise<Hex> {
    const r = must(await this.client.agents.sign(asAgent, { intent_type: "personal_sign", chain: "ethereum", message: toHex(text) }), `${this.color} sign`);
    if (!r.signature) throw new Error(`${this.color} sign: no signature returned`);
    return r.signature as Hex;
  }

  /** Check everything received so far, then choose, sign and return the next move. */
  async reply(g: Game, random: () => number): Promise<SignedMove> {
    const ply = g.moves.length + 1;
    if (turnOf(ply) !== this.color) throw new Error(`ply ${ply} is not ${this.color}'s turn`);
    const bad = (await verifyGame(g)).find((c) => !c.ok);
    if (bad) throw new Error(`${this.color} refuses to play on: ply ${bad.ply} ${bad.san} ${bad.why}`);
    const board = new Chess(g.moves.at(-1)?.fen);
    const san = pickMove(board.fen(), 2, random);
    board.move(san);
    return { san, fen: board.fen(), sig: await this.sign(moveText(g.header, ply, san, board.fen(), headHash(g))) };
  }

  /** Keep a private copy of the final hash in this agent's own 1Claw memory, which the opponent cannot read or write. */
  async fileScoresheet(g: Game): Promise<void> {
    must(await this.client.memory.put(this.agentId, "notary-chess", g.header.id, { value: { plies: g.moves.length, head: headHash(g) } }), `${this.color} scoresheet`);
  }

  async readScoresheet(id: string): Promise<{ plies: number; head: Hex }> {
    const value = must(await this.client.memory.get(this.agentId, "notary-chess", id), `${this.color} scoresheet`).value as unknown;
    return (typeof value === "string" ? JSON.parse(value) : value) as { plies: number; head: Hex };
  }
}
