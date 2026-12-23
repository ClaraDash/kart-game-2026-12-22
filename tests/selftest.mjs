// selftest.mjs — Lay the Road 《铺路狂飙》 played by Node.
// Covers tile placement legality, gap quality, ink/cooldown, hand refill,
// rotation, off-road + rescue, laps, AI finishing a full race, item
// effects, oil/shield, position sorting, rubber-banding bounds, coin
// collection, drift chains, stars/points and seed determinism.
// Run: node tests/selftest.mjs

import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRng } from '../game/src/rng.js';
import { TRACKS, buildTrack, pointAt, lapDelta, TILE_KINDS } from '../game/src/tracks.js';
import {
  createRace, stepRace, placeTile, rotateTile, useItem, grantItem,
  standings, playerPosition, nextGap, tileQuality, starsFor,
  ghostAt, bestLapTime, rollWeather, inkRegenRate, WEATHER,
  comboMult, comboInkRefund, COMBO_MAX_MULT, COMBO_WINDOW,
  LAPS, GAP_LEN, INK_COST, POINTS_TABLE,
  PORTAL_PAD_JUMP, PORTAL_GAP_JUMP,
} from '../game/src/sim.js';
import {
  RIVALS, DRIVERS, PLAYER_ID, CUP_ROUNDS, CUP_POINTS, pointsForPosition,
  bonusForRound, createCup, recordRound, standings as cupStandings, aliveDrivers,
  pointsStillAvailable, trophyFor, cupHeadline, simulateRivalStats,
  serializeCup, parseCup, loadCup, saveCup, maxRoundScore,
} from '../game/src/cup.js';
import {
  PAINTS, STICKERS, WINGS, TYRES, DIALS, POINT_POOL, MAX_PER_DIAL,
  BASE_TUNING, tuningTotal, pointsLeft, validateTuning, adjustTuning,
  effectFor, describeBuild, emptyStats, recordStats, isUnlocked,
  unlockedPaints, unlockProgress, createGarage, validateGarage,
  serializeGarage, parseGarage, loadGarage, saveGarage, choosePaint,
  choosePart, drawGarageKart,
} from '../game/src/garage.js';

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.error(`FAIL: ${name}`); }
}
const near = (a, b, eps) => Math.abs(a - b) <= eps;

// ---- rng ------------------------------------------------------------------
{
  const a = makeRng(42), b = makeRng(42);
  check('rng deterministic', a.next() === b.next() && a.int(1, 9) === b.int(1, 9));
  const r = makeRng(7);
  let inRange = true;
  for (let i = 0; i < 500; i++) { const v = r.range(-2, 3); if (v < -2 || v >= 3) inRange = false; }
  check('rng range bounds', inRange);
}

// ---- tracks ---------------------------------------------------------------
for (const def of TRACKS) {
  const track = buildTrack(def);
  check(`${def.id}: lap length sane`, track.length > 3000 && track.length < 7000);
  const start = pointAt(track, 0, 0);
  const wrapped = pointAt(track, track.length, 0);
  check(`${def.id}: loop closes`, near(start.x, wrapped.x, 2) && near(start.y, wrapped.y, 2));
  const left = pointAt(track, 400, -1), right = pointAt(track, 400, 1);
  check(`${def.id}: lanes offset`, Math.hypot(left.x - right.x, left.y - right.y) > 90);
  check(`${def.id}: gaps want real tiles`,
    def.gaps.every(([, want]) => TILE_KINDS.includes(want)));
  check(`${def.id}: gap fractions ordered`,
    def.gaps.every(([f], i) => i === 0 || f > def.gaps[i - 1][0]));
  check(`${def.id}: lapDelta wraps`, near(lapDelta(track, 10, track.length - 10), -20, 0.01));
}
check('four tracks', TRACKS.length === 4);
check('volcano: nine gaps a lap', TRACKS[3].id === 'volcano' &&
  TRACKS[3].gaps.length === 9 && TRACKS[3].difficulty === 4);
check('volcano: lava theme + straight gap', TRACKS[3].decor === 'volcano' &&
  TRACKS[3].gaps.some(([, want]) => want === 'straight'));

// ---- tile quality matrix ----------------------------------------------------
check('quality: exact match perfect', tileQuality('curveL', 'curveL') === 'perfect');
check('quality: boost on bend launches', tileQuality('curveL', 'boost') === 'launch');
check('quality: ramp on straight launches', tileQuality('straight', 'ramp') === 'launch');
check('quality: wrong-way bend wobbles', tileQuality('curveL', 'curveR') === 'wobble');
check('quality: straight on boost gap plain', tileQuality('boost', 'straight') === 'plain');
check('quality: bend on straight rough', tileQuality('straight', 'curveR') === 'rough');
check('quality: straight on bend rough', tileQuality('curveR', 'straight') === 'rough');

