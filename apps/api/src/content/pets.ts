export interface PetStage {
  level: number;
  name: string;
  emoji: string;
}

export interface PetDefinition {
  slug: string;
  name: string;
  description: string;
  price: number;
  rarity: 'common' | 'rare' | 'epic';
  color: string;
  accent: string;
  stages: PetStage[];
}

export const PETS: PetDefinition[] = [
  {
    slug: 'spark-cat', name: 'Искра', description: 'Электрический кот с характером.', price: 0, rarity: 'common', color: '#8b5cf6', accent: '#c4b5fd',
    stages: [{ level: 1, name: 'Котёнок', emoji: '🐱' }, { level: 5, name: 'Искра', emoji: '🐈‍⬛' }, { level: 10, name: 'Гроза', emoji: '⚡' }],
  },
  {
    slug: 'pixel-fox', name: 'Пиксель', description: 'Лисёнок из восьмибитного мира.', price: 600, rarity: 'rare', color: '#f97316', accent: '#fdba74',
    stages: [{ level: 1, name: 'Лисёнок', emoji: '🦊' }, { level: 5, name: 'Пиксель', emoji: '🎮' }, { level: 10, name: 'Мегалис', emoji: '🔥' }],
  },
  {
    slug: 'cloud-panda', name: 'Облачко', description: 'Мягкий панда, который любит спать.', price: 900, rarity: 'rare', color: '#38bdf8', accent: '#bae6fd',
    stages: [{ level: 1, name: 'Панда', emoji: '🐼' }, { level: 5, name: 'Облачко', emoji: '☁️' }, { level: 10, name: 'Небесный', emoji: '🌤️' }],
  },
  {
    slug: 'neon-axolotl', name: 'Неон', description: 'Аксолотль, светящийся в темноте.', price: 1200, rarity: 'epic', color: '#ec4899', accent: '#f9a8d4',
    stages: [{ level: 1, name: 'Малыш', emoji: '🦎' }, { level: 5, name: 'Неон', emoji: '💗' }, { level: 10, name: 'Кристалл', emoji: '💎' }],
  },
  {
    slug: 'tiny-dragon', name: 'Уголёк', description: 'Маленький дракон с большими планами.', price: 1800, rarity: 'epic', color: '#ef4444', accent: '#fca5a5',
    stages: [{ level: 1, name: 'Дракончик', emoji: '🐲' }, { level: 5, name: 'Уголёк', emoji: '🔥' }, { level: 10, name: 'Пламя', emoji: '🐉' }],
  },
  {
    slug: 'space-capybara', name: 'Космос', description: 'Капибара, которая уже видела всё.', price: 1400, rarity: 'epic', color: '#6366f1', accent: '#a5b4fc',
    stages: [{ level: 1, name: 'Капибара', emoji: '🦫' }, { level: 5, name: 'Космос', emoji: '🪐' }, { level: 10, name: 'Легенда', emoji: '🌌' }],
  },
  {
    slug: 'ghost-bunny', name: 'Призрак', description: 'Кролик, который появляется внезапно.', price: 800, rarity: 'rare', color: '#a855f7', accent: '#d8b4fe',
    stages: [{ level: 1, name: 'Кролик', emoji: '🐰' }, { level: 5, name: 'Призрак', emoji: '👻' }, { level: 10, name: 'Фантом', emoji: '🌙' }],
  },
  {
    slug: 'golden-shiba', name: 'Солнце', description: 'Золотой сиба-ину для коллекции.', price: 2500, rarity: 'epic', color: '#eab308', accent: '#fde68a',
    stages: [{ level: 1, name: 'Щенок', emoji: '🐶' }, { level: 5, name: 'Солнце', emoji: '🌞' }, { level: 10, name: 'Золото', emoji: '👑' }],
  },
];

export function petBySlug(slug: string) {
  return PETS.find((pet) => pet.slug === slug) ?? null;
}

export function stageFor(pet: PetDefinition, level: number) {
  return [...pet.stages].reverse().find((stage) => level >= stage.level) ?? pet.stages[0];
}

export function levelForXp(xp: number) {
  return Math.max(1, Math.floor(xp / 100) + 1);
}
