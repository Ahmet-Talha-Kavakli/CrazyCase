/**
 * @crazycase/verifier — Open-source Provably Fair verifier.
 *
 * Re-exports the same primitives the CrazyCase backend uses to compute round
 * outcomes. Every game's outcome mapper is exported alongside, so anyone can
 * reproduce any round result entirely client-side.
 */
export {
  computeHMAC,
  hashServerSeed,
  bytesToInt,
  bytesToFloat,
  verifyRound,
  type VerificationInput,
  type VerificationResult,
} from '@crazycase/provably-fair';

// Per-game outcome mappers are re-exported here so anyone can verify any round
// in this single npm package, with the same code paths the server uses.
export { caseRoll, type SkinPoolItem, type CaseConfig } from '@crazycase/game-case-opening';
export { crashMultiplier, multiplierAt, elapsedAtMultiplier } from '@crazycase/game-crash';
export {
  rouletteRoll,
  colorAtSlot,
  WHEEL_ORDER,
  type RouletteColor,
} from '@crazycase/game-roulette';
export { minesLayout, minesMultiplier } from '@crazycase/game-mines';
export { coinflipResult, type CoinflipSide } from '@crazycase/game-coinflip';
export { plinkoPath, plinkoBucketFromPath, plinkoMultiplier } from '@crazycase/game-plinko';
export { diceRoll, diceMultiplier, diceProbability, diceIsWin } from '@crazycase/game-dice';
export { towerLayout, towerMultiplier } from '@crazycase/game-tower';
export { wheelRoll, colorAtSegment, WHEEL_SEGMENTS, type WheelColor } from '@crazycase/game-wheel';
export { slotSpin, detectWins, symbolMultiplier } from '@crazycase/game-slot';
export { upgraderRoll, probabilityForUpgrade } from '@crazycase/game-upgrader';
export { contractsRoll, nextRarity } from '@crazycase/game-contracts';
export { crashPlusPoint } from '@crazycase/game-crash-plus';
export { lavaCrashPoint, potatoHeatAt } from '@crazycase/game-lava';
