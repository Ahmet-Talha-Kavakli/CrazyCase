'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Lock, ShieldCheck } from 'lucide-react';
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
  const [autoCredited, setAutoCredited] = useState(false);
  const sessionRequested = useRef(false);

  const casePrice = useMemo(() => BigInt(caseConfig.priceCC), [caseConfig.priceCC]);
  const balance = BigInt(balanceCC);
  const insufficient = balance < casePrice;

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

  const spinnerSkins: SpinnerSkin[] = useMemo(() => {
    return caseConfig.pool.map(({ skin }) => ({
      id: skin.id,
      name: skin.name,
      weapon: skin.weapon,
      rarity: skin.rarity,
    }));
  }, [caseConfig.pool]);

  const winningSpinnerSkin: SpinnerSkin | null =
    result === null
      ? null
      : {
          id: result.wonSkin.id,
          name: result.wonSkin.name,
          weapon: result.wonSkin.weapon,
          rarity: result.wonSkin.rarity,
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
    setAutoCredited(false);

    try {
      const clientSeed = crypto.randomUUID();
      const response = await fetch('/api/games/case-opening/open', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          caseId: caseConfig.id,
          clientSeed,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Open failed (${response.status})`);
      }

      const data = (await response.json()) as OpenResult;
      setResult(data);
      setSession((s) =>
        s !== null
          ? { ...s, nonce: data.proof.nonce, serverSeedHash: data.proof.serverSeedHash }
          : s,
      );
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
    const skin = {
      ...result.wonSkin,
      priceCC: BigInt(result.wonSkin.priceCC),
    };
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
    setAutoCredited(true);
  }, [result, credit, recordHistory, caseConfig, casePrice]);

  return (
    <section className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/games/case-opening"
            className="text-sm text-[color:var(--color-label-secondary)] hover:underline"
          >
            ← Tüm kasalar
          </Link>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-[color:var(--color-label-primary)]">
            {caseConfig.name}
          </h1>
          <div className="mt-1 text-sm text-[color:var(--color-label-secondary)]">
            {caseConfig.pool.length} skin · {formatCC(casePrice)} CC ({ccToUsd(casePrice)})
          </div>
        </div>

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
      </header>

      <div className="rounded-[--radius-lg] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-secondary)] p-6">
        <CaseSpinner
          pool={spinnerSkins}
          winningSkin={winningSpinnerSkin}
          isSpinning={phase === 'spinning'}
          onFinish={handleSpinnerFinish}
        />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {phase === 'idle' && (
            <button
              type="button"
              onClick={open}
              disabled={session === null || insufficient}
              className="inline-flex items-center gap-2 rounded-[--radius-sm] bg-[color:var(--color-accent)] px-6 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-[color:var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {insufficient ? <Lock className="h-4 w-4" aria-hidden /> : null}
              {insufficient
                ? 'Yetersiz bakiye'
                : session === null
                  ? 'Oturum yükleniyor…'
                  : `Aç — ${formatCC(casePrice)} CC`}
            </button>
          )}

          {phase === 'spinning' && (
            <div className="text-sm text-[color:var(--color-label-secondary)]">Açılıyor…</div>
          )}

          {phase === 'revealed' && result !== null && (
            <div className="flex w-full max-w-md flex-col items-center gap-4">
              <RevealCard skin={result.wonSkin} />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={handleKeep}
                  className="rounded-[--radius-sm] bg-[color:var(--color-accent)] px-5 py-2 text-sm font-semibold text-white hover:bg-[color:var(--color-accent-hover)]"
                >
                  Envantere ekle
                </button>
                <button
                  type="button"
                  onClick={handleSell}
                  className="rounded-[--radius-sm] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] px-5 py-2 text-sm font-medium text-[color:var(--color-label-primary)] hover:bg-[color:var(--color-surface-primary)]"
                >
                  Sat — {formatCC(BigInt(result.wonSkin.priceCC))} CC
                </button>
              </div>
              {autoCredited && (
                <div className="text-xs text-[color:var(--color-label-tertiary)]">
                  Skin satıldı, CC bakiyene eklendi.
                </div>
              )}
            </div>
          )}
        </div>

        {error !== null && (
          <div className="mt-4 rounded-[--radius-sm] bg-[color:var(--color-system-red)]/10 px-4 py-2 text-center text-sm text-[color:var(--color-system-red)]">
            {error}
          </div>
        )}
      </div>

      <section>
        <h2 className="mb-4 text-lg font-semibold text-[color:var(--color-label-primary)]">
          İçindekiler
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[...caseConfig.pool]
            .sort((a, b) => a.weight - b.weight)
            .map(({ skin, weight }) => {
              const totalWeight = caseConfig.pool.reduce((s, p) => s + p.weight, 0);
              const pct = (weight / totalWeight) * 100;
              return (
                <li
                  key={skin.id}
                  className="overflow-hidden rounded-[--radius-md] border border-[color:var(--color-separator)] bg-[color:var(--color-surface-tertiary)] p-3"
                >
                  <div
                    className="mb-2 aspect-square rounded-[--radius-sm]"
                    style={{
                      background: `radial-gradient(circle at 50% 50%, ${rarityColor(skin.rarity)}40, transparent 65%), var(--color-surface-secondary)`,
                    }}
                  />
                  <div className="space-y-0.5">
                    <div
                      className="text-[10px] font-medium uppercase tracking-wide"
                      style={{ color: rarityColor(skin.rarity) }}
                    >
                      {rarityLabel(skin.rarity)}
                    </div>
                    <div className="text-sm font-medium text-[color:var(--color-label-primary)]">
                      {skin.name}
                    </div>
                    <div className="text-xs text-[color:var(--color-label-tertiary)]">
                      {formatCC(BigInt(skin.priceCC))} CC · {pct.toFixed(2)}%
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>
      </section>
    </section>
  );
}

function RevealCard({ skin }: { skin: SerialisedSkin }) {
  const color = rarityColor(skin.rarity);
  return (
    <div
      className="w-full overflow-hidden rounded-[--radius-lg] border bg-[color:var(--color-surface-tertiary)] p-5 text-center transition"
      style={{
        borderColor: color,
        boxShadow: `0 0 0 1px ${color}33, 0 12px 40px ${color}33`,
      }}
    >
      <div
        className="mx-auto mb-3 aspect-[4/3] w-full rounded-[--radius-md]"
        style={{
          background: `radial-gradient(circle at 50% 40%, ${color}55, transparent 70%), var(--color-surface-secondary)`,
        }}
      />
      <div
        className="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color }}
      >
        {rarityLabel(skin.rarity)}
      </div>
      <div className="mt-1 text-lg font-semibold text-[color:var(--color-label-primary)]">
        {skin.name}
      </div>
      <div className="mt-0.5 text-sm text-[color:var(--color-label-secondary)]">
        {formatCC(BigInt(skin.priceCC))} CC · {ccToUsd(BigInt(skin.priceCC))}
      </div>
    </div>
  );
}

function buildHistory(
  caseConfig: SerialisedCase,
  result: OpenResult,
  casePrice: bigint,
) {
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
