#!/usr/bin/env node
// Monte Carlo RTP simulator for Skin Bonanza. Uses tsx to import the TS engine.
//
// Usage:
//   cd packages/games/skin-bonanza
//   node --import tsx/esm sim.mjs                 # 1M spins, base mode
//   node --import tsx/esm sim.mjs 10000000        # 10M spins
//   node --import tsx/esm sim.mjs 1000000 ante    # ante bet
//   node --import tsx/esm sim.mjs 1000000 buy     # buy feature

import { mulberry32 } from './src/rng.ts';
import { playFullSpin } from './src/engine.ts';

const N = Number(process.argv[2] ?? '1000000');
const MODE = process.argv[3] ?? 'base';
const SEED = Number(process.argv[4] ?? Date.now() & 0xffffffff);

console.log(`Simulating ${N.toLocaleString()} spins · mode=${MODE} · seed=${SEED}`);
console.log('');

const rng = mulberry32(SEED);
const bet = 1;

let totalBet = 0;
let totalWin = 0;
let hitCount = 0;
let fsTriggerCount = 0;
let bigWinCount = 0;
let hugeWinCount = 0;
let megaWinCount = 0;
let superMegaCount = 0;
let maxWin = 0;
let totalSpinsIncludingFS = 0;
let totalTumbles = 0;

const PROGRESS = Math.max(1, Math.floor(N / 20));
const t0 = Date.now();

for (let i = 0; i < N; i++) {
  const cost = MODE === 'ante' ? 1.25 : MODE === 'buy' ? 100 : 1;
  totalBet += cost * bet;
  totalSpinsIncludingFS++;

  const result = playFullSpin(bet, MODE, rng);
  let spinWin = result.totalWin;
  totalTumbles += result.tumbles.length;
  if (result.freeSpins) {
    spinWin += result.freeSpins.totalWin;
    fsTriggerCount++;
    for (const s of result.freeSpins.spins) totalTumbles += s.tumbles.length;
  }
  totalWin += spinWin;
  if (spinWin > 0) hitCount++;
  if (spinWin >= 25 * bet) bigWinCount++;
  if (spinWin >= 50 * bet) hugeWinCount++;
  if (spinWin >= 100 * bet) megaWinCount++;
  if (spinWin >= 500 * bet) superMegaCount++;
  if (spinWin > maxWin) maxWin = spinWin;

  if ((i + 1) % PROGRESS === 0) {
    const pct = ((i + 1) / N) * 100;
    const rtp = (totalWin / totalBet) * 100;
    process.stdout.write(`\r  ${pct.toFixed(0)}%  RTP=${rtp.toFixed(2)}%  maxWin=${maxWin.toFixed(0)}×  `);
  }
}

const elapsed = (Date.now() - t0) / 1000;
const rtp = (totalWin / totalBet) * 100;

console.log('\n');
console.log('─'.repeat(48));
console.log(`Mode:              ${MODE}`);
console.log(`Spins:             ${N.toLocaleString()}`);
console.log(`Total bet:         ${totalBet.toFixed(2)} units`);
console.log(`Total win:         ${totalWin.toFixed(2)} units`);
console.log(`RTP:               ${rtp.toFixed(3)}%   (target ~96.48%)`);
console.log(`Hit frequency:     ${((hitCount / N) * 100).toFixed(2)}%`);
console.log(`FS trigger rate:   1 / ${(N / Math.max(1, fsTriggerCount)).toFixed(0)}  (${((fsTriggerCount / N) * 100).toFixed(3)}%)`);
console.log(`Big win  (≥25×):   ${((bigWinCount / N) * 100).toFixed(3)}%`);
console.log(`Huge win (≥50×):   ${((hugeWinCount / N) * 100).toFixed(3)}%`);
console.log(`Mega win (≥100×):  ${((megaWinCount / N) * 100).toFixed(3)}%`);
console.log(`Super  (≥500×):    ${((superMegaCount / N) * 100).toFixed(4)}%`);
console.log(`Max win observed:  ${maxWin.toFixed(0)}× bet`);
console.log(`Avg tumbles/spin:  ${(totalTumbles / totalSpinsIncludingFS).toFixed(2)}`);
console.log(`Speed:             ${(N / elapsed).toFixed(0)} spins/sec  (${elapsed.toFixed(1)}s)`);
console.log('─'.repeat(48));
