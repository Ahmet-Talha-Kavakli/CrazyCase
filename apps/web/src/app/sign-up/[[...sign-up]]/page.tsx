import type { Metadata } from 'next';
import { SignUpForm } from './sign-up-form';

export const metadata: Metadata = {
  title: 'Kayıt ol',
  description: 'CrazyCase\'e ücretsiz kayıt ol — email, Google veya Steam ile.',
};

export default function SignUpPage() {
  return <SignUpForm />;
}
