import type { Metadata } from 'next';
import { Container } from '@/components/layout';
import { ProfileView } from './profile-view';

export const metadata: Metadata = {
  title: 'Profil',
  description: 'Senin CrazyCase profilin — istatistikler, başarımlar, geçmiş.',
};

export default function ProfilePage() {
  return (
    <Container width="wide" className="py-10">
      <ProfileView />
    </Container>
  );
}
