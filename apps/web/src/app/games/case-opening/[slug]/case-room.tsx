'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ChevronLeft, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading, Text } from '@/components/ui/typography';
import { RarityBadge, SkinCard } from '@/components/skin';
import { SkinThumbnail } from '@/components/skin/skin-thumbnail';
import { createInventoryItem, useWallet } from '@/lib/store';
import { ccToUsd, formatCC, rarityColor, rarityLabel } from '@/lib/format';
import { CaseSpinner, type SpinnerSkin } from './case-spinner';

interface SerialisedSkin {
  id: string;
  name: string;
  weapon: string;
  exterior: 'FN' | 'MW' | 'FT' | 'WW' | 'BS';
  rarity: 'consumer' | 'industrial' | 'milspec' | 'restricted' | 'classified' | 'covert' | 'contraband';
  priceCC: string;
  imageUrl: string;
  statTrak?: boolean;
  souvenir?: boolean;
}

interface SerialisedCase {
  id: string;
  slug: string;
  name: string;
  priceCC: string;
  imageUrl: string;
  pool: { weight: number; skin: SerialisedSkin }[];
}

interface Proof {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
  rngRaw: string;
}

interface Session {
  sessionId: string;
  serverSeedHash: string;
  nonce: number;
}

interface OpenResult {
  roundId: string;
  wonSkin: SerialisedSkin;
  proof: Proof;
}

type Phase = 'idle' | 'spinning' | 'revealed';

