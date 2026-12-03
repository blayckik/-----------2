import { normalizeLoadout, type CosmeticLoadout } from '../content/cosmetics.js';

export const userCosmeticsSelect = {
  profile: { select: { equippedCosmetics: true } },
} as const;

export function cosmeticsFromProfile(
  profile: { equippedCosmetics: unknown } | null | undefined,
): CosmeticLoadout {
  return normalizeLoadout(profile?.equippedCosmetics);
}
