import type { Metadata } from 'next';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = {
  title: 'Giriş yap',
  description: 'CrazyCase hesabına giriş yap — email, Google veya Steam ile.',
};

export default function SignInPage() {
  return <SignInForm />;
}