export function CaseRoom({ caseConfig }: { caseConfig: SerialisedCase }) {
  const balanceCC = useWallet((s) => s.balanceCC);
  const initialiseIfNeeded = useWallet((s) => s.initialiseIfNeeded);
  const debit = useWallet((s) => s.debit);
  const credit = useWallet((s) => s.credit);
  const addInventoryItem = useWallet((s) => s.addInventoryItem);
  const recordHistory = useWallet((s) => s.recordHistory);

  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<OpenResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sessionRequested = useRef(false);

  const casePrice = useMemo(() => BigInt(caseConfig.priceCC), [caseConfig.priceCC]);
  const balance = BigInt(balanceCC);
  const insufficient = balance < casePrice;
  const topItem = useMemo(
    () => caseConfig.pool.reduce((best, item) => (BigInt(item.skin.priceCC) > BigInt(best.skin.priceCC) ? item : best)),
    [caseConfig.pool],
  );
  const sortedPool = useMemo(
    () => [...caseConfig.pool].sort((a, b) => a.weight - b.weight),
    [caseConfig.pool],
  );
  const totalWeight = useMemo(
    () => caseConfig.pool.reduce((s, p) => s + p.weight, 0),
    [caseConfig.pool],
  );

  useEffect(() => {
    initialiseIfNeeded();
  }, [initialiseIfNeeded]);

  useEffect(() => {
    if (sessionRequested.current) return;
    sessionRequested.current = true;
    fetch('/api/games/case-opening/session/init', { method: 'POST' })
      .then((r) => r.json() as Promise<Session>)
      .then(setSession)
      .catch(() => setError('Provably Fair oturumu açılamadı. Sayfayı yenile.'));
  }, []);

  const spinnerSkins: SpinnerSkin[] = useMemo(
    () =>
      caseConfig.pool.map(({ skin }) => ({
        id: skin.id,
        name: skin.name,
        weapon: skin.weapon,
        rarity: skin.rarity,
        imageUrl: skin.imageUrl,
      })),
    [caseConfig.pool],
  );

  const winningSpinnerSkin: SpinnerSkin | null =
    result === null
      ? null
      : {
          id: result.wonSkin.id,
          name: result.wonSkin.name,
          weapon: result.wonSkin.weapon,
          rarity: result.wonSkin.rarity,
          imageUrl: result.wonSkin.imageUrl,
        };

  const open = useCallback(async () => {
    if (session === null || phase !== 'idle') return;
    if (insufficient) {
      setError('Yetersiz bakiye.');
      return;
    }

    setError(null);
    const ok = debit(casePrice);
    if (!ok) {
      setError('Bakiye çekilemedi.');
      return;
    }

    setPhase('spinning');
    setResult(null);

    try {
      const clientSeed = crypto.randomUUID();
      const response = await fetch('/api/games/case-opening/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.sessionId, caseId: caseConfig.id, clientSeed }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Open failed (${response.status})`);
      }

      const data = (await response.json()) as OpenResult;
      setResult(data);
      setSession((s) => (s !== null ? { ...s, nonce: data.proof.nonce } : s));
    } catch (err) {
      credit(casePrice);
      setError(err instanceof Error ? err.message : 'Bilinmeyen hata.');
      setPhase('idle');
    }
  }, [session, phase, insufficient, debit, casePrice, caseConfig.id, credit]);

  const handleSpinnerFinish = useCallback(() => {
    setPhase('revealed');
  }, []);

  const handleKeep = useCallback(() => {
    if (result === null) return;
    const skin = { ...result.wonSkin, priceCC: BigInt(result.wonSkin.priceCC) };
    addInventoryItem(createInventoryItem(skin, 'case-opening', caseConfig.id));
    recordHistory(buildHistory(caseConfig, result, casePrice));
    setPhase('idle');
    setResult(null);
  }, [result, addInventoryItem, recordHistory, caseConfig, casePrice]);

  const handleSell = useCallback(() => {
    if (result === null) return;
    const price = BigInt(result.wonSkin.priceCC);
    credit(price);
    recordHistory(buildHistory(caseConfig, result, casePrice));
    setPhase('idle');
    setResult(null);
  }, [result, credit, recordHistory, caseConfig, casePrice]);

  const topColor = rarityColor(topItem.skin.rarity);

  return (
    <section className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <Link
          href="/games/case-opening"
          className="inline-flex items-center gap-1 text-sm text-[color:var(--color-label-secondary)] hover:text-[color:var(--color-label-primary)]"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Tüm kasalar
        </Link>
        {session !== null && (
          <details className="rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] px-3 py-2 text-xs">
            <summary className="flex cursor-pointer items-center gap-1.5 text-[color:var(--color-label-secondary)]">
              <ShieldCheck className="h-3.5 w-3.5 text-[color:var(--color-accent)]" aria-hidden />
              Provably Fair
            </summary>
            <dl className="mt-2 space-y-1 font-mono text-[10px] text-[color:var(--color-label-secondary)]">
              <div>
                <dt className="inline text-[color:var(--color-label-tertiary)]">Hash:</dt>{' '}
                <dd className="inline break-all">{session.serverSeedHash}</dd>
              </div>
              <div>
                <dt className="inline text-[color:var(--color-label-tertiary)]">Nonce:</dt>{' '}
                <dd className="inline">{session.nonce}</dd>
              </div>
            </dl>
          </details>
        )}
      </div>

      <Card variant="glass" padding="lg" radius="xl">
        <div className="grid gap-6 md:grid-cols-[280px_1fr] md:items-center">
          <div
            className="relative aspect-square overflow-hidden rounded-[--radius-lg]"
            style={{
              background: `radial-gradient(circle at 50% 30%, ${topColor}44, transparent 65%), var(--color-surface-tertiary)`,
            }}
          >
            {caseConfig.imageUrl !== '' && (
              <Image
                src={caseConfig.imageUrl}
                alt={caseConfig.name}
                width={520}
                height={520}
                unoptimized
                className="absolute inset-0 m-auto h-[80%] w-auto max-w-[80%] object-contain drop-shadow-2xl"
              />
            )}
          </div>
          <div>
            <Heading level="title-1" as="h1">
              {caseConfig.name}
            </Heading>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <RarityBadge rarity={topItem.skin.rarity} size="sm" />
              <Text variant="callout" as="span">
                Top drop:{' '}
                <span className="font-medium text-[color:var(--color-label-primary)]">
                  {topItem.skin.name}
                </span>
              </Text>
            </div>
            <div className="mt-6 flex items-end justify-between gap-4">
              <div>
                <div className="text-[40px] font-bold leading-none tabular-nums text-[color:var(--color-label-primary)]">
                  {formatCC(casePrice)}
                  <span className="ml-2 text-[16px] font-medium text-[color:var(--color-label-tertiary)]">
                    CC
                  </span>
                </div>
                <Text variant="footnote" className="mt-1">
                  ≈ {ccToUsd(casePrice)} · {caseConfig.pool.length} skin
                </Text>
              </div>
              <Button
                size="xl"
                variant="primary"
                disabled={session === null || insufficient || phase !== 'idle'}
                loading={phase === 'spinning' && result === null}
                onClick={open}
                leftIcon={insufficient ? <Lock className="h-4 w-4" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}
              >
                {insufficient ? 'Yetersiz bakiye' : session === null ? 'Yükleniyor…' : 'Kasayı aç'}
              </Button>
            </div>
          </div>
        </div>
      </Card>

      <CaseSpinner
        pool={spinnerSkins}
        winningSkin={winningSpinnerSkin}
        isSpinning={phase === 'spinning'}
        onFinish={handleSpinnerFinish}
      />

      {phase === 'revealed' && result !== null && (
        <RevealPanel skin={result.wonSkin} onKeep={handleKeep} onSell={handleSell} />
      )}

      {error !== null && (
        <div className="rounded-[--radius-md] bg-[color:var(--color-system-red)]/10 px-4 py-3 text-center text-sm text-[color:var(--color-system-red)]">
          {error}
        </div>
      )}

      <section className="space-y-4">
        <Heading level="title-3" as="h2">
          İçindekiler
        </Heading>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {sortedPool.map(({ skin, weight }) => {
            const pct = (weight / totalWeight) * 100;
            return (
              <li key={skin.id}>
                <SkinCard
                  skin={skin}
                  thumbnailSize="sm"
                  caption={`Şans: ${pct.toFixed(2)}%`}
                />
              </li>
            );
          })}
        </ul>
      </section>
    </section>
  );
}

