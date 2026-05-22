# @crazycase/verifier

Open-source Provably Fair verifier for [CrazyCase](https://crazycase.com).

Verify any round outcome entirely client-side. Same HMAC-SHA256 primitives the server uses to compute outcomes are exposed here, so you can reproduce results without trusting the platform.

## Install

```bash
npm install @crazycase/verifier
```

## Usage

```ts
import { verifyRound } from '@crazycase/verifier';

const result = await verifyRound({
  serverSeed: '...',       // revealed after round
  serverSeedHash: '...',   // published before round
  clientSeed: '...',
  nonce: 42,
});

if (result.valid) {
  console.log('Verified RNG hex:', result.rngRaw);
}
```

## How it works

1. Server generates `serverSeed` (32 random bytes), publishes `sha256(serverSeed)` before round.
2. Client provides `clientSeed` (or platform auto-generates one).
3. Round outcome = `HMAC_SHA256(serverSeed, "${clientSeed}:${nonce}")`, mapped to game-specific result.
4. After round ends (or seed rotation), `serverSeed` is revealed.
5. Anyone can verify: `sha256(revealedServerSeed) === publishedHash`, then recompute outcome.

## License

MIT
