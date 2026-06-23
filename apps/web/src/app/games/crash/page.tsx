import type { Metadata } from 'next';
import { CrashRoom } from './crash-room';

export const metadata: Metadata = {
  title: 'Crash',
  description:
    'Multiplier rockets from 1.00× until it busts. Cash out before it crashes. Provably fair.',
};

export default function CrashPage() {
  return <CrashRoom />;
}
