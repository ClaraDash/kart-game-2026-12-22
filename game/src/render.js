// render.js — drawing the world of Lay the Road 《铺路狂飙》.
//
// Top-down 2.5D canvas art, all procedural: mown-grass / dune / dockside
// ground, a kerbed tarmac ribbon with centre dashes, GAP zones where the
// road stops dead (hazard teeth, broken edges, a floating sign naming the
// tile shape wanted), the player's laid tiles glowing with a fresh-laid
// outline — including swirling purple PORTAL tiles — a translucent
// placement ghost, the best-lap GHOST kart racing translucent beside you,
// lap-weather atmosphere (tailwind streaks, oil-rain patter, ink-fountain
// sparkles), item crates, coin arcs, oil slicks, a chequered finish arch,
// and eight big readable karts with drivers, spoilers, boost flames and
// drift smoke. The camera rides behind the player's kart, looking up the
// road the player must finish.

import { makeRng, clampNum } from './rng.js';
import { ROAD_HALF, pointAt, lapDelta } from './tracks.js';
import { GAP_LEN, nextGap, ghostAt } from './sim.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

export function rrPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---- particles & floating words -------------------------------------------
const particles = [];
const floaters = [];
export function spawnFx(x, y, kind, color = '#ffd23f') {
  const n = kind === 'confetti' ? 26 : kind === 'smoke' ? 5 : kind === 'portal' ? 22 : 12;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = kind === 'confetti' ? 60 + Math.random() * 190
      : kind === 'portal' ? 40 + Math.random() * 70
      : 30 + Math.random() * 120;
    particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'confetti' ? 130 : 30),
      life: 0, ttl: kind === 'smoke' ? 0.7 : 0.9 + Math.random() * 0.5,
      size: kind === 'smoke' ? 9 + Math.random() * 10 : 3 + Math.random() * 5,
      color: kind === 'confetti'
        ? ['#ffcf3f', '#ef5da8', '#37c978', '#4f83e3', '#ff7b54'][i % 5]
        : kind === 'portal'
          ? ['#c084fc', '#7df9ff', '#f0abfc', '#ffffff'][i % 4] : color,
      kind,
    });
  }
}
export function spawnFloater(x, y, text, color = '#ffffff') {
  floaters.push({ x, y, text, color, life: 0 });
}
export function clearFx() { particles.length = 0; floaters.length = 0; }
function stepFx(dt) {
  for (const p of particles) {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'confetti') p.vy += 260 * dt;
    if (p.kind === 'smoke') { p.vy -= 26 * dt; p.size += 16 * dt; }
    if (p.kind === 'portal') { p.vx *= 0.92; p.vy = p.vy * 0.92 - 60 * dt; }
  }
  for (let i = particles.length - 1; i >= 0; i--)
    if (particles[i].life > particles[i].ttl) particles.splice(i, 1);
  for (const f of floaters) { f.life += dt; f.y -= 42 * dt; }
  for (let i = floaters.length - 1; i >= 0; i--)
    if (floaters[i].life > 1.5) floaters.splice(i, 1);
}

// ---- scenery ---------------------------------------------------------------
const decorCache = new Map();
function decorFor(race) {
  const key = race.def.id;
  if (decorCache.has(key)) return decorCache.get(key);
  const rng = makeRng(race.trackIndex * 7919 + 12345);
  const items = [];
  const samples = race.track.samples;
  let guard = 0;
  while (items.length < 240 && guard++ < 4000) {
    const x = rng.range(-1150, 1150), y = rng.range(-1050, 1050);
    let near = Infinity;
    for (let i = 0; i < samples.length; i += 6) {
      const d = Math.hypot(samples[i].x - x, samples[i].y - y);
      if (d < near) near = d;
    }
    if (near < ROAD_HALF + 55) continue;
    items.push({ x, y, kind: [0, 0, 1, 1, 2, 3][rng.int(0, 5)], size: rng.range(0.7, 1.4), seed: rng.range(0, 9) });
  }
  decorCache.set(key, items);
  return items;
}

