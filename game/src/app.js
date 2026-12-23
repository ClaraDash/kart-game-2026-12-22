// app.js — screens, input and the frame loop of Lay the Road 《铺路狂飙》.
//
// Title (with a live demo race behind it) → track cards → countdown →
// race → results → next track, with help and pause overlays. Input is
// the tile hand first: 1/2/3 pick, R flips a bend, click a gap (or
// Space) to lay, A/D nudges the lane, E spends the item. Boost, ramp
// and portal tiles can also be laid on plain road as pads. The mouse
// ghost previews exactly where the selected tile will land; the
// best-lap ghost and lap weather run themselves in the sim and only
// ask this file for banners, sounds and sparkles.

import { createRace, stepRace, placeTile, rotateTile, useItem,
  nextGap, POINTS_TABLE, GAP_LEN, WEATHER, standings } from './sim.js';
import { TRACKS, pointAt, lapDelta } from './tracks.js';
import { drawWorld, cameraFor, spawnFx, spawnFloater, VIEW_W, VIEW_H } from './render.js';
import { drawHud, drawTitle, drawHelp, drawCountdown, drawPause,
  drawResults, handCardRects, trackCardRects } from './hud.js';
import { initSound, playEvent, setEngine, toggleMute, isMuted } from './sound.js';
import { setupShot } from './shots.js';
import { createCupPanel, RIVALS, PLAYER_ID } from './cup.js';
import { createGaragePanel } from './garage.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const ui = {
  screen: 'title',           // title | help | race | results
  trackIndex: 0,
  race: null,                // the player's race (or title demo)
  paused: false,
  mouse: { x: -999, y: -999, seen: false },
  ghost: null,
  lastCam: null,
  finishTimer: 0,
  pointsAwarded: false,
  championship: { points: {}, races: 0 },
  time: 0,
  lastCount: 99,
};

function announce(text) { if (statusEl) statusEl.textContent = text; }

// ---- Championship Cup (C) and Garage (G) panels -----------------------------
// The panels own their state and saves; app.js only lends them the live
// race. Kart order maps onto cup drivers by grid identity: the player
// is PLAYER_ID and the seven rivals take the remaining karts in order.
const cupPanel = createCupPanel({
  getUi: () => ui,
  startRace: (trackIndex) => startRace(trackIndex),
  announce,
  raceOrder: () => {
    if (!ui.race) return null;
    const order = ui.race.finalStandings ?? standings(ui.race);
    let rival = 0;
    return order.map((kart) => (kart.isPlayer ? PLAYER_ID : RIVALS[rival++].id));
  },
  playerStats: () => {
    const race = ui.race;
    if (!race) return {};
    return {
      bestPerfectStreak: race.player.bestStreak ?? race.player.perfects ?? 0,
      ghostBeaten: (race.ghost?.beaten ?? 0) > 0,
      portalsUsed: race.player.portalsUsed ?? 0,
      cleanRace: (race.player.rescues ?? 0) === 0,
      comebackWin: false,
    };
  },
});
const garagePanel = createGaragePanel({ announce });
window.__layTheRoadCup = cupPanel;
window.__layTheRoadGarage = garagePanel;

function startDemo() {
  ui.race = createRace(ui.trackIndex, 1234567, { skipCountdown: true });
  // pose the demo mid-race so the title has a living road behind it
  for (let i = 0; i < 60 * 14; i++) demoStep(1 / 60);
}

function demoStep(dt) {
  const race = ui.race;
  if (!race) return;
  // the demo road crew lays the wanted tile when a gap gets close
  const gap = nextGap(race);
  if (gap) {
    const d = lapDelta(race.track, race.player.s, gap.sStart);
    if (d > 0 && d < 520) {
      let idx = race.hand.indexOf(gap.want);
      if (idx < 0 && (gap.want === 'curveL' || gap.want === 'curveR')) {
        idx = race.hand.findIndex((k) => k === 'curveL' || k === 'curveR');
        if (idx >= 0) rotateTile(race, idx);
      }
      if (idx < 0) idx = race.hand.indexOf('portal');   // blink it instead
      if (idx >= 0) placeTile(race, idx, gap.id);
    }
  }
  // and drops a portal pad on the straight when one is burning a hole
  const portalIdx = race.hand.indexOf('portal');
  if (portalIdx >= 0 && race.cooldown <= 0 && race.rng.chance(0.004))
    placeTile(race, portalIdx, null, race.player.s + 420);
  if (race.player.item && race.rng.chance(0.01)) useItem(race, race.player);
  stepRace(race, dt, { laneDir: Math.sin(ui.time * 0.5) > 0.6 ? 1 : Math.sin(ui.time * 0.5) < -0.6 ? -1 : 0 });
  race.events.length = 0;
  if (race.phase === 'finished') startDemo();
}

