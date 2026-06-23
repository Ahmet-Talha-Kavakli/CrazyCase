import type { Metadata } from 'next';
import { ContractsRoom } from './contracts-room';

export const metadata: Metadata = {
  title: 'Contracts',
  description: '3-10 skin koy, zorluk seç, tek skin kazan. Trade-up contract.',
};

export default function ContractsPage() {
  return <ContractsRoom />;
}
