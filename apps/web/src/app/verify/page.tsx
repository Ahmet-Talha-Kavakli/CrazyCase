import type { Metadata } from 'next';
import { Container, PageHeader } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { ShieldCheck } from 'lucide-react';
import { VerifyForm } from './verify-form';

export const metadata: Metadata = {
  title: 'Round doğrula',
  description:
    "HMAC ve oyun-spesifik mapper'ı tarayıcında çalıştır. Backend'e istek gitmez — her şey lokal hesaplanır.",
};

export default function VerifyPage() {
  return (
    <Container width="base" className="space-y-8 py-12">
      <PageHeader
        eyebrow={
          <Badge size="sm" tone="accent">
            <ShieldCheck className="h-3 w-3" aria-hidden />
            Tarayıcıda doğrulama
          </Badge>
        }
        title="Round doğrula"
        description="Server seed reveal edildikten sonra, aynı (server, client, nonce) ile sonucu kendin hesapla. Tüm hesaplama tarayıcında — backend'e tek bir istek dahi gitmiyor."
      />
      <VerifyForm />
    </Container>
  );
}
