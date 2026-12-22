// sim.js — the race itself, DOM-free so Node can run whole grands prix.
//
// The twist in one line: the player's kart drives itself at full speed and
// the player lays the road under it. Each circuit is unfinished — gap
// zones where the tarmac stops, each wanting a tile shape. The player
// holds a hand of three road tiles (straight / left bend / right bend /
// boost strip / launch ramp), spends ink to lay one into a gap ahead (or
// drops a boost/ramp pad on plain road), and lives with the result:
// a perfect match chains drift boosts, a rough tile scrubs speed, and no
// tile at all means bouncing across the rough until the road resumes.
// Seven AI rivals race the same spline with rubber-banding, mistakes,
// item boxes, oil slicks and comebacks of their own.

import { makeRng, clampNum } from './rng.js';
import { TRACKS, buildTrack, pointAt, lapDelta } from './tracks.js';

export const LAPS = 3;
export const GAP_LEN = 120;          // length of a missing-road zone
export const INK_MAX = 100;
export const INK_COST = 34;
export const INK_REGEN = 15;         // per second
export const PLACE_COOLDOWN = 0.35;
export const PLACE_REACH = 950;      // how far ahead a tile may be laid
export const POINTS_TABLE = [10, 8, 6, 5, 4, 3, 2, 1];

export const RACERS = [
  { name: 'YOU', color: '#ffcf3f', helmet: '#e64545', suit: '#2456c8' },
  { name: 'PIP', color: '#37c978', helmet: '#f7f3e8', suit: '#1d7a4a' },
  { name: 'MOSS', color: '#2ea6a0', helmet: '#ffb703', suit: '#14665f' },
  { name: 'JUNO', color: '#8b5cf6', helmet: '#ffd6f2', suit: '#5b3aa8' },
  { name: 'BRAM', color: '#e07b39', helmet: '#3b2d20', suit: '#8a4a1d' },
  { name: 'WREN', color: '#4f83e3', helmet: '#ffe45e', suit: '#274b8f' },
  { name: 'SOLA', color: '#ef5da8', helmet: '#ffffff', suit: '#a83272' },
  { name: 'OTTO', color: '#9aa5b1', helmet: '#e64545', suit: '#4a5560' },
];

export const ITEMS = {
  berry:  { name: 'Turbo Berry', blurb: 'A juicy burst of speed' },
  oil:    { name: 'Slick Oil',   blurb: 'Drop it. Someone spins' },
  shield: { name: 'Bubble Shield', blurb: 'Pops one hit for you' },
  magnet: { name: 'Coin Magnet', blurb: 'Coins come to you' },
};

// Comeback-weighted item table by race position (1st .. 8th).
const ITEM_TABLE = [
  ['oil', 'shield', 'oil', 'shield'],
  ['berry', 'oil', 'shield', 'magnet'],
  ['berry', 'berry', 'oil', 'magnet'],
  ['berry', 'berry', 'magnet', 'shield'],
  ['berry', 'magnet', 'berry', 'shield'],
  ['berry', 'berry', 'magnet', 'magnet'],
  ['berry', 'berry', 'berry', 'magnet'],
  ['berry', 'berry', 'berry', 'magnet'],
];

const TILE_DRAW = ['straight', 'curveL', 'curveR', 'straight', 'curveL',
  'curveR', 'boost', 'ramp', 'straight', 'boost'];

export function tileQuality(want, kind) {
  if (kind === want) return 'perfect';
  if (kind === 'boost' || kind === 'ramp') return 'launch';
  if ((want === 'curveL' && kind === 'curveR') ||
      (want === 'curveR' && kind === 'curveL')) return 'wobble';
  if (want === 'boost' || want === 'ramp') return 'plain';
  return 'rough';
}