// ---- race setup -------------------------------------------------------------
{
  const race = createRace(0, 123);
  check('eight karts', race.karts.length === 8);
  check('player on grid slot 3', race.player.gridSlot === 2);
  check('hand of three tiles', race.hand.length === 3 &&
    race.hand.every((k) => TILE_KINDS.includes(k)));
  check('countdown first', race.phase === 'countdown');
  check('gaps match track def', race.gaps.length === TRACKS[0].gaps.length);
  check('item boxes exist', race.boxes.length >= 9);
  check('coins exist', race.coins.length >= 12);
  for (let i = 0; i < 60 * 6; i++) stepRace(race, 1 / 60, {});
  check('countdown reaches GO', race.phase === 'race');
  check('karts moving after GO', race.player.speed > 100);
}

// ---- placement legality -------------------------------------------------------
{
  const race = createRace(0, 555, { skipCountdown: true });
  const gap = nextGap(race);
  check('next gap found', !!gap);
  // too far away at the start line? first gap is within reach on meadows;
  // force the player far past it to test reach rejection
  race.player.s = gap.sStart + 400;
  race.player.total = gap.sStart + 400;
  race.hand[0] = gap.want;
  const far = placeTile(race, 0, gap.id);
  check('placement behind rejected', !far.ok);
  // back into range
  race.player.s = gap.sStart - 500;
  race.player.total = gap.sStart - 500;
  race.cooldown = 0; race.ink = 100;
  const ok = placeTile(race, 0, gap.id);
  check('placement in range ok', ok.ok && ok.quality === 'perfect');
  check('gap now filled', !!gap.placed);
  check('ink spent', race.ink === 100 - INK_COST);
  check('hand refilled', TILE_KINDS.includes(race.hand[0]));
  check('cooldown started', race.cooldown > 0);
  const again = placeTile(race, 1, gap.id);
  check('double-fill rejected (cooldown first)', !again.ok);
  race.cooldown = 0;
  const again2 = placeTile(race, 1, gap.id);
  check('double-fill rejected (filled)', !again2.ok && again2.reason === 'filled');
  race.ink = INK_COST - 1;
  const other = race.gaps.find((g) => !g.placed);
  race.player.s = other.sStart - 400; race.player.total = other.sStart - 400;
  const broke = placeTile(race, 1, other.id);
  check('insufficient ink rejected', !broke.ok && broke.reason === 'ink');
  // free pads: only boost/ramp, not inside a gap
  race.ink = 100; race.cooldown = 0;
  race.hand[2] = 'straight';
  const badPad = placeTile(race, 2, null, race.player.s + 300);
  check('straight pad rejected', !badPad.ok && badPad.reason === 'pad-kind');
  race.hand[2] = 'boost';
  const pad = placeTile(race, 2, null, race.player.s + 300);
  check('boost pad laid', pad.ok && race.pads.length === 1);
  race.cooldown = 0; race.hand[2] = 'ramp';
  const inGapPad = placeTile(race, 2, null, other.sStart + GAP_LEN / 2);
  check('pad inside gap rejected', !inGapPad.ok);
  // rotation flips bends only
  race.hand[0] = 'curveL';
  check('rotate flips left to right', rotateTile(race, 0) && race.hand[0] === 'curveR');
  race.hand[0] = 'boost';
  check('rotate ignores boost', !rotateTile(race, 0) && race.hand[0] === 'boost');
}

{
  // next-gap wraps correctly once a gap is behind you
  const race = createRace(0, 111, { skipCountdown: true });
  race.player.s = race.gaps[0].sStart + GAP_LEN + 30;
  race.player.total = race.player.s;
  check('next gap after passing one is the following gap',
    nextGap(race).id === race.gaps[1].id);
}

// ---- crossing outcomes ---------------------------------------------------------
function crossGapWith(kindOrNull, want) {
  const race = createRace(0, 999, { skipCountdown: true });
  const gap = race.gaps[0];
  gap.want = want;
  race.player.total = gap.sStart - 130;
  race.player.s = gap.sStart - 130;
  race.player.speed = 310;
  race.player.lane = race.player.laneTarget = 0;
  if (kindOrNull) {
    race.hand[0] = kindOrNull; race.ink = 100; race.cooldown = 0;
    placeTile(race, 0, gap.id);
  }
  let sawOffroad = false;
  for (let i = 0; i < 60 * 3; i++) {
    stepRace(race, 1 / 60, {});
    if (race.player.offroad) sawOffroad = true;
    if (race.player.s > gap.sStart + GAP_LEN + 60) break;
  }
  return { race, sawOffroad };
}
{
  const perfect = crossGapWith('curveR', 'curveR');
  check('perfect bend boosts', perfect.race.player.boostT > 0);
  check('perfect bend starts drift chain', perfect.race.player.driftChain === 1);
  check('perfect counted', perfect.race.player.perfects === 1);
  const wobble = crossGapWith('curveL', 'curveR');
  check('wrong bend wobbles, no chain',
    wobble.race.player.driftChain === 0 && wobble.race.player.speed < 310);
  const none = crossGapWith(null, 'straight');
  check('no tile = off-road', none.sawOffroad);
  check('off-road slows hard then rescues',
    none.race.player.s > none.race.gaps[0].sStart + GAP_LEN);
  const ramp = crossGapWith('ramp', 'ramp');
  check('perfect ramp launches', ramp.race.events.some((e) => e.type === 'launch') ||
    ramp.race.player.boostT > 0);
}

