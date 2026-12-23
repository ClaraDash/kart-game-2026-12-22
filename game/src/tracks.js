// tracks.js — the four circuits of Lay the Road 《铺路狂飙》.
//
// A circuit is a closed Catmull-Rom spline through hand-placed control
// points, resampled by arc length so "s" (distance along the road) is the
// one coordinate every kart, gap, coin and item box shares. The road is
// deliberately unfinished: each circuit has GAP zones where the tarmac
// simply stops, and the shape each gap wants (straight / curve / boost /
// ramp) is what the player's tile hand is for. You don't steer the kart.
// You lay the road under it.

import { clampNum } from './rng.js';

export const ROAD_HALF = 78;          // half the tarmac width, world units
export const TILE_KINDS = ['straight', 'curveL', 'curveR', 'boost', 'ramp', 'portal'];
export const TILE_NAMES = {
  straight: 'Straight Slab',
  curveL: 'Left Bend',
  curveR: 'Right Bend',
  boost: 'Boost Strip',
  ramp: 'Launch Ramp',
  portal: 'Portal Tile',
};

// gap: [fraction of lap, wanted tile kind]  (gap length is fixed in sim)
export const TRACKS = [
  {
    id: 'meadows',
    name: 'Sunny Meadows',
    cn: '晴空草甸',
    tagline: 'Gentle bends, honest gaps.',
    difficulty: 1,
    sky: '#8fd8f2', ground: '#58b368', groundAlt: '#4da65e',
    road: '#4a4f5a', roadEdge: '#f4f1e6', kerbA: '#e64545', kerbB: '#f7f3e8',
    decor: 'meadow', accent: '#ffb703',
    points: [[0, -620], [520, -560], [760, -240], [640, 120], [820, 420],
      [430, 640], [40, 520], [-260, 700], [-640, 560], [-780, 160],
      [-560, -160], [-700, -480], [-340, -660]],
    gaps: [[0.16, 'portal'], [0.34, 'curveR'], [0.52, 'boost'],
      [0.68, 'curveL'], [0.86, 'ramp']],
    itemRows: [0.08, 0.44, 0.78],
    coinArcs: [0.24, 0.60, 0.93],
  },
  {
    id: 'dunes',
    name: 'Sunset Dunes',
    cn: '落日沙丘',
    tagline: 'Hairpins over the canyon.',
    difficulty: 2,
    sky: '#f6b17a', ground: '#e0a458', groundAlt: '#d1943f',
    road: '#5b4a3f', roadEdge: '#ffe8c9', kerbA: '#c1443c', kerbB: '#ffe8c9',
    decor: 'dune', accent: '#ff7b54',
    points: [[0, -700], [420, -640], [560, -320], [300, -120], [620, 80],
      [760, 420], [380, 620], [60, 420], [-220, 680], [-620, 620],
      [-520, 240], [-820, -40], [-560, -380], [-760, -640], [-360, -760]],
    gaps: [[0.12, 'curveR'], [0.27, 'ramp'], [0.41, 'curveL'],
      [0.55, 'portal'], [0.69, 'boost'], [0.82, 'curveR'], [0.93, 'curveL']],
    itemRows: [0.06, 0.34, 0.62, 0.88],
    coinArcs: [0.19, 0.48, 0.76],
  },
  {
    id: 'harbor',
    name: 'Neon Harbor',
    cn: '霓虹港湾',
    tagline: 'Night docks, gaps over black water.',
    difficulty: 3,
    sky: '#141b3d', ground: '#1d2a52', groundAlt: '#182344',
    road: '#2c3350', roadEdge: '#7df9ff', kerbA: '#ff4fd8', kerbB: '#7df9ff',
    decor: 'harbor', accent: '#7df9ff',
    points: [[0, -660], [560, -600], [820, -300], [520, -60], [860, 240],
      [560, 560], [140, 440], [-120, 720], [-560, 600], [-420, 220],
      [-840, 40], [-640, -340], [-820, -620], [-380, -720]],
    gaps: [[0.10, 'boost'], [0.23, 'curveL'], [0.36, 'ramp'],
      [0.49, 'curveR'], [0.61, 'portal'], [0.74, 'curveL'],
      [0.85, 'boost'], [0.94, 'curveR']],
    itemRows: [0.05, 0.30, 0.56, 0.80],
    coinArcs: [0.17, 0.43, 0.68, 0.90],
  },
  {
    id: 'volcano',
    name: 'Volcano Ridge',
    cn: '火山脊',
    tagline: 'Basalt switchbacks over live lava.',
    difficulty: 4,
    sky: '#3d1f1a', ground: '#2e2420', groundAlt: '#241b17',
    road: '#4b4038', roadEdge: '#ffb703', kerbA: '#ff5722', kerbB: '#f7e8d0',
    decor: 'volcano', accent: '#ff6b35',
    points: [[0, -680], [480, -620], [780, -340], [560, -80], [840, 220],
      [620, 560], [180, 470], [-80, 720], [-520, 640], [-760, 300],
      [-480, 20], [-820, -260], [-620, -600], [-300, -740]],
    gaps: [[0.08, 'curveR'], [0.18, 'ramp'], [0.28, 'curveL'],
      [0.38, 'boost'], [0.48, 'portal'], [0.58, 'curveR'],
      [0.68, 'straight'], [0.78, 'curveL'], [0.90, 'ramp']],
    itemRows: [0.04, 0.24, 0.44, 0.64, 0.84],
    coinArcs: [0.13, 0.33, 0.53, 0.73, 0.93],
  },
];