function makeKart(i, rng) {
  const r = RACERS[i];
  return {
    id: i, name: r.name, color: r.color, helmet: r.helmet, suit: r.suit,
    isPlayer: i === 0,
    s: 0, total: 0, lane: 0, laneTarget: 0, speed: 0,
    lap: 1, boostT: 0, spinT: 0, shieldT: 0, magnetT: 0, airT: 0,
    invulnT: 0, item: null, itemT: rng.range(4, 9), coins: 0,
    finished: false, finishTime: null, offroad: false,
    skill: i === 0 ? 1 : rng.range(0.90, 0.985),
    laneSeed: rng.range(0, Math.PI * 2),
    mistakeT: rng.range(6, 16), wobbleT: 0, gapMark: -1, padMark: -1,
    driftChain: 0, bestChain: 0, tilesLaid: 0, perfects: 0,
  };
}

export function createRace(trackIndex = 0, seed = 1, opts = {}) {
  const def = TRACKS[trackIndex % TRACKS.length];
  const track = buildTrack(def);
  const rng = makeRng(seed);
  const karts = RACERS.map((_, i) => makeKart(i, rng));
  // Starting grid: two columns behind the line, player in slot 3.
  const gridOrder = [1, 2, 0, 3, 4, 5, 6, 7];
  gridOrder.forEach((kartId, slot) => {
    const k = karts[kartId];
    const back = 70 + Math.floor(slot / 2) * 78;
    k.total = -back;
    k.s = ((track.length - back) % track.length + track.length) % track.length;
    k.lane = k.laneTarget = slot % 2 === 0 ? -0.42 : 0.42;
    k.gridSlot = slot;
  });
  const race = {
    def, track, trackIndex, rng, karts,
    player: karts[0],
    phase: opts.skipCountdown ? 'race' : 'countdown',
    countT: 3.4, time: 0, events: [],
    hand: [], ink: INK_MAX, cooldown: 0, selected: 0,
    gaps: def.gaps.map(([frac, want], i) => ({
      id: i, sStart: frac * track.length, want, placed: null,
    })),
    pads: [], oils: [],
    boxes: [], coins: [],
    message: '', messageT: 0, finalStandings: null,
  };
  resetPickups(race);
  for (let i = 0; i < 3; i++) race.hand.push(drawTile(race));
  return race;
}

function resetPickups(race) {
  const L = race.track.length;
  race.boxes = [];
  for (const frac of race.def.itemRows)
    for (const lane of [-0.55, 0, 0.55])
      race.boxes.push({ s: frac * L, lane, taken: false, respawnT: 0 });
  race.coins = [];
  for (const frac of race.def.coinArcs)
    for (let i = 0; i < 6; i++)
      race.coins.push({
        s: (frac + i * 0.006) * L,
        lane: Math.sin(i / 5 * Math.PI) * 0.6 - 0.3,
        taken: false,
      });
}

// Draw a tile. Nearly half the time the road crew hands you exactly the
// shape the next gap wants — the game is about timing and nerve, not luck.
export function drawTile(race) {
  const next = nextGap(race);
  if (next && race.rng.chance(0.45)) return next.want;
  return race.rng.pick(TILE_DRAW);
}

// The next unfilled gap ahead of the player (wrapping the lap).
export function nextGap(race) {
  let best = null, bestD = Infinity;
  for (const gap of race.gaps) {
    if (gap.placed) continue;
    const d = lapDelta(race.track, race.player.s, gap.sStart);
    const ahead = d < -20 ? d + race.track.length : d;
    if (ahead < bestD) { bestD = ahead; best = gap; }
  }
  return best;
}

export function rotateTile(race, index = race.selected) {
  const kind = race.hand[index];
  if (kind === 'curveL') race.hand[index] = 'curveR';
  else if (kind === 'curveR') race.hand[index] = 'curveL';
  else return false;
  race.events.push({ type: 'rotate', index });
  return true;
}