function drawDecor(ctx, race, item) {
  const { x, y, size } = item;
  const theme = race.def.decor;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  if (theme === 'meadow') {
    if (item.kind === 0) {           // round tree
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(6, 10, 30, 13, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#7a4a21'; ctx.fillRect(-4, -4, 8, 18);
      ctx.fillStyle = '#2e8b47';
      ctx.beginPath(); ctx.arc(0, -18, 27, 0, 7); ctx.fill();
      ctx.fillStyle = '#37a856';
      ctx.beginPath(); ctx.arc(-11, -26, 17, 0, 7); ctx.arc(12, -24, 15, 0, 7); ctx.fill();
      ctx.fillStyle = '#e64545';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(Math.sin(item.seed + i * 2.4) * 17, -18 + Math.cos(item.seed + i * 1.7) * 13, 3, 0, 7);
        ctx.fill();
      }
    } else if (item.kind === 1) {    // flower patch
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = ['#ffd23f', '#ef5da8', '#ffffff'][i % 3];
        ctx.beginPath();
        ctx.arc(Math.sin(item.seed * 3 + i * 2.1) * 22, Math.cos(item.seed + i * 1.3) * 14, 4, 0, 7);
        ctx.fill();
      }
    } else if (item.kind === 2) {    // hay bale
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath(); ctx.ellipse(4, 8, 22, 9, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#e9c46a';
      ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c9a13f'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, 7); ctx.stroke();
    } else {                          // grandstand blob / tent
      ctx.fillStyle = '#f4f1e6'; rrPath(ctx, -30, -14, 60, 30, 5); ctx.fill();
      ctx.fillStyle = race.def.accent;
      for (let i = 0; i < 4; i++) ctx.fillRect(-30 + i * 15, -14, 8, 30);
    }
  } else if (theme === 'dune') {
    if (item.kind === 0) {           // cactus
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath(); ctx.ellipse(5, 12, 20, 8, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#2e7d4f';
      rrPath(ctx, -6, -34, 12, 46, 6); ctx.fill();
      rrPath(ctx, -20, -22, 9, 20, 4); ctx.fill(); ctx.fillRect(-20, -8, 15, 7);
      rrPath(ctx, 11, -28, 9, 22, 4); ctx.fill(); ctx.fillRect(4, -12, 16, 7);
      ctx.fillStyle = '#ef5da8';
      ctx.beginPath(); ctx.arc(0, -36, 5, 0, 7); ctx.fill();
    } else if (item.kind === 1) {    // rock
      ctx.fillStyle = '#a9713f';
      ctx.beginPath();
      ctx.moveTo(-24, 12); ctx.lineTo(-12, -14); ctx.lineTo(8, -20);
      ctx.lineTo(24, 4); ctx.lineTo(16, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c08547';
      ctx.beginPath();
      ctx.moveTo(-12, -14); ctx.lineTo(8, -20); ctx.lineTo(10, 0); ctx.lineTo(-6, 2);
      ctx.closePath(); ctx.fill();
    } else if (item.kind === 2) {    // dune ripple
      ctx.strokeStyle = 'rgba(146,90,32,0.5)'; ctx.lineWidth = 4;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(0, i * 12, 30 - i * 6, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    } else {                          // palm oasis
      ctx.fillStyle = '#3fa7c4';
      ctx.beginPath(); ctx.ellipse(0, 8, 34, 15, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a4a21'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(6, -16, 14, -30); ctx.stroke();
      ctx.strokeStyle = '#2e8b47'; ctx.lineWidth = 5;
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(14, -30);
        ctx.quadraticCurveTo(14 + Math.cos(a) * 22, -38 + Math.sin(a) * 8,
          14 + Math.cos(a) * 36, -26 + Math.sin(a) * 14);
        ctx.stroke();
      }
    }
  } else if (theme === 'volcano') {
    if (item.kind === 0) {           // lava pool
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
      grad.addColorStop(0, 'rgba(255,160,40,0.95)');
      grad.addColorStop(0.55, 'rgba(255,87,34,0.85)');
      grad.addColorStop(1, 'rgba(120,30,8,0.25)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(0, 4, 44, 26, item.seed, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,120,0.9)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 4, 26, 14, item.seed, 0.4, 4.6); ctx.stroke();
    } else if (item.kind === 1) {    // basalt columns
      for (let i = 0; i < 5; i++) {
        const bx = -26 + i * 13, bh = 26 + ((i * 17 + Math.floor(item.seed * 7)) % 26);
        ctx.fillStyle = i % 2 ? '#3a2f2a' : '#463832';
        ctx.beginPath();
        ctx.moveTo(bx - 7, 16); ctx.lineTo(bx - 5, 16 - bh);
        ctx.lineTo(bx + 5, 12 - bh); ctx.lineTo(bx + 7, 16);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,140,60,0.55)';
        ctx.fillRect(bx - 5, 14 - bh, 10, 3);
      }
    } else if (item.kind === 2) {    // volcano cone with lava flow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(6, 22, 46, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#4a3428';
      ctx.beginPath();
      ctx.moveTo(-48, 22); ctx.lineTo(-14, -34); ctx.lineTo(14, -34);
      ctx.lineTo(48, 22); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff6b35';
      ctx.beginPath(); ctx.ellipse(0, -34, 15, 6, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#ff8c42'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(2, -30);
      ctx.quadraticCurveTo(14, -6, 8, 20); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,214,120,0.85)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(2, -30);
      ctx.quadraticCurveTo(13, -6, 8, 18); ctx.stroke();
    } else {                          // ember rocks
      for (let i = 0; i < 4; i++) {
        const ex = Math.sin(item.seed * 3 + i * 2.2) * 26;
        const ey = Math.cos(item.seed + i * 1.9) * 14;
        ctx.fillStyle = '#33261f';
        ctx.beginPath(); ctx.arc(ex, ey, 11 - i, 0, 7); ctx.fill();
        ctx.fillStyle = i % 2 ? '#ff8c42' : '#ffb703';
        ctx.beginPath(); ctx.arc(ex - 3, ey - 3, 3.2, 0, 7); ctx.fill();
      }
    }
  } else {                            // neon harbor
    if (item.kind === 0) {           // container stack
      const cols = ['#274b8f', '#a83272', '#14665f', '#8a4a1d'];
      ctx.fillStyle = cols[Math.floor(item.seed) % 4];
      rrPath(ctx, -34, -16, 68, 32, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
      for (let i = 1; i < 6; i++) {
        ctx.beginPath(); ctx.moveTo(-34 + i * 11, -16); ctx.lineTo(-34 + i * 11, 16); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(125,249,255,0.8)';
      ctx.fillRect(-34, -16, 68, 3);
    } else if (item.kind === 1) {    // lamp post glow
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
      grad.addColorStop(0, 'rgba(125,249,255,0.5)');
      grad.addColorStop(1, 'rgba(125,249,255,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, 52, 0, 7); ctx.fill();
      ctx.fillStyle = '#dffbff';
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, 7); ctx.fill();
    } else if (item.kind === 2) {    // moored boat
      ctx.fillStyle = '#e8eef7';
      ctx.beginPath();
      ctx.moveTo(-36, 0); ctx.lineTo(-18, -13); ctx.lineTo(26, -11);
      ctx.lineTo(40, 0); ctx.lineTo(26, 12); ctx.lineTo(-18, 13);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff4fd8'; ctx.fillRect(-14, -8, 26, 16);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(16, -3, 5, 6);
    } else {                          // crane silhouette
      ctx.strokeStyle = '#0d1330'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(-8, 26); ctx.lineTo(-8, -40); ctx.lineTo(46, -40); ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(38, -40); ctx.lineTo(38, -14); ctx.stroke();
      ctx.fillStyle = '#ffb703'; ctx.fillRect(30, -14, 16, 12);
    }
  }
  ctx.restore();
}

// ---- tile iconography (shared by world, hand cards and signs) -------------
export function drawTileIcon(ctx, kind, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  const u = Math.min(w, h) / 2;
  ctx.lineCap = 'round';
  if (kind === 'straight') {
    ctx.fillStyle = '#4a4f5a'; rrPath(ctx, -u * 0.62, -u, u * 1.24, u * 2, 5); ctx.fill();
    ctx.fillStyle = '#f7f3e8';
    for (let i = -1; i <= 1; i++) ctx.fillRect(-3, i * u * 0.62 - u * 0.2, 6, u * 0.4);
    ctx.fillStyle = '#e64545';
    ctx.fillRect(-u * 0.62, -u, 6, u * 2); ctx.fillRect(u * 0.62 - 6, -u, 6, u * 2);
  } else if (kind === 'curveL' || kind === 'curveR') {
    const dir = kind === 'curveL' ? -1 : 1;
    ctx.strokeStyle = '#4a4f5a'; ctx.lineWidth = u * 1.05;
    ctx.beginPath();
    ctx.arc(dir * u * 0.55, -u * 0.45, u * 0.95, Math.PI * 0.5, dir > 0 ? Math.PI : 0, dir < 0);
    ctx.stroke();
    ctx.strokeStyle = '#f7f3e8'; ctx.lineWidth = 4; ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.arc(dir * u * 0.55, -u * 0.45, u * 0.95, Math.PI * 0.5, dir > 0 ? Math.PI : 0, dir < 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    const ax = dir * u * 0.55 + (dir > 0 ? -u * 0.95 : u * 0.95);
    ctx.moveTo(ax, -u * 1.15); ctx.lineTo(ax - dir * 13, -u * 0.82);
    ctx.lineTo(ax + dir * 4, -u * 0.78); ctx.closePath(); ctx.fill();
  } else if (kind === 'boost') {
    ctx.fillStyle = '#20304d'; rrPath(ctx, -u * 0.8, -u, u * 1.6, u * 2, 6); ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#37e0ff', '#ffd23f', '#ff7b54'][i];
      const cy = u * 0.62 - i * u * 0.62;
      ctx.beginPath();
      ctx.moveTo(-u * 0.52, cy); ctx.lineTo(0, cy - u * 0.42); ctx.lineTo(u * 0.52, cy);
      ctx.lineTo(u * 0.52, cy + u * 0.24); ctx.lineTo(0, cy - u * 0.16);
      ctx.lineTo(-u * 0.52, cy + u * 0.24); ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'ramp') {
    ctx.fillStyle = '#6b4a2a';
    ctx.beginPath();
    ctx.moveTo(-u * 0.85, u * 0.9); ctx.lineTo(u * 0.85, u * 0.9);
    ctx.lineTo(u * 0.85, -u * 0.55); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-u * 0.85, u * 0.9); ctx.lineTo(u * 0.85, -u * 0.55); ctx.stroke();
    ctx.fillStyle = '#e64545';
    ctx.beginPath();
    ctx.moveTo(u * 0.85, -u * 0.55); ctx.lineTo(u * 0.3, -u * 0.62);
    ctx.lineTo(u * 0.72, -u * 0.12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-u * 0.1, -u * 0.72, 7, 0, 7); ctx.fill();
  } else if (kind === 'portal') {
    // a swirling doorway: dark violet slab, glowing concentric rings,
    // sparkles spiralling into a bright core
    ctx.fillStyle = '#2a1450'; rrPath(ctx, -u * 0.85, -u, u * 1.7, u * 2, 8); ctx.fill();
    const rings = [['#7c3aed', 0.78], ['#c084fc', 0.58], ['#7df9ff', 0.38]];
    for (const [col, r] of rings) {
      ctx.strokeStyle = col; ctx.lineWidth = u * 0.16;
      ctx.beginPath(); ctx.ellipse(0, 0, u * r * 0.72, u * r, 0, 0, 7); ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, 0, u * 0.16, u * 0.26, 0, 0, 7); ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.6;
      ctx.fillStyle = i % 2 ? '#f0abfc' : '#7df9ff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * u * 0.62, Math.sin(a) * u * 0.85, 3.2, 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

const TILE_FILL = {
  straight: '#69707e', curveL: '#69707e', curveR: '#69707e',
  boost: '#20304d', ramp: '#7a5636', portal: '#2a1450',
};

// A laid tile (or ghost) stretched over a stretch of road.
function drawTileSlab(ctx, race, sStart, len, kind, opts = {}) {
  const steps = 7;
  const ptsL = [], ptsR = [];
  for (let i = 0; i <= steps; i++) {
    const s = sStart + (i / steps) * len;
    const l = pointAt(race.track, s, -1.06);
    const r = pointAt(race.track, s, 1.06);
    ptsL.push(l); ptsR.push(r);
  }
  ctx.save();
  if (opts.ghost) ctx.globalAlpha = 0.55 + Math.sin(opts.time * 6) * 0.18;
  ctx.beginPath();
  ctx.moveTo(ptsL[0].x, ptsL[0].y);
  for (const p of ptsL) ctx.lineTo(p.x, p.y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(ptsR[i].x, ptsR[i].y);
  ctx.closePath();
  ctx.fillStyle = TILE_FILL[kind];
  ctx.fill();
  ctx.clip();
  // surface detail
  const mid = pointAt(race.track, sStart + len / 2, 0);
  ctx.translate(mid.x, mid.y);
  ctx.rotate(mid.angle + Math.PI / 2);
  if (kind === 'boost') {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ['#37e0ff', '#ffd23f', '#ff7b54'][i];
      const cy = len * 0.3 - i * len * 0.3;
      ctx.beginPath();
      ctx.moveTo(-52, cy); ctx.lineTo(0, cy - 34); ctx.lineTo(52, cy);
      ctx.lineTo(52, cy + 20); ctx.lineTo(0, cy - 12); ctx.lineTo(-52, cy + 20);
      ctx.closePath(); ctx.fill();
    }
  } else if (kind === 'ramp') {
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#8a653f' : '#75522f';
      ctx.fillRect(-ROAD_HALF - 8, -len / 2 + i * len / 6, (ROAD_HALF + 8) * 2, len / 6);
    }
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath();
    ctx.moveTo(0, -len / 2 + 8); ctx.lineTo(-34, -len / 2 + 44); ctx.lineTo(34, -len / 2 + 44);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'portal') {
    // the doorway itself: pulsing rings across the whole slab, sparkles
    // spiralling in — unmistakable at speed, and in a thumbnail
    const pulse = 1 + Math.sin((opts.time ?? 0) * 5) * 0.06;
    const rings = [['#7c3aed', 62], ['#c084fc', 46], ['#7df9ff', 30]];
    for (const [col, r] of rings) {
      ctx.strokeStyle = col; ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * pulse, Math.min(len / 2 - 6, r * 1.45) * pulse, 0, 0, 7);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.ellipse(0, 0, 13, 22, 0, 0, 7); ctx.fill();
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 + (opts.time ?? 0) * 2.2;
      ctx.fillStyle = i % 2 ? '#f0abfc' : '#7df9ff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 56, Math.sin(a) * Math.min(len / 2 - 10, 74), 4, 0, 7);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#f7f3e8';
    for (let i = 0; i < 3; i++) ctx.fillRect(-4, -len / 2 + 12 + i * (len / 3), 8, len / 5);
    if (kind === 'curveL' || kind === 'curveR') {
      const dir = kind === 'curveL' ? -1 : 1;
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 11; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const cy = len / 3 - i * len / 3;
        ctx.beginPath();
        ctx.moveTo(-dir * 40, cy + 16);
        ctx.lineTo(dir * 6, cy - 8);
        ctx.lineTo(dir * 46, cy - 30);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
  // outline: gold for a fresh lay, cyan dashed for the ghost preview,
  // violet glow for a portal
  ctx.save();
  if (opts.ghost) { ctx.strokeStyle = '#37e0ff'; ctx.setLineDash([12, 9]); ctx.lineWidth = 4; }
  else if (opts.fresh > 0) { ctx.strokeStyle = `rgba(255,210,63,${0.35 + opts.fresh * 0.65})`; ctx.lineWidth = 5; }
  else if (kind === 'portal') { ctx.strokeStyle = 'rgba(192,132,252,0.9)'; ctx.lineWidth = 4; }
  else { ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2.5; }
  ctx.beginPath();
  ctx.moveTo(ptsL[0].x, ptsL[0].y);
  for (const p of ptsL) ctx.lineTo(p.x, p.y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(ptsR[i].x, ptsR[i].y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawGap(ctx, race, gap, time) {
  const def = race.def;
  const steps = 7;
  const ptsL = [], ptsR = [];
  for (let i = 0; i <= steps; i++) {
    const s = gap.sStart + (i / steps) * GAP_LEN;
    ptsL.push(pointAt(race.track, s, -1.06));
    ptsR.push(pointAt(race.track, s, 1.06));
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ptsL[0].x, ptsL[0].y);
  for (const p of ptsL) ctx.lineTo(p.x, p.y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(ptsR[i].x, ptsR[i].y);
  ctx.closePath();
  ctx.fillStyle = def.decor === 'harbor' ? '#0a1230'
    : def.decor === 'volcano' ? '#571f0e' : def.groundAlt;
  ctx.fill();
  ctx.clip();
  // rough ground / black water texture
  const mid = pointAt(race.track, gap.sStart + GAP_LEN / 2, 0);
  ctx.translate(mid.x, mid.y);
  ctx.rotate(mid.angle + Math.PI / 2);
  if (def.decor === 'volcano') {
    // an unfilled gap here is a lava trench, not rough ground
    const lava = ctx.createLinearGradient(0, -GAP_LEN / 2, 0, GAP_LEN / 2);
    lava.addColorStop(0, '#ff5722'); lava.addColorStop(0.5, '#ffb703');
    lava.addColorStop(1, '#ff5722');
    ctx.fillStyle = lava;
    ctx.fillRect(-ROAD_HALF - 8, -GAP_LEN / 2, (ROAD_HALF + 8) * 2, GAP_LEN);
    ctx.strokeStyle = 'rgba(90,25,5,0.65)'; ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-ROAD_HALF + i * 40, -GAP_LEN / 2 + 14);
      ctx.quadraticCurveTo(-ROAD_HALF + i * 40 + 22, 0,
        -ROAD_HALF + i * 40 + 6, GAP_LEN / 2 - 14);
      ctx.stroke();
    }
  } else if (def.decor === 'harbor') {
    ctx.strokeStyle = 'rgba(125,249,255,0.5)'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-50 + (i % 3) * 48, -GAP_LEN / 2 + 16 + i * 24, 15, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();
    }
  } else {
    const rng = makeRng(gap.id * 331 + 7);
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = i % 3 ? 'rgba(0,0,0,0.20)' : 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(rng.range(-ROAD_HALF, ROAD_HALF), rng.range(-GAP_LEN / 2, GAP_LEN / 2),
        rng.range(3, 9), 0, 7);
      ctx.fill();
    }
  }
  // hazard teeth on both broken edges
  for (const edgeY of [-GAP_LEN / 2, GAP_LEN / 2]) {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#ffd23f' : '#22252d';
      const x = -ROAD_HALF - 6 + i * ((ROAD_HALF + 6) * 2 / 8);
      ctx.beginPath();
      ctx.moveTo(x, edgeY);
      ctx.lineTo(x + (ROAD_HALF + 6) / 4, edgeY + (edgeY < 0 ? 15 : -15));
      ctx.lineTo(x + (ROAD_HALF + 6) / 2, edgeY);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
  // wanted-shape sign floating over the gap
  const bob = Math.sin(time * 3 + gap.id) * 5;
  const sign = pointAt(race.track, gap.sStart + GAP_LEN / 2, 1.55);
  ctx.save();
  ctx.translate(sign.x, sign.y + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(3, 44 - bob, 30, 9, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#22252d'; ctx.fillRect(-3, 18, 6, 26);
  ctx.fillStyle = '#fff8e6';
  rrPath(ctx, -37, -40, 74, 62, 10); ctx.fill();
  ctx.strokeStyle = gap.want === 'portal' ? '#7c3aed' : '#e64545'; ctx.lineWidth = 4;
  rrPath(ctx, -37, -40, 74, 62, 10); ctx.stroke();
  drawTileIcon(ctx, gap.want, 0, -12, 52, 52);
  ctx.fillStyle = '#22252d';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LAY THIS', 0, 16);
  ctx.restore();
  // pulsing outline so the eye finds the hole fast
  ctx.save();
  ctx.strokeStyle = `rgba(230,69,69,${0.55 + Math.sin(time * 5) * 0.35})`;
  ctx.lineWidth = 4; ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(ptsL[0].x, ptsL[0].y);
  for (const p of ptsL) ctx.lineTo(p.x, p.y);
  for (let i = steps; i >= 0; i--) ctx.lineTo(ptsR[i].x, ptsR[i].y);
  ctx.closePath(); ctx.stroke();
  ctx.restore();
}

function drawKart(ctx, race, kart, time, opts = {}) {
  const pos = pointAt(race.track, kart.s, kart.lane);
  const air = kart.airT > 0 ? Math.sin(clampNum(kart.airT / 0.85, 0, 1) * Math.PI) : 0;
  const scale = 1 + air * 0.38;
  const wobble = kart.wobbleT > 0 ? Math.sin(time * 26 + kart.id) * 0.14 : 0;
  const spin = kart.spinT > 0 ? (1.15 - kart.spinT) * Math.PI * 4 : 0;
  ctx.save();
  if (opts.ghostKart) ctx.globalAlpha = 0.48;
  ctx.translate(pos.x, pos.y);
  // shadow stays on the ground while the kart flies (ghosts cast none)
  if (!opts.ghostKart) {
    ctx.fillStyle = `rgba(0,0,0,${0.30 - air * 0.14})`;
    ctx.beginPath(); ctx.ellipse(4, 10 + air * 16, 34 * (1 - air * 0.25), 17, pos.angle, 0, 7); ctx.fill();
  }
  ctx.rotate(pos.angle + wobble + spin);
  ctx.scale(scale, scale);
  // boost flames
  if (kart.boostT > 0 && !opts.ghostKart) {
    const flick = 26 + Math.sin(time * 40 + kart.id * 3) * 9;
    for (const side of [-13, 13]) {
      const grad = ctx.createLinearGradient(-30, side, -30 - flick - 22, side);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.4, '#ff9f1c');
      grad.addColorStop(1, 'rgba(230,69,69,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-28, side - 7); ctx.lineTo(-32 - flick - 20, side);
      ctx.lineTo(-28, side + 7); ctx.closePath(); ctx.fill();
    }
  }
  // wheels
  ctx.fillStyle = '#1b1e26';
  for (const [wx, wy] of [[19, -24], [19, 24], [-20, -25], [-20, 25]]) {
    rrPath(ctx, wx - 9, wy - 6, 18, 12, 4); ctx.fill();
    ctx.fillStyle = '#565d6b';
    ctx.beginPath(); ctx.arc(wx, wy, 4, 0, 7); ctx.fill();
    ctx.fillStyle = '#1b1e26';
  }
  // body
  ctx.fillStyle = kart.color;
  rrPath(ctx, -30, -21, 62, 42, 13); ctx.fill();
  ctx.strokeStyle = opts.ghostKart ? 'rgba(191,239,255,0.95)' : 'rgba(0,0,0,0.35)';
  ctx.lineWidth = opts.ghostKart ? 3 : 2.5;
  if (opts.ghostKart) ctx.setLineDash([7, 5]);
  rrPath(ctx, -30, -21, 62, 42, 13); ctx.stroke();
  ctx.setLineDash([]);
  // nose cone + stripe
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  ctx.moveTo(32, 0); ctx.lineTo(12, -11); ctx.lineTo(12, 11); ctx.closePath(); ctx.fill();
  ctx.fillRect(-26, -4, 34, 8);
  // spoiler
  ctx.fillStyle = '#22252d';
  rrPath(ctx, -38, -24, 9, 48, 3); ctx.fill();
  ctx.fillStyle = kart.color;
  ctx.fillRect(-38, -24, 9, 7); ctx.fillRect(-38, 17, 9, 7);
  // seat + driver
  ctx.fillStyle = '#2b2f3a';
  rrPath(ctx, -16, -13, 24, 26, 7); ctx.fill();
  ctx.fillStyle = kart.suit;
  ctx.beginPath(); ctx.arc(-3, 0, 12, 0, 7); ctx.fill();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-1, 0, 10.5, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(20,26,40,0.9)';   // visor
  ctx.beginPath(); ctx.arc(3.5, 0, 6.5, -1.1, 1.1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.arc(-4, -4, 3, 0, 7); ctx.fill();
  // steering wheel
  ctx.strokeStyle = '#1b1e26'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(11, 0, 6, 0, 7); ctx.stroke();
  ctx.restore();
  // shield bubble + name tag (unrotated)
  if (kart.shieldT > 0) {
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.fillStyle = 'rgba(125,249,255,0.20)';
    ctx.strokeStyle = 'rgba(125,249,255,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 46 + Math.sin(time * 6) * 3, 0, 7);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(-16, -18, 7, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.save();
  if (opts.ghostKart) ctx.globalAlpha = 0.85;
  ctx.translate(pos.x, pos.y - 52 - air * 22);
  ctx.font = 'bold 15px system-ui, sans-serif';
  const label = opts.ghostKart ? '👻 GHOST' : kart.isPlayer ? '▼ YOU' : kart.name;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = opts.ghostKart ? 'rgba(30,60,90,0.85)'
    : kart.isPlayer ? '#ffd23f' : 'rgba(20,24,36,0.72)';
  rrPath(ctx, -w / 2, -13, w, 24, 8); ctx.fill();
  ctx.fillStyle = kart.isPlayer && !opts.ghostKart ? '#22252d' : '#dff6ff';
  if (!kart.isPlayer && !opts.ghostKart) ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
  return pos;
}

// Your best lap, racing beside you: a translucent echo of the kart you
// were one lap ago, dashed outline, no shadow, no collision.
function drawGhostKart(ctx, race, time) {
  const at = ghostAt(race);
  if (!at) return;
  const ghostKart = {
    id: 99, name: 'GHOST', isPlayer: false,
    color: '#9fdcff', helmet: '#e8fbff', suit: '#3a6ea8',
    s: at.s, lane: at.lane,
    airT: 0, wobbleT: 0, spinT: 0, boostT: 0, shieldT: 0,
  };
  // faint trail of where the ghost has just been
  const samples = race.ghost.best.samples;
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = '#bfefff';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.setLineDash([2, 14]);
  ctx.beginPath();
  let started = false;
  for (const sm of samples) {
    if (sm.t < at.t - 2.4 || sm.t > at.t) continue;
    const p = pointAt(race.track, sm.s, sm.lane);
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  if (started) ctx.stroke();
  ctx.restore();
  drawKart(ctx, race, ghostKart, time, { ghostKart: true });
}

function drawFinishArch(ctx, race, time) {
  const at = (lane) => pointAt(race.track, 0, lane);
  const l = at(-1.5), r = at(1.5), mid = at(0);
  const ang = Math.atan2(r.y - l.y, r.x - l.x);
  ctx.save();
  // chequered start line across the tarmac
  ctx.translate(mid.x, mid.y);
  ctx.rotate(mid.angle + Math.PI / 2);
  const sq = (ROAD_HALF * 2) / 10;
  for (let i = 0; i < 10; i++) for (let j = 0; j < 2; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#14161c' : '#f7f3e8';
    ctx.fillRect(-ROAD_HALF + i * sq, -sq + j * sq, sq, sq);
  }
  ctx.restore();
  // posts + banner
  for (const p of [l, r]) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(5, 8, 22, 10, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#22252d';
    rrPath(ctx, -13, -64, 26, 72, 6); ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#f7f3e8' : '#e64545';
      ctx.fillRect(-13, -64 + i * 18, 26, 9);
    }
    ctx.restore();
  }
  ctx.save();
  ctx.translate(mid.x, mid.y - 58);
  ctx.rotate(ang);
  const w = Math.hypot(r.x - l.x, r.y - l.y);
  ctx.fillStyle = '#22252d';
  rrPath(ctx, -w / 2 - 8, -26, w + 16, 52, 10); ctx.fill();
  ctx.fillStyle = '#ffd23f';
  rrPath(ctx, -w / 2 - 8, -26, w + 16, 9, 4); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🏁 FINISH 🏁', 0, 3);
  // bunting flags
  for (let i = 0; i < 9; i++) {
    const fx = -w / 2 + (i + 0.5) * (w / 9);
    ctx.fillStyle = ['#e64545', '#ffd23f', '#37c978', '#4f83e3', '#ef5da8'][i % 5];
    const sway = Math.sin(time * 4 + i) * 3;
    ctx.beginPath();
    ctx.moveTo(fx - 13, 26); ctx.lineTo(fx + 13, 26); ctx.lineTo(fx + sway, 48);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// Lap-weather atmosphere, screen-space over the world: tailwind streaks
// racing past, oil-rain patter, ink-fountain sparkles rising. Positions
// are hashed from the clock so the layer is pure decoration — the real
// effects (speed, slicks, ink) live in sim.js.
function drawWeatherLayer(ctx, race, time) {
  const kind = race.weather?.kind;
  if (!kind || kind === 'calm' || race.phase === 'countdown') return;
  ctx.save();
  if (kind === 'tailwind') {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const seed = i * 137.5;
      const x = ((seed + time * 620) % (VIEW_W + 240)) - 120;
      const y = (seed * 7.3) % VIEW_H;
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 54 + (i % 4) * 22, y - 6);
      ctx.stroke();
    }
  } else if (kind === 'oilrain') {
    ctx.fillStyle = 'rgba(16,20,44,0.16)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.strokeStyle = 'rgba(30,26,60,0.55)';
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const seed = i * 211.7;
      const x = (seed + time * 130) % VIEW_W;
      const y = (seed * 3.1 + time * 560) % (VIEW_H + 40) - 20;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 5, y + 17);
      ctx.stroke();
    }
  } else if (kind === 'inkfountain') {
    for (let i = 0; i < 42; i++) {
      const seed = i * 173.3;
      const x = (seed + Math.sin(time * 1.6 + i) * 26) % VIEW_W;
      const y = VIEW_H - ((seed * 2.7 + time * 95) % (VIEW_H + 30));
      ctx.fillStyle = i % 3 ? 'rgba(55,224,255,0.65)' : 'rgba(192,132,252,0.65)';
      ctx.beginPath();
      ctx.arc(x, y, 2.4 + (i % 4), 0, 7);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Camera: ride behind the player, look up the road. Returns transform.
export function cameraFor(race, zoom = 0.88) {
  const p = pointAt(race.track, race.player.s, race.player.lane);
  const look = 150;
  return {
    x: p.x + Math.cos(p.angle) * look * 0.55,
    y: p.y + Math.sin(p.angle) * look * 0.55,
    scale: zoom,
    playerPos: p,
  };
}

// Draw the whole world. opts: {time, dt, ghost:{gapId|atS,kind}, cam}
export function drawWorld(ctx, race, opts = {}) {
  const time = opts.time ?? race.time;
  const cam = opts.cam ?? cameraFor(race);
  if (opts.dt) stepFx(opts.dt);
  const def = race.def;
  // ground
  ctx.fillStyle = def.ground;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2 + 26);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  // mown stripes / dock planks in world space
  const viewR = 950 / cam.scale;
  const stripe = 150;
  ctx.fillStyle = def.groundAlt;
  ctx.globalAlpha = 0.55;
  const x0 = Math.floor((cam.x - viewR) / stripe) * stripe;
  for (let x = x0; x < cam.x + viewR; x += stripe * 2)
    ctx.fillRect(x, cam.y - viewR, stripe, viewR * 2);
  ctx.globalAlpha = 1;
  // scenery under the road edges
  for (const item of decorFor(race)) {
    if (Math.abs(item.x - cam.x) > viewR || Math.abs(item.y - cam.y) > viewR) continue;
    drawDecor(ctx, race, item);
  }
  // road ribbon: kerbs, edge, tarmac — segment strokes for alternating kerb
  const samples = race.track.samples;
  const n = samples.length;
  const segVisible = (i) => {
    const p = samples[i];
    return Math.abs(p.x - cam.x) < viewR && Math.abs(p.y - cam.y) < viewR;
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [width, style] of [
    [ROAD_HALF * 2 + 26, null],           // kerb (alternating below)
    [ROAD_HALF * 2 + 8, def.roadEdge],
    [ROAD_HALF * 2, def.road],
  ]) {
    ctx.lineWidth = width;
    if (style) {
      ctx.strokeStyle = style;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= n; i++) {
        const p = samples[i % n];
        if (!segVisible(i % n)) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    } else {
      for (let i = 0; i < n; i += 4) {
        if (!segVisible(i)) continue;
        ctx.strokeStyle = (i / 4) % 2 ? def.kerbA : def.kerbB;
        ctx.beginPath();
        ctx.moveTo(samples[i].x, samples[i].y);
        for (let j = 1; j <= 4; j++) {
          const p = samples[(i + j) % n];
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
    }
  }
  // centre dashes
  ctx.strokeStyle = 'rgba(247,243,232,0.85)';
  ctx.lineWidth = 6;
  ctx.setLineDash([34, 40]);
  ctx.beginPath();
  let started = false;
  for (let i = 0; i <= n; i++) {
    const p = samples[i % n];
    if (!segVisible(i % n)) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  // gaps and laid tiles
  for (const gap of race.gaps) {
    const mid = pointAt(race.track, gap.sStart + GAP_LEN / 2, 0);
    if (Math.abs(mid.x - cam.x) > viewR || Math.abs(mid.y - cam.y) > viewR) continue;
    if (gap.placed)
      drawTileSlab(ctx, race, gap.sStart - 6, GAP_LEN + 12, gap.placed.kind,
        { fresh: gap.placed.fresh, time });
    else drawGap(ctx, race, gap, time);
  }
  for (const pad of race.pads)
    drawTileSlab(ctx, race, pad.s - 42, 84, pad.kind, { fresh: pad.fresh, time });
  // placement ghost
  if (opts.ghost) {
    const g = opts.ghost;
    if (g.gapId !== null && g.gapId !== undefined) {
      const gap = race.gaps[g.gapId];
      if (gap && !gap.placed)
        drawTileSlab(ctx, race, gap.sStart - 6, GAP_LEN + 12, g.kind, { ghost: true, time });
    } else if (g.atS !== null && g.atS !== undefined) {
      drawTileSlab(ctx, race, g.atS - 42, 84, g.kind, { ghost: true, time });
    }
  }
  drawFinishArch(ctx, race, time);
  // oil slicks
  for (const oil of race.oils) {
    const p = pointAt(race.track, oil.s, oil.lane);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = 'rgba(18,16,34,0.88)';
    ctx.beginPath(); ctx.ellipse(0, 0, 30, 19, p.angle, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,120,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-7, -5, 13, 6, p.angle, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(8, -6, 3.5, 0, 7); ctx.fill();
    ctx.restore();
  }
  // coins
  for (const coin of race.coins) {
    if (coin.taken) continue;
    const p = pointAt(race.track, coin.s, coin.lane);
    if (Math.abs(p.x - cam.x) > viewR || Math.abs(p.y - cam.y) > viewR) continue;
    const squish = Math.abs(Math.sin(time * 4 + coin.s * 0.02));
    ctx.save();
    ctx.translate(p.x, p.y + Math.sin(time * 3 + coin.s) * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(2, 9, 11, 4.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.ellipse(0, 0, 6 + squish * 6, 12, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c9930a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, 0, 6 + squish * 6, 12, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.ellipse(-2, -3, 3, 5, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  // item crates
  for (const box of race.boxes) {
    if (box.taken) continue;
    const p = pointAt(race.track, box.s, box.lane);
    if (Math.abs(p.x - cam.x) > viewR || Math.abs(p.y - cam.y) > viewR) continue;
    const bob = Math.sin(time * 3.4 + box.s * 0.01) * 5;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(2, 24 - bob, 20, 7, 0, 0, 7); ctx.fill();
    ctx.rotate(Math.sin(time * 2 + box.s) * 0.12);
    const grad = ctx.createLinearGradient(-20, -20, 20, 20);
    grad.addColorStop(0, '#ff8fab'); grad.addColorStop(0.5, '#ef5da8');
    grad.addColorStop(1, '#8b5cf6');
    ctx.fillStyle = grad;
    rrPath(ctx, -21, -21, 42, 42, 9); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
    rrPath(ctx, -21, -21, 42, 42, 9); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
    ctx.restore();
  }
  // next-gap beacon: a bouncing arrow over the hole you must fill next
  const upcoming = race.phase === 'race' ? nextGap(race) : null;
  if (upcoming) {
    const d = lapDelta(race.track, race.player.s, upcoming.sStart);
    if (d > -40 && d < 1100) {
      const p = pointAt(race.track, upcoming.sStart + GAP_LEN / 2, 0);
      ctx.save();
      ctx.translate(p.x, p.y - 96 + Math.sin(time * 5) * 9);
      ctx.fillStyle = '#e64545';
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 26); ctx.lineTo(-19, -4); ctx.lineTo(-7, -4);
      ctx.lineTo(-7, -24); ctx.lineTo(7, -24); ctx.lineTo(7, -4); ctx.lineTo(19, -4);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
  // the best-lap ghost races under the real karts
  drawGhostKart(ctx, race, time);
  // karts, far-to-near by screen y
  const order = race.karts.slice()
    .map((k) => ({ k, p: pointAt(race.track, k.s, k.lane) }))
    .sort((a, b) => a.p.y - b.p.y);
  for (const { k } of order) drawKart(ctx, race, k, time);
  // particles + floaters
  for (const p of particles) {
    const a = 1 - p.life / p.ttl;
    ctx.globalAlpha = a * (p.kind === 'smoke' ? 0.4 : 0.95);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of floaters) {
    ctx.globalAlpha = clampNum(1.5 - f.life, 0, 1);
    ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20,24,36,0.85)';
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // lap weather, then a soft vignette
  drawWeatherLayer(ctx, race, time);
  const vg = ctx.createRadialGradient(640, 360, 420, 640, 360, 820);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(10,12,24,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