// ---- drift chain builds ---------------------------------------------------------
{
  const race = createRace(1, 314, { skipCountdown: true });
  // lay perfect bends into the first two curve gaps and drive through both
  const curveGaps = race.gaps.filter((g) => g.want === 'curveL' || g.want === 'curveR');
  race.player.total = curveGaps[0].sStart - 200;
  race.player.s = curveGaps[0].sStart - 200;
  race.player.speed = 320;
  let laid = 0;
  for (let i = 0; i < 60 * 40 && race.player.bestChain < 2; i++) {
    const gap = nextGap(race);
    if (gap) {
      const d = lapDelta(race.track, race.player.s, gap.sStart);
      if (d > 60 && d < 800) {
        race.hand[0] = gap.want; race.ink = 100; race.cooldown = 0;
        if (placeTile(race, 0, gap.id).ok &&
          (gap.want === 'curveL' || gap.want === 'curveR')) laid++;
      }
    }
    stepRace(race, 1 / 60, {});
  }
  check('two perfect bends laid', laid >= 2);
  check('drift chain reached 2', race.player.bestChain >= 2);
}

// ---- items ---------------------------------------------------------------------
{
  const race = createRace(0, 2024, { skipCountdown: true });
  race.player.item = 'berry';
  check('berry boosts', useItem(race, race.player) && race.player.boostT > 2);
  check('item consumed', race.player.item === null);
  check('no item, no use', !useItem(race, race.player));
  race.player.item = 'shield';
  useItem(race, race.player);
  check('shield up', race.player.shieldT > 0);
  race.player.item = 'magnet';
  useItem(race, race.player);
  check('magnet up', race.player.magnetT > 0);
  const oilsBefore = race.oils.length;
  race.player.item = 'oil';
  useItem(race, race.player);
  check('oil dropped behind', race.oils.length === oilsBefore + 1);
  // comeback weighting: last place draws from the berry-heavy end
  race.karts.forEach((k, i) => { k.total = i === 0 ? 0 : 1000 + i; k.item = null; });
  const draws = new Set();
  for (let i = 0; i < 40; i++) draws.add(grantItem(race, race.player));
  check('last place gets comeback items', draws.has('berry'));
  check('position computed', playerPosition(race) === 8);
}

// ---- oil spin + shield pop -------------------------------------------------------
{
  const race = createRace(0, 808, { skipCountdown: true });
  race.player.total = 1000; race.player.s = 1000; race.player.speed = 310;
  race.player.lane = race.player.laneTarget = 0;
  race.oils.push({ s: 1120, lane: 0, owner: 3, age: 5 });
  for (let i = 0; i < 60 * 2 && race.player.spinT <= 0; i++) stepRace(race, 1 / 60, {});
  check('oil spins the player once', race.player.spinT > 0 || race.player.invulnT > 0);

  const race2 = createRace(0, 809, { skipCountdown: true });
  race2.player.total = 1000; race2.player.s = 1000; race2.player.speed = 310;
  race2.player.lane = race2.player.laneTarget = 0;
  race2.player.shieldT = 6;
  race2.oils.push({ s: 1120, lane: 0, owner: 3, age: 5 });
  for (let i = 0; i < 60 * 2; i++) stepRace(race2, 1 / 60, {});
  check('shield pops instead of spin', race2.player.spinT === 0 && race2.player.shieldT === 0);
}

// ---- coins + magnet ---------------------------------------------------------------
{
  const race = createRace(0, 606, { skipCountdown: true });
  const coin = race.coins[0];
  race.player.total = coin.s - 200; race.player.s = coin.s - 200;
  race.player.speed = 310;
  race.player.lane = race.player.laneTarget = coin.lane;
  for (let i = 0; i < 60 * 2 && race.player.coins === 0; i++) stepRace(race, 1 / 60, {});
  check('coin collected on the line', race.player.coins >= 1);
  const race2 = createRace(0, 607, { skipCountdown: true });
  const coin2 = race2.coins[0];
  race2.player.total = coin2.s - 240; race2.player.s = coin2.s - 240;
  race2.player.speed = 310;
  race2.player.lane = race2.player.laneTarget = -coin2.lane - 0.4;
  race2.player.magnetT = 6;
  for (let i = 0; i < 60 && race2.player.coins === 0; i++) stepRace(race2, 1 / 60, {});
  check('magnet pulls distant coins', race2.player.coins >= 1);
}