// Lay hand tile `index` into gap `gapId`, or as a free pad at arc `atS`.
// Returns {ok, quality?} or {ok:false, reason}.
export function placeTile(race, index, gapId = null, atS = null) {
  const kind = race.hand[index];
  if (!kind) return { ok: false, reason: 'no-tile' };
  if (race.phase !== 'race') return { ok: false, reason: 'not-racing' };
  if (race.cooldown > 0) return { ok: false, reason: 'cooldown' };
  if (race.ink < INK_COST) return { ok: false, reason: 'ink' };
  let quality = null;
  if (gapId !== null && gapId !== undefined) {
    const gap = race.gaps[gapId];
    if (!gap) return { ok: false, reason: 'no-gap' };
    if (gap.placed) return { ok: false, reason: 'filled' };
    const d = lapDelta(race.track, race.player.s, gap.sStart);
    if (d < -20 || d > PLACE_REACH) return { ok: false, reason: 'reach' };
    quality = tileQuality(gap.want, kind);
    gap.placed = { kind, quality, fresh: 1 };
    race.events.push({ type: 'place', gapId, kind, quality, s: gap.sStart });
  } else {
    if (kind !== 'boost' && kind !== 'ramp')
      return { ok: false, reason: 'pad-kind' };
    const d = lapDelta(race.track, race.player.s, atS ?? 0);
    if (d < 50 || d > PLACE_REACH) return { ok: false, reason: 'reach' };
    for (const gap of race.gaps) {
      const gd = lapDelta(race.track, gap.sStart, atS);
      if (gd > -30 && gd < GAP_LEN + 30) return { ok: false, reason: 'in-gap' };
    }
    race.pads.push({ s: ((atS % race.track.length) + race.track.length) % race.track.length, kind, fresh: 1, usedBy: new Set() });
    race.events.push({ type: 'place-pad', kind, s: atS });
  }
  race.ink -= INK_COST;
  race.cooldown = PLACE_COOLDOWN;
  race.player.tilesLaid++;
  race.hand[index] = drawTile(race);
  return { ok: true, quality };
}

export function standings(race) {
  return race.karts.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
}

export function playerPosition(race) {
  return standings(race).findIndex((k) => k.isPlayer) + 1;
}

export function grantItem(race, kart) {
  const pos = standings(race).findIndex((k) => k.id === kart.id) + 1;
  kart.item = race.rng.pick(ITEM_TABLE[clampNum(pos - 1, 0, 7)]);
  if (kart.isPlayer) race.events.push({ type: 'item-get', item: kart.item });
  return kart.item;
}

export function useItem(race, kart) {
  if (!kart.item || kart.finished) return false;
  const item = kart.item;
  kart.item = null;
  if (item === 'berry') kart.boostT = Math.max(kart.boostT, 2.2);
  else if (item === 'shield') kart.shieldT = 7;
  else if (item === 'magnet') kart.magnetT = 7;
  else if (item === 'oil') {
    race.oils.push({
      s: ((kart.s - 46) % race.track.length + race.track.length) % race.track.length,
      lane: kart.lane, owner: kart.id, age: 0,
    });
  }
  race.events.push({ type: 'item-use', item, kart: kart.id });
  return true;
}

function say(race, text) {
  race.message = text;
  race.messageT = 2.2;
}

