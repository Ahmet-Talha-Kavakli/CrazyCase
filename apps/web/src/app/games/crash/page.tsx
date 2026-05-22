import type { Metadata } from 'next';
import { CrashRoom } from './crash-room';

export const metadata: Metadata = {
  title: 'Crash',
  description: 'Multiplier 1.00× → ∞. Patlamadan çekil. Provably Fair.',
};

export default function CrashPage() {
  return <CrashRoom />;
}