function startRace(trackIndex) {
  ui.trackIndex = trackIndex;
  ui.race = createRace(trackIndex, (Date.now() % 2147483647) || 1);
  ui.screen = 'race';
  ui.paused = false;
  ui.finishTimer = 0;
  ui.pointsAwarded = false;
  ui.lastCount = 99;
  const w = WEATHER[ui.race.weather.kind];
  announce(`Race started on ${ui.race.def.name}. Lap 1 weather: ${w.name}. Lay the road under your kart.`);
}

function awardPoints() {
  if (ui.pointsAwarded || !ui.race.finalStandings) return;
  ui.pointsAwarded = true;
  ui.championship.races++;
  ui.race.finalStandings.forEach((kart, i) => {
    ui.championship.points[kart.id] =
      (ui.championship.points[kart.id] ?? 0) + POINTS_TABLE[i];
  });
}

// ---- placement ghost -------------------------------------------------------
function screenToWorld(mx, my) {
  const cam = ui.lastCam;
  if (!cam) return null;
  return {
    x: cam.x + (mx - VIEW_W / 2) / cam.scale,
    y: cam.y + (my - VIEW_H / 2 - 26) / cam.scale,
  };
}

function computeGhost() {
  const race = ui.race;
  if (!race || ui.screen !== 'race' || race.phase !== 'race') return null;
  const kind = race.hand[race.selected];
  const world = ui.mouse.seen ? screenToWorld(ui.mouse.x, ui.mouse.y) : null;
  if (world) {
    // hovering a gap? preview the tile inside it
    for (const gap of race.gaps) {
      if (gap.placed) continue;
      const mid = pointAt(race.track, gap.sStart + GAP_LEN / 2, 0);
      if (Math.hypot(mid.x - world.x, mid.y - world.y) < 165) {
        const d = lapDelta(race.track, race.player.s, gap.sStart);
        if (d > -20 && d < 950) return { gapId: gap.id, kind };
      }
    }
    // boost/ramp/portal pads can land anywhere on plain road ahead
    if (kind === 'boost' || kind === 'ramp' || kind === 'portal') {
      let bestS = null, bestD = 150;
      const samples = race.track.samples;
      for (let i = 0; i < samples.length; i += 3) {
        const s = (i / samples.length) * race.track.length;
        const ahead = lapDelta(race.track, race.player.s, s);
        if (ahead < 60 || ahead > 950) continue;
        const d = Math.hypot(samples[i].x - world.x, samples[i].y - world.y);
        if (d < bestD) { bestD = d; bestS = s; }
      }
      if (bestS !== null) return { atS: bestS, kind };
    }
  }
  // keyboard default: preview into the next gap
  const gap = nextGap(race);
  if (gap) {
    const d = lapDelta(race.track, race.player.s, gap.sStart);
    if (d > -20 && d < 950) return { gapId: gap.id, kind };
  }
  return null;
}

function tryPlace() {
  const race = ui.race;
  if (!race || ui.screen !== 'race' || ui.paused) return;
  const ghost = computeGhost();
  if (!ghost) { playEvent('reject'); return; }
  const result = ghost.gapId !== undefined && ghost.gapId !== null
    ? placeTile(race, race.selected, ghost.gapId)
    : placeTile(race, race.selected, null, ghost.atS);
  if (!result.ok) playEvent('reject');
}

