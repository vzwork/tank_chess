# Tank Auto Chess — Phased Implementation Plan

> Companion to `tank-autochess-design.md`. Each phase ends with a "Done when" check.
> Give the AI **one phase (or one task group) per session**, with this file and the design spec.

---

## Tech Stack

| Concern                     | Choice                                                          |
| --------------------------- | --------------------------------------------------------------- |
| Language                    | TypeScript (strict)                                             |
| Monorepo                    | pnpm workspaces                                                 |
| Validation & types          | **Zod** — single source of truth for data, actions, events, API |
| Tests                       | Vitest                                                          |
| Client build                | Vite                                                            |
| Rendering                   | Phaser (WebGL)                                                  |
| CLI                         | `tsx` scripts                                                   |
| Server (later)              | Node on Cloud Run (Hono or Fastify)                             |
| Hosting / Auth / DB (later) | Firebase Hosting, Firebase Auth, Firestore                      |

### How Zod is used

- **Schemas define types.** Every data shape is a Zod schema; TypeScript types come from `z.infer`. No hand-written duplicate interfaces.
- **Validate at boundaries only:** loading JSON data, receiving player actions, receiving API requests, reading saved state. Inside the sim's hot loop, trust the already-validated types (no parsing per tick).
- **Discriminated unions** (`z.discriminatedUnion("type", [...])`) for player actions and battle events.
- **JSON Schema export** (`z.toJSONSchema`, Zod 4) for editor autocomplete in data files.

---

## Repository Layout

```
packages/
  schema/   Zod schemas + inferred types (no logic)
  data/     JSON data files + validated loader
  sim/      battle engine (pure TS)
  game/     match rules (pure TS)
  cli/      terminal tools
  client/   Phaser + Vite app
  server/   Cloud Run service (Phase 8)
```

Dependency direction: `schema` ← `data` ← `sim` ← `game` ← (`cli`, `client`, `server`).
`sim` and `game` must not import browser, Phaser, Node-only, or Firebase code.

---

## Phase 0 — Project Setup

**Goal:** empty monorepo that builds, type-checks, and tests.

Tasks

- pnpm workspace with the packages above (empty `index.ts` each)
- Shared `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`)
- Vitest configured at root; ESLint + Prettier
- Lint rule / check: `sim` and `game` cannot import `phaser`, `firebase`, `node:*`, or use `Math.random` / `Date.now`
- Scripts: `pnpm typecheck`, `pnpm test`, `pnpm lint`
- `README.md` / `CLAUDE.md` linking both spec files

**Done when:** `pnpm typecheck && pnpm test && pnpm lint` pass on a clean clone.

---

## Phase 1 — Schemas & Data

**Goal:** all game data is defined, validated, and loadable.

Tasks

- `schema/`: define Zod schemas
  - `NationSchema`, `TankClassSchema` (enums)
  - `TankSchema` — identity, survivability, firepower, vision, mobility
  - `ClassAISchema` — behavior params (preferred range, aggression, retreat threshold, target priority)
  - `EconomySchema` — costs, income sources, interest, reroll, space and crew costs
  - `MapSchema` — width, height, terrain cells
  - `SimConfigSchema` — tick rate, max ticks, chaos level
- `data/`: starter JSON
  - 3 nations, 5 classes, **8–12 tanks** (prototype roster)
  - one AI param set per class
  - economy file with placeholder values from the design spec
  - one flat map
