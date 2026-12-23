# kart-game-2026-12-22

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/ClaraDash/kart-game-2026-12-22/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/ClaraDash/kart-game-2026-12-22/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Lay the Road 《铺路狂飙》

**You don't steer the kart. You lay the road under it.**

![Lay the Road — Volcano Ridge lap 2, POS 1/8, a just-laid Right Bend tile marked PERFECT FIT over the lava, ROADMASTER ×4 combo banner up, the next gap calling for a Launch Ramp, seven rivals strung out behind the FINISH arch, and the three-card road hand along the bottom](screenshots/1-lay-the-road.jpg)

Every kart racer hands you a steering wheel. This one hands you a hand
of road. Your kart is already at full speed and it is not slowing down;
the circuit ahead is unfinished, its tarmac stopping dead at red-rimmed
**gaps**, each signed with the tile shape it wants. You hold three road
tiles — **Straight Slab, Left Bend, Right Bend, Boost Strip, Launch
Ramp, Portal Tile** — pick one with 1/2/3 (R flips a bend), and click the gap to lay
it before your kart arrives. Match the shape and the fit is PERFECT:
perfect bends chain **drift boosts**, a perfect ramp launches you over
the hole, a perfect boost strip is full send — and perfect lays back to
back climb the **Roadmaster combo** (below), refunding the ink you lay
with. Lay a wrong-way bend and
you wobble; lay nothing and you bounce across the rough at half speed
while seven rivals close in. And because the road you lay is real road,
it helps everyone behind you too — lay late, lay true.

## The circuits

1. **Sunny Meadows 晴空草甸** — gentle bends, five honest gaps a lap.
   Learn to lay road here.
2. **Sunset Dunes 落日沙丘** — canyon hairpins, seven gaps, and a
   wrong-way bend costs real speed.
3. **Neon Harbor 霓虹港湾** — night docks and wet neon, eight gaps over
   black water.
4. **Volcano Ridge 火山脊** — basalt switchbacks over live lava, nine
   gaps a lap, and an unfilled hole is a lava trench. The finale.

Three laps, eight karts, a chequered finish arch you can cross first —
and a championship table across all four circuits.

## How a road crew races

- **The hand is the steering wheel** — A/D only nudges your lane. Your
  real controls are the three tiles, the ink meter that paces how fast
  you can lay, and the ghost preview showing exactly where the selected
  tile will land. The next-gap callout names the shape wanted and how
  many metres you have left to decide.
- **Free pads** — boost strips and ramps can also be laid on plain road
  as pads for a shortcut burst… that rivals can use too.
- **Portal tiles** — rare and violet. Laid in any gap they blink you
  clean over it (one gap per circuit even asks for a portal by sign);
  laid on plain road they are a 260-metre shortcut — for whoever
  crosses first, rival included. Lay late, lay true.
- **Best-lap ghost** — every lap you drive is recorded; your fastest
  comes back next lap as a translucent ghost kart racing beside you,
  with a live metre delta in the HUD. Beat the road you laid last time.
- **Lap weather** — each lap rolls a track event, announced by banner:
  a **tailwind** lifting every kart's top speed, an **oil rain**
  slicking the road ahead of the leader, or an **ink fountain**
  refilling your laying ink 2.6× faster.
- **Roadmaster combos** — the system on top of the system. Lay PERFECT
  tiles back to back and the chain climbs **×2 → ×3 → ×4 → ×5** (capped):
  every rung banks combo score (100 × multiplier) and **refunds ink** —
  +6/+12/+18/+24 — so a hot hand literally lays faster and can chase
  the next gap sooner. Lay a wrong tile, bounce through an unfilled
  gap, or let the 14-second combo window run out and the chain breaks
  (a portal blink holds it without climbing). The HUD pill shows the
  multiplier, score and draining window; the results story records
  your best Roadmaster and combo score, and your best perfect streak
  feeds the cup's style bonuses.
- **Drift chains** — consecutive perfect bends multiply the boost.
  Break the chain with a rough fit and it is gone.
- **Items** — drive through ? crates: **Turbo Berry** (speed),
  **Slick Oil** (someone spins exactly once), **Bubble Shield** (pops
  one hit), **Coin Magnet** (coins come to you). The table is
  comeback-weighted: last place draws the good stuff.