// ---- full race: AI finishes, laps count, standings sort ---------------------------
function autoPlay(trackIndex, seed) {
  const race = createRace(trackIndex, seed, { skipCountdown: true });
  let guard = 0;
  while (race.phase !== 'finished' && guard++ < 60 * 300) {
    const gap = nextGap(race);
    if (gap) {
      const d = lapDelta(race.track, race.player.s, gap.sStart);
      if (d > 40 && d < 700) {
        let idx = race.hand.indexOf(gap.want);
        if (idx < 0) {
          idx = race.hand.findIndex((k) => k === 'curveL' || k === 'curveR');
          if (idx >= 0 && (gap.want === 'curveL' || gap.want === 'curveR')) rotateTile(race, idx);
          else idx = 0;
        }
        placeTile(race, idx, gap.id);
      }
    }
    if (race.player.item && race.rng.chance(0.02)) useItem(race, race.player);
    stepRace(race, 1 / 60, { laneDir: 0 });
    race.events.length = 0;
  }
  return race;
}
for (let t = 0; t < TRACKS.length; t++) {
  const race = autoPlay(t, 1000 + t);
  check(`track ${t}: race finishes`, race.phase === 'finished');
  check(`track ${t}: player ran ${LAPS} laps`,
    race.player.total >= LAPS * race.track.length);
  check(`track ${t}: final standings of 8`, race.finalStandings?.length === 8);
  check(`track ${t}: finish times ordered`,
    race.finalStandings.every((k, i, arr) => i === 0 || arr[i - 1].finishTime <= k.finishTime + 0.001));
  check(`track ${t}: tiles were laid`, race.player.tilesLaid >= 8);
  check(`track ${t}: race time sane`, race.time > 35 && race.time < 240);
}
{
  // idle player: rivals still finish their race (rubber band keeps them honest)
  const race = createRace(0, 4711, { skipCountdown: true });
  for (let i = 0; i < 60 * 150; i++) { stepRace(race, 1 / 60, {}); race.events.length = 0; }
  const aiFinished = race.karts.slice(1).filter((k) => k.finished).length;
  check('AI rivals finish even if player idles', aiFinished >= 5);
  const order = standings(race);
  check('standings leader is a finisher or furthest', order[0].total >= order[7].total);
}

// ---- stars, points, determinism ----------------------------------------------------
check('stars: win = 3', starsFor(1) === 3);
check('stars: podium = 2', starsFor(2) === 2 && starsFor(3) === 2);
check('stars: finish = 1', starsFor(8) === 1);
check('points table sums', POINTS_TABLE.reduce((a, b) => a + b, 0) === 39);
{
  const a = autoPlay(0, 20261222);
  const b = autoPlay(0, 20261222);
  check('same seed, same race',
    near(a.player.finishTime, b.player.finishTime, 0.001) &&
    a.finalStandings.map((k) => k.id).join() === b.finalStandings.map((k) => k.id).join());
  const c = autoPlay(0, 12345);
  check('different seed, different race',
    !near(a.player.finishTime, c.player.finishTime, 0.001) ||
    a.finalStandings.map((k) => k.id).join() !== c.finalStandings.map((k) => k.id).join());
}

// ---- portal tiles ------------------------------------------------------------------
check('portal is a real tile kind', TILE_KINDS.includes('portal'));
check('every circuit has a portal-wanting gap',
  TRACKS.every((def) => def.gaps.some(([, want]) => want === 'portal')));
check('quality: portal on portal gap perfect', tileQuality('portal', 'portal') === 'perfect');
check('quality: portal on bend blinks', tileQuality('curveL', 'portal') === 'portal');
check('quality: straight on portal gap plain', tileQuality('portal', 'straight') === 'plain');
{
  // portal laid in a gap blinks the player clean over it
  const race = createRace(0, 60606, { skipCountdown: true });
  const gap = race.gaps[0];                    // meadows wants a portal here
  check('first meadows gap wants portal', gap.want === 'portal');
  race.player.total = gap.sStart - 130;
  race.player.s = gap.sStart - 130;
  race.player.speed = 310;
  race.hand[0] = 'portal'; race.ink = 100; race.cooldown = 0;
  const laid = placeTile(race, 0, gap.id);
  check('portal laid in gap', laid.ok && laid.quality === 'perfect');
  const before = race.player.total;
  for (let i = 0; i < 60 * 2 && race.player.portalsUsed === 0; i++)
    stepRace(race, 1 / 60, {});
  check('portal gap blinked over', race.player.portalsUsed === 1 &&
    race.player.total > before + PORTAL_GAP_JUMP);
  check('perfect portal counted', race.player.perfects === 1);
  check('portal event fired', race.events.some((e) => e.type === 'portal'));
}
{
  // portal as a free pad: player blinks, and a rival crossing it does too
  const race = createRace(0, 70707, { skipCountdown: true });
  race.player.total = 1000; race.player.s = 1000; race.player.speed = 310;
  race.hand[0] = 'portal'; race.ink = 100; race.cooldown = 0;
  const pad = placeTile(race, 0, null, 1300);
  check('portal pad laid on plain road', pad.ok && race.pads[0].kind === 'portal');
  for (let i = 0; i < 60 * 3 && race.player.portalsUsed === 0; i++)
    stepRace(race, 1 / 60, {});
  check('portal pad blinked player', race.player.portalsUsed === 1 &&
    race.player.total > 1300 + PORTAL_PAD_JUMP - 60);
  const rival = race.karts[1];
  rival.total = 1250; rival.s = 1250; rival.speed = 310; rival.lane = rival.laneTarget = 0;
  for (let i = 0; i < 60 * 2 && rival.portalsUsed === 0; i++)
    stepRace(race, 1 / 60, {});
  check('portal pad helps rivals too', rival.portalsUsed === 1);
}
{
  // portal tiles actually turn up in the hand over time
  const race = createRace(1, 80808, { skipCountdown: true });
  let seen = 0;
  for (let i = 0; i < 400; i++) {
    race.hand[0] = 'straight';
    race.ink = 100; race.cooldown = 0;
    const gap = race.gaps.find((g) => !g.placed) ?? race.gaps[0];
    gap.placed = null;
    race.player.s = gap.sStart - 400; race.player.total = gap.sStart - 400;
    if (placeTile(race, 0, gap.id).ok && race.hand[0] === 'portal') seen++;
  }
  check('portal tiles are drawn sometimes', seen > 0);
}