function crossGap(race, kart, gap) {
  if (kart.isPlayer) {
    const placed = gap.placed;
    if (!placed) {
      kart.driftChain = 0;
      say(race, 'NO ROAD! Bouncing across the rough…');
      race.events.push({ type: 'offroad', gapId: gap.id });
      return;
    }
    if (placed.quality === 'perfect') {
      kart.perfects++;
      if (placed.kind === 'curveL' || placed.kind === 'curveR') {
        kart.driftChain++;
        kart.bestChain = Math.max(kart.bestChain, kart.driftChain);
        kart.boostT = Math.max(kart.boostT, 0.9 + kart.driftChain * 0.45);
        say(race, kart.driftChain >= 2
          ? `DRIFT CHAIN ×${kart.driftChain} — BOOST!` : 'PERFECT BEND — DRIFT BOOST!');
        race.events.push({ type: 'drift', chain: kart.driftChain });
      } else if (placed.kind === 'ramp') {
        kart.airT = 0.85; kart.boostT = Math.max(kart.boostT, 1.5);
        say(race, 'PERFECT LAUNCH!');
        race.events.push({ type: 'launch' });
      } else if (placed.kind === 'boost') {
        kart.boostT = Math.max(kart.boostT, 1.7);
        say(race, 'BOOST STRIP — FULL SEND!');
        race.events.push({ type: 'boost' });
      } else {
        kart.boostT = Math.max(kart.boostT, 0.55);
        say(race, 'Clean slab. Road laid true.');
        race.events.push({ type: 'clean' });
      }
    } else if (placed.quality === 'launch') {
      kart.driftChain = 0;
      if (placed.kind === 'ramp') kart.airT = 0.7;
      kart.boostT = Math.max(kart.boostT, 0.9);
      say(race, 'Rough launch, but rolling!');
      race.events.push({ type: 'launch' });
    } else if (placed.quality === 'wobble') {
      kart.driftChain = 0;
      kart.speed *= 0.68; kart.wobbleT = 0.9;
      say(race, 'Wrong-way bend! Wobbling…');
      race.events.push({ type: 'wobble' });
    } else if (placed.quality === 'rough') {
      kart.driftChain = 0;
      kart.speed *= 0.84;
      say(race, 'Rough fit — speed scrubbed.');
      race.events.push({ type: 'rough' });
    } else {
      kart.driftChain = 0;
      say(race, 'Road is road. Keep laying!');
      race.events.push({ type: 'clean' });
    }
  } else if (!gap.placed && race.rng.chance(0.55)) {
    // Rivals have no road crew: an unfilled gap is rough for them too,
    // unless their nerve holds. A tile you laid helps everyone — lay late!
    kart.speed *= 0.78;
    kart.wobbleT = Math.max(kart.wobbleT, 0.6);
  }
}

