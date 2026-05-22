import type { Metadata } from 'next';
import { TowerRoom } from './tower-room';

export const metadata: Metadata = {
  title: 'Tower',
  description: 'Dikey mayın · Her satırda bir kare seç · Tepeye tırman. Provably Fair.',
};

export default function TowerPage() {
  return <TowerRoom />;
}