// ---- lap weather ---------------------------------------------------------------------
{
  const race = createRace(0, 90909, { skipCountdown: true });
  check('lap 1 weather rolled', !!WEATHER[race.weather.kind] &&
    race.weatherLog.length === 1 && race.weatherLog[0].lap === 1);
  const kinds = new Set();
  for (let lap = 2; lap <= 40; lap++) kinds.add(rollWeather(race, lap, { quiet: true }));
  check('weather roll covers multiple kinds', kinds.size >= 3);
  check('weather log grows per lap', race.weatherLog.length === 40);
  race.weather = { kind: 'inkfountain', lap: 2 };
  check('ink fountain regen 2.6x', near(inkRegenRate(race), 39, 0.01));
  race.ink = 0;
  stepRace(race, 1 / 60, {});
  check('ink fountain refills fast in sim', race.ink > 0.6);
  race.weather = { kind: 'calm', lap: 2 };
  check('calm regen is base rate', near(inkRegenRate(race), 15, 0.01));
}
{
  // tailwind lifts top speed; oil rain drops slicks ahead of the leader
  const calm = createRace(0, 11111, { skipCountdown: true });
  calm.weather = { kind: 'calm', lap: 1 };
  calm.player.total = 500; calm.player.s = 500; calm.player.speed = 318;
  const windy = createRace(0, 11111, { skipCountdown: true });
  windy.weather = { kind: 'tailwind', lap: 1 };
  windy.player.total = 500; windy.player.s = 500; windy.player.speed = 318;
  for (let i = 0; i < 60 * 4; i++) { stepRace(calm, 1 / 60, {}); stepRace(windy, 1 / 60, {}); }
  check('tailwind kart travels further', windy.player.total > calm.player.total + 40);

  const rainy = createRace(0, 12121, { skipCountdown: true });
  rainy.weather = { kind: 'oilrain', lap: 1 };
  rainy.weatherT = 0.01;
  const oilsBefore = rainy.oils.length;
  for (let i = 0; i < 60 * 2; i++) stepRace(rainy, 1 / 60, {});
  check('oil rain drops slicks', rainy.oils.length > oilsBefore &&
    rainy.oils.some((o) => o.rain));
}

// ---- best-lap ghost --------------------------------------------------------------------
{
  const race = createRace(0, 13131, { skipCountdown: true });
  check('no ghost before first lap', ghostAt(race) === null && race.ghost.delta === null);
  // drive a full lap with the auto road crew, then check the ghost exists
  let guard = 0;
  while (race.player.lap < 2 && guard++ < 60 * 120) {
    const gap = nextGap(race);
    if (gap) {
      const d = lapDelta(race.track, race.player.s, gap.sStart);
      if (d > 40 && d < 700) {
        let idx = race.hand.indexOf(gap.want);
        if (idx < 0) idx = race.hand.indexOf('portal');
        if (idx < 0) idx = 0;
        placeTile(race, idx, gap.id);
      }
    }
    stepRace(race, 1 / 60, {});
    race.events.length = 0;
  }
  check('lap 1 banked', race.lapTimes.length === 1 && race.lapTimes[0] > 5);
  check('best lap recorded', near(bestLapTime(race), race.lapTimes[0], 0.001));
  check('ghost crowned from lap 1', !!race.ghost.best &&
    race.ghost.best.samples.length > 50);
  check('weather re-rolled for lap 2',
    race.weather.lap === 2 && race.weatherLog.length === 2);
  // a few seconds into lap 2 the ghost is on track with a live delta
  for (let i = 0; i < 60 * 3; i++) stepRace(race, 1 / 60, {});
  const at = ghostAt(race);
  check('ghost on track in lap 2', !!at && at.s >= 0 && at.s < race.track.length);
  check('ghost delta is live', typeof race.ghost.delta === 'number' &&
    Math.abs(race.ghost.delta) < race.track.length / 2);
  check('recording the new lap', race.ghost.recording.length > 10);
}
{
  // a faster second lap beats (and replaces) the ghost
  const race = autoPlay(0, 14141);
  check('full race banks three laps', race.lapTimes.length === 3);
  check('ghost exists after full race', !!race.ghost.best);
  check('best lap is the minimum lap',
    near(bestLapTime(race), Math.min(...race.lapTimes), 0.001));
  check('weather logged for all laps', race.weatherLog.length === 3);
  check('results stats present',
    typeof race.player.portalsUsed === 'number' &&
    typeof race.ghost.beaten === 'number');
}

