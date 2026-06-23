import type { Metadata } from 'next';
import { SkinBonanzaRoom } from './skin-bonanza-room';

export const metadata: Metadata = {
  title: 'Skin Bonanza · CrazyCase',
  description: '6×5 cluster pays · tumble cascade · multiplier crates · CS2 skin temalı slot.',
};

export default function SkinBonanzaPage() {
  return <SkinBonanzaRoom />;
}
