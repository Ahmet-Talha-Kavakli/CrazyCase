import type { Metadata } from 'next';
import { CoinflipRoom } from './coinflip-room';

export const metadata: Metadata = {
  title: 'Coinflip',
  description: '1v1 yazı-tura. T (turuncu) vs CT (mavi), %50/50, 1.95× kazanç. Provably Fair.',
};

export default function CoinflipPage() {
  return <CoinflipRoom />;
}
