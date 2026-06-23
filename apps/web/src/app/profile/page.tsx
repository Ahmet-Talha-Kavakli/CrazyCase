import type { Metadata } from 'next';
import { ProfileView } from './profile-view';

export const metadata: Metadata = {
  title: 'Profil · CrazyCase',
  description: 'Profil, istatistikler, Steam bağlantısı, hesap ayarları.',
};

export default function ProfilePage() {
  return <ProfileView />;
}