// ---- championship cup 铺路杯 ---------------------------------------------------------
{
  check('cup: seven named rivals', RIVALS.length === 7 &&
    RIVALS.every((r) => r.name && r.personality && r.catchphrase));
  check('cup: eight drivers with player', DRIVERS.length === 8 &&
    DRIVERS[0].id === PLAYER_ID);
  check('cup: four rounds over four tracks',
    CUP_ROUNDS.length === 4 &&
    new Set(CUP_ROUNDS.map((r) => r.trackIndex)).size === 4 &&
    CUP_ROUNDS[3].trackIndex === 3);
  check('cup: points table descends', CUP_POINTS.length === 8 &&
    CUP_POINTS.every((p, i) => i === 0 || p < CUP_POINTS[i - 1]));
  check('cup: position points', pointsForPosition(1) === 25 &&
    pointsForPosition(8) === 4 && pointsForPosition(9) === 0 &&
    pointsForPosition(0) === 0);
  const bonus = bonusForRound({ bestPerfectStreak: 99, ghostBeaten: true,
    portalsUsed: 99, cleanRace: true, comebackWin: true }, 1);
  check('cup: bonuses capped', bonus.total === 6 + 4 + 6 + 3 + 5);
  check('cup: round 2 portals pay double',
    bonusForRound({ portalsUsed: 2 }, 2).total ===
    2 * bonusForRound({ portalsUsed: 2 }, 1).total);
  check('cup: empty stats earn no bonus', bonusForRound({}, 1).total === 0);
  check('cup: max round score adds up',
    maxRoundScore(1) === 25 + bonus.total);

  let cup = createCup();
  check('cup: fresh cup at round 1', cup.round === 1 && !cup.finished &&
    cupStandings(cup).every((r) => r.points === 0));
  const order = [PLAYER_ID, ...RIVALS.map((r) => r.id)];
  const before = JSON.stringify(cup);
  cup = recordRound(cup, order, { [PLAYER_ID]: { bestPerfectStreak: 4,
    ghostBeaten: true, portalsUsed: 1 } });
  check('cup: recordRound does not mutate input',
    JSON.stringify(createCup()) === before);
  check('cup: winner banks position + bonus',
    cup.totals[PLAYER_ID] === 25 + 4 + 4 + 2 && cup.wins[PLAYER_ID] === 1 &&
    cup.podiums[PLAYER_ID] === 1);
  check('cup: standings leader is player',
    cupStandings(cup)[0].id === PLAYER_ID);
  check('cup: everyone still alive after round 1',
    aliveDrivers(cup).length === 8 && pointsStillAvailable(cup) > 0);
  let threw = false;
  try { recordRound(cup, [PLAYER_ID, PLAYER_ID]); } catch { threw = true; }
  check('cup: duplicate order rejected', threw);

  cup = recordRound(cup, [...order].reverse(),
    simulateRivalStats(2, 42));
  cup = recordRound(cup, order, simulateRivalStats(3, 42));
  check('cup: not finished after three rounds', !cup.finished &&
    cup.round === 4);
  cup = recordRound(cup, order, simulateRivalStats(4, 42));
  check('cup: finished after four rounds', cup.finished &&
    cup.results.length === 4 && !!cup.championId);
  check('cup: champion tops standings',
    cupStandings(cup)[0].id === cup.championId);
  check('cup: no points left when finished',
    pointsStillAvailable(cup) === 0);
  check('cup: trophy tier sane', typeof trophyFor(cup).label === 'string' &&
    trophyFor(cup).tier !== 'none');
  check('cup: headline tells the story', cupHeadline(cup).length > 10);
  check('cup: rival sim deterministic',
    JSON.stringify(simulateRivalStats(2, 9)) ===
    JSON.stringify(simulateRivalStats(2, 9)));

  const roundTrip = parseCup(serializeCup(cup));
  check('cup: save round-trips', roundTrip.finished === cup.finished &&
    roundTrip.totals[PLAYER_ID] === cup.totals[PLAYER_ID] &&
    roundTrip.championId === cup.championId);
  check('cup: corrupt save falls back fresh',
    parseCup('not json{').round === 1 && parseCup(null).results.length === 0);
  const store = new Map();
  const shim = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v) };
  check('cup: storage save/load', saveCup(shim, cup) &&
    loadCup(shim).totals[PLAYER_ID] === cup.totals[PLAYER_ID]);
  check('cup: hostile storage never throws',
    loadCup({ getItem: () => { throw new Error('x'); } }).round === 1 &&
    saveCup({ setItem: () => { throw new Error('x'); } }, cup) === false);
}

