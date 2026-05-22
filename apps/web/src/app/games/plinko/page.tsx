import type { Metadata } from 'next';
import { PlinkoRoom } from './plinko-room';

export const metadata: Metadata = {
  title: 'Plinko',
  description: 'Topu düşür, peglere çarpsın, kovaya insin. 8/12/16 sıra · Low/Med/High risk. Provably Fair.',
};

export default function PlinkoPage() {
  return <PlinkoRoom />;
}
