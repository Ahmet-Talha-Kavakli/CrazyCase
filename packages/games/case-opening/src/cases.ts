import type { CaseConfig } from './types';

/**
 * Seed catalogue used in development and tests. In production this list is
 * replaced by a database-backed CaseRegistry; the schema mirrors these fields.
 *
 * Rarity weight distribution roughly mirrors CS2's published drop rates:
 *  - Mil-Spec (blue):      ~79.92%
 *  - Restricted (purple):  ~15.98%
 *  - Classified (pink):    ~3.20%
 *  - Covert (red):         ~0.64%
 *  - Special/Knife:        ~0.26%
 *
 * CC values are integer cents (1 CC = $0.01).
 */
export const SEED_CASES: readonly CaseConfig[] = [
  {
    id: 'starter-blue',
    slug: 'starter-blue',
    name: 'Starter Blue Case',
    priceCC: 250n,
    imageUrl: 'https://cdn.crazycase.com/cases/starter-blue.webp',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'sb-mp9-rose-iron',
          name: 'MP9 | Rose Iron',
          weapon: 'MP9',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 80n,
          imageUrl: 'https://cdn.crazycase.com/skins/mp9-rose-iron.webp',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'sb-mac10-indigo',
          name: 'MAC-10 | Indigo',
          weapon: 'MAC-10',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 95n,
          imageUrl: 'https://cdn.crazycase.com/skins/mac10-indigo.webp',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'sb-ak47-elite-build',
          name: 'AK-47 | Elite Build',
          weapon: 'AK-47',
          exterior: 'MW',
          rarity: 'restricted',
          priceCC: 320n,
          imageUrl: 'https://cdn.crazycase.com/skins/ak47-elite-build.webp',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'sb-awp-mortis',
          name: 'AWP | Mortis',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'classified',
          priceCC: 1200n,
          imageUrl: 'https://cdn.crazycase.com/skins/awp-mortis.webp',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'sb-m4a4-buzz-kill',
          name: 'M4A4 | Buzz Kill',
          weapon: 'M4A4',
          exterior: 'MW',
          rarity: 'covert',
          priceCC: 4500n,
          imageUrl: 'https://cdn.crazycase.com/skins/m4a4-buzz-kill.webp',
        },
      },
      {
        weight: 26,
        skin: {
          id: 'sb-knife-bayonet-doppler',
          name: '★ Bayonet | Doppler',
          weapon: 'Bayonet',
          exterior: 'FN',
          rarity: 'contraband',
          priceCC: 42000n,
          imageUrl: 'https://cdn.crazycase.com/skins/bayonet-doppler.webp',
        },
      },
    ],
  },
  {
    id: 'crimson-vault',
    slug: 'crimson-vault',
    name: 'Crimson Vault',
    priceCC: 1000n,
    imageUrl: 'https://cdn.crazycase.com/cases/crimson-vault.webp',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'cv-glock-grinder',
          name: 'Glock-18 | Grinder',
          weapon: 'Glock-18',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 240n,
          imageUrl: 'https://cdn.crazycase.com/skins/glock-grinder.webp',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'cv-p250-crimson-kimono',
          name: 'P250 | Crimson Kimono',
          weapon: 'P250',
          exterior: 'MW',
          rarity: 'milspec',
          priceCC: 380n,
          imageUrl: 'https://cdn.crazycase.com/skins/p250-crimson-kimono.webp',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'cv-famas-rapid-eye',
          name: 'FAMAS | Rapid Eye Movement',
          weapon: 'FAMAS',
          exterior: 'FT',
          rarity: 'restricted',
          priceCC: 950n,
          imageUrl: 'https://cdn.crazycase.com/skins/famas-rapid-eye.webp',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'cv-ak47-redline',
          name: 'AK-47 | Redline',
          weapon: 'AK-47',
          exterior: 'FT',
          rarity: 'classified',
          priceCC: 2800n,
          imageUrl: 'https://cdn.crazycase.com/skins/ak47-redline.webp',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'cv-awp-asiimov',
          name: 'AWP | Asiimov',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'covert',
          priceCC: 12000n,
          imageUrl: 'https://cdn.crazycase.com/skins/awp-asiimov.webp',
        },
      },
      {
        weight: 26,
        skin: {
          id: 'cv-knife-karambit-fade',
          name: '★ Karambit | Fade',
          weapon: 'Karambit',
          exterior: 'FN',
          rarity: 'contraband',
          priceCC: 150000n,
          imageUrl: 'https://cdn.crazycase.com/skins/karambit-fade.webp',
        },
      },
    ],
  },
  {
    id: 'platinum-elite',
    slug: 'platinum-elite',
    name: 'Platinum Elite',
    priceCC: 5000n,
    imageUrl: 'https://cdn.crazycase.com/cases/platinum-elite.webp',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'pe-deagle-conspiracy',
          name: 'Desert Eagle | Conspiracy',
          weapon: 'Desert Eagle',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 1800n,
          imageUrl: 'https://cdn.crazycase.com/skins/deagle-conspiracy.webp',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'pe-usp-kill-confirmed',
          name: 'USP-S | Kill Confirmed',
          weapon: 'USP-S',
          exterior: 'MW',
          rarity: 'milspec',
          priceCC: 2200n,
          imageUrl: 'https://cdn.crazycase.com/skins/usp-kill-confirmed.webp',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'pe-m4a1-hyperbeast',
          name: 'M4A1-S | Hyper Beast',
          weapon: 'M4A1-S',
          exterior: 'FT',
          rarity: 'restricted',
          priceCC: 4500n,
          imageUrl: 'https://cdn.crazycase.com/skins/m4a1-hyperbeast.webp',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'pe-ak47-vulcan',
          name: 'AK-47 | Vulcan',
          weapon: 'AK-47',
          exterior: 'MW',
          rarity: 'classified',
          priceCC: 14000n,
          imageUrl: 'https://cdn.crazycase.com/skins/ak47-vulcan.webp',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'pe-awp-dragon-lore',
          name: 'AWP | Dragon Lore',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'covert',
          priceCC: 450000n,
          imageUrl: 'https://cdn.crazycase.com/skins/awp-dragon-lore.webp',
          souvenir: true,
        },
      },
      {
        weight: 26,
        skin: {
          id: 'pe-knife-butterfly-fade',
          name: '★ Butterfly Knife | Fade',
          weapon: 'Butterfly Knife',
          exterior: 'FN',
          rarity: 'contraband',
          priceCC: 380000n,
          imageUrl: 'https://cdn.crazycase.com/skins/butterfly-fade.webp',
        },
      },
    ],
  },
];

export const SEED_CASES_BY_SLUG: Readonly<Record<string, CaseConfig>> = Object.fromEntries(
  SEED_CASES.map((c) => [c.slug, c]),
);

export const SEED_CASES_BY_ID: Readonly<Record<string, CaseConfig>> = Object.fromEntries(
  SEED_CASES.map((c) => [c.id, c]),
);
