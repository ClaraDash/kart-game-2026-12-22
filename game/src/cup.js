// cup.js — Championship Cup 铺路杯 for Lay the Road 《铺路狂飙》.
//
// The cup strings the four circuits into one sitting: race them back to
// back, bank championship points for every finishing position, and earn
// style bonuses for the things only a road-layer can do — perfect tiles
// in a row, beating your own best-lap ghost, and hopping through portal
// tiles. Seven named rivals carry their points from round to round, so
// the last race is rarely a formality: a driver who is twelve points
// down needs a win and a bad day from the leader, and the standings
// maths below says exactly who can still take the trophy.
//
// Everything in the first half of this file is pure logic with no DOM
// and no storage access, so the Node selftest can play whole cups
// headlessly. The second half is the save-file codec (validated, so a
// hand-edited or half-written save can never wedge the game) and the
// DOM panel the player opens with the C key.

// ---------------------------------------------------------------------------
// The field: you plus seven rivals with names, temperaments and tells.
// `strength` nudges their simulated bonus points; `specialty` is the
// circuit shape they love, and it shows in the panel so a player can
// plan where to spend a perfect-tile streak.
// ---------------------------------------------------------------------------

export const PLAYER_ID = 'you';

export const RIVALS = [
  {
    id: 'mira', name: 'Mira 墨拉', colour: '#ff5d8f',
    personality: 'Ice-calm cartographer; never lays a tile early.',
    specialty: 'bend', strength: 9,
    catchphrase: 'The road was always there. I just sign it.',
  },
  {
    id: 'bao', name: 'Bao 包子', colour: '#ffb703',
    personality: 'Cheerful gambler; boost strips on every bend.',
    specialty: 'boost', strength: 7,
    catchphrase: 'Launch first, apologise to the kerb later!',
  },
  {
    id: 'vex', name: 'Vex 维克斯', colour: '#8ecae6',
    personality: 'Portal obsessive; treats gaps as doorways.',
    specialty: 'portal', strength: 8,
    catchphrase: 'Why drive the corner when you can skip it?',
  },
  {
    id: 'tomas', name: 'Tomás 托马斯', colour: '#90e0a8',
    personality: 'Metronome of a driver; ink always exactly enough.',
    specialty: 'straight', strength: 8,
    catchphrase: 'Steady hands, straight road, full tank.',
  },
  {
    id: 'yuki', name: 'Yuki 雪', colour: '#e0aaff',
    personality: 'Drift poet; chains wobbles into art.',
    specialty: 'drift', strength: 7,
    catchphrase: 'A slide is just a signature at speed.',
  },
  {
    id: 'gordo', name: 'Gordo 戈多', colour: '#f4845f',
    personality: 'Ramp romantic; believes every hill is a promise.',
    specialty: 'ramp', strength: 6,
    catchphrase: 'If all four wheels touch, you are doing it wrong.',
  },
  {
    id: 'ada', name: 'Ada 阿达', colour: '#ffd23f',
    personality: 'Reigning cup holder; counts your tiles aloud.',
    specialty: 'perfect', strength: 10,
    catchphrase: 'Three perfects? Cute. Watch the fourth.',
  },
];

export const DRIVERS = [
  {
    id: PLAYER_ID, name: 'You 你', colour: '#f7f3e8',
    personality: 'The road-layer. The kart drives; you decide.',
    specialty: 'perfect', strength: 8,
    catchphrase: 'You don\u2019t steer the kart. You lay the road under it.',
  },
  ...RIVALS,
];

export function driverById(id) {
  return DRIVERS.find((d) => d.id === id) || null;
}

// ---------------------------------------------------------------------------
// Schedule and scoring tables.
// ---------------------------------------------------------------------------

export const CUP_ROUNDS = [
  { round: 1, trackIndex: 0, name: 'Opening Ribbon 开幕丝带', laps: 3,
    note: 'Learn the field. Bank points, keep the ink flowing.' },
  { round: 2, trackIndex: 1, name: 'Middle Maze 中盘迷宫', laps: 3,
    note: 'Portals pay double here; Vex is already smiling.' },
  { round: 3, trackIndex: 2, name: 'Neon Crown 霓虹之冠', laps: 3,
    note: 'Night docks, black water. Hold your nerve — and your chain.' },
  { round: 4, trackIndex: 3, name: 'Volcano Crown 火山之冠', laps: 3,
    note: 'Nine gaps over live lava. Everything counts on this road.' },
];

