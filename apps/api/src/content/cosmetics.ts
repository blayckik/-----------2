export type CosmeticSlot = 'body' | 'podium' | 'reaction';
export type CosmeticRarity = 'common' | 'rare' | 'epic';

export interface CosmeticItem {
  id: string;
  slot: CosmeticSlot;
  name: string;
  description: string;
  rarity: CosmeticRarity;
  price: number;
  icon: string;
}

export interface CosmeticLoadout {
  bodyId: string;
  podiumId: string;
  reactionId: string;
}

export const DEFAULT_LOADOUT: CosmeticLoadout = {
  bodyId: 'default-hoodie',
  podiumId: 'default-shadow',
  reactionId: 'classic',
};

export const COSMETICS_CATALOG: CosmeticItem[] = [
  { id: 'default-hoodie', slot: 'body', name: 'Базовая толстовка', description: 'Стартовый образ FUNBOX', rarity: 'common', price: 0, icon: '🧥' },
  { id: 'business-muscle', slot: 'body', name: 'Деловой качок', description: 'Костюм, галстук и очень уверенный взгляд', rarity: 'rare', price: 1200, icon: '💼' },
  { id: 'astronaut', slot: 'body', name: 'Космонавт', description: 'Скафандр для больших идей', rarity: 'epic', price: 1800, icon: '🚀' },
  { id: 'knight', slot: 'body', name: 'Рыцарь', description: 'Латы, честь и немного драмы', rarity: 'epic', price: 2200, icon: '⚔️' },
  { id: 'hotdog', slot: 'body', name: 'Гигантский хот-дог', description: 'Буквально хот-дог. Почему нет?', rarity: 'rare', price: 900, icon: '🌭' },
  { id: 'cyber-robot', slot: 'body', name: 'Кибер-робот', description: 'Неон, металл и ноль сожалений', rarity: 'epic', price: 1600, icon: '🤖' },
  { id: 'ninja', slot: 'body', name: 'Ниндзя', description: 'Тихий, быстрый, в чёрном', rarity: 'rare', price: 1400, icon: '🥷' },

  { id: 'default-shadow', slot: 'podium', name: 'Обычная тень', description: 'Скромная тень под ногами', rarity: 'common', price: 0, icon: '🌑' },
  { id: 'ufo', slot: 'podium', name: 'НЛО с лучом', description: 'Летающая тарелка и луч сверху', rarity: 'epic', price: 1500, icon: '🛸' },
  { id: 'hoverboard', slot: 'podium', name: 'Гироскутер', description: 'Будущее уже под ногами', rarity: 'rare', price: 800, icon: '🛹' },
  { id: 'cardboard-tank', slot: 'podium', name: 'Картонный танк', description: 'Сделан из коробки, но выглядит грозно', rarity: 'rare', price: 700, icon: '📦' },
  { id: 'storm-cloud', slot: 'podium', name: 'Грозовая туча', description: 'Личная гроза с молниями', rarity: 'epic', price: 1200, icon: '⛈️' },

  { id: 'classic', slot: 'reaction', name: 'Классика', description: 'Очки при победе и пепел при вылете', rarity: 'common', price: 0, icon: '🕶️' },
  { id: 'anime-drama', slot: 'reaction', name: 'Аниме-драма', description: 'Молнии и слёзы в лучших традициях', rarity: 'rare', price: 600, icon: '⚡' },
  { id: 'pixel-art', slot: 'reaction', name: 'Пиксель-арт', description: '8-bit эффекты для 8-bit побед', rarity: 'rare', price: 600, icon: '🕹️' },
];

const SLOT_IDS: Record<CosmeticSlot, string> = {
  body: 'bodyId',
  podium: 'podiumId',
  reaction: 'reactionId',
};

export function cosmeticById(id: string) {
  return COSMETICS_CATALOG.find((item) => item.id === id) ?? null;
}

export function defaultForSlot(slot: CosmeticSlot) {
  return COSMETICS_CATALOG.find((item) => item.slot === slot && item.price === 0)?.id ?? '';
}

export function normalizeLoadout(value: unknown): CosmeticLoadout {
  const raw = (value ?? {}) as Partial<CosmeticLoadout>;
  const result = { ...DEFAULT_LOADOUT };
  for (const slot of ['body', 'podium', 'reaction'] as CosmeticSlot[]) {
    const key = SLOT_IDS[slot] as keyof CosmeticLoadout;
    const candidate = raw[key];
    const item = candidate ? cosmeticById(candidate) : null;
    if (item && item.slot === slot) result[key] = item.id;
  }
  return result;
}

export function slotKey(slot: CosmeticSlot) {
  return SLOT_IDS[slot];
}
