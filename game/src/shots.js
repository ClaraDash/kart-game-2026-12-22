// shots.js — frozen moments for the four screenshots (?shot=1..4).
//
// Each preset builds a real race through the same sim the game plays,
// then poses it: the cover frame (lap 2, POS 1/8, charging a just-laid
// bend tile with the finish arch ahead and seven rivals behind), the
// starting grid under the arch, a neon-harbour ramp launch on the final
// lap, and the results podium. Real renders of the game's own code.

import { createRace, standings, POINTS_TABLE } from './sim.js';
import { pointAt } from './tracks.js';
import { clearFx, spawnFx, spawnFloater } from './render.js';

function poseKart(race, kart, total, lane, speed = 305) {
  const L = race.track.length;
  kart.total = total;
  kart.s = ((total % L) + L) % L;
  kart.lane = kart.laneTarget = lane;
  kart.speed = speed;
  kart.lap = Math.min(3, Math.floor(Math.max(0, total) / L) + 1);
}

// 1 — COVER: Sunset Dunes, lap 2, leading, a Left Bend tile just laid
// into the last gap with the finish arch beyond it, boost-pad ghost
// previewed, seven rivals strung out behind, item crates alongside.
function shotCover() {
  const race = createRace(1, 20261222, { skipCountdown: true });
  const L = race.track.length;
  race.time = 47.3;
  const playerTotal = L + 0.912 * L;
  poseKart(race, race.player, playerTotal, -0.1, 442);
  race.player.boostT = 1.4;
  race.player.driftChain = 2;
  race.player.bestChain = 2;
  race.player.coins = 17;
  race.player.item = 'berry';
  race.player.tilesLaid = 9;
  race.player.perfects = 6;
  const behind = [58, 112, 172, 238, 308, 384, 466];
  const lanes = [0.45, -0.5, 0.15, -0.65, 0.6, -0.2, 0.35];
  race.karts.slice(1).forEach((kart, i) => {
    poseKart(race, kart, playerTotal - behind[i], lanes[i], 318 - i * 7);
  });
  race.karts[2].boostT = 0.8;
  race.karts[4].shieldT = 5;
  // the bend ahead: just laid, still glowing fresh
  const bendGap = race.gaps[6];            // 0.93 curveL
  bendGap.placed = { kind: 'curveL', quality: 'perfect', fresh: 1 };
  // every earlier gap this lap was laid too — the road behind is whole
  for (const gap of race.gaps)
    if (!gap.placed) gap.placed = { kind: gap.want, quality: 'perfect', fresh: 0 };
  race.gaps[5].placed.fresh = 0.4;
  race.hand = ['curveR', 'boost', 'ramp'];
  race.selected = 1;
  race.ink = 68;
  race.message = 'DRIFT CHAIN ×2 — BOOST!';
  race.messageT = 2;
  clearFx();
  const tilePos = pointAt(race.track, bendGap.sStart + 60, 0);
  spawnFx(tilePos.x, tilePos.y, 'spark', '#ffd23f');
  spawnFloater(tilePos.x, tilePos.y - 96, 'PERFECT FIT!', '#ffd23f');
  const p = pointAt(race.track, race.player.s, race.player.lane);
  spawnFx(p.x - Math.cos(p.angle) * 40, p.y - Math.sin(p.angle) * 40, 'smoke', '#ffffff');
  const focus = pointAt(race.track, 0.948 * L, 0);
  return {
    race, screen: 'race', time: 12.4,
    cam: { x: focus.x, y: focus.y, scale: 0.70 },
    ghost: { atS: 0.972 * L, kind: 'boost' },
  };
}

// 2 — THE GRID: Sunny Meadows, eight karts on the grid under the finish
// arch, item crates up the road, countdown running.
function shotGrid() {
  const race = createRace(0, 777);
  race.countT = 2.55;
  race.hand = ['straight', 'curveR', 'boost'];
  race.selected = 1;
  race.ink = 100;
  clearFx();
  const focus = pointAt(race.track, race.track.length - 95, 0);
  return {
    race, screen: 'race', time: 3.1,
    cam: { x: focus.x, y: focus.y, scale: 0.92 },
    ghost: null,
  };
}