// Championship points for positions 1..8.
export const CUP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

// Style bonuses, paid once per round on top of position points.
export const BONUS = {
  perfectStreakPerTile: 1,   // per tile in your best perfect streak…
  perfectStreakCap: 6,       // …capped, so one hot lap cannot bury a win
  ghostBeaten: 4,            // finishing ahead of your best-lap ghost
  portalPerUse: 2,           // per portal hop…
  portalCap: 6,              // …capped the same way
  portalDoubleRound: 2,      // round 2 pays portal bonuses twice
  cleanRace: 3,              // no rescues / off-road resets all race
  comeback: 5,              // win after running last at any checkpoint
};

export const TROPHY_TIERS = [
  { tier: 'champion', label: 'Champion 冠军杯', minPoints: 0, needsWin: true },
  { tier: 'gold', label: 'Gold 金杯', minPoints: 60, needsWin: false },
  { tier: 'silver', label: 'Silver 银杯', minPoints: 45, needsWin: false },
  { tier: 'bronze', label: 'Bronze 铜杯', minPoints: 30, needsWin: false },
  { tier: 'finisher', label: 'Finisher 完赛奖牌', minPoints: 1, needsWin: false },
  { tier: 'none', label: 'No trophy yet 暂无奖杯', minPoints: 0, needsWin: false },
];

export function pointsForPosition(position) {
  if (!Number.isInteger(position) || position < 1 || position > 8) return 0;
  return CUP_POINTS[position - 1];
}

// Bonus breakdown for one driver's round. `stats` is whatever the race
// recorded; every field is optional and clamped, so a partial stats
// object (older save, demo race) still scores sanely.
export function bonusForRound(stats = {}, round = 1) {
  const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const streak = Math.min(num(stats.bestPerfectStreak), BONUS.perfectStreakCap);
  const portalsRaw = Math.min(num(stats.portalsUsed), BONUS.portalCap / BONUS.portalPerUse);
  const portalMultiplier = round === BONUS.portalDoubleRound ? 2 : 1;
  const lines = [
    { key: 'perfectStreak', label: 'Perfect-tile streak 完美铺路连击',
      points: streak * BONUS.perfectStreakPerTile },
    { key: 'ghostBeaten', label: 'Beat your ghost 击败幽灵',
      points: stats.ghostBeaten ? BONUS.ghostBeaten : 0 },
    { key: 'portals', label: 'Portal hops 传送门',
      points: portalsRaw * BONUS.portalPerUse * portalMultiplier },
    { key: 'cleanRace', label: 'Clean race 无失误完赛',
      points: stats.cleanRace ? BONUS.cleanRace : 0 },
    { key: 'comeback', label: 'Comeback win 逆转夺冠',
      points: stats.comebackWin ? BONUS.comeback : 0 },
  ];
  return { lines, total: lines.reduce((sum, l) => sum + l.points, 0) };
}

// ---------------------------------------------------------------------------
// Cup state. A cup is a plain object so it serialises straight to
// localStorage: { version, round, results: [...], totals: {id: pts},
// wins: {id: n}, podiums: {id: n}, finished, championId }.
// ---------------------------------------------------------------------------

export const CUP_SAVE_KEY = 'lay-the-road-cup-v1';
export const CUP_SAVE_VERSION = 1;

export function createCup() {
  const totals = {};
  const wins = {};
  const podiums = {};
  for (const d of DRIVERS) { totals[d.id] = 0; wins[d.id] = 0; podiums[d.id] = 0; }
  return {
    version: CUP_SAVE_VERSION,
    round: 1,               // next round to race, 1-based
    results: [],            // one entry per banked round
    totals, wins, podiums,
    finished: false,
    championId: null,
    startedAt: null,
  };
}

export function nextRound(cup) {
  if (!cup || cup.finished) return null;
  return CUP_ROUNDS.find((r) => r.round === cup.round) || null;
}

