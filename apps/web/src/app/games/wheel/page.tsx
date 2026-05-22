import type { Metadata } from 'next';
import { WheelRoom } from './wheel-room';

export const metadata: Metadata = {
  title: 'Wheel of Fortune',
  description: 'Sarı 2× · Kırmızı 5× · Mavi 10× · Altın 50×. Çark dönüyor. Provably Fair.',
};

export default function WheelPage() {
  return <WheelRoom />;
}
