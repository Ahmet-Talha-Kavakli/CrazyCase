import type { Metadata } from 'next';
import { LavaRoom } from './lava-room';

export const metadata: Metadata = {
  title: 'Lava · Çılgın Patates',
  description: 'Patatesi tut, ısındıkça çarpan büyür. Patlamadan bırak. Provably Fair.',
};

export default function LavaPage() {
  return <LavaRoom />;
}