// Bank one round. `order` is driver ids in finishing order (all eight,
// exactly once). `statsById` may carry style stats per driver; only the
// player's are tracked by the real race, rivals get theirs simulated by
// the caller or none at all. Returns a NEW cup; the input is untouched,
// which keeps the panel, the save and the tests honest.
export function recordRound(cup, order, statsById = {}) {
  if (!cup || cup.finished) throw new Error('cup already finished');
  const roundDef = nextRound(cup);
  if (!roundDef) throw new Error('no round left to record');
  if (!Array.isArray(order) || order.length !== DRIVERS.length) {
    throw new Error('order must list all eight drivers');
  }
  const seen = new Set(order);
  if (seen.size !== DRIVERS.length || ![...seen].every((id) => driverById(id))) {
    throw new Error('order must list each driver exactly once');
  }
  const next = JSON.parse(JSON.stringify(cup));
  const rows = order.map((id, i) => {
    const position = i + 1;
    const base = pointsForPosition(position);
    const bonus = bonusForRound(statsById[id] || {}, roundDef.round);
    return { id, position, base, bonus: bonus.total, bonusLines: bonus.lines,
      total: base + bonus.total };
  });
  for (const row of rows) {
    next.totals[row.id] += row.total;
    if (row.position === 1) next.wins[row.id] += 1;
    if (row.position <= 3) next.podiums[row.id] += 1;
  }
  next.results.push({ round: roundDef.round, trackIndex: roundDef.trackIndex,
    name: roundDef.name, rows });
  next.round += 1;
  if (next.round > CUP_ROUNDS.length) {
    next.finished = true;
    next.championId = standings(next)[0].id;
  }
  return next;
}

// Standings with the full tie-break ladder: points, then wins, then
// podiums, then best single-round score, then driver id so the order
// is always deterministic.
export function standings(cup) {
  const bestRound = {};
  for (const d of DRIVERS) bestRound[d.id] = 0;
  for (const result of cup.results || []) {
    for (const row of result.rows) {
      if (row.total > bestRound[row.id]) bestRound[row.id] = row.total;
    }
  }
  return DRIVERS.map((d) => ({
    id: d.id, name: d.name, colour: d.colour,
    points: cup.totals[d.id] || 0,
    wins: cup.wins[d.id] || 0,
    podiums: cup.podiums[d.id] || 0,
    bestRound: bestRound[d.id],
  })).sort((a, b) =>
    b.points - a.points || b.wins - a.wins || b.podiums - a.podiums ||
    b.bestRound - a.bestRound || a.id.localeCompare(b.id));
}

// The most points a driver can still add: a win plus every bonus, per
// remaining round. Used for "still alive" maths in the panel.
export function maxRoundScore(round = 1) {
  const perfectDay = bonusForRound({
    bestPerfectStreak: 99, ghostBeaten: true, portalsUsed: 99,
    cleanRace: true, comebackWin: true,
  }, round).total;
  return CUP_POINTS[0] + perfectDay;
}

export function pointsStillAvailable(cup) {
  if (!cup || cup.finished) return 0;
  let total = 0;
  for (const r of CUP_ROUNDS) {
    if (r.round >= cup.round) total += maxRoundScore(r.round);
  }
  return total;
}

// Who can still mathematically take the cup? A driver is alive if their
// points plus everything still on the table can at least tie the
// leader (ties break on wins, so a tie keeps hope alive).
export function aliveDrivers(cup) {
  const table = standings(cup);
  const leaderPoints = table[0].points;
  const available = pointsStillAvailable(cup);
  return table
    .filter((row) => row.points + available >= leaderPoints)
    .map((row) => row.id);
}

export function isChampionDecided(cup) {
  if (cup.finished) return true;
  return aliveDrivers(cup).length === 1;
}

// Trophy for a finished (or in-progress) cup from the player's seat.
export function trophyFor(cup, driverId = PLAYER_ID) {
  const table = standings(cup);
  const row = table.find((r) => r.id === driverId);
  if (!row) return TROPHY_TIERS[TROPHY_TIERS.length - 1];
  if (cup.finished && cup.championId === driverId) return TROPHY_TIERS[0];
  for (const tier of TROPHY_TIERS.slice(1)) {
    if (row.points >= tier.minPoints) return tier;
  }
  return TROPHY_TIERS[TROPHY_TIERS.length - 1];
}

// A one-line story for the panel header: where the cup stands.
export function cupHeadline(cup) {
  const table = standings(cup);
  const me = table.find((r) => r.id === PLAYER_ID);
  const myPlace = table.indexOf(me) + 1;
  if (cup.finished) {
    const champ = driverById(cup.championId);
    return cup.championId === PLAYER_ID
      ? `You lift the 铺路杯 with ${me.points} points. ${champ.catchphrase}`
      : `${champ.name} takes the cup on ${table[0].points}; you finish P${myPlace} on ${me.points}.`;
  }
  if (cup.results.length === 0) {
    return 'Four circuits, eight drivers, one trophy. Round 1 is waiting.';
  }
  const leader = table[0];
  const gap = leader.points - me.points;
  if (gap === 0) return `You lead the cup on ${me.points} points. Defend the road.`;
  const alive = aliveDrivers(cup).includes(PLAYER_ID);
  return alive
    ? `P${myPlace} on ${me.points}, ${gap} behind ${leader.name}. Still alive — ${pointsStillAvailable(cup)} points remain.`
    : `P${myPlace} on ${me.points}. The cup is gone, but the podium road is still yours to lay.`;
}

