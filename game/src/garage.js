// garage.js — the Garage 车库 for Lay the Road 《铺路狂飙》.
//
// Between races the kart lives here: eight paint jobs earned by doing
// the things the game is about (perfect tiles, portal hops, ghost
// hunts, cup points), stickers, wings and tyres to mix, and a small
// pool of tuning points split across the four things a road-layer
// actually feels — top speed, acceleration, ink recovery and hand
// luck. Tuning is a trade, never a free lunch: the pool is fixed, so
// every point of speed is a point of ink you chose not to have.
//
// Like cup.js, the first half is pure logic for the Node selftest, the
// middle is a validated save codec, and the end is the DOM panel the
// player opens with the G key, complete with a live canvas preview of
// the kart wearing exactly what you picked.

// ---------------------------------------------------------------------------
// Paint jobs. `unlock` is a plain { stat, need, label } rule checked
// against lifetime stats; need 0 means it is yours from the first lap.
// Colours are body / accent / trim, used by the preview painter and
// shown as swatches in the panel.
// ---------------------------------------------------------------------------

export const PAINTS = [
  { id: 'ribbon-yellow', name: 'Ribbon Yellow 丝带黄',
    body: '#ffd23f', accent: '#22252d', trim: '#f7f3e8',
    blurb: 'The house colours. The road recognises you.',
    unlock: { stat: 'races', need: 0, label: 'Yours from the start' } },
  { id: 'kerb-red', name: 'Kerb Red 路肩红',
    body: '#e63946', accent: '#f7f3e8', trim: '#22252d',
    blurb: 'Painted the colour of every kerb you have kissed.',
    unlock: { stat: 'races', need: 1, label: 'Finish 1 race' } },
  { id: 'inkwell', name: 'Inkwell 墨池黑',
    body: '#232946', accent: '#8ecae6', trim: '#eebbc3',
    blurb: 'Dipped in the ink tank. Refills look invisible.',
    unlock: { stat: 'perfects', need: 10, label: 'Lay 10 perfect tiles' } },
  { id: 'portal-violet', name: 'Portal Violet 传送紫',
    body: '#7b2cbf', accent: '#c77dff', trim: '#10002b',
    blurb: 'It hums faintly near gaps. Vex approves.',
    unlock: { stat: 'portals', need: 5, label: 'Hop 5 portals' } },
  { id: 'ghost-mint', name: 'Ghost Mint 幽灵薄荷',
    body: '#b8f1cc', accent: '#2d6a4f', trim: '#f7f3e8',
    blurb: 'Pale as the rival you keep outrunning: yourself.',
    unlock: { stat: 'ghostBeats', need: 3, label: 'Beat your ghost 3 times' } },
  { id: 'podium-gold', name: 'Podium Gold 领奖台金',
    body: '#f4b942', accent: '#7f4f24', trim: '#fff3d6',
    blurb: 'Not solid gold. The shine, however, is regulation.',
    unlock: { stat: 'podiums', need: 3, label: 'Stand on 3 podiums' } },
  { id: 'champion-cream', name: 'Champion Cream 冠军奶油',
    body: '#f7f3e8', accent: '#c1121f', trim: '#22252d',
    blurb: 'Reserved for drivers who have lifted the 铺路杯.',
    unlock: { stat: 'cupPoints', need: 60, label: 'Score 60 cup points' } },
  { id: 'midnight-asphalt', name: 'Midnight Asphalt 午夜沥青',
    body: '#343a40', accent: '#ffd23f', trim: '#adb5bd',
    blurb: 'Fresh tarmac at 2 a.m., dashed line and all.',
    unlock: { stat: 'wins', need: 5, label: 'Win 5 races' } },
];

export const STICKERS = [
  { id: 'none', name: 'No sticker 无贴纸', glyph: '', blurb: 'Clean bodywork.' },
  { id: 'star', name: 'Star 星星', glyph: '★', blurb: 'One for every perfect lap.' },
  { id: 'bolt', name: 'Bolt 闪电', glyph: '⚡', blurb: 'Boost-strip energy.' },
  { id: 'road', name: 'Road 路', glyph: '路', blurb: 'The whole point, in one character.' },
  { id: 'cup', name: 'Cup 奖杯', glyph: '杯', blurb: 'Aim high, lay straight.' },
  { id: 'cat', name: 'Cat 猫', glyph: '猫', blurb: 'Nine lives, three laps.' },
];