- `data/loader.ts`: `loadGameData()` parses every file with Zod, returns typed `GameData`; fails with a readable error path
- Cross-file checks with `.superRefine` (e.g., every tank's class has an AI config; IDs unique)
- Export JSON Schemas for editor autocomplete

Example

```ts
// packages/schema/src/tank.ts
import { z } from "zod";

export const Nation = z.enum(["USSR", "GER", "USA"]);
export const TankClass = z.enum(["light", "medium", "heavy", "td", "spg"]);

export const ArmorSchema = z.object({
  front: z.number().int().nonnegative(), // mm
  side: z.number().int().nonnegative(),
  rear: z.number().int().nonnegative(),
});

export const TankSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nation: Nation,
  class: TankClass,
  level: z.number().int().min(1).max(4),
  hp: z.number().int().positive(),
  armor: ArmorSchema,
  camo: z.number().min(0).max(1),
  damage: z.number().int().positive(),
  penetration: z.number().int().positive(),
  reloadTicks: z.number().int().positive(),
  accuracy: z.number().min(0).max(1),
  shootRange: z.number().int().positive(), // grid cells
  spotRange: z.number().int().positive(),
  speed: z.number().int().positive(), // sub-cell units per tick
  turnSpeed: z.number().int().positive(), // degrees per tick
});

export type Tank = z.infer<typeof TankSchema>;
```

Tests

- Valid data loads
- Each invalid fixture (negative armor, unknown class, duplicate ID) fails with a clear message

**Done when:** `loadGameData()` returns typed data; broken data is rejected with the exact field path.

---

## Phase 2 — Battle Core (headless)

**Goal:** a simple battle runs in the terminal, reproducibly. _(Design systems 1–4, 6–10, 24, 26)_

Tasks

- `sim/rng.ts` — seeded PRNG (e.g., mulberry32 / sfc32), `next()`, `int(min,max)`, `chance(p)`, `weightedPick()`; chaos scaling helper
- `sim/board.ts` — grid, cells, occupancy, integer positions, facing (degrees, integer)
- `sim/unit.ts` — runtime unit state built from `Tank` + placement
- `sim/tick.ts` — fixed phase order: spot → decide → move → shoot → resolve; units sorted by ID
- Basic AI (all classes): move toward nearest enemy, shoot when in range
- Basic combat: hit roll (accuracy) → flat damage (no armor yet)
- End conditions: one side eliminated or max ticks
- Event log
- Input schema: `BoardSetupSchema` (tank IDs, cell, facing per side) — validated at the API boundary of `simulateBattle`
- `cli/battle.ts` — `pnpm battle --seed 42 --a boardA.json --b boardB.json` prints readable log, or `--json`

Event schema

```ts
export const BattleEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("move"),
    tick: z.number().int(),
    unit: z.string(),
    x: z.number().int(),
    y: z.number().int(),
  }),
  z.object({
    type: z.literal("rotate"),
    tick: z.number().int(),
    unit: z.string(),
    facing: z.number().int(),
  }),
  z.object({
    type: z.literal("fire"),
    tick: z.number().int(),
    unit: z.string(),
    target: z.string(),
  }),
  z.object({
    type: z.literal("hit"),
    tick: z.number().int(),
    unit: z.string(),
    target: z.string(),
    side: z.enum(["front", "side", "rear"]),
    penetrated: z.boolean(),
    damage: z.number().int(),
  }),
  z.object({
    type: z.literal("miss"),
    tick: z.number().int(),
    unit: z.string(),
    target: z.string(),
  }),
  z.object({ type: z.literal("destroyed"), tick: z.number().int(), unit: z.string() }),
  z.object({ type: z.literal("end"), tick: z.number().int(), winner: z.enum(["A", "B", "draw"]) }),
]);

export const BattleResultSchema = z.object({
  seed: z.number().int(),
  winner: z.enum(["A", "B", "draw"]),
  survivors: z.array(z.string()),
  events: z.array(BattleEventSchema),
});
```

Tests

- **Determinism:** same inputs + seed → byte-identical result (run 100 seeds)
- Different seeds → at least some different outcomes
- Output parses with `BattleResultSchema`
- Battle always terminates

**Done when:** `pnpm battle --seed 42` prints a full battle; determinism test passes.

---

## Phase 3 — Combat Depth & Class AIs

**Goal:** facing, armor, spotting, and distinct class behavior. _(Systems 5, 6, 8)_

Tasks

- **Armor angles:** compute hit side from shooter position vs target facing (integer math / lookup table)
- **Penetration roll:** penetration ± variance vs effective armor
- **Damage roll:** base ± variance; non-penetrating hits deal 0 (or minimal)
- **Accuracy modifiers:** distance, shooter moving, target moving
- **Spotting:** per-team visibility; spot range vs camo; units may only target spotted enemies
- **Class AI state machines** using `ClassAISchema` params:
  - Light: scout / keep distance / retreat when targeted
  - Medium: flank toward sides
  - Heavy: advance, keep front to threats
  - TD: hold, fire at spotted
  - SPG: stay back, indirect fire, splash
- **Weighted-random decisions:** score options, `rng.weightedPick()`; randomness scaled by chaos
- **Crits & modules:** tracked, gun damaged, ammo rack; new event types (`crit`, `module`)
- **Pathfinding:** grid A* (library like `easystarjs` or a small own implementation)

Tests (scenario tests over many seeds)

- Flanking light vs heavy: light wins from the side noticeably more often than head-on
- Unspotted units are never targeted
- Heavy AI turns front toward nearest threat
- TD does not move while it has a target
- Chaos = 0 removes AI choice randomness

**Done when:** scenario tests pass and the CLI log reads like a believable fight.

---

## Phase 4 — Battle Viewer

**Goal:** watch a battle in the browser. _(System 22)_

Tasks

- `client/`: Vite + Phaser app
- Load a `BattleResult` (from JSON file or by running `sim` in-browser with a seed); validate with `BattleResultSchema`
- Render grid, tanks (placeholder shapes/sprites) with facing
- Play events over time: movement tweening, turret/hull rotation, tracers, hit/miss/penetration popups, explosions, crit callouts
- Playback controls: play/pause, speed (1×/2×/4×), restart, seed input
- Debug overlay toggle: spot ranges, shoot ranges, current AI state

**Done when:** running `pnpm dev` and entering a seed shows the same battle the CLI prints.

---

## Phase 5 — Match Rules (headless)

**Goal:** a full match against bots runs in the terminal. _(Systems 12–17, 19, 20)_

Tasks

- Schemas: `PlayerStateSchema`, `MatchStateSchema`, `ShopSchema`, `CrewSchema`, `PoolSchema`
- **Action schema** (all player input):

```ts
export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("buy"), slot: z.number().int().min(0).max(4) }),
  z.object({ type: z.literal("sell"), unitId: z.string() }),
  z.object({ type: z.literal("reroll") }),
  z.object({
    type: z.literal("place"),
    unitId: z.string(),
    x: z.number().int(),
    y: z.number().int(),
    facing: z.number().int(),
  }),
  z.object({ type: z.literal("bench"), unitId: z.string() }),
  z.object({
    type: z.literal("upgradeCrew"),
    kind: z.enum(["nation", "class"]),
    value: z.string(),
  }),
  z.object({ type: z.literal("buySpace") }),
  z.object({ type: z.literal("buyItem"), itemId: z.string() }),
  z.object({ type: z.literal("equipItem"), itemId: z.string(), unitId: z.string() }),
  z.object({ type: z.literal("ready") }),
]);
export type Action = z.infer<typeof ActionSchema>;
```

- `game/applyAction(state, playerId, action)` → new state or a typed error (not enough gold, slot empty, board full…). Pure; no mutation.
- Pool: shared copies; buy removes, sell returns
- Shop: 5 slots, crew-weighted odds, reroll
- Economy: base income, win/loss, streaks, kill gold, interest — all from `EconomySchema` data
- Crew: nation & class pips → shop weights
- Bench (8) & board with battle-space limit
- Merging: 3 → Veteran → Ace (auto on buy)
- Round controller: prep → `simulateBattle` → payout → HP damage → elimination; opponent pairing
- Bots: simple strategies (e.g., "buy cheapest of favored nation", "level spaces early")
- `cli/match.ts` — simulate a full 8-bot match and print a summary

Tests

- Every invalid action is rejected with the right error and state unchanged
- Gold never negative; pool counts conserved
- Merge triggers exactly at 3 copies
- Full bot match always ends with one winner
- Same seed → same match

**Done when:** `pnpm match --seed 7` plays a full bot match to a winner, deterministically.

---

## Phase 6 — Playable Local Game

**Goal:** play a full match vs bots in the browser, no server. _(Systems 21, 23)_

Tasks

- Prep screen per the sketch: avatar/HP, 5 shop slots, reroll, crew button, grid board, 8 bench slots, gold, spaces, round
- Drag & drop bench ↔ board; rotate tanks (click or key)
- Crew screen: nation and class pips with costs
- UI dispatches `Action` objects → `applyAction` (same code the server will use)
- Battle phase uses Phase 4 viewer
- Round results, HP, elimination, win/lose screen
- Local save/resume in `localStorage`, validated with `MatchStateSchema.safeParse` on load (discard if invalid)

**Done when:** you can play from round 1 to victory/defeat on `localhost`.

---

## Phase 7 — Content Systems

**Goal:** terrain, maps, conditions, items. _(System 11, 18, maps)_

Tasks

- Terrain types in `MapSchema`: hill (hull-down), rock/building (blocks LOS and shots), bush (camo bonus)
- Line of sight via grid raycast
- Hand-authored maps (JSON)
- Procedural map generator from seed: mirrored, density rules, connectivity check; output validated by `MapSchema`
- Battle conditions (fog, rain, night, smoke) — `ConditionSchema`, shown during prep
- Items — `ItemSchema` (stat modifiers, ammo types), sources per design decision
- Crew personality per battle; rare random events

Tests

- Generated maps: same seed → same map; always connected; mirrored
- Blocked LOS prevents spotting and shots
- Items/conditions apply correct modifiers

**Done when:** matches use varied maps and conditions; items affect battles.

---

## Phase 8 — Server & Online (async)

**Goal:** two players on different machines share the same battles. _(Systems 27–30)_

Tasks

- `server/`: Hono or Fastify app, containerized for Cloud Run
- Endpoints (bodies validated with Zod; responses typed from the same schemas):
  - `POST /api/match` — create/join
  - `POST /api/match/:id/action` — body `ActionSchema` → `applyAction`
  - `POST /api/match/:id/ready` — server picks seed, runs round, stores result
  - `GET /api/match/:id` — `MatchStateSchema`
- Firebase Auth: verify ID tokens via Admin SDK middleware
- Firestore: store match state and board snapshots; validate on read with `safeParse`
- Async matchmaking: fight saved "ghost" snapshots of other players' boards
- Firebase Hosting rewrite `/api/**` → Cloud Run
- Client switch: `LocalMatchService` vs `RemoteMatchService` behind one interface

```ts
interface MatchService {
  getState(): Promise<MatchState>;
  dispatch(action: Action): Promise<MatchState>;
  ready(): Promise<RoundResult>;
}
```

**Done when:** two browsers on different machines play rounds, and both replay identical battles from the server's seed.

---

## Phase 9 — Balance Tools

**Goal:** data-driven tuning. _(System 25)_

Tasks

- `cli/batch.ts` — run N battles/matches across seeds in parallel (worker threads)
- Reports: win rate by tank, class, nation, level; average gold curve; match length
- Output CSV/JSON for spreadsheets
- Optional: "what-if" mode — override a stat via CLI flag without editing data

**Done when:** one command produces a win-rate report you can use to adjust `data/` JSON.

---

## Later

- Live real-time lobbies (Colyseus or long-running server)
- Meta progression / unlocks between matches
- 3D renderer swap (Three.js / Babylon) — sim unchanged
- Expanded nations and roster

---

## Phase Summary

| Phase | Result                            | Server needed |
| ----- | --------------------------------- | ------------- |
| 0     | Repo builds & tests               | No            |
| 1     | Validated game data               | No            |
| 2     | Battle in terminal, deterministic | No            |
| 3     | Real tank combat & class AIs      | No            |
| 4     | Watch battles in browser          | No            |
| 5     | Full bot match in terminal        | No            |
| 6     | **Playable game on localhost**    | No            |
| 7     | Maps, terrain, conditions, items  | No            |
| 8     | Online async multiplayer          | Yes           |
| 9     | Balance reports                   | No            |