- **Rivals** — seven AI karts with rubber-banding, mistakes, item use
  and oil-dodging. An unfilled gap is rough for them too, unless their
  nerve holds.
- **The shell** — title with a live demo race, track cards, how-to-play,
  countdown on the grid, pause, results podium with stars, your race
  story (tiles laid, perfect fits, best drift chain, best Roadmaster
  and combo score, portals blinked,
  best lap, ghost beaten, lap weather, coins) and championship points.
- **Sound** — all synthesized with WebAudio: the puttering engine, the
  thunk of a tile landing, drift squeals, coin chimes, item jingles and
  the finish fanfare. No audio files, no network, no libraries: canvas
  art drawn in code.

## Screenshots

![The grid — eight karts under the FINISH arch on Sunny Meadows, countdown running, road hand dealt](screenshots/2-the-grid.jpg)

![Neon launch — final lap at Neon Harbor, airborne off a laid ramp, ROADMASTER ×3 combo running, next gap calling for a Right Bend, rivals spinning and shielded behind](screenshots/3-neon-launch.jpg)

![The winning road — podium, three stars, standings with championship points and the story of the race](screenshots/4-winning-road.jpg)

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Static files under `game/`, no build step, no network requests.
Keyboard and mouse: 1/2/3 pick a tile, R flips a bend, click a gap or
Space to lay, A/D nudges your lane, E uses the item, P pause, M mute,
H help.

Hand in the entry the way the grader does:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node tests/selftest.mjs   # 227 checks: full races on all four circuits
```

## Championship Cup 铺路杯 and Garage 车库

Press **C** for the Championship Cup: the four circuits back to back
as one championship against seven named rivals （墨拉， 包子， 维克斯，
托马斯， 雪， 戈多 and reigning holder 阿达）. Finishing positions pay
25-18-15-12-10-8-6-4, and style bonuses stack on top — perfect-tile
streaks, beating your best-lap ghost, portal hops (double in round 2),
clean races and comeback wins. The panel shows live standings with
win/podium tie-breaks, who is mathematically still alive, the trophy
tier in reach, and buttons to start the next round or bank a finished
race into the cup. Progress saves to `localStorage`.

Press **G** for the Garage: eight paint jobs unlocked by doing what
the game is about (perfect tiles, portal hops, ghost beats, podiums,
cup points), stickers, wings and tyres, and a fixed pool of 10 tuning
points split across top speed, acceleration, ink recovery and hand
luck (max 6 per dial — every build is a trade). A canvas preview shows
the kart wearing exactly what you picked, and the build persists in
`localStorage`. Esc closes either panel.

## Layout

- `main.ts` — preflight + copies `game/` and `screenshots/` to the output
  and writes `dossier.json` with the vendored kit library.
- `game/src/sim.js` — the race itself, DOM-free: tile hand, ink, gap
  quality, Roadmaster combos, drift chains, AI rivals, items, laps,
  standings.
- `game/src/tracks.js` — the four circuits as arc-length splines with
  their gap maps.
- `game/src/render.js` — the world: kerbed tarmac, gap zones with
  wanted-shape signs, laid tiles, placement ghost, karts, finish arch.
- `game/src/hud.js` — mechanism banner, POS/LAP, minimap, standings
  tower, the road hand, and every shell screen.
- `game/src/app.js` — screens, input, the frame loop, title demo race.
- `game/src/cup.js` — Championship Cup 铺路杯： schedule, points and
  style bonuses, seven rival profiles, standings/tie-breaks, trophy
  tiers, validated save codec, and the C-key panel.
- `game/src/garage.js` — Garage 车库： eight unlockable paints,
  stickers/wings/tyres, the 10-point tuning pool, lifetime stats,
  validated save codec, canvas kart preview, and the G-key panel.
- `game/src/sound.js` — synthesized engine and effects.
- `game/src/shots.js` — frozen moments for the screenshots (`?shot=1..4`).
- `game/src/rng.js` — seeded randomness; every race replays exactly.
- `tests/selftest.mjs` — placement legality, gap outcomes, items, AI
  finishing full races, determinism, offline check.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