export const WINGS = [
  { id: 'none', name: 'No wing 无尾翼', blurb: 'Featherweight. Brave on ramps.' },
  { id: 'lip', name: 'Lip spoiler 小鸭尾', blurb: 'A polite suggestion of downforce.' },
  { id: 'gt', name: 'GT wing GT 尾翼', blurb: 'Serious plank, serious corners.' },
  { id: 'banner', name: 'Banner wing 横幅尾翼', blurb: 'Flies your colours at speed.' },
];

export const TYRES = [
  { id: 'slick', name: 'Slicks 光头胎', blurb: 'Dry-road royalty.' },
  { id: 'wet', name: 'Wet wets 雨胎', blurb: 'For when the lap weather turns.' },
  { id: 'kerb', name: 'Kerb-hoppers 路肩胎', blurb: 'Chunky sidewalls, forgiving edges.' },
  { id: 'gold', name: 'Gold walls 金边胎', blurb: 'Slow? No. Shy? Never.' },
];

// ---------------------------------------------------------------------------
// Tuning: four dials, one fixed pool. Each dial runs 0..MAX_PER_DIAL
// and the four together may not exceed POINT_POOL, so a build is always
// a decision. `effectFor` turns points into the multipliers the sim
// would feel, kept here as pure numbers so tests can pin the trade.
// ---------------------------------------------------------------------------

export const DIALS = [
  { id: 'topSpeed', name: 'Top speed 极速', blurb: 'Straight-line pace once the road exists.' },
  { id: 'accel', name: 'Acceleration 加速', blurb: 'How fast the kart forgives a wobble.' },
  { id: 'inkRegen', name: 'Ink recovery 墨水回复', blurb: 'Tiles cost ink; this refills the tank.' },
  { id: 'handLuck', name: 'Hand luck 手牌幸运', blurb: 'Biases the hand toward the tile you need.' },
];

export const POINT_POOL = 10;
export const MAX_PER_DIAL = 6;
export const BASE_TUNING = { topSpeed: 3, accel: 3, inkRegen: 2, handLuck: 2 };

export function tuningTotal(tuning) {
  return DIALS.reduce((sum, d) => sum + (Number.isFinite(tuning?.[d.id])
    ? Math.max(0, Math.floor(tuning[d.id])) : 0), 0);
}

export function pointsLeft(tuning) {
  return POINT_POOL - tuningTotal(tuning);
}

// Validate a tuning object: every dial an integer in range, pool not
// overspent. Returns { ok, errors } with player-readable reasons.
export function validateTuning(tuning) {
  const errors = [];
  if (!tuning || typeof tuning !== 'object') {
    return { ok: false, errors: ['tuning is missing'] };
  }
  for (const dial of DIALS) {
    const v = tuning[dial.id];
    if (!Number.isInteger(v)) errors.push(`${dial.id} must be a whole number`);
    else if (v < 0) errors.push(`${dial.id} cannot go below 0`);
    else if (v > MAX_PER_DIAL) errors.push(`${dial.id} caps at ${MAX_PER_DIAL}`);
  }
  if (errors.length === 0 && tuningTotal(tuning) > POINT_POOL) {
    errors.push(`pool is ${POINT_POOL} points, this build spends ${tuningTotal(tuning)}`);
  }
  return { ok: errors.length === 0, errors };
}

// Nudge one dial by delta, refusing any move that breaks the rules.
// Returns a new tuning object, or null if the move is illegal — the
// panel greys the button out, the tests pin the refusal.
export function adjustTuning(tuning, dialId, delta) {
  if (!DIALS.some((d) => d.id === dialId)) return null;
  if (!Number.isInteger(delta) || delta === 0) return null;
  const next = { ...BASE_TUNING, ...tuning };
  next[dialId] = (Number.isInteger(next[dialId]) ? next[dialId] : 0) + delta;
  return validateTuning(next).ok ? next : null;
}

