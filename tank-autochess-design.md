# Tank Auto Chess — Game Design & Systems Spec

> Master spec for development. Mechanics first; balance values come later.
> Any numbers below are placeholders from early sketches, not final balance.

---

## 1. Vision

An auto chess game with WW2 / early postwar tanks. Players buy tanks from a shop, place and **rotate** them on a grid, then watch an automated battle. The signature mechanic is **facing and armor angles**: positioning and orientation decide fights.

- Platform: web browser (WebGL)
- Language: TypeScript everywhere
- Local-first: the full game must run on `localhost` with no server
- Server comes last and only wraps existing logic

### Glossary

| Term         | Meaning                                                  |
| ------------ | -------------------------------------------------------- |
| Board        | Grid where tanks fight                                   |
| Bench        | Holding slots for owned tanks not on the board           |
| Battle space | One slot allowing a tank on the board                    |
| Shop         | Row of tanks offered for purchase each round             |
| Pool         | Shared, limited set of tank copies all players draw from |
| Crew         | Upgrades that bias shop odds (nation / specialization)   |
| Round        | Prep phase → battle → payout                             |
| Seed         | Number that makes a battle's randomness reproducible     |

---

## 2. Core Mechanics

### 2.1 Resources

- **Gold** — main currency
- **Battle spaces** — how many tanks can be on the board (start: 3)
- **Tanks** — owned units (bench + board)
- **Crew** — upgrades affecting which tanks the shop rolls

### 2.2 Tank levels & cost (placeholder)

| Level | Cost              |
| ----- | ----------------- |
| 1     | 2                 |
| 2     | 5                 |
| 3     | 9                 |
| 4     | TBD (merge-only?) |

### 2.3 Earning gold

- Base income per round _(proposed — prevents losing players from spiraling)_
- Win a round
- Win streak bonus (sketch: 3 wins → +1)
- Loss streak bonus _(proposed — comeback mechanic)_
- Tank kills (scaled by level of destroyed tank; consider a per-round cap)
- Selling tanks (sketch: full store price; consider price − 1 or full refund only same round)
- Interest on saved gold (sketch: [10] → +3; consider +1 per 10, capped)

### 2.4 Spending gold

- Buy tanks (store price)
- Reroll shop (1 gold)
- Upgrade crew — nation
- Upgrade crew — specialization (class)
- Buy battle spaces (escalating cost)
- Buy items

### 2.5 Crew system (shop odds)

- Nations: **USSR, Germany, USA** (expandable)
- Specializations: **Light, Medium, Heavy, Anti-tank (TD), Artillery**
- Each crew upgrade (pip) increases the weight of that nation/class in shop rolls
- Weight increase, not a guarantee; capped pips; escalating pip cost
- Optional: crew level gates which tank levels can appear (in-match "tech tree")
- Optional: crew grants small stat bonuses (e.g., nation crew → accuracy)

### 2.6 Tank pool

- Sketch total: 3 nations × 5 classes × 5 × 5 = **375** _(confirm what the factors mean: tiers? copies?)_
- Pool is shared across players: buying a tank removes it; selling returns it

### 2.7 Merging

- 3 copies of the same tank → **Veteran**
- 3 Veterans → **Ace**

### 2.8 Items

- Ammo types (AP / HE / HEAT), optics, spall liners, etc.
- Source TBD: shop purchase, PvE drops, kill rewards

### 2.9 Round structure

1. **Prep** (timer): shop, place, rotate, upgrade
2. **Battle**: automated simulation
3. **Payout**: gold income
4. **Damage**: loser loses HP (e.g., based on surviving enemy tanks + round)
5. Elimination at 0 HP; last player standing wins

- Early rounds may be PvE (vs bots) to seed items
- Opponents: other players or bots

---

## 3. Battle Mechanics

### 3.1 Tank stats (all in `data/tanks.json`)

| Group         | Stats                                                                   |
| ------------- | ----------------------------------------------------------------------- |
| Identity      | name, nation, class, level                                              |
| Survivability | HP, armor front / side / rear, camouflage                               |
| Firepower     | damage, penetration, rate of fire (reload), accuracy, shooting distance |
| Vision        | spotting distance                                                       |
| Mobility      | speed, turn speed                                                       |