// ---- events → sound & particles -------------------------------------------
function drainEvents() {
  const race = ui.race;
  if (!race) return;
  for (const ev of race.events) {
    const p = pointAt(race.track, race.player.s, race.player.lane);
    switch (ev.type) {
      case 'place': {
        playEvent('place');
        const gap = race.gaps[ev.gapId];
        const gp = pointAt(race.track, gap.sStart + GAP_LEN / 2, 0);
        spawnFx(gp.x, gp.y, ev.kind === 'portal' ? 'portal' : 'spark',
          ev.quality === 'perfect' ? '#ffd23f' : '#ffffff');
        if (ev.quality === 'perfect') spawnFloater(gp.x, gp.y - 74, 'PERFECT FIT!', '#ffd23f');
        if (ev.kind === 'portal') spawnFloater(gp.x, gp.y - 74, '🌀 PORTAL LAID!', '#c084fc');
        break;
      }
      case 'place-pad': playEvent('place-pad'); break;
      case 'roadmaster':
        if (ev.mult >= 2) {
          playEvent('roadmaster', ev.mult);
          spawnFx(p.x, p.y - 30, 'spark', '#ff8c42');
          spawnFloater(p.x, p.y - 92, `🔥 ×${ev.mult} +${ev.refund} INK`, '#ff9f1c');
        }
        break;
      case 'roadmaster-break':
        if (ev.wasMult >= 2) playEvent('roadmaster-break');
        break;
      case 'portal':
        playEvent('launch');
        spawnFx(p.x, p.y, 'portal');
        spawnFloater(p.x, p.y - 84, '🌀 BLINK!', '#c084fc');
        break;
      case 'weather': {
        const w = WEATHER[ev.kind];
        if (ev.lap > 1) {
          playEvent('lap');
          announce(`Lap ${ev.lap} weather: ${w.name}. ${w.blurb}`);
        }
        break;
      }
      case 'oil-rain': playEvent('rough'); break;
      case 'ghost-best':
        playEvent('clean');
        spawnFloater(p.x, p.y - 96, '👻 NEW BEST LAP — GHOST SET!', '#bfefff');
        announce('New best lap. Your ghost will race you next lap.');
        break;
      case 'rotate': playEvent('rotate'); break;
      case 'coin': playEvent('coin'); break;
      case 'item-get': playEvent('item-get'); spawnFloater(p.x, p.y - 70, 'ITEM!', '#ef5da8'); break;
      case 'item-use': if (ev.kart === 0) playEvent('item-use'); break;
      case 'drift': playEvent('drift'); spawnFx(p.x, p.y + 16, 'smoke', '#ffffff'); break;
      case 'boost': playEvent('boost'); break;
      case 'launch': playEvent('launch'); break;
      case 'clean': playEvent('clean'); break;
      case 'rough': playEvent('rough'); break;
      case 'wobble': playEvent('wobble'); break;
      case 'offroad': playEvent('offroad'); spawnFx(p.x, p.y, 'smoke', '#c9a13f'); break;
      case 'spin': if (ev.kart === 0) playEvent('spin'); break;
      case 'shield-pop': playEvent('shield-pop'); break;
      case 'lap': playEvent('lap'); break;
      case 'go': playEvent('go'); break;
      case 'finish':
        if (ev.kart === 0) {
          playEvent('finish');
          spawnFx(p.x, p.y - 50, 'confetti');
          spawnFx(p.x - 150, p.y - 20, 'confetti');
          spawnFx(p.x + 150, p.y - 20, 'confetti');
        }
        break;
      default: break;
    }
  }
  race.events.length = 0;
}

// ---- input ------------------------------------------------------------------
const keys = new Set();
window.addEventListener('keydown', (e) => {
  initSound();
  const key = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(key);
  if (key === 'm') { toggleMute(); return; }
  if (key === 'c') { garagePanel.close(); cupPanel.toggle(); return; }
  if (key === 'g') { cupPanel.close(); garagePanel.toggle(); return; }
  if (cupPanel.isOpen() || garagePanel.isOpen()) {
    if (key === 'escape') { cupPanel.close(); garagePanel.close(); }
    return;
  }
  if (ui.screen === 'title') {
    if (key === 'enter') { playEvent('click'); startRace(ui.trackIndex); }
    else if (key === 'h') ui.screen = 'help';
    else if (key === 'arrowleft' || key === 'a') {
      ui.trackIndex = (ui.trackIndex + TRACKS.length - 1) % TRACKS.length; startDemo();
    } else if (key === 'arrowright' || key === 'd') {
      ui.trackIndex = (ui.trackIndex + 1) % TRACKS.length; startDemo();
    }
    return;
  }
  if (ui.screen === 'help') {
    if (key === 'enter' || key === 'escape' || key === 'h') ui.screen = 'title';
    return;
  }
  if (ui.screen === 'results') {
    if (key === 'enter') startRace((ui.trackIndex + 1) % TRACKS.length);
    else if (key === 'r') startRace(ui.trackIndex);
    else if (key === 'escape') { ui.screen = 'title'; startDemo(); }
    return;
  }
  // race screen
  const race = ui.race;
  if (key === 'p' || key === 'escape') { ui.paused = !ui.paused; return; }
  if (ui.paused) return;
  if (key === '1' || key === '2' || key === '3') race.selected = Number(key) - 1;
  else if (key === 'r') rotateTile(race);
  else if (key === ' ') tryPlace();
  else if (key === 'e' || key === 'shift') useItem(race, race.player);
  else if (key === 'h') { ui.paused = true; }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * VIEW_W,
    y: (e.clientY - rect.top) / rect.height * VIEW_H,
  };
}
canvas.addEventListener('mousemove', (e) => {
  const p = canvasPos(e);
  ui.mouse = { x: p.x, y: p.y, seen: true };
});
canvas.addEventListener('mousedown', (e) => {
  initSound();
  const p = canvasPos(e);
  ui.mouse = { x: p.x, y: p.y, seen: true };
  if (ui.screen === 'title') {
    const rects = trackCardRects();
    const idx = rects.findIndex((r) =>
      p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
    if (idx >= 0) { playEvent('click'); startRace(idx); }
    return;
  }
  if (ui.screen === 'help') { ui.screen = 'title'; return; }
  if (ui.screen === 'results') return;
  if (ui.paused) { ui.paused = false; return; }
  const cards = handCardRects();
  const cardIdx = cards.findIndex((r) =>
    p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y - 16 && p.y <= r.y + r.h);
  if (cardIdx >= 0) {
    if (ui.race.selected === cardIdx) rotateTile(ui.race, cardIdx);
    else ui.race.selected = cardIdx;
    return;
  }
  tryPlace();
});
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const t = e.touches[0];
  canvas.dispatchEvent(new MouseEvent('mousedown', { clientX: t.clientX, clientY: t.clientY }));
}, { passive: false });