function stepKart(race, kart, dt, input) {
  const L = race.track.length;
  const here = pointAt(race.track, kart.s, kart.lane);
  const bend = Math.abs(here.curve);
  let target;
  if (kart.isPlayer) {
    target = 318 - bend * 26;
  } else {
    target = 318 * kart.skill - bend * 34;
    const diff = race.player.total - kart.total;   // rubber band
    target *= 1 + clampNum(diff / 4200, -0.055, 0.075);
    if (kart.wobbleT > 0) target *= 0.72;
  }
  if (kart.boostT > 0) target = Math.max(target, 468);
  if (kart.spinT > 0) target = 55;
  // Is the kart inside a gap zone right now?
  let inGap = null;
  for (const gap of race.gaps) {
    const d = lapDelta(race.track, gap.sStart, kart.s);
    if (d >= 0 && d <= GAP_LEN) { inGap = gap; break; }
  }
  kart.offroad = !!inGap && !inGap.placed && kart.airT <= 0;
  if (kart.offroad) target = Math.min(target, 138);
  const accel = kart.speed < target ? 150 : 340;
  kart.speed += clampNum(target - kart.speed, -accel * dt, accel * dt);
  if (kart.finished) kart.speed = Math.max(120, kart.speed - 60 * dt);

  const prevTotal = kart.total;
  const prevS = kart.s;
  kart.total += kart.speed * dt;
  kart.s = ((kart.total % L) + L) % L;

  // Lane control: the player nudges, rivals wander and hunt item rows.
  if (kart.isPlayer) {
    kart.laneTarget = clampNum(kart.laneTarget + (input.laneDir || 0) * dt * 1.7, -0.85, 0.85);
  } else {
    kart.laneTarget = Math.sin(race.time * 0.35 + kart.laneSeed) * 0.55;
    for (const oil of race.oils) {
      const d = lapDelta(race.track, kart.s, oil.s);
      if (d > 0 && d < 130 && Math.abs(oil.lane - kart.lane) < 0.4)
        kart.laneTarget = oil.lane > 0 ? -0.7 : 0.7;
    }
  }
  if (kart.spinT > 0) kart.laneTarget = kart.lane;
  kart.lane += clampNum(kart.laneTarget - kart.lane, -dt * 1.5, dt * 1.5);

  // Gap entry (crossing the start edge of a gap this step).
  for (const gap of race.gaps) {
    const before = lapDelta(race.track, prevS, gap.sStart);
    const after = lapDelta(race.track, kart.s, gap.sStart);
    if (before > 0 && after <= 0 && kart.speed > 0 && kart.gapMark !== gap.id + kart.lap * 100) {
      kart.gapMark = gap.id + kart.lap * 100;
      crossGap(race, kart, gap);
    }
  }
  // Free pads.
  race.pads.forEach((pad, pi) => {
    if (pad.usedBy.has(kart.id)) return;
    const before = lapDelta(race.track, prevS, pad.s);
    const after = lapDelta(race.track, kart.s, pad.s);
    if (before > 0 && after <= 0) {
      pad.usedBy.add(kart.id);
      if (pad.kind === 'ramp') kart.airT = Math.max(kart.airT, 0.8);
      kart.boostT = Math.max(kart.boostT, 1.35);
      if (kart.isPlayer) {
        say(race, pad.kind === 'ramp' ? 'Your ramp — airborne!' : 'Your boost strip!');
        race.events.push({ type: 'boost' });
      }
    }
  });
  // Item boxes.
  for (const box of race.boxes) {
    if (box.taken) continue;
    const d = lapDelta(race.track, kart.s, box.s);
    if (Math.abs(d) < 26 && Math.abs(box.lane - kart.lane) < 0.48 && !kart.item) {
      box.taken = true; box.respawnT = 9;
      grantItem(race, kart);
    }
  }
  // Coins (the magnet widens the net enormously).
  if (kart.isPlayer) {
    for (const coin of race.coins) {
      if (coin.taken) continue;
      const d = lapDelta(race.track, kart.s, coin.s);
      const reach = kart.magnetT > 0 ? 300 : 30;
      const laneReach = kart.magnetT > 0 ? 1.2 : 0.45;
      if (Math.abs(d) < reach && Math.abs(coin.lane - kart.lane) < laneReach) {
        coin.taken = true;
        kart.coins++;
        race.events.push({ type: 'coin', total: kart.coins });
      }
    }
  }
  // Oil slicks: spin exactly once, shield pops instead.
  if (kart.invulnT <= 0 && kart.airT <= 0) {
    for (const oil of race.oils) {
      if (oil.owner === kart.id && oil.age < 2.5) continue;
      const d = lapDelta(race.track, kart.s, oil.s);
      if (Math.abs(d) < 24 && Math.abs(oil.lane - kart.lane) < 0.42) {
        if (kart.shieldT > 0) {
          kart.shieldT = 0; kart.invulnT = 2;
          oil.age = 999;
          if (kart.isPlayer) { say(race, 'Bubble popped — saved!'); race.events.push({ type: 'shield-pop' }); }
        } else {
          kart.spinT = 1.15; kart.invulnT = 2.6; kart.boostT = 0;
          oil.age = 999;
          race.events.push({ type: 'spin', kart: kart.id });
          if (kart.isPlayer) say(race, 'SLICK OIL — SPINNING!');
        }
        break;
      }
    }
  }
  // Rival brains: mistakes and item use.
  if (!kart.isPlayer && race.phase === 'race' && !kart.finished) {
    kart.mistakeT -= dt;
    if (kart.mistakeT <= 0) {
      kart.mistakeT = race.rng.range(7, 18);
      if (race.rng.chance(0.6)) kart.wobbleT = Math.max(kart.wobbleT, race.rng.range(0.7, 1.4));
    }
    kart.itemT -= dt;
    if (kart.item && kart.itemT <= 0) {
      kart.itemT = race.rng.range(5, 11);
      useItem(race, kart);
    }
  }
  // Laps and the finish.
  const newLap = Math.floor(Math.max(0, kart.total) / L) + 1;
  if (newLap > kart.lap && kart.total > 0) {
    kart.lap = newLap;
    if (kart.isPlayer && newLap <= LAPS) {
      say(race, newLap === LAPS ? 'FINAL LAP — lay it like you mean it!' : `LAP ${newLap} — fresh gaps, fresh tiles!`);
      race.events.push({ type: 'lap', lap: newLap });
      // Hologram tiles fade between laps; the road must be laid again.
      for (const gap of race.gaps) gap.placed = null;
      race.pads = [];
      resetPickups(race);
    }
  }
  if (!kart.finished && kart.total >= LAPS * L) {
    kart.finished = true;
    kart.finishTime = race.time;
    race.events.push({ type: 'finish', kart: kart.id });
    if (kart.isPlayer) {
      say(race, 'FINISH!');
      finishRace(race);
    }
  }
  void prevTotal;
}

