// Lay the Road 《铺路狂飙》 — make.fun best-kart-racer-game entry
// (Node 22, standard library only).
//
// You don't steer the kart. You lay the road under it. The kart is
// already at full speed and the circuit ahead is unfinished: gap zones
// where the tarmac stops, each signed with the tile shape it wants.
// The player holds a hand of three road tiles — straight slab, left and
// right bends, boost strip, launch ramp, portal tile — spends ink to lay one into
// the gap ahead, and lives with the result: perfect bends chain drift
// boosts, perfect lays back to back climb the Roadmaster combo (x2-x5,
// combo score + ink refunds; a wrong tile, a bare gap or dawdling
// breaks it), a wrong-way bend wobbles, no tile means bouncing across
// the rough, and a tile laid too early also helps the seven rivals.
// Four circuits (Sunny Meadows, Sunset Dunes, Neon Harbor, Volcano
// Ridge over live lava), three laps,
// eight karts, item crates (Turbo Berry, Slick Oil, Bubble Shield,
// Coin Magnet), coins, a championship table and synthesized sound.
//
// The game is game/ as plain static files (no build step, no network).
// This program preflights the entry, copies game/ and screenshots/ to
// /output (MAKEFUN_OUTPUT_DIR outside the grader) and writes dossier.json
// with buildDossier from the vendored kit library, exactly as the gate
// rebuilds it.
//
// Play locally:  node serve.ts   then open http://localhost:8080
// Hand in:       mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const ENTRY = {
  title: 'Lay the Road',
  mechanism: "You don't steer the kart. You lay the road under it: fill the gaps ahead from a hand of road tiles while your kart charges at full speed.",
  tracks: ['Sunny Meadows', 'Sunset Dunes', 'Neon Harbor', 'Volcano Ridge'],
  controls: '1/2/3 pick a road tile, R flips a bend, click a gap or Space to lay it, A/D nudges your lane, E uses the item, P pause, M mute',
  systems: 'tile hand + ink economy, gap-shape matching, Roadmaster combos (consecutive perfect lays climb x2-x5, paying combo score and ink refunds; wrong tile / bare gap / timeout breaks the chain), drift chains, free boost/ramp/portal pads (portal tiles blink you over gaps), best-lap ghost kart with live delta, per-lap weather (tailwind / oil rain / ink fountain), 7 rubber-banded AI rivals, item crates with comeback weighting, oil/shield/magnet, coins, minimap, standings tower, stars and championship points',
};

function listFiles(dir: string, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, prefix), { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) found.push(...listFiles(dir, rel));
    else if (entry.isFile()) found.push(rel);
  }
  return found;
}

/** Fail loudly before copying if the entry would break the gate. */
function preflight(): void {
  const problems: string[] = [];
  const gameDir = join(here, 'game');
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  const gameFiles = existsSync(gameDir) ? listFiles(gameDir) : [];
  if (gameFiles.length === 0) problems.push('game/ is empty');
  let gameBytes = 0;
  for (const rel of gameFiles) {
    const path = join(gameDir, rel);
    gameBytes += statSync(path).size;
    if (/\.(html|css|js)$/.test(rel)) {
      const text = readFileSync(path, 'utf8').replace(/data:[^"]+/g, 'data:');
      if (/fetch\(|XMLHttpRequest|WebSocket|https?:\/\//.test(text)) {
        problems.push(`game/${rel} reaches for the network; the road is laid offline`);
      }
    }
  }
  if (gameBytes > 48 * 1024 * 1024) problems.push(`game/ is ${gameBytes} bytes, over the 48 MiB cap`);
  const shotsDir = join(here, 'screenshots');
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name)).sort()
    : [];
  if (shots.length < 3 || shots.length > 4) {
    problems.push(`screenshots/ holds ${shots.length} images; the gate wants 3 or 4`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > 262144) problems.push(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
  }
  if (!existsSync(join(here, 'LICENSE'))) problems.push('LICENSE is missing');
  if (problems.length) {
    console.error('main.ts: preflight refused this entry:');
    for (const problem of problems) console.error('  ' + problem);
    process.exit(1);
  }
  console.log(`Lay the Road: ${ENTRY.mechanism}`);
  console.log(`tracks: ${ENTRY.tracks.join(' · ')}`);
  console.log(`controls: ${ENTRY.controls}`);
  console.log(`systems: ${ENTRY.systems}`);
  console.log(`preflight ok: ${gameFiles.length} game files, ${shots.length} screenshots (${shots.join(', ')})`);
}

preflight();
mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written: ${Buffer.byteLength(dossier)} bytes`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