// ---- frame loop ---------------------------------------------------------------
let lastTs = performance.now();
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  ui.time += dt;
  if (ui.screen === 'title' || ui.screen === 'help') {
    demoStep(dt);
    const cam = cameraFor(ui.race, 0.6);
    ui.lastCam = cam;
    drawWorld(ctx, ui.race, { time: ui.time, dt, cam });
    if (ui.screen === 'title')
      drawTitle(ctx, { time: ui.time, trackIndex: ui.trackIndex, championship: ui.championship });
    else drawHelp(ctx);
    setEngine(0, false);
    return;
  }
  const race = ui.race;
  if (!ui.paused && ui.screen === 'race') {
    const laneDir = (keys.has('a') || keys.has('arrowleft') ? -1 : 0) +
      (keys.has('d') || keys.has('arrowright') ? 1 : 0);
    if (race.phase === 'countdown') {
      const n = Math.ceil(race.countT);
      if (n !== ui.lastCount && n >= 1 && n <= 3) { ui.lastCount = n; playEvent('count'); }
    }
    stepRace(race, dt, { laneDir });
    drainEvents();
    // drift smoke while boosting through a bend
    if (race.player.boostT > 0 && race.player.driftChain > 0 && Math.random() < 0.5) {
      const p = pointAt(race.track, race.player.s - 26, race.player.lane);
      spawnFx(p.x, p.y, 'smoke', '#ffffff');
    }
    // portal shimmer while the blink boost lasts
    if (race.player.portalsUsed > 0 && race.player.airT > 0.3 && Math.random() < 0.6) {
      const p = pointAt(race.track, race.player.s, race.player.lane);
      spawnFx(p.x, p.y, 'portal');
    }
    if (race.phase === 'finished') {
      ui.finishTimer += dt;
      if (ui.finishTimer > 1.7) {
        awardPoints();
        ui.screen = 'results';
        announce('Race finished. Results shown.');
      }
    }
  }
  const zoom = race.phase === 'countdown' ? 0.74 : 0.88;
  const cam = cameraFor(race, zoom);
  ui.lastCam = cam;
  ui.ghost = ui.paused ? null : computeGhost();
  drawWorld(ctx, race, { time: ui.time, dt: ui.paused ? 0 : dt, cam, ghost: ui.ghost });
  if (ui.screen !== 'results') drawHud(ctx, race, { time: ui.time, muted: isMuted() });
  if (race.phase === 'countdown') drawCountdown(ctx, race);
  if (ui.paused) drawPause(ctx);
  if (ui.screen === 'results')
    drawResults(ctx, race, { championship: ui.championship });
  setEngine(Math.min(1, race.player.speed / 470),
    ui.screen === 'race' && !ui.paused && race.phase === 'race');
}

// ---- boot: screenshot presets or the live game -------------------------------
const shotParam = new URLSearchParams(location.search).get('shot');
if (shotParam) {
  document.body.classList.add('shot');
  const shot = setupShot(Number(shotParam) || 1);
  ui.race = shot.race;
  ui.screen = shot.screen;
  ui.lastCam = shot.cam;
  if (shot.championship) ui.championship = shot.championship;
  const drawFrozen = () => {
    drawWorld(ctx, shot.race, { time: shot.time, cam: shot.cam, ghost: shot.ghost });
    if (shot.screen !== 'results') drawHud(ctx, shot.race, { time: shot.time, muted: false });
    if (shot.race.phase === 'countdown') drawCountdown(ctx, shot.race);
    if (shot.screen === 'results')
      drawResults(ctx, shot.race, { championship: ui.championship });
  };
  drawFrozen();
  requestAnimationFrame(drawFrozen);
  window.__layTheRoadShotReady = true;
} else {
  startDemo();
  requestAnimationFrame(frame);
}
window.__layTheRoad = ui;