const SAMPLES = 900;

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Build the arc-length table for one circuit definition.
export function buildTrack(def) {
  const pts = def.points;
  const raw = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[(i - 1 + pts.length) % pts.length];
    const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
    const p3 = pts[(i + 2) % pts.length];
    for (let j = 0; j < 60; j++) raw.push(catmull(p0, p1, p2, p3, j / 60));
  }
  // cumulative length, then resample evenly
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1], b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[cum.length - 1];
  const samples = [];
  let seg = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const target = (i / SAMPLES) * length;
    while (seg < raw.length - 1 && cum[seg + 1] < target) seg++;
    const a = raw[seg % raw.length], b = raw[(seg + 1) % raw.length];
    const span = Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const t = clampNum((target - cum[seg]) / span, 0, 1);
    samples.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t });
  }
  for (let i = 0; i < SAMPLES; i++) {
    const prev = samples[(i - 1 + SAMPLES) % SAMPLES];
    const next = samples[(i + 1) % SAMPLES];
    const cur = samples[i];
    cur.angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const a2 = samples[(i + 6) % SAMPLES].angle ?? cur.angle;
    cur.curve = 0; // filled below once angles exist
    cur._a2 = a2;
  }
  for (let i = 0; i < SAMPLES; i++) {
    let d = samples[(i + 8) % SAMPLES].angle - samples[(i - 8 + SAMPLES) % SAMPLES].angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    samples[i].curve = d; // signed bend over ~16 samples
    delete samples[i]._a2;
  }
  return { def, samples, length };
}

// Position + heading at arc distance s (wraps), offset sideways by lane
// (-1..1 across the tarmac, 0 = centre line).
export function pointAt(track, s, lane = 0) {
  const L = track.length;
  const wrapped = ((s % L) + L) % L;
  const f = (wrapped / L) * SAMPLES;
  const i = Math.floor(f) % SAMPLES;
  const j = (i + 1) % SAMPLES;
  const t = f - Math.floor(f);
  const a = track.samples[i], b = track.samples[j];
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  let dAng = b.angle - a.angle;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  const angle = a.angle + dAng * t;
  const off = lane * (ROAD_HALF - 18);
  return {
    x: x + Math.cos(angle + Math.PI / 2) * off,
    y: y + Math.sin(angle + Math.PI / 2) * off,
    angle,
    curve: a.curve + (b.curve - a.curve) * t,
  };
}

// Signed distance from s to target along the lap, in (-L/2, L/2].
export function lapDelta(track, from, to) {
  const L = track.length;
  let d = (((to - from) % L) + L) % L;
  if (d > L / 2) d -= L;
  return d;
}
