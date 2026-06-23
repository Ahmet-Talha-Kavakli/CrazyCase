#!/usr/bin/env node
// RTP calibration helper. Finds a single global scale factor on paytable
// that brings RTP closest to target ~96.48%. Uses a fixed scatter weight
// and adjusts paytable scale via binary search.
//
// Usage: node --import tsx/esm calibrate.mjs

import { mulberry32 } from './src/rng.ts';
import { playFullSpin } from './src/engine.ts';
import { PAYTABLE, BASE_WEIGHTS } from './src/config.ts';

const TARGET_RTP = 96.48;
const N = 200_000; // per iteration
const SEED = 12345;

// Snapshot original paytable rows so we can scale them.
const ORIG = JSON.parse(JSON.stringify(PAYTABLE));

function scalePaytable(scale) {
  for (const k of Object.keys(ORIG)) {
    PAYTABLE[k] = ORIG[k].map((v) => v * scale);
  }
}

function runRTP() {
  const rng = mulberry32(SEED);
  let totalBet = 0;
  let totalWin = 0;
  for (let i = 0; i < N; i++) {
    totalBet += 1;
    const r = playFullSpin(1, 'base', rng);
    let w = r.totalWin;
    if (r.freeSpins) w += r.freeSpins.totalWin;
    totalWin += w;
  }
  return (totalWin / totalBet) * 100;
}

console.log(`Calibrating to RTP=${TARGET_RTP}%, N=${N.toLocaleString()} per try`);

// Binary search scale factor.
let lo = 0.1;
let hi = 50;
let best = { scale: 1, rtp: 0 };
for (let iter = 0; iter < 14; iter++) {
  const mid = (lo + hi) / 2;
  scalePaytable(mid);
  const rtp = runRTP();
  console.log(`  iter=${iter}  scale=${mid.toFixed(4)}  RTP=${rtp.toFixed(3)}%`);
  if (Math.abs(rtp - TARGET_RTP) < Math.abs(best.rtp - TARGET_RTP)) {
    best = { scale: mid, rtp };
  }
  if (rtp < TARGET_RTP) lo = mid;
  else hi = mid;
}

console.log('');
console.log(`Best: scale=${best.scale.toFixed(4)}  RTP=${best.rtp.toFixed(3)}%`);
console.log('');
console.log('Paste this paytable into config.ts:');
console.log('');
for (const k of Object.keys(ORIG)) {
  const scaled = ORIG[k].map((v) => Number((v * best.scale).toFixed(3)));
  console.log(`  ${k.padEnd(10)} [${scaled[0]}, ${scaled[1]}, ${scaled[2]}],`);
}
