// hud.js — the dashboard and the shell screens of Lay the Road 《铺路狂飙》.
//
// In-race: the mechanism banner across the top, POS / LAP / time / coins /
// speed, the lap-weather chip and the best-lap ghost delta, a live
// minimap with all eight karts, the standings tower, the next-gap callout
// naming the tile shape wanted and how far away the hole is, the held
// item, the ink meter, and the three-card road-tile hand along the
// bottom — the hand IS the steering wheel in this game.
// Shell: title with the slogan and track cards, how-to-play, countdown,
// pause, and the results podium with stars, the full race story (tiles,
// perfect fits, drift chain, portals, best lap, ghost, weather) and
// championship points.

import { clampNum } from './rng.js';
import { TRACKS, TILE_NAMES, lapDelta } from './tracks.js';
import { LAPS, INK_MAX, INK_COST, ITEMS, POINTS_TABLE, WEATHER, standings,
  playerPosition, nextGap, starsFor, bestLapTime } from './sim.js';
import { rrPath, drawTileIcon, VIEW_W, VIEW_H } from './render.js';

export const SLOGAN = "YOU DON'T STEER THE KART. YOU LAY THE ROAD UNDER IT.";

export function formatTime(sec) {
  if (sec === null || sec === undefined) return '--:--.-';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, w, h, fill = 'rgba(18,22,36,0.78)') {
  ctx.fillStyle = fill;
  rrPath(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
  rrPath(ctx, x, y, w, h, 14); ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Hand card geometry, shared with mouse hit-testing in app.js.
export function handCardRects() {
  const w = 118, h = 128, gap = 16;
  const x0 = VIEW_W / 2 - (w * 3 + gap * 2) / 2;
  return [0, 1, 2].map((i) => ({ x: x0 + i * (w + gap), y: VIEW_H - h - 14, w, h }));
}

function drawHand(ctx, race, time) {
  const rects = handCardRects();
  text(ctx, 'YOUR ROAD HAND — click a gap to lay it', VIEW_W / 2, VIEW_H - 174,
    15, 'rgba(255,255,255,0.92)', 'center', 800);
  race.hand.forEach((kind, i) => {
    const r = rects[i];
    const selected = race.selected === i;
    const lift = selected ? -14 : 0;
    const afford = race.ink >= INK_COST;
    ctx.save();
    ctx.translate(0, lift);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rrPath(ctx, r.x + 4, r.y + 8, r.w, r.h, 16); ctx.fill();
    // portal cards get a violet tint so the rare tile reads at a glance
    ctx.fillStyle = kind === 'portal'
      ? (selected ? '#f3e8ff' : '#e2d4fb')
      : (selected ? '#fff8e6' : '#e9edf5');
    rrPath(ctx, r.x, r.y, r.w, r.h, 16); ctx.fill();
    ctx.strokeStyle = kind === 'portal' ? '#a855f7'
      : selected ? '#ffd23f' : 'rgba(20,24,36,0.35)';
    ctx.lineWidth = selected ? 6 : 2.5;
    rrPath(ctx, r.x, r.y, r.w, r.h, 16); ctx.stroke();
    if (!afford) { ctx.fillStyle = 'rgba(90,96,112,0.45)'; rrPath(ctx, r.x, r.y, r.w, r.h, 16); ctx.fill(); }
    drawTileIcon(ctx, kind, r.x + r.w / 2, r.y + 52, 78, 78);
    text(ctx, TILE_NAMES[kind], r.x + r.w / 2, r.y + 102, 15,
      kind === 'portal' ? '#6d28d9' : '#22252d', 'center', 800);
    // key badge
    ctx.fillStyle = selected ? '#e64545' : '#22252d';
    ctx.beginPath(); ctx.arc(r.x + 17, r.y + 17, 13, 0, 7); ctx.fill();
    text(ctx, String(i + 1), r.x + 17, r.y + 18, 15, '#ffffff', 'center', 900);
    if (kind === 'curveL' || kind === 'curveR')
      text(ctx, 'R flips', r.x + r.w - 8, r.y + 16, 12, '#8a6d1d', 'right', 800);
    if (kind === 'portal')
      text(ctx, 'blink!', r.x + r.w - 8, r.y + 16, 12, '#6d28d9', 'right', 800);
    ctx.restore();
  });
  // ink meter under the hand label
  const bw = 386, bx = VIEW_W / 2 - bw / 2, by = VIEW_H - 160;
  ctx.fillStyle = 'rgba(18,22,36,0.7)';
  rrPath(ctx, bx, by, bw, 13, 7); ctx.fill();
  const frac = race.ink / INK_MAX;
  ctx.fillStyle = race.weather.kind === 'inkfountain' ? '#c084fc'
    : frac * INK_MAX >= INK_COST ? '#37e0ff' : '#e64545';
  if (frac > 0.02) { rrPath(ctx, bx + 2, by + 2, (bw - 4) * frac, 9, 5); ctx.fill(); }
  text(ctx, 'INK', bx - 8, by + 7, 13, '#ffffff', 'right', 900);
  if (race.cooldown > 0)
    text(ctx, 'laying…', bx + bw + 10, by + 7, 13, '#ffd23f', 'left', 800);
  else if (race.weather.kind === 'inkfountain')
    text(ctx, '⛲ 2.6×', bx + bw + 10, by + 7, 13, '#c084fc', 'left', 800);
}

function drawMinimap(ctx, race) {
  const x = VIEW_W - 196, y = 64, w = 178, h = 172;
  panel(ctx, x, y, w, h);
  const samples = race.track.samples;
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (const p of samples) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const sc = Math.min((w - 24) / (maxX - minX), (h - 48) / (maxY - minY));
  const ox = x + w / 2 - (minX + maxX) / 2 * sc;
  const oy = y + h / 2 + 12 - (minY + maxY) / 2 * sc;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5; ctx.lineJoin = 'round';
  ctx.beginPath();
  samples.forEach((p, i) => {
    const px = ox + p.x * sc, py = oy + p.y * sc;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  // gaps as red ticks, filled as green (portal-filled as violet)
  for (const gap of race.gaps) {
    const p = samples[Math.floor(gap.sStart / race.track.length * samples.length) % samples.length];
    ctx.fillStyle = !gap.placed ? '#e64545'
      : gap.placed.kind === 'portal' ? '#c084fc' : '#37c978';
    ctx.beginPath(); ctx.arc(ox + p.x * sc, oy + p.y * sc, 4.5, 0, 7); ctx.fill();
  }
  // the ghost rides the minimap too, a pale ring
  const ghost = race.ghost;
  if (ghost.best && ghost.delta !== null) {
    const gs = ((race.player.s - ghost.delta) % race.track.length + race.track.length) % race.track.length;
    const idx = Math.floor(gs / race.track.length * samples.length) % samples.length;
    const p = samples[idx];
    ctx.strokeStyle = '#bfefff'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(ox + p.x * sc, oy + p.y * sc, 6, 0, 7); ctx.stroke();
  }
  for (const kart of race.karts) {
    const idx = Math.floor((((kart.s / race.track.length) % 1) + 1) % 1 * samples.length);
    const p = samples[idx];
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = kart.isPlayer ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(ox + p.x * sc, oy + p.y * sc, kart.isPlayer ? 7 : 5, 0, 7);
    ctx.fill(); ctx.stroke();
  }
  text(ctx, race.def.name.toUpperCase(), x + w / 2, y + 14, 12, 'rgba(255,255,255,0.85)', 'center', 800);
}

function drawStandings(ctx, race) {
  const x = VIEW_W - 196, y = 248, w = 178;
  const order = standings(race);
  panel(ctx, x, y, w, 30 + order.length * 25);
  text(ctx, 'STANDINGS', x + 14, y + 16, 13, 'rgba(255,255,255,0.8)');
  order.forEach((kart, i) => {
    const ry = y + 42 + i * 25;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.25)';
      rrPath(ctx, x + 6, ry - 11, w - 12, 22, 7); ctx.fill();
    }
    text(ctx, `${i + 1}`, x + 16, ry, 15, '#ffffff');
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(x + 40, ry, 7, 0, 7); ctx.fill();
    text(ctx, kart.name, x + 54, ry, 15, kart.isPlayer ? '#ffd23f' : '#ffffff');
    const gapTxt = i === 0 ? '—' :
      `-${Math.max(0, (order[0].total - kart.total) / 300).toFixed(1)}s`;
    text(ctx, kart.finished ? 'FIN' : gapTxt, x + w - 12, ry, 13,
      'rgba(255,255,255,0.75)', 'right', 700);
  });
}

// The two new systems get one stacked chip each under the timing block:
// this lap's weather, and how far ahead/behind your best-lap ghost is.
function drawWeatherGhost(ctx, race) {
  const x = 16, w = 196;
  const wdef = WEATHER[race.weather.kind];
  panel(ctx, x, 318, w, 56,
    race.weather.kind === 'oilrain' ? 'rgba(44,32,84,0.85)' : 'rgba(18,22,36,0.78)');
  text(ctx, `${wdef.icon} LAP ${Math.min(race.player.lap, LAPS)}: ${wdef.name.toUpperCase()}`,
    x + 14, 336, 14.5, '#ffffff', 'left', 900);
  text(ctx, wdef.blurb, x + 14, 358, 12.5, 'rgba(255,255,255,0.8)', 'left', 600);

  panel(ctx, x, 384, w, 56, 'rgba(16,38,58,0.82)');
  const ghost = race.ghost;
  if (!ghost.best) {
    text(ctx, '👻 BEST-LAP GHOST', x + 14, 402, 14.5, '#bfefff', 'left', 900);
    text(ctx, 'Finish a lap to summon it.', x + 14, 424, 12.5,
      'rgba(255,255,255,0.8)', 'left', 600);
  } else if (ghost.delta === null) {
    text(ctx, '👻 GHOST IS HOME', x + 14, 402, 14.5, '#bfefff', 'left', 900);
    text(ctx, `Best lap ${formatTime(ghost.best.lapTime)} — chase it!`,
      x + 14, 424, 12.5, 'rgba(255,255,255,0.8)', 'left', 600);
  } else {
    const ahead = ghost.delta >= 0;
    text(ctx, `👻 GHOST ${ahead ? '+' : ''}${Math.round(ghost.delta)}m`,
      x + 14, 402, 17, ahead ? '#37c978' : '#ff8fab', 'left', 900);
    text(ctx, ahead ? 'You lead your best lap!' : 'Your best lap leads you…',
      x + 14, 424, 12.5, 'rgba(255,255,255,0.8)', 'left', 600);
  }
}

export function drawHud(ctx, race, ui = {}) {
  const time = ui.time ?? race.time;
  const pos = playerPosition(race);
  // mechanism banner
  ctx.fillStyle = 'rgba(18,22,36,0.88)';
  ctx.fillRect(0, 0, VIEW_W, 46);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(0, 46, VIEW_W, 4);
  text(ctx, '《铺路狂飙》 LAY THE ROAD', 18, 24, 19, '#ffd23f');
  text(ctx, SLOGAN, VIEW_W / 2 + 90, 24, 19, '#ffffff', 'center', 900);
  text(ctx, ui.muted ? 'M: sound off' : 'M: sound on', VIEW_W - 18, 24, 14,
    'rgba(255,255,255,0.75)', 'right', 700);
  // position / lap block
  panel(ctx, 16, 62, 196, 128);
  text(ctx, 'POS', 34, 86, 16, 'rgba(255,255,255,0.75)');
  text(ctx, `${pos}`, 34, 128, 58, pos === 1 ? '#ffd23f' : '#ffffff', 'left', 900);
  text(ctx, '/ 8', 92, 140, 24, 'rgba(255,255,255,0.7)');
  text(ctx, `LAP ${Math.min(race.player.lap, LAPS)} / ${LAPS}`, 34, 172, 24, '#7df9ff', 'left', 900);
  // time / coins / speed
  panel(ctx, 16, 202, 196, 104);
  text(ctx, `⏱ ${formatTime(race.time)}`, 34, 226, 21, '#ffffff');
  text(ctx, `🪙 ${race.player.coins}`, 34, 256, 21, '#ffd23f');
  const kmh = Math.round(race.player.speed * 0.42);
  text(ctx, `${kmh} km/h`, 34, 286, 21, race.player.boostT > 0 ? '#ff9f1c' : '#ffffff');
  drawWeatherGhost(ctx, race);
  // held item
  panel(ctx, 16, VIEW_H - 150, 196, 132);
  text(ctx, 'ITEM  [E]', 34, VIEW_H - 128, 15, 'rgba(255,255,255,0.75)');
  if (race.player.item) {
    const item = ITEMS[race.player.item];
    const glyph = { berry: '🫐', oil: '🛢️', shield: '🫧', magnet: '🧲' }[race.player.item];
    text(ctx, glyph, 62, VIEW_H - 84, 44, '#ffffff', 'center');
    text(ctx, item.name, 116, VIEW_H - 92, 17, '#ffd23f');
    text(ctx, item.blurb, 34, VIEW_H - 44, 13, 'rgba(255,255,255,0.8)', 'left', 600);
  } else {
    text(ctx, '— drive through', 34, VIEW_H - 92, 16, 'rgba(255,255,255,0.65)', 'left', 600);
    text(ctx, 'a ? crate —', 34, VIEW_H - 68, 16, 'rgba(255,255,255,0.65)', 'left', 600);
  }
  if (race.player.driftChain >= 1)
    text(ctx, `DRIFT CHAIN ×${race.player.driftChain} 🔥`, 34, VIEW_H - 168, 17, '#ff9f1c');
  // Roadmaster combo pill: one restrained banner under the race message,
  // flame + multiplier + score + the ink the next perfect would refund,
  // with the combo window draining as a thin bar along its base.
  const combo = race.combo;
  if (combo && combo.count >= 1) {
    const label = combo.mult >= 2
      ? `🔥 ROADMASTER ×${combo.mult} · ${combo.score} pts`
      : '🔥 ROADMASTER — lay another PERFECT for ×2';
    ctx.font = '900 20px system-ui, sans-serif';
    const pw = Math.min(560, ctx.measureText(label).width + 44);
    const px = VIEW_W / 2 - pw / 2, py = 186;
    const heat = ['#7a4a21', '#e07b39', '#ff6b35', '#ff5722', '#e64545'][combo.mult - 1] || '#e64545';
    panel(ctx, px, py, pw, 40, 'rgba(36,18,10,0.88)');
    ctx.strokeStyle = heat; ctx.lineWidth = 3;
    rrPath(ctx, px, py, pw, 40, 14); ctx.stroke();
    text(ctx, label, VIEW_W / 2, py + 19, 20, '#ffd23f', 'center', 900);
    const frac = Math.max(0, Math.min(1, combo.timer / 14));
    ctx.fillStyle = heat;
    if (frac > 0.02) { rrPath(ctx, px + 8, py + 33, (pw - 16) * frac, 4, 2); ctx.fill(); }
  }
  drawMinimap(ctx, race);
  drawStandings(ctx, race);
  drawHand(ctx, race, time);
  // next-gap callout
  const gap = race.phase === 'race' ? nextGap(race) : null;
  if (gap) {
    const d = lapDelta(race.track, race.player.s, gap.sStart);
    const ahead = d < -20 ? d + race.track.length : Math.max(0, d);
    const urgent = ahead < 420;
    const w = 470;
    panel(ctx, VIEW_W / 2 - w / 2, 60, w, 54,
      urgent ? 'rgba(120,24,24,0.88)' : 'rgba(18,22,36,0.82)');
    drawTileIcon(ctx, gap.want, VIEW_W / 2 - w / 2 + 34, 87, 42, 42);
    text(ctx, `NEXT GAP ${Math.round(ahead)}m — wants ${TILE_NAMES[gap.want].toUpperCase()}`,
      VIEW_W / 2 + 26, 87, 19, urgent ? '#ffe1e1' : '#ffffff', 'center', 900);
  }
  // race message
  if (race.messageT > 0 && race.message) {
    ctx.save();
    ctx.globalAlpha = clampNum(race.messageT, 0, 1);
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(18,22,36,0.9)';
    ctx.strokeText(race.message, VIEW_W / 2, 152);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(race.message, VIEW_W / 2, 152);
    ctx.restore();
  }
  // controls hint
  text(ctx, '1/2/3 pick tile · R flip bend · click / Space lay · A/D nudge lane · E item · P pause',
    VIEW_W - 16, VIEW_H - 198, 14, 'rgba(255,255,255,0.85)', 'right', 700);
}

export function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countT);
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,24,0.25)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const frac = race.countT - Math.floor(race.countT);
  const scale = 1 + (1 - frac) * 0.25;
  ctx.translate(VIEW_W / 2, 205);
  ctx.scale(scale, scale);
  ctx.font = '900 118px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(18,22,36,0.9)';
  const label = race.countT > 0.4 ? String(Math.max(1, n)) : 'GO!';
  ctx.strokeText(label, 0, 0);
  ctx.fillStyle = label === 'GO!' ? '#37c978' : '#ffd23f';
  ctx.fillText(label, 0, 0);
  ctx.restore();
  ctx.save();
  ctx.font = '800 23px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(18,22,36,0.9)';
  const wdef = WEATHER[race.weather.kind];
  const sub = race.weather.kind === 'calm'
    ? 'Your kart drives itself. Your hand lays the road. Fill every gap!'
    : `Lap 1 weather: ${wdef.icon} ${wdef.name} — ${wdef.blurb}`;
  ctx.strokeText(sub, VIEW_W / 2, 278);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(sub, VIEW_W / 2, 278);
  ctx.restore();
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(10,12,24,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 260, 188, 520, 344);
  text(ctx, 'PAUSED', VIEW_W / 2, 240, 48, '#ffd23f', 'center', 900);
  text(ctx, SLOGAN, VIEW_W / 2, 290, 16, '#ffffff', 'center', 800);
  const lines = [
    '1 / 2 / 3 — pick a road tile      R — flip a bend',
    'Click a gap (or Space) — lay the tile',
    'A / D or ← / → — nudge your lane',
    'E — use item      P — resume      M — mute',
    'Match the shape a gap wants for drift boosts.',
    '🌀 Portal tiles blink you over a gap — or up the road.',
    '👻 Race your best-lap ghost; watch the weather chip.',
    'Lay late: a tile you lay also helps rivals!',
  ];
  lines.forEach((line, i) =>
    text(ctx, line, VIEW_W / 2, 332 + i * 26, 17, 'rgba(255,255,255,0.92)', 'center', 600));
}