// ---- garage 车库 -------------------------------------------------------------------
{
  check('garage: at least eight paints', PAINTS.length >= 8 &&
    PAINTS.every((p) => p.name && p.body && p.unlock.label));
  check('garage: parts catalogues stocked', STICKERS.length >= 5 &&
    WINGS.length >= 4 && TYRES.length >= 4 && DIALS.length === 4);
  check('garage: base tuning spends the pool',
    tuningTotal(BASE_TUNING) === POINT_POOL && pointsLeft(BASE_TUNING) === 0);
  check('garage: base tuning valid', validateTuning(BASE_TUNING).ok);
  check('garage: overspend rejected', !validateTuning(
    { topSpeed: 6, accel: 6, inkRegen: 0, handLuck: 0 }).ok);
  check('garage: dial cap enforced', !validateTuning(
    { topSpeed: MAX_PER_DIAL + 1, accel: 0, inkRegen: 0, handLuck: 0 }).ok);
  check('garage: negative dial rejected', !validateTuning(
    { topSpeed: -1, accel: 3, inkRegen: 2, handLuck: 2 }).ok);
  const leaner = adjustTuning(BASE_TUNING, 'handLuck', -1);
  check('garage: freeing a point works', !!leaner &&
    pointsLeft(leaner) === 1);
  const faster = adjustTuning(leaner, 'topSpeed', 1);
  check('garage: spending the freed point works', !!faster &&
    faster.topSpeed === BASE_TUNING.topSpeed + 1 &&
    tuningTotal(faster) === POINT_POOL);
  check('garage: illegal moves refused',
    adjustTuning(BASE_TUNING, 'topSpeed', 1) === null &&
    adjustTuning(BASE_TUNING, 'warpDrive', 1) === null &&
    adjustTuning({ ...BASE_TUNING, topSpeed: 0, accel: 6, inkRegen: 2,
      handLuck: 2 }, 'topSpeed', -1) === null);
  const fx = effectFor(faster);
  check('garage: tuning effects move the right way',
    fx.topSpeedMul > 1 && fx.handLuckBonus < 0 &&
    near(effectFor(BASE_TUNING).inkRegenMul, 1, 0.001));
  check('garage: build description', describeBuild(faster).length > 10);

  const stats = recordStats(emptyStats(),
    { races: 2, perfects: 12, portals: -5, nonsense: 99 });
  check('garage: stats only grow, junk ignored', stats.races === 2 &&
    stats.perfects === 12 && stats.portals === 0 &&
    stats.nonsense === undefined);
  check('garage: starter paint unlocked day one',
    isUnlocked(PAINTS[0], emptyStats()));
  check('garage: perfects unlock inkwell',
    unlockedPaints(stats).some((p) => p.id === 'inkwell'));
  const gold = PAINTS.find((p) => p.id === 'podium-gold');
  const progress = unlockProgress(gold, stats);
  check('garage: unlock progress reported', progress.need === 3 &&
    progress.have === 0 && !progress.done && progress.fraction === 0);

  let garage = createGarage();
  check('garage: fresh garage valid',
    validateGarage(garage).paintId === PAINTS[0].id);
  check('garage: locked paint refused',
    choosePaint(garage, 'podium-gold') === null);
  garage = { ...garage, stats: recordStats(garage.stats, { races: 1 }) };
  const red = choosePaint(garage, 'kerb-red');
  check('garage: unlocked paint chosen', !!red && red.paintId === 'kerb-red');
  check('garage: parts chosen and validated',
    choosePart(red, 'wing', 'gt').wingId === 'gt' &&
    choosePart(red, 'wing', 'rocket') === null &&
    choosePart(red, 'engine', 'v8') === null);
  const saved = parseGarage(serializeGarage({ ...red, tuning: faster }));
  check('garage: save round-trips', saved.paintId === 'kerb-red' &&
    saved.tuning.topSpeed === faster.topSpeed && saved.stats.races === 1);
  check('garage: corrupt save falls back',
    parseGarage('{oops').paintId === PAINTS[0].id &&
    parseGarage(undefined).tuning.topSpeed === BASE_TUNING.topSpeed);
  check('garage: unearned paint in save stripped',
    validateGarage({ paintId: 'champion-cream', stats: emptyStats() })
      .paintId === PAINTS[0].id);
  check('garage: broken tuning in save reset',
    validateGarage({ tuning: { topSpeed: 99 } }).tuning.topSpeed ===
    BASE_TUNING.topSpeed);
  const store = new Map();
  const shim = { getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v) };
  check('garage: storage save/load', saveGarage(shim, red) &&
    loadGarage(shim).paintId === 'kerb-red');
  // preview painter runs against a stub 2d context without throwing
  let painted = 0;
  const stubCtx = new Proxy({}, { get: (t, k) => {
    if (k === 'canvas') return {};
    return (...args) => { painted++; };
  }, set: () => true });
  drawGarageKart(stubCtx, { ...red, wingId: 'banner', stickerId: 'cat',
    tyreId: 'gold' }, 180, 110, 1);
  check('garage: preview painter draws', painted > 30);
}

