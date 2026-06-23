import type { Metadata } from 'next';
import { UpgraderRoom } from './upgrader-room';

export const metadata: Metadata = {
  title: 'Upgrader',
  description: 'Skin yükselt — bahsini koy, gerçek piyasa skin\'inden hedef seç, döndür.',
};

export default function UpgraderPage() {
  return <UpgraderRoom />;
}