export function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(10,12,24,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 430, 52, 860, 616);
  text(ctx, 'HOW TO LAY THE ROAD', VIEW_W / 2, 96, 40, '#ffd23f', 'center', 900);
  text(ctx, SLOGAN, VIEW_W / 2, 134, 19, '#ffffff', 'center', 900);
  const rows = [
    ['🛣️', 'The circuits are unfinished. Red-rimmed GAPS stop the tarmac dead,',
      'each with a sign naming the tile shape it wants.'],
    ['🃏', 'You hold 3 road tiles. Pick with 1/2/3 (R flips a bend), then click',
      'the gap — or press Space to lay into the next gap. Ink limits your pace.'],
    ['🎯', 'Exact match = PERFECT. Perfect bends chain DRIFT BOOSTS; a perfect',
      'ramp launches you; a wrong-way bend wobbles; no tile = rough bouncing.'],
    ['🔥', 'ROADMASTER COMBOS: perfect lays in a row climb ×2→×5, paying combo',
      'score and refunding ink each rung. Wrong tile, bare gap or dawdling breaks it.'],
    ['🌀', 'PORTAL tiles are rare: laid in any gap they blink you clean over it,',
      'laid on plain road they are a 260m shortcut — for rivals too. Lay late!'],
    ['👻', 'Your best lap returns as a GHOST kart racing beside you next lap.',
      'The HUD shows your metre delta — beat the road you laid last time.'],
    ['🌦️', 'Every lap rolls WEATHER: tailwind speed, oil rain slicks, or an',
      'ink fountain refilling your ink 2.6× faster. Watch the chip, adapt.'],
    ['❓', 'Drive through ? crates for items: Turbo Berry, Slick Oil,',
      'Bubble Shield, Coin Magnet. Coins and stars reward the brave line.'],
    ['🏁', '3 laps, 8 karts. A/D only nudges your lane — your hand is the',
      'steering wheel. Finish first across all 4 tracks for the cup.'],
  ];
  rows.forEach((row, i) => {
    const y = 172 + i * 50;
    text(ctx, row[0], VIEW_W / 2 - 380, y + 12, 32, '#ffffff', 'center');
    text(ctx, row[1], VIEW_W / 2 - 336, y, 18, '#ffffff', 'left', 700);
    text(ctx, row[2], VIEW_W / 2 - 336, y + 25, 18, 'rgba(255,255,255,0.85)', 'left', 600);
  });
  text(ctx, 'Enter / Esc — back', VIEW_W / 2, 634, 18, '#7df9ff', 'center', 800);
}