function RevealPanel({
  skin,
  onKeep,
  onSell,
}: {
  skin: SerialisedSkin;
  onKeep: () => void;
  onSell: () => void;
}) {
  const color = rarityColor(skin.rarity);
  const price = BigInt(skin.priceCC);
  return (
    <Card
      variant="solid"
      padding="lg"
      radius="xl"
      className="border-[color:var(--rarity-color)] shadow-[0_0_64px_var(--rarity-glow)]"
      style={
        {
          '--rarity-color': color,
          '--rarity-glow': `${color}33`,
        } as React.CSSProperties
      }
    >
      <div className="grid items-center gap-6 md:grid-cols-[260px_1fr]">
        <div className="mx-auto w-full max-w-[260px]">
          <SkinThumbnail skin={skin} size="lg" />
        </div>
        <div className="text-center md:text-left">
          <div
            className="text-[11px] font-semibold uppercase tracking-wider"
            style={{ color }}
          >
            {rarityLabel(skin.rarity)} · Kazandın
          </div>
          <Heading level="title-2" as="h3" className="mt-1">
            {skin.name}
          </Heading>
          <Text variant="footnote" className="mt-1">
            {skin.weapon}
          </Text>
          <div className="mt-3 text-[32px] font-bold leading-none tabular-nums text-[color:var(--color-label-primary)]">
            {formatCC(price)}
            <span className="ml-2 text-[14px] font-medium text-[color:var(--color-label-tertiary)]">
              CC · {ccToUsd(price)}
            </span>
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2 md:justify-start">
            <Button variant="primary" size="lg" onClick={onKeep}>
              Envantere ekle
            </Button>
            <Button variant="secondary" size="lg" onClick={onSell}>
              Sat — {formatCC(price)} CC
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function buildHistory(caseConfig: SerialisedCase, result: OpenResult, casePrice: bigint) {
  return {
    roundId: result.roundId,
    gameType: 'case-opening' as const,
    caseId: caseConfig.id,
    caseName: caseConfig.name,
    wonSkinName: result.wonSkin.name,
    wonSkinRarity: result.wonSkin.rarity,
    wonSkinPriceCC: result.wonSkin.priceCC,
    costCC: casePrice.toString(),
    serverSeedHash: result.proof.serverSeedHash,
    clientSeed: result.proof.clientSeed,
    nonce: result.proof.nonce,
    rngRaw: result.proof.rngRaw,
    endedAt: Date.now(),
  };
}
