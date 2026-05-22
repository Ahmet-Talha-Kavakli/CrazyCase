'use client';

import { useState } from 'react';
import { CheckCircle2, Copy, Loader2, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { caseRoll, SEED_CASES, SEED_CASES_BY_ID } from '@crazycase/game-case-opening';
import { crashMultiplier } from '@crazycase/game-crash';
import { computeHMAC, hashServerSeed } from '@crazycase/provably-fair';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { Badge } from '@/components/ui/badge';
import { cn } from '@crazycase/ui/lib/cn';
import { rarityColor, rarityLabel } from '@/lib/format';

type GameType = 'crash' | 'case-opening';

type Result =
  | { kind: 'crash'; multiplier: number; rngRaw: string; hashMatch: boolean }
  | { kind: 'case-opening'; skinName: string; skinRarity: string; rngRaw: string; hashMatch: boolean; caseName: string };

export function VerifyForm() {
  const [game, setGame] = useState<GameType>('crash');
  const [caseId, setCaseId] = useState(SEED_CASES[0]!.id);
  const [serverSeed, setServerSeed] = useState('');
  const [serverSeedHash, setServerSeedHash] = useState('');
  const [clientSeed, setClientSeed] = useState('');
  const [nonce, setNonce] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    setError(null);
    setResult(null);
    if (!/^[0-9a-fA-F]+$/.test(serverSeed) || serverSeed.length < 32) {
      setError('Server seed hex olmalı (en az 32 karakter).');
      return;
    }
    if (clientSeed.length < 1) {
      setError('Client seed gerekli.');
      return;
    }
    const nonceNum = Number(nonce);
    if (!Number.isFinite(nonceNum) || nonceNum < 0) {
      setError('Nonce pozitif bir sayı olmalı.');
      return;
    }
    setBusy(true);
    try {
      const recomputedHash = await hashServerSeed(serverSeed);
      const hashMatch = serverSeedHash.trim() === '' ? false : recomputedHash === serverSeedHash.trim();
      const rngRaw = await computeHMAC(serverSeed, clientSeed, nonceNum);

      if (game === 'crash') {
        const m = crashMultiplier(rngRaw);
        setResult({ kind: 'crash', multiplier: m, rngRaw, hashMatch });
      } else {
        const config = SEED_CASES_BY_ID[caseId];
        if (!config) {
          setError(`Kasa bulunamadı: ${caseId}`);
          return;
        }
        const winning = caseRoll(rngRaw, config.pool);
        setResult({
          kind: 'case-opening',
          skinName: winning.skin.name,
          skinRarity: winning.skin.rarity,
          rngRaw,
          hashMatch,
          caseName: config.name,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doğrulama başarısız.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card variant="solid" padding="lg" radius="lg" className="space-y-4">
        <div className="space-y-2">
          <Label>Oyun</Label>
          <div className="grid grid-cols-2 gap-2">
            <GameToggle active={game === 'crash'} onClick={() => setGame('crash')}>
              Crash
            </GameToggle>
            <GameToggle active={game === 'case-opening'} onClick={() => setGame('case-opening')}>
              Case Opening
            </GameToggle>
          </div>
        </div>

        {game === 'case-opening' && (
          <div className="space-y-2">
            <Label>Kasa</Label>
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 text-[14px] text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
            >
              {SEED_CASES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-2">
          <Label>Server seed (reveal edilmiş, hex)</Label>
          <input
            type="text"
            value={serverSeed}
            onChange={(e) => setServerSeed(e.target.value.trim())}
            placeholder="ör. a3f1b27c8e0d456f9b1ac3e58d27f0b8..."
            className="w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 font-mono text-[12px] text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
          />
        </div>

        <div className="space-y-2">
          <Label>Server seed hash (yayınlanan)</Label>
          <input
            type="text"
            value={serverSeedHash}
            onChange={(e) => setServerSeedHash(e.target.value.trim())}
            placeholder="opsiyonel — hash uyumu kontrol edilir"
            className="w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 font-mono text-[12px] text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_120px]">
          <div className="space-y-2">
            <Label>Client seed</Label>
            <input
              type="text"
              value={clientSeed}
              onChange={(e) => setClientSeed(e.target.value.trim())}
              placeholder="ör. round-42"
              className="w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 font-mono text-[12px] text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
            />
          </div>
          <div className="space-y-2">
            <Label>Nonce</Label>
            <input
              type="number"
              value={nonce}
              onChange={(e) => setNonce(e.target.value.trim())}
              min={0}
              placeholder="42"
              className="w-full rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] px-3 py-2 font-mono text-[14px] tabular-nums text-[color:var(--color-label-primary)] outline-none focus:border-[color:var(--color-accent)]"
            />
          </div>
        </div>

        {error !== null && (
          <div className="flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-system-red)]/10 px-3 py-2 text-[13px] text-[color:var(--color-system-red)]">
            <X className="h-4 w-4 shrink-0" aria-hidden />
            {error}
          </div>
        )}

        <Button onClick={verify} loading={busy} size="lg" fullWidth leftIcon={<ShieldCheck className="h-4 w-4" aria-hidden />}>
          Sonucu hesapla
        </Button>
      </Card>

      <ResultPanel result={result} busy={busy} />
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[color:var(--color-label-tertiary)]">
      {children}
    </label>
  );
}

function GameToggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-[--radius-sm] border px-3 py-2 text-[14px] font-medium transition',
        active
          ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent)]/10 text-[color:var(--color-accent)]'
          : 'border-[color:var(--color-separator)] bg-[color:var(--color-surface-primary)] text-[color:var(--color-label-secondary)] hover:border-[color:var(--color-accent)]/50',
      )}
    >
      {children}
    </button>
  );
}

function ResultPanel({ result, busy }: { result: Result | null; busy: boolean }) {
  if (busy) {
    return (
      <Card variant="solid" padding="lg" radius="lg" className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-[color:var(--color-accent)]" aria-hidden />
        <Text variant="footnote">HMAC hesaplanıyor…</Text>
      </Card>
    );
  }
  if (result === null) {
    return (
      <Card variant="outlined" padding="lg" radius="lg" className="flex h-full min-h-[280px] flex-col items-center justify-center border-dashed text-center">
        <ShieldCheck className="mb-2 h-8 w-8 text-[color:var(--color-label-tertiary)]" aria-hidden />
        <Text variant="footnote">Soldaki alanları doldur ve sonucu lokal olarak hesapla.</Text>
      </Card>
    );
  }

  return (
    <Card variant="solid" padding="lg" radius="lg" className="space-y-4">
      <div className="flex items-center justify-between">
        <Heading level="headline" as="h3">
          Sonuç
        </Heading>
        {result.hashMatch ? (
          <Badge size="sm" color="#34c759">
            <CheckCircle2 className="h-3 w-3" aria-hidden />
            Hash eşleşti
          </Badge>
        ) : (
          <Badge size="sm" color="#ff9500">
            <ShieldAlert className="h-3 w-3" aria-hidden />
            Hash girilmedi
          </Badge>
        )}
      </div>

      {result.kind === 'crash' && (
        <div className="rounded-[--radius-md] bg-[color:var(--color-surface-tertiary)] p-4 text-center">
          <Text variant="caption" as="div" className="uppercase tracking-wider">
            Crash point
          </Text>
          <div className="mt-1 text-[48px] font-bold tabular-nums text-[color:var(--color-system-green)]">
            {result.multiplier.toFixed(2)}×
          </div>
        </div>
      )}

      {result.kind === 'case-opening' && (
        <div className="space-y-3">
          <div className="rounded-[--radius-md] bg-[color:var(--color-surface-tertiary)] p-4 text-center">
            <Text variant="caption" as="div" className="uppercase tracking-wider">
              Kazanılan skin · {result.caseName}
            </Text>
            <div className="mt-2 text-[18px] font-semibold text-[color:var(--color-label-primary)]">
              {result.skinName}
            </div>
            <Badge color={rarityColor(result.skinRarity)} className="mt-2">
              {rarityLabel(result.skinRarity)}
            </Badge>
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between">
          <Label>Raw HMAC</Label>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(result.rngRaw)}
            className="text-[11px] text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
          >
            <Copy className="inline h-3 w-3" aria-hidden /> Kopyala
          </button>
        </div>
        <div className="mt-1 break-all rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3 font-mono text-[11px] text-[color:var(--color-label-primary)]">
          {result.rngRaw}
        </div>
      </div>
    </Card>
  );
}