Tank names: use real historical designations, verified against historical sources. Stats derived independently (not copied from other games).

### 3.2 Class AIs

Each class has its own AI. Implemented as a **state machine** (advance → engage → reposition → retreat) driven by **behavior parameters** in data (preferred range, aggression, retreat HP threshold, target priority). Individual tanks may override parameters.

| Class     | Role      | Behavior                                                                      |
| --------- | --------- | ----------------------------------------------------------------------------- |
| Light     | Scout     | Pushes forward to spot, keeps distance, retreats when targeted                |
| Medium    | Flanker   | Circles to enemy sides, prefers exposed side/rear targets                     |
| Heavy     | Frontline | Advances, keeps front armor toward threats, draws fire                        |
| Anti-tank | Ambusher  | Holds position, fires at spotted targets in range, prefers high-value targets |
| Artillery | Support   | Stays back, fires at any spotted target; slow, inaccurate, splash             |

### 3.3 Tick order (fixed, every tick)

1. **Spotting** — spotting distance vs camouflage (+ line of sight with terrain)
2. **Decisions** — each tank's class AI chooses move / turn / aim / fire using only spotted info
3. **Movement** — move and rotate
4. **Shots** — resolve each shot:
   1. Hit roll (accuracy, modified by distance and movement)
   2. Hit side (angle → front / side / rear armor)
   3. Penetration roll (penetration ± variance vs armor)
   4. Damage roll (base ± variance)
   5. Crit / module damage roll
5. **Resolve** — remove destroyed tanks, write events to log

Units processed in stable order (sorted by ID).

### 3.4 Randomness

Battles are **reproducible** (same seed → same battle) but **random to players** (server picks a new seed each battle).

Layers:

| Layer              | Description                                                     | Phase |
| ------------------ | --------------------------------------------------------------- | ----- |
| Shot rolls         | Hit, penetration, damage variance                               | Core  |
| Crits & modules    | Ammo rack, tracks, gun, crew knocked out                        | Core  |
| Weighted-random AI | AI scores options, picks with weighted chance (not always best) | Core  |
| Crew personality   | Small random per-battle modifier per tank                       | Later |
| Battle conditions  | Fog, rain, night, smoke — shown during prep                     | Later |
| Random events      | Breakdowns, barrage, collapsing buildings                       | Later |

Rules:

- All randomness from **one seeded RNG** per battle
- One global **chaos** setting scales all random layers
- Luck must be **visible** in replay (e.g., "CRIT — ammo rack!")
- Strategy should usually win; luck decides close fights

### 3.5 Maps

1. Flat board
2. Hand-authored terrain layouts (JSON): hills (hull-down), rocks/buildings (block LOS & shots), bushes (camo)
3. Procedural from seed: mirrored for fairness, density rules, connectivity check

---

## 4. Architecture (local-first)

```
packages/
  sim/      pure TS battle engine — no browser/server imports
  game/     pure TS match rules — shop, economy, rounds
  data/     JSON — tanks, classes, economy, maps, items
  client/   Phaser (WebGL) — prep UI + battle playback
  cli/      terminal runner — no UI, no server
  server/   (later) Cloud Run — wraps sim + game
```

**Rule:** `sim` and `game` never know where they run. Browser, CLI, and server call the same functions.

### Determinism rules

- Seeded RNG only — never `Math.random()`
- Prefer integer / fixed-point math for positions, armor, damage
- Stable iteration order (sort by ID; no reliance on object key / Set order)
- No clock or real time inside the sim
- Same seed twice must produce identical event logs (tested)

---

## 5. Systems to Develop

### 5.1 Battle engine — `sim/`

| #   | System            | Responsibility                                         |
| --- | ----------------- | ------------------------------------------------------ |
| 1   | RNG               | Seeded, single source of randomness, chaos setting     |
| 2   | Data loader       | Tank stats, class AI params, maps from JSON            |
| 3   | Board / grid      | Cells, positions, facing, occupancy, terrain           |
| 4   | Unit state        | HP, position, facing, reload timer, modules, modifiers |
| 5   | Spotting          | Vision vs camo, line of sight, team visibility         |
| 6   | Class AI          | Per-class state machine, weighted-random choices       |
| 7   | Movement          | Grid pathfinding, rotation, collisions                 |
| 8   | Combat resolver   | Hit → side → penetration → damage → crit               |
| 9   | Tick loop         | Fixed timestep, fixed phase order, stable unit order   |
| 10  | Event log         | Every action/result; for replay, debug, stats          |
| 11  | Battle conditions | Fog, rain, night, random events _(later)_              |

