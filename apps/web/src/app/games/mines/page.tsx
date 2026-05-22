import type { Metadata } from 'next';
import { MinesRoom } from './mines-room';

export const metadata: Metadata = {
  title: 'Mines',
  description: '5×5 ızgara · Mayınları seç · Patlamadan çekil. Provably Fair.',
};

export default function MinesPage() {
  return <MinesRoom />;
}