// What a build does, in multipliers around 1.0. Each point is worth a
// few percent; a maxed dial is a real edge paid for elsewhere.
export function effectFor(tuning) {
  const t = { ...BASE_TUNING, ...(validateTuning(tuning).ok ? tuning : {}) };
  return {
    topSpeedMul: 1 + (t.topSpeed - 3) * 0.02,
    accelMul: 1 + (t.accel - 3) * 0.03,
    inkRegenMul: 1 + (t.inkRegen - 2) * 0.08,
    handLuckBonus: (t.handLuck - 2) * 0.04,
  };
}

export function describeBuild(tuning) {
  const t = { ...BASE_TUNING, ...tuning };
  const ranked = [...DIALS].sort((a, b) => t[b.id] - t[a.id]);
  const top = ranked[0];
  const bottom = ranked[ranked.length - 1];
  if (t[top.id] === t[bottom.id]) return 'A balanced kart, ready for any road.';
  return `Built for ${top.name.split(' ')[0].toLowerCase()}, ` +
    `trading away ${bottom.name.split(' ')[0].toLowerCase()}.`;
}

// ---------------------------------------------------------------------------
// Lifetime stats and unlocks.
// ---------------------------------------------------------------------------

export const STAT_KEYS = ['races', 'wins', 'podiums', 'perfects',
  'portals', 'ghostBeats', 'cupPoints'];

export function emptyStats() {
  const stats = {};
  for (const key of STAT_KEYS) stats[key] = 0;
  return stats;
}

export function cleanStats(raw) {
  const stats = emptyStats();
  if (raw && typeof raw === 'object') {
    for (const key of STAT_KEYS) {
      const n = raw[key];
      if (Number.isFinite(n)) stats[key] = Math.max(0, Math.min(99999, Math.floor(n)));
    }
  }
  return stats;
}

// Fold one finished race into lifetime stats. Unknown keys are ignored
// and negatives never subtract: stats only ever grow.
export function recordStats(stats, delta = {}) {
  const next = cleanStats(stats);
  for (const key of STAT_KEYS) {
    const n = delta[key];
    if (Number.isFinite(n) && n > 0) next[key] += Math.floor(n);
  }
  return next;
}

export function isUnlocked(paint, stats) {
  const clean = cleanStats(stats);
  return (clean[paint.unlock.stat] || 0) >= paint.unlock.need;
}

export function unlockedPaints(stats) {
  return PAINTS.filter((p) => isUnlocked(p, stats));
}

export function lockedPaints(stats) {
  return PAINTS.filter((p) => !isUnlocked(p, stats));
}

// Progress toward a paint, for the panel's "7 / 10 perfects" hint.
export function unlockProgress(paint, stats) {
  const clean = cleanStats(stats);
  const have = clean[paint.unlock.stat] || 0;
  return {
    have, need: paint.unlock.need,
    done: have >= paint.unlock.need,
    fraction: paint.unlock.need === 0 ? 1
      : Math.min(1, have / paint.unlock.need),
  };
}

export function paintById(id) {
  return PAINTS.find((p) => p.id === id) || PAINTS[0];
}

// ---------------------------------------------------------------------------
// Garage state + save codec. Same contract as cup.js: strict shape,
// forgiving values, never throws, locked paint in a save falls back to
// the house colours instead of wearing something unearned.
// ---------------------------------------------------------------------------

export const GARAGE_SAVE_KEY = 'lay-the-road-garage-v1';
export const GARAGE_SAVE_VERSION = 1;

export function createGarage() {
  return {
    version: GARAGE_SAVE_VERSION,
    paintId: PAINTS[0].id,
    stickerId: 'road',
    wingId: 'lip',
    tyreId: 'slick',
    tuning: { ...BASE_TUNING },
    stats: emptyStats(),
  };
}

function pickId(list, id, fallback) {
  return list.some((item) => item.id === id) ? id : fallback;
}

