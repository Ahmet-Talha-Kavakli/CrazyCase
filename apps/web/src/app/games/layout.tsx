import { Container } from '@/components/layout';

export default function GamesLayout({ children }: { children: React.ReactNode }) {
  return (
    <Container width="wide" className="py-10">
      {children}
    </Container>
  );
}