// Simulate rival style bonuses for a round the player just raced, so
// the table moves like a living championship rather than eight statues.
// Deterministic for a given seed: the same cup replays the same story.
export function simulateRivalStats(round, seed = 1) {
  let state = (seed * 2654435761 + round * 40503) >>> 0;
  const roll = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const stats = {};
  for (const rival of RIVALS) {
    const flair = rival.strength / 10;
    stats[rival.id] = {
      bestPerfectStreak: Math.floor(roll() * 5 * flair),
      ghostBeaten: roll() < 0.3 * flair,
      portalsUsed: rival.specialty === 'portal'
        ? 1 + Math.floor(roll() * 3) : Math.floor(roll() * 2),
      cleanRace: roll() < 0.25 * flair,
      comebackWin: false,
    };
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Save codec. Validation is strict about shape and forgiving about
// values: unknown drivers are dropped, numbers are clamped to sane
// ranges, and anything unparseable falls back to a fresh cup rather
// than crashing the title screen.
// ---------------------------------------------------------------------------

function cleanCountMap(value, max) {
  const out = {};
  for (const d of DRIVERS) {
    const n = value && typeof value === 'object' ? value[d.id] : 0;
    out[d.id] = Number.isFinite(n) ? Math.max(0, Math.min(max, Math.floor(n))) : 0;
  }
  return out;
}

export function validateCup(raw) {
  if (!raw || typeof raw !== 'object') return createCup();
  const cup = createCup();
  cup.totals = cleanCountMap(raw.totals, 999);
  cup.wins = cleanCountMap(raw.wins, CUP_ROUNDS.length);
  cup.podiums = cleanCountMap(raw.podiums, CUP_ROUNDS.length);
  cup.results = Array.isArray(raw.results)
    ? raw.results.filter((r) => r && Number.isInteger(r.round) &&
        r.round >= 1 && r.round <= CUP_ROUNDS.length &&
        Array.isArray(r.rows)).slice(0, CUP_ROUNDS.length)
    : [];
  cup.round = Math.max(1, Math.min(CUP_ROUNDS.length + 1,
    Number.isInteger(raw.round) ? raw.round : cup.results.length + 1));
  cup.finished = Boolean(raw.finished) || cup.round > CUP_ROUNDS.length;
  cup.championId = cup.finished && driverById(raw.championId)
    ? raw.championId
    : (cup.finished ? standings(cup)[0].id : null);
  cup.startedAt = typeof raw.startedAt === 'string' ? raw.startedAt : null;
  return cup;
}

export function serializeCup(cup) {
  return JSON.stringify(validateCup(cup));
}

export function parseCup(text) {
  if (typeof text !== 'string' || !text) return createCup();
  try {
    return validateCup(JSON.parse(text));
  } catch {
    return createCup();
  }
}

// Storage wrappers take any object with getItem/setItem (localStorage
// in the browser, a Map shim in tests) and never throw.
export function loadCup(storage) {
  try {
    return parseCup(storage && storage.getItem(CUP_SAVE_KEY));
  } catch {
    return createCup();
  }
}

export function saveCup(storage, cup) {
  try {
    if (storage) storage.setItem(CUP_SAVE_KEY, serializeCup(cup));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// DOM panel (browser only; never touched by the Node selftest).
// hooks: { getUi(), startRace(trackIndex), raceOrder(), playerStats(),
//          announce(text) } — app.js supplies the live game, this file
// owns the cup. Buttons are real <button>s so the panel is keyboard
// and screen-reader friendly; Esc or C closes it.
// ---------------------------------------------------------------------------

export function createCupPanel(hooks) {
  let cup = loadCup(window.localStorage);
  let bankedForRace = null;   // race object already banked, avoids doubles

  const overlay = document.createElement('div');
  overlay.className = 'ltr-panel-overlay';
  overlay.hidden = true;
  overlay.innerHTML =
    '<div class="ltr-panel" role="dialog" aria-modal="true" ' +
    'aria-label="Championship Cup 铺路杯"></div>';
  document.body.appendChild(overlay);
  const panel = overlay.firstElementChild;

  function persist() { saveCup(window.localStorage, cup); }

  function rowHtml(row, place) {
    const alive = aliveDrivers(cup).includes(row.id);
    const me = row.id === PLAYER_ID ? ' ltr-me' : '';
    const dead = !cup.finished && !alive ? ' ltr-out' : '';
    return `<tr class="${me}${dead}"><td>${place}</td>` +
      `<td><span class="ltr-dot" style="background:${row.colour}"></span>${row.name}</td>` +
      `<td>${row.wins}</td><td>${row.podiums}</td><td><strong>${row.points}</strong></td></tr>`;
  }

  function render() {
    const table = standings(cup);
    const next = nextRound(cup);
    const trophy = trophyFor(cup);
    const ui = hooks.getUi();
    const canBank = !cup.finished && ui.screen === 'results' &&
      bankedForRace !== ui.race && ui.race;
    const schedule = CUP_ROUNDS.map((r) => {
      const done = cup.results.find((x) => x.round === r.round);
      const state = done ? 'banked ✓' : (next && next.round === r.round ? 'next →' : 'waiting');
      return `<li><strong>Round ${r.round} · ${r.name}</strong> ` +
        `<span class="ltr-dim">${state}</span><br><span class="ltr-dim">${r.note}</span></li>`;
    }).join('');
    const rivals = RIVALS.map((r) =>
      `<li><span class="ltr-dot" style="background:${r.colour}"></span>` +
      `<strong>${r.name}</strong> — ${r.personality} ` +
      `<em>“${r.catchphrase}”</em></li>`).join('');
    panel.innerHTML =
      '<h2>铺路杯 Championship Cup</h2>' +
      `<p class="ltr-headline">${cupHeadline(cup)}</p>` +
      `<p class="ltr-dim">Trophy in reach: <strong>${trophy.label}</strong> · ` +
      'Points 25-18-15-12-10-8-6-4, plus perfect-streak, ghost, ' +
      'portal, clean-race and comeback bonuses.</p>' +
      '<table class="ltr-table"><thead><tr><th>#</th><th>Driver</th>' +
      '<th>Wins</th><th>Podiums</th><th>Points</th></tr></thead><tbody>' +
      table.map((row, i) => rowHtml(row, i + 1)).join('') +
      '</tbody></table>' +
      `<h3>Schedule 日程</h3><ol class="ltr-list">${schedule}</ol>` +
      '<div class="ltr-actions">' +
      (next
        ? `<button type="button" data-act="start">Start round ${next.round} 开始第 ${next.round} 轮</button>`
        : '') +
      (canBank
        ? '<button type="button" data-act="bank">Bank this result 计入杯赛</button>'
        : '') +
      '<button type="button" data-act="reset">New cup 新杯赛</button>' +
      '<button type="button" data-act="close">Close 关闭 (Esc)</button>' +
      '</div>' +
      `<h3>The field 车手档案</h3><ul class="ltr-list">${rivals}</ul>`;
    panel.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => act(btn.dataset.act));
    });
  }

  function act(action) {
    const ui = hooks.getUi();
    if (action === 'close') { close(); return; }
    if (action === 'reset') {
      cup = createCup();
      bankedForRace = null;
      persist();
      hooks.announce('A fresh 铺路杯 begins. Round 1 is waiting.');
      render();
      return;
    }
    if (action === 'start') {
      const next = nextRound(cup);
      if (!next) return;
      if (!cup.startedAt) cup.startedAt = new Date().toISOString();
      persist();
      close();
      hooks.announce(`Cup round ${next.round}: ${next.name}. Lay the road.`);
      hooks.startRace(next.trackIndex);
      return;
    }
    if (action === 'bank') {
      const order = hooks.raceOrder();
      if (!order || order.length !== DRIVERS.length) {
        hooks.announce('No finished race to bank yet.');
        return;
      }
      const stats = simulateRivalStats(cup.round, cup.results.length + 7);
      stats[PLAYER_ID] = hooks.playerStats();
      cup = recordRound(cup, order, stats);
      bankedForRace = ui.race;
      persist();
      hooks.announce(cupHeadline(cup));
      render();
    }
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
    getCup: () => cup,
    refresh: render,
  };
}
