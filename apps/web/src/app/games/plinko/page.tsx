import type { Metadata } from 'next';
import { PlinkoRoom } from './plinko-room';

export const metadata: Metadata = {
  title: 'Plinko',
  description: 'Topu bırak — peg’lere çarpa çarpa kovaya. 8/12/16 sıra · düşük/orta/yüksek risk. Provably Fair.',
};

export default function PlinkoPage() {
  return <PlinkoRoom />;
}
