import type { Metadata } from 'next';
import { CoinflipRoom } from './coinflip-room';

export const metadata: Metadata = {
  title: 'Coinflip',
  description: '1v1 yazı tura. T mi, CT mi? Coinflip oluştur ya da rakibe katıl. Provably Fair.',
};

export default function CoinflipPage() {
  return <CoinflipRoom />;
}