Interface:

```ts
simulateBattle(boardA, boardB, seed) → { winner, survivors, events[] }
```

### 5.2 Match rules — `game/`

| #   | System           | Responsibility                                            |
| --- | ---------------- | --------------------------------------------------------- |
| 12  | Tank pool        | Shared copies, draw / return                              |
| 13  | Shop             | 5 slots, crew-weighted odds, buy / reroll                 |
| 14  | Economy          | Income sources and spending                               |
| 15  | Crew             | Nation & specialization upgrades → odds, bonuses          |
| 16  | Bench & board    | Placement, rotation, battle-space limit                   |
| 17  | Merging          | 3 → Veteran → Ace                                         |
| 18  | Items            | Stat / ammo modifiers                                     |
| 19  | Round controller | Prep → battle → payout → damage, HP, elimination, pairing |
| 20  | Bot players      | Simple shopping/placement AI for local play               |

Interface:

```ts
applyAction(matchState, action) → matchState   // e.g. { type: "buy", slot: 2 }
runRound(matchState, seed) → matchState
```

Player actions are small data objects, so the server can later accept the same objects.

### 5.3 Client — `client/`

| #   | System        | Responsibility                                                                 |
| --- | ------------- | ------------------------------------------------------------------------------ |
| 21  | Prep screen   | Shop (5 slots), reroll, bench (8 slots), board drag/drop + rotate, crew screen |
| 22  | Battle viewer | Plays event log as animation, crit popups                                      |
| 23  | Local mode    | Runs `game` + `sim` in browser vs bots                                         |

### 5.4 Tools — `cli/`

| #   | System           | Responsibility                                 |
| --- | ---------------- | ---------------------------------------------- |
| 24  | Battle runner    | `npm run battle -- --seed 42` prints event log |
| 25  | Batch simulator  | Thousands of battles → win rates (balance)     |
| 26  | Determinism test | Same seed twice → identical result             |

### 5.5 Server — `server/` _(last)_

| #   | System         | Responsibility                                    |
| --- | -------------- | ------------------------------------------------- |
| 27  | Battle API     | Server picks seed, runs sim, returns events       |
| 28  | Match API      | Validates actions via `applyAction`, stores state |
| 29  | Auth & storage | Firebase Auth + Firestore                         |
| 30  | Matchmaking    | Async ghost boards first, live lobbies later      |

Hosting plan: Firebase Hosting (client) + Cloud Run (server) in the same project; Hosting rewrites `/api/**` to Cloud Run.

---

## 6. Build Order

| Step | Goal               | Systems           | Done when                                                |
| ---- | ------------------ | ----------------- | -------------------------------------------------------- |
| 1    | Battle in terminal | 1–4, 6–10, 24, 26 | CLI prints a battle; same seed → same result             |
| 2    | Combat depth       | 5, 8              | Flanking light beats heavy from side, loses head-on      |
| 3    | Battle viewer      | 22                | Step-1 battle plays in the browser                       |
| 4    | Local full match   | 12–21, 23         | Full game vs bots on localhost — **playable, no server** |
| 5    | Content            | 11, 18, maps      | Conditions, terrain, items work                          |
| 6    | Online             | 27–30             | Two machines see the same battle                         |
| 7    | Balance tools      | 25                | Win-rate reports by tank / trait / tier                  |

---

## 7. Open Questions

- What do the factors in the 375 pool count represent (tiers? copies?)
- How are Level 4 tanks obtained (merge only?)
- Interest rule: +3 at 10 gold, or per 10 gold?
- Does selling refund full price?
- Item list and item sources
- Player HP and loss-damage formula
- Board dimensions
- Meta progression (unlocks between matches) — deferred

---

## 8. Working With AI

- Give the AI **one build step per session**, with the relevant spec section and its "done when"
- Ask for tests with code (determinism test first)
- Keep stats and tuning in JSON, never hardcoded
- Update this spec whenever a decision changes
