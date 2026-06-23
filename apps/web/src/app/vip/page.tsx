import type { Metadata } from 'next';
import { VipView } from './vip-view';

export const metadata: Metadata = {
  title: 'VIP · CrazyCase',
  description: '10 seviye, %0.5\'ten %12\'ye rakeback. Daha fazla oyna, daha fazla geri al.',
};

export default function VipPage() {
  return <VipView />;
}
