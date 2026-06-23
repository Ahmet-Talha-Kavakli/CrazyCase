'use client';

import type { UpgraderPoolItem } from '@/lib/upgrader-pool.generated';
import { RARITY_META } from '@/lib/upgrader-pool.generated';
import type { InventoryItem } from '@/lib/store';
import { formatUsd } from '@/lib/format';

interface CommonProps {
  side: 'source' | 'target';
  /** Won pop / lost shatter for reveal animations. */
  popped?: boolean;
  shattered?: boolean;
}

interface SourceBandProps extends CommonProps {
  side: 'source';
  /** Selected inventory skin (null if none chosen). */
  source: InventoryItem | null;
  winChance: number; // 0..1
}

interface TargetBandProps extends CommonProps {
  side: 'target';
  item: UpgraderPoolItem | null;
  multiplier: number;
}

export function SkinBand(props: SourceBandProps | TargetBandProps) {
  if (props.side === 'source') {
    const { source, winChance, popped = false, shattered = false } = props;
    const hasSource = source !== null;
    const sourceCC = hasSource ? source.skin.priceCC : 0n;
    const sourceRarity = hasSource ? RARITY_META[mapSkinRarity(source.skin.rarity)] : null;
    return (
      <div
        className="upgrader-band upgrader-band--source"
        data-empty={!hasSource}
        data-popped={popped}
        data-shattered={shattered}
        style={
          sourceRarity !== null
            ? {
                background:
                  `radial-gradient(140% 90% at 50% 50%, ${sourceRarity.color}26 0%, rgba(20,18,38,0.85) 65%, rgba(15,13,30,0.95) 100%)`,
              }
            : undefined
        }
      >
        <div className="upgrader-band__inner">
          {hasSource ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="upgrader-band__image" src={source.skin.imageUrl} alt="" />
          ) : (
            <div className="upgrader-band__placeholder">Envanterden seç</div>
          )}
        </div>
        <div className="upgrader-band__caption upgrader-band__caption--source">
          {hasSource ? (
            <>
              <div className="upgrader-band__price">
                <span>{formatUsd(sourceCC)}</span>
                {winChance > 0 && (
                  <small>+{(winChance * 100).toFixed(2)}%</small>
                )}
              </div>
              <div className="upgrader-band__name">
                <strong>{source.skin.name}</strong>
                <em>{source.skin.weapon}</em>
              </div>
            </>
          ) : (
            <div className="upgrader-band__name">
              <strong>—</strong>
              <em>Kaynak</em>
            </div>
          )}
        </div>
      </div>
    );
  }

  const { item, multiplier, popped = false, shattered = false } = props;
  const rarity = item !== null ? RARITY_META[item.rarity] : null;

  return (
    <div
      className="upgrader-band upgrader-band--target"
      data-empty={item === null}
      data-popped={popped}
      data-shattered={shattered}
      style={
        rarity !== null
          ? {
              background:
                `radial-gradient(140% 90% at 50% 50%, ${rarity.color}26 0%, rgba(20,18,38,0.85) 65%, rgba(15,13,30,0.95) 100%)`,
            }
          : undefined
      }
    >
      <div className="upgrader-band__inner">
        {item !== null ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="upgrader-band__image" src={item.image} alt="" />
        ) : (
          <div className="upgrader-band__placeholder">Hedef seç</div>
        )}
      </div>
      <div className="upgrader-band__caption upgrader-band__caption--target">
        {item !== null ? (
          <>
            <div className="upgrader-band__price upgrader-band__price--target">
              <span>{formatUsd(BigInt(item.priceCC))}</span>
              {multiplier > 0 && <small>{multiplier.toFixed(2)}x</small>}
            </div>
            <div className="upgrader-band__name upgrader-band__name--target">
              <strong>{splitName(item.displayName).gun}</strong>
              <em>{splitName(item.displayName).rest}</em>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

function mapSkinRarity(r: InventoryItem['skin']['rarity']): UpgraderPoolItem['rarity'] {
  // Inventory rarity is the canonical CS set; pool rarity has extra tiers
  // (knife/glove). Map the inventory set onto pool keys for colour purposes.
  switch (r) {
    case 'milspec': return 'milspec';
    case 'restricted': return 'restricted';
    case 'classified': return 'classified';
    case 'covert': return 'covert';
    default: return 'restricted';
  }
}

function splitName(displayName: string): { gun: string; rest: string } {
  // "AK-47 | Redline (Field-Tested)" → { gun: "Redline", rest: "AK-47" }
  // Hellcs2 shows the SKIN PATTERN larger than the gun model.
  const cleaned = displayName.replace(/^★ /, '');
  const pipeIndex = cleaned.indexOf('|');
  if (pipeIndex < 0) {
    return { gun: cleaned, rest: '' };
  }
  const gun = cleaned.slice(0, pipeIndex).trim();
  const restRaw = cleaned.slice(pipeIndex + 1).trim();
  const wearIdx = restRaw.indexOf('(');
  const pattern = wearIdx > 0 ? restRaw.slice(0, wearIdx).trim() : restRaw;
  return { gun: pattern, rest: gun };
}
