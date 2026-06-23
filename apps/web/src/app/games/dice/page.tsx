import type { Metadata } from 'next';
import { DiceRoom } from './dice-room';

export const metadata: Metadata = {
  title: 'Dice',
  description:
    'Pick a target, choose Over or Under, roll the dice. Higher risk pays bigger. Provably fair.',
};

export default function DicePage() {
  return <DiceRoom />;
}
