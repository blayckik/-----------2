export type RoomSlot = 'wall-left' | 'wall-right' | 'floor-left' | 'floor-center' | 'floor-right' | 'table';
export type RoomSlotType = 'wall' | 'floor' | 'table';

export interface RoomSlotDef {
  id: RoomSlot;
  type: RoomSlotType;
  label: string;
}

export const ROOM_SLOTS: RoomSlotDef[] = [
  { id: 'wall-left', type: 'wall', label: 'Стена слева' },
  { id: 'wall-right', type: 'wall', label: 'Стена справа' },
  { id: 'floor-left', type: 'floor', label: 'Пол слева' },
  { id: 'floor-center', type: 'floor', label: 'Центр' },
  { id: 'floor-right', type: 'floor', label: 'Пол справа' },
  { id: 'table', type: 'table', label: 'Стол' },
];

export const ROOM_THEMES = [
  { id: 'midnight', name: 'Полночь', gradient: 'linear-gradient(180deg,#0b1026 0%,#171238 55%,#2a1745 100%)' },
  { id: 'sunset', name: 'Закат', gradient: 'linear-gradient(180deg,#2b1055 0%,#7b2d5e 55%,#e07a5f 100%)' },
  { id: 'ocean', name: 'Океан', gradient: 'linear-gradient(180deg,#041b2d 0%,#064663 55%,#0e7490 100%)' },
  { id: 'forest', name: 'Лес', gradient: 'linear-gradient(180deg,#071a12 0%,#123f2d 55%,#1f5f42 100%)' },
  { id: 'candy', name: 'Карамель', gradient: 'linear-gradient(180deg,#2d0b2f 0%,#7a1f6a 55%,#db2777 100%)' },
] as const;

export interface RoomItemDef {
  id: string;
  name: string;
  description: string;
  slot: RoomSlotType;
  price: number;
  rarity: 'common' | 'rare' | 'epic';
  emoji: string;
  glow: string;
}

export const ROOM_ITEMS: RoomItemDef[] = [
  { id: 'neon-sign', name: 'Неоновая вывеска', description: 'Светится и задаёт настроение.', slot: 'wall', price: 700, rarity: 'rare', emoji: '🪩', glow: '#22d3ee' },
  { id: 'space-window', name: 'Окно в космос', description: 'Вид на туманность из дома.', slot: 'wall', price: 1100, rarity: 'epic', emoji: '🪐', glow: '#8b5cf6' },
  { id: 'funbox-poster', name: 'Постер FUNBOX', description: 'Классика для стены.', slot: 'wall', price: 400, rarity: 'common', emoji: '🖼️', glow: '#f472b6' },
  { id: 'gold-clock', name: 'Золотые часы', description: 'Время — деньги, но часы красивые.', slot: 'wall', price: 1300, rarity: 'epic', emoji: '🕰️', glow: '#facc15' },
  { id: 'cozy-rug', name: 'Уютный ковёр', description: 'Мягко, как в лучших лобби.', slot: 'floor', price: 600, rarity: 'rare', emoji: '🟣', glow: '#a855f7' },
  { id: 'monstera', name: 'Монстера', description: 'Живая зелень в комнате.', slot: 'floor', price: 350, rarity: 'common', emoji: '🪴', glow: '#22c55e' },
  { id: 'cloud-sofa', name: 'Облачный диван', description: 'Для долгих обсуждений.', slot: 'floor', price: 1200, rarity: 'rare', emoji: '🛋️', glow: '#38bdf8' },
  { id: 'arcade', name: 'Аркадный автомат', description: 'Личный уголок ностальгии.', slot: 'floor', price: 1800, rarity: 'epic', emoji: '🕹️', glow: '#f97316' },
  { id: 'beanbag', name: 'Кресло-мешок', description: 'Просто и удобно.', slot: 'floor', price: 450, rarity: 'common', emoji: '🟠', glow: '#fb923c' },
  { id: 'trophy', name: 'Кубок', description: 'Напоминание о победах.', slot: 'table', price: 900, rarity: 'rare', emoji: '🏆', glow: '#facc15' },
  { id: 'lava-lamp', name: 'Лава-лампа', description: 'Тёплый свет и спокойствие.', slot: 'table', price: 300, rarity: 'common', emoji: '🪔', glow: '#fb7185' },
  { id: 'pet-bed', name: 'Лежанка питомца', description: 'Для самого важного гостя.', slot: 'table', price: 700, rarity: 'rare', emoji: '🛏️', glow: '#34d399' },
];

export const DEFAULT_ROOM = {
  theme: 'midnight',
  background: 'cosmic',
  isPublic: true,
  items: {} as Partial<Record<RoomSlot, string>>,
};

export function roomItemById(id: string) {
  return ROOM_ITEMS.find((item) => item.id === id) ?? null;
}
export function roomSlotDef(id: string) {
  return ROOM_SLOTS.find((slot) => slot.id === id) ?? null;
}
