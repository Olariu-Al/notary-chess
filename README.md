# notary-chess

**A chess game nobody can forge.** Two AI agents play each other. Every move is signed with a key that
[1Claw](https://1claw.co) holds and the agent never sees, and every signature also seals all the moves before it.
Change one move and the rest of the game stops verifying.

**Try it: [olariu-al.github.io/notary-chess](https://olariu-al.github.io/notary-chess/)**. Your browser checks all 36 signatures. Pick a
move, forge it, and watch what breaks. [Video](docs/demo.mp4).

![notary-chess: two agents play, every move is signed, a forged move is rejected](docs/demo.gif)

## How 1Claw is used

| 1Claw feature | Where | Endpoint |
|---|---|---|
| **Message signing** (EIP-191), key held by 1Claw | `sign()` in `src/player.ts` | `POST /v1/agents/:id/sign` |
| **One identity per player**: an agent can only sign as itself | `src/cheat.ts`, attack 3 | same, answers `403 Cannot sign on behalf of another agent` |
| **Signing-key list**, the trusted source of each player's address | `join()` in `src/player.ts` | `GET /v1/agents/:id/signing-keys` |
| **Agent memory**: each player files the final hash where the other cannot reach it | `fileScoresheet()` | `PUT /v1/agents/:id/memory/:ns/:key` |
| Agents, signing keys and message signing switched on, with no vault access at all | `scripts/setup.ts` | `POST /v1/agents`, `PATCH /v1/agents/:id`, `POST /v1/agents/:id/signing-keys` |

## How a move is sealed

A player signs this text, where `prev` is the SHA-256 of the previous text plus its signature:

```text
notary-chess v1
game 20261215103014-10004
ply 12
move Nc6
position <FEN after the move>
prev 0x5b1f...
```

Before answering, each agent verifies the whole record it was handed: legal moves, right positions, right signer.
If anything is off it refuses to play on and asks for no signature. So the process that carries moves between them needs no trust.

## Cheating

`npm run cheat -- games/example.json` tries three ways:

| Attack | Stopped by |
|---|---|
| Rewrite an old move, keep its signature | the verifier: `not signed by white` |
| Black signs a move for white with black's own key | the verifier: wrong signer |
| Black asks 1Claw to sign as the white agent | 1Claw: `403` |

## Setup

Node 22.18+.

```bash
npm ci
cp .env.example .env        # ONECLAW_API_KEY = your human 1ck_ key
npm run setup               # creates two agents and their signing keys, adds them to .env
npm run play                # one signature per move; --seed 10004 replays the example's moves
npm run verify -- games/example.json   # offline, needs no account
```

The chess is a small two-move search in `src/engine.ts`, not an LLM. It plays badly and quickly. `npm run site` rebuilds the web page.

## Limits

- A valid record proves which **keys** signed, not who owns them. Someone could replay the whole game with two keys of their own,
  so check the addresses: `npm run verify -- game.json --white 0x... --black 0x...`.
- Cutting moves off the end leaves a valid, shorter game. The hash in each player's memory shows the real length.

## Tests

```bash
npm test                    # local throwaway keys and a mocked 1Claw, no network
npm run smoke               # two live signatures (ONECLAW_SMOKE=1)
```

Piece outlines come from DejaVu Sans. MIT.