// ---- Roadmaster combos ---------------------------------------------------------------
{
  check('combo: multiplier ladder caps at x5',
    comboMult(0) === 0 && comboMult(1) === 1 && comboMult(2) === 2 &&
    comboMult(5) === COMBO_MAX_MULT && comboMult(9) === COMBO_MAX_MULT);
  check('combo: ink refund grows per rung',
    comboInkRefund(1) === 0 && comboInkRefund(2) === 6 &&
    comboInkRefund(3) === 12 && comboInkRefund(4) === 18 &&
    comboInkRefund(5) === 24);
  const layAt = (race, gap, kind) => {
    race.player.s = gap.sStart - 400; race.player.total = gap.sStart - 400;
    race.hand[0] = kind; race.ink = 100; race.cooldown = 0;
    return placeTile(race, 0, gap.id);
  };
  // climb x1 -> x5, cap holds, score + ink refund bank each rung
  const race = createRace(3, 20261223, { skipCountdown: true });
  const refunds = [];
  for (let i = 0; i < 6; i++) {
    const res = layAt(race, race.gaps[i], race.gaps[i].want);
    check(`combo: perfect lay ${i + 1} accepted`, res.ok && res.quality === 'perfect');
    refunds.push(res.combo.refund);
  }
  check('combo: multiplier climbed to cap', race.combo.mult === 5 &&
    race.combo.count === 6 && race.combo.best === 5);
  check('combo: refunds paid per rung', refunds.join() === '0,6,12,18,24,24');
  check('combo: score banks 100 per rung',
    race.combo.score === 100 + 200 + 300 + 400 + 500 + 500);
  check('combo: ink refunded on top of cost',
    race.ink === 100 - INK_COST + 24);
  check('combo: best streak feeds cup stats', race.player.bestStreak === 6);
  check('combo: roadmaster event fired',
    race.events.some((e) => e.type === 'roadmaster' && e.mult === 5));
  // a wrong tile breaks the chain on the spot; best/score survive
  const wrong = layAt(race, race.gaps[6], 'curveL');   // gap wants straight
  check('combo: wrong tile is rough', wrong.ok && wrong.quality === 'rough');
  check('combo: wrong tile breaks chain', race.combo.count === 0 &&
    race.combo.mult === 0 && race.combo.broken === 1);
  check('combo: best and score survive the break',
    race.combo.best === 5 && race.combo.score === 2000);
  // portal blink is neutral: holds the chain without climbing
  const race2 = createRace(3, 777, { skipCountdown: true });
  layAt(race2, race2.gaps[0], race2.gaps[0].want);
  layAt(race2, race2.gaps[1], race2.gaps[1].want);
  check('combo: chain at x2', race2.combo.mult === 2);
  const blink = layAt(race2, race2.gaps[2], 'portal');
  check('combo: portal blink holds chain', blink.quality === 'portal' &&
    race2.combo.count === 2 && race2.combo.mult === 2);
  // bouncing through an unfilled gap breaks the chain
  const race3 = createRace(0, 888, { skipCountdown: true });
  layAt(race3, race3.gaps[1], race3.gaps[1].want);
  layAt(race3, race3.gaps[2], race3.gaps[2].want);
  check('combo: chain built before bare gap', race3.combo.mult === 2);
  const bare = race3.gaps[3];
  race3.player.total = bare.sStart - 130; race3.player.s = bare.sStart - 130;
  race3.player.speed = 310; race3.player.lane = race3.player.laneTarget = 0;
  for (let i = 0; i < 60 * 3 && race3.combo.count > 0; i++)
    stepRace(race3, 1 / 60, {});
  check('combo: unfilled gap breaks chain', race3.combo.count === 0 &&
    race3.events.some((e) => e.type === 'roadmaster-break' &&
      e.reason === 'unfilled-gap'));
  // letting the window run out breaks the chain (timeout)
  const race4 = createRace(0, 999, { skipCountdown: true });
  race4.weather = { kind: 'calm', lap: 1 };
  for (const gap of race4.gaps) layAt(race4, gap, gap.want);
  check('combo: chain live before timeout', race4.combo.count === 5);
  race4.player.total = 100; race4.player.s = 100; race4.player.speed = 300;
  race4.player.lane = race4.player.laneTarget = 0;
  for (let i = 0; i < 60 * (COMBO_WINDOW + 2) && race4.combo.count > 0; i++)
    stepRace(race4, 1 / 60, {});
  check('combo: timeout breaks chain', race4.combo.count === 0 &&
    race4.events.some((e) => e.type === 'roadmaster-break' &&
      e.reason === 'timeout'));
  // volcano is a real, finishable circuit (autoPlay covers all tracks too)
  const volc = autoPlay(3, 1003);
  check('volcano: race finishes', volc.phase === 'finished' &&
    volc.finalStandings?.length === 8);
  check('volcano: combo scored during race', volc.combo.score > 0 &&
    volc.combo.best >= 1);
}

// ---- offline: no network calls in the game -----------------------------------------
{
  const here = dirname(fileURLToPath(import.meta.url));
  const gameDir = join(here, '..', 'game');
  const files = ['index.html', 'style.css',
    ...readdirSync(join(gameDir, 'src')).map((f) => `src/${f}`)];
  let clean = true;
  for (const f of files) {
    const text = readFileSync(join(gameDir, f), 'utf8')
      .replace(/data:[^"]+/g, 'data:');   // inline favicon etc. load nothing
    if (/fetch\(|XMLHttpRequest|WebSocket|https?:\/\//.test(text)) clean = false;
  }
  check('game makes no network requests', clean);
}

console.log(`\nLay the Road selftest: ${passed} passed, ${failed} failed (${passed + failed} checks)`);
process.exit(failed ? 1 : 0);