// 3 — NEON HARBOUR: final lap, airborne off a laid ramp, a rival
// spinning on oil, shield bubble up, chasing the leader.
function shotHarbor() {
  const race = createRace(2, 424242, { skipCountdown: true });
  const L = race.track.length;
  race.time = 96.8;
  const playerTotal = 2 * L + 0.438 * L;
  poseKart(race, race.player, playerTotal, 0.05, 455);
  race.player.airT = 0.62;
  race.player.boostT = 1.2;
  race.player.coins = 23;
  race.player.item = 'magnet';
  race.player.magnetT = 4;
  race.player.tilesLaid = 17;
  race.player.perfects = 11;
  poseKart(race, race.karts[1], playerTotal + 165, -0.35, 330);
  const rest = [84, 168, 256, 348, 446, 548];
  race.karts.slice(2).forEach((kart, i) => {
    poseKart(race, kart, playerTotal - rest[i], [0.5, -0.55, 0.2, -0.3, 0.65, -0.6][i], 312 - i * 6);
  });
  race.karts[2].spinT = 0.8;
  race.karts[3].shieldT = 5;
  race.karts[1].boostT = 0.7;
  race.gaps[2].placed = { kind: 'ramp', quality: 'perfect', fresh: 0.9 };
  race.gaps[1].placed = { kind: 'curveL', quality: 'perfect', fresh: 0 };
  race.oils.push({ s: race.karts[2].s - 30, lane: race.karts[2].lane, owner: 0, age: 3 });
  race.hand = ['curveR', 'straight', 'boost'];
  race.selected = 0;
  race.ink = 41;
  race.message = 'FINAL LAP — lay it like you mean it!';
  race.messageT = 2;
  clearFx();
  const p = pointAt(race.track, race.player.s, race.player.lane);
  spawnFx(p.x, p.y + 26, 'spark', '#7df9ff');
  spawnFloater(p.x, p.y - 84, 'PERFECT LAUNCH!', '#7df9ff');
  const focus = pointAt(race.track, race.player.s + 150, 0);
  return {
    race, screen: 'race', time: 21.7,
    cam: { x: focus.x, y: focus.y, scale: 0.82 },
    ghost: { gapId: 3, kind: 'curveR' },
  };
}

// 4 — RESULTS: the podium, stars, standings and the story of the race,
// confetti still falling over the finish straight.
function shotResults() {
  const race = createRace(0, 99, { skipCountdown: true });
  const L = race.track.length;
  race.time = 78.4;
  const finishOrder = [0, 3, 1, 5, 2, 6, 4, 7];
  finishOrder.forEach((kartId, place) => {
    const kart = race.karts[kartId];
    poseKart(race, kart, 3 * L + 140 - place * 46, [-0.3, 0.4, -0.55, 0.15, 0.6, -0.15, 0.5, -0.65][place], 260);
    kart.finished = true;
    kart.finishTime = 78.4 + place * 1.35;
    kart.lap = 3;
  });
  race.player.coins = 26;
  race.player.tilesLaid = 15;
  race.player.perfects = 10;
  race.player.bestChain = 4;
  race.phase = 'finished';
  race.finalStandings = standings(race);
  clearFx();
  const arch = pointAt(race.track, 30, 0);
  spawnFx(arch.x, arch.y - 60, 'confetti');
  spawnFx(arch.x - 190, arch.y - 30, 'confetti');
  spawnFx(arch.x + 190, arch.y - 30, 'confetti');
  const championship = { points: {}, races: 1 };
  race.finalStandings.forEach((kart, i) => { championship.points[kart.id] = POINTS_TABLE[i]; });
  return {
    race, screen: 'results', time: 8.2, championship,
    cam: { x: arch.x, y: arch.y, scale: 0.72 },
    ghost: null,
  };
}

export function setupShot(n) {
  switch (n) {
    case 2: return shotGrid();
    case 3: return shotHarbor();
    case 4: return shotResults();
    default: return shotCover();
  }
}
