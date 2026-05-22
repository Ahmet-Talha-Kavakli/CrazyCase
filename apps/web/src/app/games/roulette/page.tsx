import type { Metadata } from 'next';
import { RouletteRoom } from './roulette-room';

export const metadata: Metadata = {
  title: 'Roulette',
  description: 'Red 2× · Green 14× · Black 2×. CS:GO klasik. Provably Fair.',
};

export default function RoulettePage() {
  return <RouletteRoom />;
}
