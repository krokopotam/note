#!/usr/bin/env node
// Samodzielne gry (jeden plik HTML) lądują obok zbudowanego frontendu, więc
// backend serwuje je jak każdy inny zasob statyczny: /graveyard-pinball.html.
import { copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'frontend', 'dist');
const PLIKI = [
  'graveyard-pinball.html',
  'boulder-dash.html',
  'pipe-mania.html',
  'hashi.html',
  'slitherlink.html',
  'mastermind.html',
  'unblock-me.html',
  'flappy-bird.html',
  'gomoku.html',
  'neon-dreams.html',
];

for (const nazwa of PLIKI) {
  const zrodlo = path.join(ROOT, nazwa);
  if (!existsSync(zrodlo)) {
    console.error(`BRAK ${nazwa} — budowanie przerwane`);
    process.exit(1);
  }
  if (!existsSync(DIST)) {
    console.error(`BRAK ${DIST} — najpierw zbuduj frontend`);
    process.exit(1);
  }
  copyFileSync(zrodlo, path.join(DIST, nazwa));
  console.log(`skopiowano ${nazwa} -> frontend/dist/${nazwa}`);
}