export function validateGarage(raw) {
  const garage = createGarage();
  if (!raw || typeof raw !== 'object') return garage;
  garage.stats = cleanStats(raw.stats);
  garage.paintId = pickId(PAINTS, raw.paintId, PAINTS[0].id);
  if (!isUnlocked(paintById(garage.paintId), garage.stats)) {
    garage.paintId = PAINTS[0].id;
  }
  garage.stickerId = pickId(STICKERS, raw.stickerId, 'road');
  garage.wingId = pickId(WINGS, raw.wingId, 'lip');
  garage.tyreId = pickId(TYRES, raw.tyreId, 'slick');
  garage.tuning = validateTuning(raw.tuning).ok
    ? { ...raw.tuning } : { ...BASE_TUNING };
  return garage;
}

export function serializeGarage(garage) {
  return JSON.stringify(validateGarage(garage));
}

export function parseGarage(text) {
  if (typeof text !== 'string' || !text) return createGarage();
  try {
    return validateGarage(JSON.parse(text));
  } catch {
    return createGarage();
  }
}

export function loadGarage(storage) {
  try {
    return parseGarage(storage && storage.getItem(GARAGE_SAVE_KEY));
  } catch {
    return createGarage();
  }
}

export function saveGarage(storage, garage) {
  try {
    if (storage) storage.setItem(GARAGE_SAVE_KEY, serializeGarage(garage));
    return true;
  } catch {
    return false;
  }
}

// Choose a paint if (and only if) it is unlocked. Returns a new garage
// or null, mirroring adjustTuning's refusal style.
export function choosePaint(garage, paintId) {
  const paint = PAINTS.find((p) => p.id === paintId);
  if (!paint || !isUnlocked(paint, garage.stats)) return null;
  return { ...validateGarage(garage), paintId };
}

export function choosePart(garage, kind, partId) {
  const lists = { sticker: STICKERS, wing: WINGS, tyre: TYRES };
  const list = lists[kind];
  if (!list || !list.some((p) => p.id === partId)) return null;
  const next = validateGarage(garage);
  next[`${kind}Id`] = partId;
  return next;
}

// ---------------------------------------------------------------------------
// Canvas preview: the kart from above, wearing the chosen paint,
// sticker, wing and tyres, parked on a scrap of freshly laid road.
// Pure drawing — same garage in, same picture out — so the panel can
// repaint on every click without a game loop.
// ---------------------------------------------------------------------------

