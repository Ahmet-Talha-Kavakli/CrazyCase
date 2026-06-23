import type { Metadata } from 'next';
import { TowerRoom } from './tower-room';

export const metadata: Metadata = {
  title: 'Tower',
  description:
    'Climb the tower one row at a time. Pick the safe tile, dodge the trap, cash out before you fall.',
};

export default function TowerPage() {
  return <TowerRoom />;
}
