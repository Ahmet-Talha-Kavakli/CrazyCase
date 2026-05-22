import type { Metadata } from 'next';
import { CrashPlusRoom } from './crash-plus-room';

export const metadata: Metadata = {
  title: 'Crash+ · Rush',
  description:
    'Crash + Rush — 2% anlık patlama. Yüksek varyans, %98 standart Crash eğrisi. Provably Fair.',
};

export default function CrashPlusPage() {
  return <CrashPlusRoom />;
}
