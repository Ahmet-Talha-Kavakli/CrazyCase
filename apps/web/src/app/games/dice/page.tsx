import type { Metadata } from 'next';
import { DiceRoom } from './dice-room';

export const metadata: Metadata = {
  title: 'Dice',
  description: 'Hi-Lo · Hedefi seç, zarı at. Provably Fair · 1% house edge.',
};

export default function DicePage() {
  return <DiceRoom />;
}