function finishRace(race) {
  race.phase = 'finished';
  const L = race.track.length;
  for (const kart of race.karts) {
    if (!kart.finished) {
      const remaining = LAPS * L - kart.total;
      kart.finishTime = race.time + remaining / Math.max(180, kart.speed);
      kart.estimated = true;
    }
  }
  // Estimated times must respect the on-road order they were ranked by.
  const order = standings(race);
  let prev = 0;
  for (const kart of order) {
    if (kart.finishTime <= prev) kart.finishTime = prev + 0.01;
    prev = kart.finishTime;
  }
  race.finalStandings = order;
}

export function starsFor(position) {
  if (position === 1) return 3;
  if (position <= 3) return 2;
  return 1;
}

// Advance the race. input: {laneDir: -1|0|1}
export function stepRace(race, dt, input = {}) {
  dt = Math.min(dt, 0.05);
  if (race.phase === 'countdown') {
    race.countT -= dt;
    if (race.countT <= 0) {
      race.phase = 'race';
      race.events.push({ type: 'go' });
      say(race, 'GO! Lay the road under your kart!');
    }
    return race;
  }
  race.time += dt;
  race.ink = Math.min(INK_MAX, race.ink + INK_REGEN * dt);
  race.cooldown = Math.max(0, race.cooldown - dt);
  race.messageT = Math.max(0, race.messageT - dt);
  for (const gap of race.gaps) if (gap.placed) gap.placed.fresh = Math.max(0, gap.placed.fresh - dt * 1.4);
  for (const pad of race.pads) pad.fresh = Math.max(0, pad.fresh - dt * 1.4);
  for (const box of race.boxes) {
    if (box.taken) { box.respawnT -= dt; if (box.respawnT <= 0) box.taken = false; }
  }
  for (const oil of race.oils) oil.age += dt;
  race.oils = race.oils.filter((o) => o.age < 26);
  for (const kart of race.karts) {
    kart.boostT = Math.max(0, kart.boostT - dt);
    kart.spinT = Math.max(0, kart.spinT - dt);
    kart.shieldT = Math.max(0, kart.shieldT - dt);
    kart.magnetT = Math.max(0, kart.magnetT - dt);
    kart.airT = Math.max(0, kart.airT - dt);
    kart.invulnT = Math.max(0, kart.invulnT - dt);
    kart.wobbleT = Math.max(0, kart.wobbleT - dt);
  }
  // Kart-on-kart: shove sideways, never through.
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) {
      const a = race.karts[i], b = race.karts[j];
      const ds = a.total - b.total;
      if (Math.abs(ds) < 30 && Math.abs(a.lane - b.lane) < 0.38) {
        const push = (a.lane <= b.lane ? -1 : 1) * dt * 0.9;
        a.lane = clampNum(a.lane + push, -0.88, 0.88);
        b.lane = clampNum(b.lane - push, -0.88, 0.88);
        const behind = ds < 0 ? a : b;
        behind.speed = Math.min(behind.speed, Math.max(a.speed, b.speed));
      }
    }
  }
  for (const kart of race.karts) stepKart(race, kart, dt, input);
  if (race.events.length > 240) race.events.splice(0, race.events.length - 240);
  return race;
}