export function drawGarageKart(ctx, garage, x, y, scale = 1) {
  const g = validateGarage(garage);
  const paint = paintById(g.paintId);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // A scrap of road under the kart: tarmac, kerbs, dashed centre line.
  ctx.fillStyle = '#3a3f4a';
  ctx.fillRect(-150, -86, 300, 172);
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 ? '#f7f3e8' : '#e63946';
    ctx.fillRect(-150 + i * 30, -86, 30, 10);
    ctx.fillRect(-150 + i * 30, 76, 30, 10);
  }
  ctx.fillStyle = '#f7f3e8';
  for (let i = 0; i < 5; i++) ctx.fillRect(-140 + i * 62, -3, 34, 6);

  // Tyres first, so the body overlaps their inner edges.
  const tyreColour = g.tyreId === 'gold' ? '#8a6d1f'
    : g.tyreId === 'wet' ? '#1d3557' : '#15171c';
  ctx.fillStyle = tyreColour;
  const tyreW = g.tyreId === 'kerb' ? 30 : 24;
  for (const [tx, ty] of [[-78, -58], [52, -58], [-78, 34], [52, 34]]) {
    ctx.beginPath();
    ctx.roundRect(tx, ty, tyreW, 24, 7);
    ctx.fill();
    if (g.tyreId === 'gold') {
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // Wing behind the body, sized by the chosen plank.
  if (g.wingId !== 'none') {
    const wingW = g.wingId === 'gt' ? 118 : g.wingId === 'banner' ? 104 : 84;
    const wingH = g.wingId === 'lip' ? 12 : 20;
    ctx.fillStyle = paint.accent;
    ctx.beginPath();
    ctx.roundRect(-96, -wingW / 2, wingH, wingW, 6);
    ctx.fill();
    ctx.fillStyle = paint.trim;
    ctx.fillRect(-96, -wingW / 2, 4, wingW);
    if (g.wingId === 'banner') {
      ctx.fillStyle = paint.body;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.save();
      ctx.translate(-86, 0);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText('铺路狂飙', 0, 5);
      ctx.restore();
    }
  }

  // Body: nose to the right, the way the road runs.
  ctx.fillStyle = paint.body;
  ctx.beginPath();
  ctx.roundRect(-84, -44, 176, 88, 26);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(58, -30, 52, 60, 22);
  ctx.fill();
  // Racing stripe and side pods in the accent colour.
  ctx.fillStyle = paint.accent;
  ctx.fillRect(-84, -9, 194, 18);
  ctx.beginPath();
  ctx.roundRect(-70, -52, 74, 16, 8);
  ctx.roundRect(-70, 36, 74, 16, 8);
  ctx.fill();
  // Cockpit and driver helmet.
  ctx.fillStyle = '#22252d';
  ctx.beginPath();
  ctx.roundRect(-38, -26, 62, 52, 16);
  ctx.fill();
  ctx.fillStyle = paint.trim;
  ctx.beginPath();
  ctx.arc(-8, 0, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paint.accent;
  ctx.fillRect(-25, -4, 34, 8);
  // Nose number roundel.
  ctx.fillStyle = paint.trim;
  ctx.beginPath();
  ctx.arc(82, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paint.accent;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('8', 82, 1);

  // Sticker glyph on the rear deck.
  const sticker = STICKERS.find((s) => s.id === g.stickerId);
  if (sticker && sticker.glyph) {
    ctx.fillStyle = paint.trim;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(sticker.glyph, -58, 0);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// DOM panel (browser only). hooks: { announce(text) }. Every control
// writes through to localStorage immediately, so closing the tab mid-
// fiddle still keeps the build you were admiring.
// ---------------------------------------------------------------------------

export function createGaragePanel(hooks) {
  let garage = loadGarage(window.localStorage);

  const overlay = document.createElement('div');
  overlay.className = 'ltr-panel-overlay';
  overlay.hidden = true;
  overlay.innerHTML =
    '<div class="ltr-panel" role="dialog" aria-modal="true" ' +
    'aria-label="Garage 车库"></div>';
  document.body.appendChild(overlay);
  const panel = overlay.firstElementChild;

  function persist() { saveGarage(window.localStorage, garage); }

  function optionButtons(kind, list) {
    return list.map((item) => {
      const active = garage[`${kind}Id`] === item.id ? ' ltr-active' : '';
      return `<button type="button" class="ltr-chip${active}" ` +
        `data-kind="${kind}" data-id="${item.id}" title="${item.blurb}">` +
        `${item.name}</button>`;
    }).join('');
  }

  function paintButtons() {
    return PAINTS.map((paint) => {
      const progress = unlockProgress(paint, garage.stats);
      const active = garage.paintId === paint.id ? ' ltr-active' : '';
      const locked = progress.done ? '' : ' ltr-locked';
      const hint = progress.done ? paint.blurb
        : `${paint.unlock.label} (${progress.have}/${progress.need})`;
      return `<button type="button" class="ltr-chip ltr-paint${active}${locked}" ` +
        `data-kind="paint" data-id="${paint.id}" title="${hint}" ` +
        `${progress.done ? '' : 'disabled'}>` +
        `<span class="ltr-swatch" style="background:${paint.body};` +
        `border-color:${paint.accent}"></span>${paint.name}` +
        `${progress.done ? '' : ` 🔒 ${progress.have}/${progress.need}`}</button>`;
    }).join('');
  }

  function dialRows() {
    const left = pointsLeft(garage.tuning);
    return DIALS.map((dial) => {
      const value = garage.tuning[dial.id];
      const pips = '●'.repeat(value) + '○'.repeat(MAX_PER_DIAL - value);
      const canUp = adjustTuning(garage.tuning, dial.id, 1) !== null;
      const canDown = adjustTuning(garage.tuning, dial.id, -1) !== null;
      return `<div class="ltr-dial"><span class="ltr-dial-name" title="${dial.blurb}">` +
        `${dial.name}</span><span class="ltr-pips">${pips}</span>` +
        `<button type="button" data-dial="${dial.id}" data-delta="-1" ` +
        `${canDown ? '' : 'disabled'} aria-label="less ${dial.name}">−</button>` +
        `<strong>${value}</strong>` +
        `<button type="button" data-dial="${dial.id}" data-delta="1" ` +
        `${canUp ? '' : 'disabled'} aria-label="more ${dial.name}">+</button></div>`;
    }).join('') +
      `<p class="ltr-dim">${pointsLeft(garage.tuning)} of ${POINT_POOL} ` +
      `tuning points unspent · ${describeBuild(garage.tuning)}</p>`;
  }

  function render() {
    const fx = effectFor(garage.tuning);
    const paint = paintById(garage.paintId);
    panel.innerHTML =
      '<h2>车库 Garage</h2>' +
      `<p class="ltr-headline">${paint.name} — ${paint.blurb}</p>` +
      '<canvas class="ltr-preview" width="360" height="220" ' +
      'aria-label="Kart preview"></canvas>' +
      `<p class="ltr-dim">Effects: speed ×${fx.topSpeedMul.toFixed(2)} · ` +
      `accel ×${fx.accelMul.toFixed(2)} · ink ×${fx.inkRegenMul.toFixed(2)} · ` +
      `hand luck ${fx.handLuckBonus >= 0 ? '+' : ''}` +
      `${Math.round(fx.handLuckBonus * 100)}%</p>` +
      `<h3>Paint 涂装</h3><div class="ltr-chips">${paintButtons()}</div>` +
      `<h3>Sticker 贴纸</h3><div class="ltr-chips">${optionButtons('sticker', STICKERS)}</div>` +
      `<h3>Wing 尾翼</h3><div class="ltr-chips">${optionButtons('wing', WINGS)}</div>` +
      `<h3>Tyres 轮胎</h3><div class="ltr-chips">${optionButtons('tyre', TYRES)}</div>` +
      `<h3>Tuning 调校 (${POINT_POOL} points, max ${MAX_PER_DIAL} per dial)</h3>` +
      dialRows() +
      '<div class="ltr-actions">' +
      '<button type="button" data-act="reset">Reset build 重置</button>' +
      '<button type="button" data-act="close">Close 关闭 (Esc)</button></div>';
    const canvas = panel.querySelector('.ltr-preview');
    drawGarageKart(canvas.getContext('2d'), garage, 180, 110, 1.05);
    panel.querySelectorAll('button[data-kind]').forEach((btn) => {
      btn.addEventListener('click', () => choose(btn.dataset.kind, btn.dataset.id));
    });
    panel.querySelectorAll('button[data-dial]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = adjustTuning(garage.tuning, btn.dataset.dial,
          Number(btn.dataset.delta));
        if (next) { garage = { ...garage, tuning: next }; persist(); render(); }
      });
    });
    panel.querySelector('[data-act="reset"]').addEventListener('click', () => {
      const stats = garage.stats;
      garage = { ...createGarage(), stats };
      persist();
      hooks.announce('Garage build reset to house colours.');
      render();
    });
    panel.querySelector('[data-act="close"]').addEventListener('click', close);
  }

  function choose(kind, id) {
    const next = kind === 'paint'
      ? choosePaint(garage, id) : choosePart(garage, kind, id);
    if (!next) return;
    garage = next;
    persist();
    render();
  }

  function open() { render(); overlay.hidden = false; }
  function close() { overlay.hidden = true; }
  function isOpen() { return !overlay.hidden; }
  function toggle() { if (isOpen()) close(); else open(); }

  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });

  return {
    open, close, toggle, isOpen,
    getGarage: () => garage,
    recordRace: (delta) => {
      garage = { ...garage, stats: recordStats(garage.stats, delta) };
      persist();
      return garage.stats;
    },
  };
}