// Track-card geometry for the title screen (shared with app.js clicks).
export function trackCardRects() {
  const w = 292, h = 168, gap = 18;
  const x0 = VIEW_W / 2 - (w * TRACKS.length + gap * (TRACKS.length - 1)) / 2;
  return TRACKS.map((_, i) => ({ x: x0 + i * (w + gap), y: 408, w, h }));
}

export function drawTitle(ctx, ui) {
  const time = ui.time ?? 0;
  // sky-to-ground wash; the live track demo races behind (drawn by app)
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, 'rgba(16,24,52,0.55)');
  grad.addColorStop(0.55, 'rgba(16,24,52,0.18)');
  grad.addColorStop(1, 'rgba(10,12,24,0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, '《铺路狂飙》', VIEW_W / 2, 86, 54, '#ffd23f', 'center', 900);
  ctx.save();
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(18,22,36,0.92)';
  ctx.strokeText('LAY THE ROAD', VIEW_W / 2, 162);
  const titleGrad = ctx.createLinearGradient(0, 116, 0, 210);
  titleGrad.addColorStop(0, '#ffffff'); titleGrad.addColorStop(1, '#ffd23f');
  ctx.fillStyle = titleGrad;
  ctx.fillText('LAY THE ROAD', VIEW_W / 2, 162);
  ctx.restore();
  // slogan ribbon
  ctx.fillStyle = '#e64545';
  rrPath(ctx, VIEW_W / 2 - 470, 222, 940, 46, 23); ctx.fill();
  text(ctx, SLOGAN, VIEW_W / 2, 246, 24, '#ffffff', 'center', 900);
  text(ctx, 'Your kart is at full speed, the road is missing, and your best lap haunts you as a ghost. Lay true.',
    VIEW_W / 2, 298, 19, '#ffffff', 'center', 700);
  // three verbs
  const verbs = [
    ['🃏 PICK', 'a tile from your hand'],
    ['🛣️ LAY', 'it into the gap ahead'],
    ['🌀 BLINK', 'portal tiles skip the hole'],
  ];
  verbs.forEach(([head, sub], i) => {
    const x = VIEW_W / 2 + (i - 1) * 330;
    panel(ctx, x - 148, 322, 296, 62, 'rgba(18,22,36,0.82)');
    text(ctx, head, x, 344, 21, '#ffd23f', 'center', 900);
    text(ctx, sub, x, 368, 15, 'rgba(255,255,255,0.9)', 'center', 600);
  });
  // track cards
  const rects = trackCardRects();
  TRACKS.forEach((def, i) => {
    const r = rects[i];
    const selected = ui.trackIndex === i;
    ctx.save();
    if (selected) ctx.translate(0, -8 + Math.sin(time * 3) * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    rrPath(ctx, r.x + 5, r.y + 9, r.w, r.h, 18); ctx.fill();
    ctx.fillStyle = def.ground;
    rrPath(ctx, r.x, r.y, r.w, r.h, 18); ctx.fill();
    ctx.fillStyle = 'rgba(10,12,24,0.55)';
    rrPath(ctx, r.x, r.y + r.h - 96, r.w, 96, 18); ctx.fill();
    ctx.strokeStyle = selected ? '#ffd23f' : 'rgba(255,255,255,0.5)';
    ctx.lineWidth = selected ? 6 : 2.5;
    rrPath(ctx, r.x, r.y, r.w, r.h, 18); ctx.stroke();
    // mini circuit outline
    ctx.strokeStyle = def.roadEdge; ctx.lineWidth = 7; ctx.lineJoin = 'round';
    ctx.beginPath();
    const pts = def.points;
    pts.forEach(([px, py], j) => {
      const mx = r.x + r.w / 2 + px * 0.10;
      const my = r.y + 40 + py * 0.052;
      if (j === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    });
    ctx.closePath(); ctx.stroke();
    text(ctx, `${def.name} ${def.cn}`, r.x + r.w / 2, r.y + r.h - 74, 21, '#ffffff', 'center', 900);
    text(ctx, def.tagline, r.x + r.w / 2, r.y + r.h - 46, 13.5, 'rgba(255,255,255,0.9)', 'center', 600);
    text(ctx, `${'★'.repeat(def.difficulty)}${'☆'.repeat(Math.max(0, 4 - def.difficulty))}  ${def.gaps.length} gaps/lap · 3 laps · 8 karts`,
      r.x + r.w / 2, r.y + r.h - 20, 14, '#ffd23f', 'center', 800);
    ctx.restore();
  });
  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.save();
  ctx.globalAlpha = pulse;
  text(ctx, '▶  ENTER — START RACE        H — HOW TO PLAY        ←/→ — CHOOSE TRACK',
    VIEW_W / 2, 632, 22, '#ffffff', 'center', 900);
  ctx.restore();
  if (ui.championship && ui.championship.races > 0)
    text(ctx, `🏆 Championship: YOU ${ui.championship.points[0] ?? 0} pts after ${ui.championship.races} race(s)`,
      VIEW_W / 2, 672, 17, '#ffd23f', 'center', 800);
}

export function drawResults(ctx, race, ui = {}) {
  const order = race.finalStandings ?? standings(race);
  const pos = order.findIndex((k) => k.isPlayer) + 1;
  ctx.fillStyle = 'rgba(10,12,24,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 470, 40, 940, 640, 'rgba(16,20,36,0.94)');
  const headline = pos === 1 ? '🏆 YOU LAID THE WINNING ROAD!'
    : pos <= 3 ? `PODIUM — ${pos}${pos === 2 ? 'nd' : 'rd'} PLACE!`
    : `FINISHED ${pos}th — THE ROAD REMEMBERS`;
  text(ctx, headline, VIEW_W / 2, 92, 40, pos === 1 ? '#ffd23f' : '#ffffff', 'center', 900);
  text(ctx, SLOGAN, VIEW_W / 2, 130, 16, 'rgba(255,255,255,0.8)', 'center', 800);
  // stars
  const stars = starsFor(pos);
  for (let i = 0; i < 3; i++)
    text(ctx, i < stars ? '★' : '☆', VIEW_W / 2 + (i - 1) * 74, 182, 58,
      i < stars ? '#ffd23f' : 'rgba(255,255,255,0.3)', 'center', 900);
  // podium blocks for the top 3
  const podiumX = [VIEW_W / 2, VIEW_W / 2 - 190, VIEW_W / 2 + 190];
  const podiumH = [118, 82, 58];
  order.slice(0, 3).forEach((kart, i) => {
    const x = podiumX[i], baseY = 430, h = podiumH[i];
    ctx.fillStyle = ['#ffd23f', '#c0c8d4', '#e09a5a'][i];
    rrPath(ctx, x - 78, baseY - h, 156, h, 8); ctx.fill();
    text(ctx, String(i + 1), x, baseY - h / 2, 44, 'rgba(18,22,36,0.75)', 'center', 900);
    // kart badge
    ctx.fillStyle = kart.color;
    rrPath(ctx, x - 34, baseY - h - 52, 68, 34, 10); ctx.fill();
    ctx.fillStyle = kart.helmet;
    ctx.beginPath(); ctx.arc(x, baseY - h - 40, 13, 0, 7); ctx.fill();
    text(ctx, kart.name, x, baseY - h - 72, 19,
      kart.isPlayer ? '#ffd23f' : '#ffffff', 'center', 900);
  });
  // full standings table (right) + your race story (left)
  const tx = VIEW_W / 2 + 150, ty = 446;
  order.forEach((kart, i) => {
    const ry = ty + i * 24;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,63,0.22)';
      rrPath(ctx, tx - 10, ry - 12, 330, 24, 7); ctx.fill();
    }
    text(ctx, `${i + 1}.`, tx, ry, 17, '#ffffff');
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(tx + 38, ry, 8, 0, 7); ctx.fill();
    text(ctx, kart.name, tx + 54, ry, 17, kart.isPlayer ? '#ffd23f' : '#ffffff');
    text(ctx, formatTime(kart.finishTime), tx + 170, ry, 16, 'rgba(255,255,255,0.85)');
    text(ctx, `+${POINTS_TABLE[i]} pts`, tx + 262, ry, 16, '#7df9ff');
  });
  const p = race.player;
  const weatherStory = race.weatherLog.length
    ? race.weatherLog.map((w) => WEATHER[w.kind].icon).join(' ')
    : '—';
  const story = [
    ['Your race', ''],
    ['Time', formatTime(p.finishTime)],
    ['Best lap', formatTime(bestLapTime(race))],
    ['Tiles laid', String(p.tilesLaid)],
    ['Perfect fits', String(p.perfects)],
    ['Best drift chain', `×${p.bestChain}`],
    ['🔥 Best Roadmaster', `×${race.combo?.best ?? 0}`],
    ['Roadmaster score', String(race.combo?.score ?? 0)],
    ['🌀 Portals blinked', String(p.portalsUsed)],
    ['👻 Ghost beaten', `${race.ghost.beaten}×`],
    ['Lap weather', weatherStory],
    ['Coins', String(p.coins)],
  ];
  if (ui.championship)
    story.push(['🏆 Championship', `${ui.championship.points[0] ?? 0} pts`]);
  story.forEach(([label, value], i) => {
    const ry = 430 + i * 16.5;
    text(ctx, label, VIEW_W / 2 - 430, ry, 15.5,
      i === 0 ? '#ffd23f' : 'rgba(255,255,255,0.85)', 'left', i === 0 ? 900 : 700);
    text(ctx, value, VIEW_W / 2 - 190, ry, 15.5, '#ffffff', 'right', 800);
  });
  text(ctx, 'ENTER — next track      R — race again      Esc — title',
    VIEW_W / 2, 652, 19, '#7df9ff', 'center', 800);
}
