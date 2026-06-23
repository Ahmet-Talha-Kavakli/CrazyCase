import type { Metadata } from 'next';
import { MinesRoom } from './mines-room';
import { MinesScrollLock } from './scroll-lock';

export const metadata: Metadata = {
  title: 'Mines',
  description:
    'Altın kaz, mayını kaç. 3×3 / 5×5 / 7×7 tahtada kaç bomba saklansın seç, patlamadan önce çekil. Provably fair.',
};

export default function MinesPage() {
  return (
    <>
      <MinesScrollLock />
      <MinesRoom />
    </>
  );
}
