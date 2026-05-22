import type { CaseConfig } from './types';

/**
 * Seed catalogue used in V1. Image URLs come from Steam's public economy CDN
 * via the bymykel/CSGO-API mirror. Same hashes Steam uses for inventory thumbnails.
 *
 * Rarity weights mirror CS2's published drop rates:
 *   Mil-Spec ~79.92%, Restricted ~15.98%, Classified ~3.20%,
 *   Covert ~0.64%, Special (knife) ~0.26%.
 */
export const SEED_CASES: readonly CaseConfig[] = [
  {
    id: 'starter-blue',
    slug: 'starter-blue',
    name: 'Starter Blue Case',
    priceCC: 250n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJKz2lu_XsnXwtmkJjSU91dh8bj7-lz1QAn4kZjf9CsVuvf7OfQ5IabBVzbHlb915bcwHCjikEp_sTnTn4z6eH6RblQlC8RwFPlK7EdXSP0Ibg',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'mac-10-indigo',
          name: 'MAC-10 | Indigo',
          weapon: 'MAC-10',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 95n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8n5WxrR1I4M2nZqBkJ_-sD2mU_ulktfhWQyC0nQlptT_VztavJXyfa1QgW5J0FuMCtBLtw4ayMe_g5VPZg49MzCX423sf6TErvbjb2X3Wdg',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'mp9-rose-iron',
          name: 'MP9 | Rose Iron',
          weapon: 'MP9',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 80n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8js_f_C9k-_qheqp0H-KcHWKvzP4vj-1gSCGn20h0423Wn9qoJH6QOwNxXpRxQOQLtEHumtTvP-i05wyMjN5Hz3qtiy1XrnE8Sl7QOgI',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'ak-47-elite-build',
          name: 'AK-47 | Elite Build',
          weapon: 'AK-47',
          exterior: 'FT',
          rarity: 'restricted',
          priceCC: 320n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwlcK3wiFO0POlPPNSLfGAGmKC2NF6ueZhW2e2wh9y5GjTztirdSqfP1dyCpclR7FZ5xe9wNbhZei25FGPjokXxC2vkGoXuQLr5jvs',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'awp-mortis',
          name: 'AWP | Mortis',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'classified',
          priceCC: 1200n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwiYbf-jFk7uW-V6BoIeSbMWuZxuZi_rNtHiuwwRwismWEnNn8JymSZgUiDpd3Ru9ZsxG-xNy2NLzn41DWg41bjXKp5oOAt0A',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'm4a4-buzz-kill',
          name: 'M4A4 | Buzz Kill',
          weapon: 'M4A4',
          exterior: 'FT',
          rarity: 'covert',
          priceCC: 4500n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8ypexwiVI0P_6afBSM_WQGmiC_uJ_t-l9AX22kBh0tm3Qn92qdS7GPARyW5t0QLQD4xi6w9XkZe3jsgDW3ogUnH3gznQeqfpfmso',
        },
      },
      {
        weight: 26,
        skin: {
          id: 'bayonet-doppler',
          name: '★ Bayonet | Doppler',
          weapon: 'Bayonet',
          exterior: 'FT',
          rarity: 'contraband',
          priceCC: 42000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLzn4_v8ydP0POjV7dsMOCbB3WV_uN3ouNlSiCpkBkYvzSCkpu3d3_FaFUnXpRwEO4O50G5xoW1Y7zn5wLe3oxBxHn6jiwf7XposO8LBb1lpPPeBvHrwA',
        },
      },
    ],
  },
  {
    id: 'crimson-vault',
    slug: 'crimson-vault',
    name: 'Crimson Vault',
    priceCC: 1000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJKz2lu_XsnXwtmkJjSU91dh8bj35VTqVBP4io_frHQV7qCra_JscqPGCzLCl78ktuAxHSzmzUh_sjvWzdqoI33CaQF2DscjR_lK7EeF3oM7TA',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'glock-18-grinder',
          name: 'Glock-18 | Grinder',
          weapon: 'Glock-18',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 240n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL2kpnj9h1a_s2pZKtuK8-QAW6cxOpJvOhuRz39w00lsG-BnNj7cniROgd1WZRzReIDsBewk9G0YeOw5gWPi40Xnnr4hzQJsHiNyVoujA',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'p250-crimson-kimono',
          name: 'P250 | Crimson Kimono',
          weapon: 'P250',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 380n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLhzMOwwipC0PmnZatjL8-XB2adzuByo957Si2MmRQguynLw9uvI3qVbld2XJF3ROMKtBTqxNO0P-Pj4lbXjt9HySv5hikf6y9s4PFCD_Tv7NBHeA',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'famas-rapid-eye-movement',
          name: 'FAMAS | Rapid Eye Movement',
          weapon: 'FAMAS',
          exterior: 'FT',
          rarity: 'restricted',
          priceCC: 950n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL3n5vh7h1c_M2oaalsM8-BD3eZxdFzqeR6cCW6khUz_WjRmN79JXmePABxDsB1QeZetxnqx9XhN-nk4A3f399CzX2qiCsa7yd1o7FVINiMH98',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'ak-47-redline',
          name: 'AK-47 | Redline',
          weapon: 'AK-47',
          exterior: 'FT',
          rarity: 'classified',
          priceCC: 2800n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwlcK3wiFO0POlPPNSI_-RHGavzedxuPUnFniykEtzsWWBzoyuIiifaAchDZUjTOZe4RC_w4buM-6z7wzbgokUyzK-0H08hRGDMA',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'awp-asiimov',
          name: 'AWP | Asiimov',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'covert',
          priceCC: 12000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwiYbf_jdk7uW-V6V-Kf2cGFidxOp_pewnF3nhxEt0sGnSzN76dH3GOg9xC8FyEORftRe-x9PuYurq71bW3d8UnjK-0H0YSTpMGQ',
        },
      },
      {
        weight: 26,
        skin: {
          id: 'karambit-fade',
          name: '★ Karambit | Fade',
          weapon: 'Karambit',
          exterior: 'FT',
          rarity: 'contraband',
          priceCC: 150000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL6kJ_m-B1Q7uCvZaZkNM-SD1iWwOpzj-1gSCGn20tztm_UyIn_JHKUbgYlWMcmQ-ZcskSwldS0MOnntAfd3YlMzH35jntXrnE8SOGRGG8',
        },
      },
    ],
  },
  {
    id: 'platinum-elite',
    slug: 'platinum-elite',
    name: 'Platinum Elite',
    priceCC: 5000n,
    imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGJKz2lu_XsnXwtmkJjSU91dh8bj35VTqVBP4io_fr3QV7aD7OP01IfbGDzPCmbsm4LU5GnvkzUsi4WvUmIqtci_CPQNyApsjE_lK7EfrhW545A',
    pool: [
      {
        weight: 7992,
        skin: {
          id: 'desert-eagle-conspiracy',
          name: 'Desert Eagle | Conspiracy',
          weapon: 'Desert Eagle',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 1800n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL1m5fn8Sdk7OeRbKFsJ_yWMWaF0-tjo95lRi67gVMk4WTSm9moI3-QPVBxDJByQOJe40O6k4fnM-zgsQXci4gUyH3_3CMa8G81tJHuULJI',
        },
      },
      {
        weight: 7992,
        skin: {
          id: 'usp-s-kill-confirmed',
          name: 'USP-S | Kill Confirmed',
          weapon: 'USP-S',
          exterior: 'FT',
          rarity: 'milspec',
          priceCC: 2200n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLkjYbf7itX6vytbbZSI-WsG3SA_uV_vO1WTCa9kxQ1vjiBpYPwJiPTcFB2Xpp5TO5cskG9lYCxZu_jsVCL3o4Xnij23ClO5ik9tegFA_It8qHJz1aWe-uc160',
        },
      },
      {
        weight: 1598,
        skin: {
          id: 'm4a1-s-hyper-beast',
          name: 'M4A1-S | Hyper Beast',
          weapon: 'M4A1-S',
          exterior: 'FT',
          rarity: 'restricted',
          priceCC: 4500n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL8ypexwjFS4_ega6F_H_OGMWrEwL9JuPh5SjuMlxgmoCm6lob-KT-JbwF1WZEjR-YJskK9k9XiYePltAeNjYlAxSn5j34dvCZstb4LB6Ut-7qX0V8Xkv5_2A',
        },
      },
      {
        weight: 320,
        skin: {
          id: 'ak-47-vulcan',
          name: 'AK-47 | Vulcan',
          weapon: 'AK-47',
          exterior: 'FT',
          rarity: 'classified',
          priceCC: 14000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwlcK3wiFO0POlPPNSMuWRDGKC_uJ_t-l9AXCxxEh14zjTztivci2ePQZ2W8NzTecD4BKwloLiYeqxtAOIj9gUyyngznQeF7I6QE8',
        },
      },
      {
        weight: 64,
        skin: {
          id: 'awp-dragon-lore',
          name: 'AWP | Dragon Lore',
          weapon: 'AWP',
          exterior: 'FT',
          rarity: 'covert',
          priceCC: 450000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyLwiYbf_jdk4veqYaF7IfysCnWRxuF4j-B-Xxa_nBovp3Pdwtj9cC_GaAd0DZdwQu9fuhS4kNy0NePntVTbjYpCyyT_3CgY5i9j_a9cBkcCWUKV',
        },
      },
      {
        weight: 26,
        skin: {
          id: 'butterfly-knife-fade',
          name: '★ Butterfly Knife | Fade',
          weapon: 'Butterfly Knife',
          exterior: 'FT',
          rarity: 'contraband',
          priceCC: 380000n,
          imageUrl: 'https://community.akamai.steamstatic.com/economy/image/i0CoZ81Ui0m-9KwlBY1L_18myuGuq1wfhWSaZgMttyVfPaERSR0Wqmu7LAocGIGz3UqlXOLrxM-vMGmW8VNxu5Dx60noTyL6kJ_m-B1Z-ua6bbZrLOmsD2avx-9ytd5lRi67gVNwsDvSwtqqc3iXZg4kCZYjReYLtRbum9XgYuvm5wbWjtgUzCn3iSsf8G81tFEeH9rw',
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
