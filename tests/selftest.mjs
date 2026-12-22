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
  LAPS, GAP_LEN, INK_COST, POINTS_TABLE,
  PORTAL_PAD_JUMP, PORTAL_GAP_JUMP,
} from '../game/src/sim.js';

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
check('three tracks', TRACKS.length === 3);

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
for (let t = 0; t < 3; t++) {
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
