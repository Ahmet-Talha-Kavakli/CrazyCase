import type { Metadata } from 'next';
import { SlotRoom } from './slot-room';

export const metadata: Metadata = {
  title: 'Slot Machine',
  description: 'Sweet Bonanza tarzı 5×3 grid — saçma ödeme, 8 sembol, ağır kazançlar. Provably Fair.',
};

export default function SlotPage() {
  return <SlotRoom />;
}
