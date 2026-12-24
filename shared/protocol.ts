export type BiomeType = 'forest_clearing' | 'deep_forest' | 'riverbank' | 'highland_woods';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'storm';

export type ResourceId =
  | 'wood'
  | 'stone'
  | 'iron_ore'
  | 'berries'
  | 'herbs'
  | 'mushrooms'
  | 'stew'
  | 'plank'
  | 'stone_brick'
  | 'iron_axe'
  | 'lantern';

export type InventoryMap = Partial<Record<ResourceId, number>>;

export type BuildingPieceType =
  | 'wood_foundation'
  | 'stone_foundation'
  | 'wood_floor'
  | 'timber_wall'
  | 'stone_wall'
  | 'half_wall'
  | 'window_wall'
  | 'door_wall'
  | 'gable_roof'
  | 'slate_roof'
  | 'column'
  | 'wood_stairs'
  | 'balcony'
  | 'fence'
  | 'bed'
  | 'bed_king'
  | 'table'
  | 'chair'
  | 'fireplace'
  | 'shelf'
  | 'lantern_post'
  | 'storage_chest';

export type HeroModelId = 'adventurer_female' | 'adventurer_male' | 'medieval_female' | 'knight';

export interface PlayerAppearance {
  name: string;
  model: HeroModelId;
  tunicTint: string;
  accentTint: string;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'swim'
  | 'climb'
  | 'gather'
  | 'roll'
  | 'sit';

export interface RemotePlayerState {
  id: string;
  position: Vec3;
  yaw: number;
  anim: PlayerAnimState;
  appearance: PlayerAppearance;
  updatedAt: number;
}

export interface BuildingPieceData {
  id: string;
  type: BuildingPieceType;
  position: Vec3;
  rotationY: number;
  ownerId: string;
  doorOpen?: boolean;
}

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  output: { item: ResourceId; amount: number };
  cost: Partial<Record<ResourceId, number>>;
}

export interface ResourceCatalogEntry {
  id: ResourceId;
  name: string;
  icon: string;
  buyPrice: number;
  sellPrice: number;
  edible?: { hunger: number; health: number; energy: number };
  category: 'material' | 'food' | 'crafted' | 'rare';
}

export interface BuildingCatalogEntry {
  type: BuildingPieceType;
  name: string;
  category: 'fundacao' | 'paredes' | 'telhados' | 'estrutura' | 'interior';
  cost: Partial<Record<ResourceId, number>>;
  footprint: { w: number; h: number; d: number };
  collisionRadius: number;
  interactiveLabel?: string;
}

export const RESOURCE_CATALOG: Record<ResourceId, ResourceCatalogEntry> = {
  wood: { id: 'wood', name: 'Madeira de Carvalho', icon: '🪵', buyPrice: 6, sellPrice: 3, category: 'material' },
  stone: { id: 'stone', name: 'Pedra da Floresta', icon: '🪨', buyPrice: 7, sellPrice: 3, category: 'material' },
  iron_ore: { id: 'iron_ore', name: 'Minério de Ferro', icon: '⛓️', buyPrice: 18, sellPrice: 10, category: 'material' },
  berries: {
    id: 'berries',
    name: 'Frutas Silvestres',
    icon: '🫐',
    buyPrice: 8,
    sellPrice: 4,
    edible: { hunger: 24, health: 10, energy: 8 },
    category: 'food',
  },
  herbs: {
    id: 'herbs',
    name: 'Ervas Medicinais',
    icon: '🌿',
    buyPrice: 12,
    sellPrice: 6,
    edible: { hunger: 8, health: 26, energy: 12 },
    category: 'food',
  },
  mushrooms: {
    id: 'mushrooms',
    name: 'Cogumelo da Mata',
    icon: '🍄',
    buyPrice: 16,
    sellPrice: 9,
    edible: { hunger: 18, health: 14, energy: 18 },
    category: 'rare',
  },
  stew: {
    id: 'stew',
    name: 'Ensopado Quente',
    icon: '🍲',
    buyPrice: 28,
    sellPrice: 16,
    edible: { hunger: 60, health: 40, energy: 35 },
    category: 'food',
  },
  plank: { id: 'plank', name: 'Tábuas Refinadas', icon: '📐', buyPrice: 12, sellPrice: 6, category: 'crafted' },
  stone_brick: { id: 'stone_brick', name: 'Pedra Talhada', icon: '🧱', buyPrice: 14, sellPrice: 7, category: 'crafted' },
  iron_axe: { id: 'iron_axe', name: 'Machado de Ferro', icon: '🪓', buyPrice: 60, sellPrice: 30, category: 'crafted' },
  lantern: { id: 'lantern', name: 'Lanterna de Bronze', icon: '🏮', buyPrice: 50, sellPrice: 24, category: 'crafted' },
};

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_plank',
    name: 'Tábuas Refinadas (x2)',
    description: 'Madeira aparelhada para paredes, pisos e telhados.',
    output: { item: 'plank', amount: 2 },
    cost: { wood: 2 },
  },
  {
    id: 'craft_brick',
    name: 'Pedra Talhada (x2)',
    description: 'Blocos de cantaria encaixados para fundações e lareiras.',
    output: { item: 'stone_brick', amount: 2 },
    cost: { stone: 2 },
  },
  {
    id: 'craft_stew',
    name: 'Ensopado Quente',
    description: 'Restaura fome, vida e energia.',
    output: { item: 'stew', amount: 1 },
    cost: { berries: 2, herbs: 1 },
  },
  {
    id: 'craft_iron_axe',
    name: 'Machado de Ferro',
    description: 'Aumenta o rendimento ao cortar madeira e minerar.',
    output: { item: 'iron_axe', amount: 1 },
    cost: { wood: 3, iron_ore: 2 },
  },
];

export const BUILDING_CATALOG: BuildingCatalogEntry[] = [
  {
    type: 'wood_foundation',
    name: 'Fundação Madeira',
    category: 'fundacao',
    cost: { wood: 3 },
    footprint: { w: 4, h: 0.9, d: 4 },
    collisionRadius: 0,
  },
  {
    type: 'stone_foundation',
    name: 'Fundação Pedra',
    category: 'fundacao',
    cost: { stone: 3 },
    footprint: { w: 4, h: 1.0, d: 4 },
    collisionRadius: 0,
  },
  {
    type: 'wood_floor',
    name: 'Piso de Carvalho',
    category: 'estrutura',
    cost: { wood: 2 },
    footprint: { w: 4, h: 0.22, d: 4 },
    collisionRadius: 0,
  },
  {
    type: 'timber_wall',
    name: 'Parede Enxaimel',
    category: 'paredes',
    cost: { wood: 2, stone: 1 },
    footprint: { w: 4, h: 3.1, d: 0.36 },
    collisionRadius: 1.3,
  },
  {
    type: 'stone_wall',
    name: 'Parede de Pedra',
    category: 'paredes',
    cost: { stone: 3 },
    footprint: { w: 4, h: 3.1, d: 0.42 },
    collisionRadius: 1.3,
  },
  {
    type: 'half_wall',
    name: 'Meia Parede',
    category: 'paredes',
    cost: { wood: 1, stone: 1 },
    footprint: { w: 4, h: 1.35, d: 0.34 },
    collisionRadius: 1.2,
  },
  {
    type: 'window_wall',
    name: 'Parede c/ Janela',
    category: 'paredes',
    cost: { wood: 2, stone: 1 },
    footprint: { w: 4, h: 3.1, d: 0.36 },
    collisionRadius: 1.3,
  },
  {
    type: 'door_wall',
    name: 'Parede c/ Porta',
    category: 'paredes',
    cost: { wood: 3 },
    footprint: { w: 4, h: 3.1, d: 0.36 },
    collisionRadius: 0,
    interactiveLabel: 'Abrir / Fechar Porta',
  },
  {
    type: 'gable_roof',
    name: 'Telhado Cedro',
    category: 'telhados',
    cost: { wood: 3 },
    footprint: { w: 4.4, h: 2.1, d: 4.4 },
    collisionRadius: 0,
  },
  {
    type: 'slate_roof',
    name: 'Telhado Ardósia',
    category: 'telhados',
    cost: { wood: 2, stone: 2 },
    footprint: { w: 4.4, h: 2.2, d: 4.4 },
    collisionRadius: 0,
  },
  {
    type: 'column',
    name: 'Coluna de Carvalho',
    category: 'estrutura',
    cost: { wood: 1, stone: 1 },
    footprint: { w: 0.5, h: 3.1, d: 0.5 },
    collisionRadius: 0.45,
  },
  {
    type: 'wood_stairs',
    name: 'Escada Madeira',
    category: 'estrutura',
    cost: { wood: 2 },
    footprint: { w: 2.2, h: 1.2, d: 2.8 },
    collisionRadius: 0,
  },
  {
    type: 'balcony',
    name: 'Varanda c/ Grade',
    category: 'estrutura',
    cost: { wood: 3 },
    footprint: { w: 4.0, h: 1.15, d: 2.2 },
    collisionRadius: 0,
  },
  {
    type: 'fence',
    name: 'Cerca de Madeira',
    category: 'estrutura',
    cost: { wood: 1 },
    footprint: { w: 3.2, h: 1.25, d: 0.35 },
    collisionRadius: 0.9,
  },
  {
    type: 'bed',
    name: 'Cama de Madeira',
    category: 'interior',
    cost: { wood: 3 },
    footprint: { w: 1.4, h: 0.95, d: 2.2 },
    collisionRadius: 0.85,
    interactiveLabel: 'Dormir até o Amanhecer',
  },
  {
    type: 'bed_king',
    name: 'Cama Real',
    category: 'interior',
    cost: { wood: 4, herbs: 1 },
    footprint: { w: 2.1, h: 1.02, d: 2.3 },
    collisionRadius: 1.0,
    interactiveLabel: 'Dormir até o Amanhecer',
  },
  {
    type: 'table',
    name: 'Mesa Redonda',
    category: 'interior',
    cost: { wood: 2 },
    footprint: { w: 1.6, h: 0.85, d: 1.6 },
    collisionRadius: 0.8,
  },
  {
    type: 'chair',
    name: 'Cadeira Artesanal',
    category: 'interior',
    cost: { wood: 1 },
    footprint: { w: 0.75, h: 1.02, d: 0.75 },
    collisionRadius: 0.4,
    interactiveLabel: 'Sentar e Descansar',
  },
  {
    type: 'fireplace',
    name: 'Lareira de Pedra',
    category: 'interior',
    cost: { stone: 3, wood: 2 },
    footprint: { w: 1.8, h: 2.15, d: 1.1 },
    collisionRadius: 0.85,
    interactiveLabel: 'Cozinhar Ensopado Quente',
  },
  {
    type: 'shelf',
    name: 'Estante de Livros',
    category: 'interior',
    cost: { wood: 2 },
    footprint: { w: 1.4, h: 1.95, d: 0.6 },
    collisionRadius: 0.65,
  },
  {
    type: 'lantern_post',
    name: 'Poste Lanterna',
    category: 'estrutura',
    cost: { wood: 1, iron_ore: 1 },
    footprint: { w: 0.6, h: 3.1, d: 0.6 },
    collisionRadius: 0.35,
  },
  {
    type: 'storage_chest',
    name: 'Baú de Suprimentos',
    category: 'interior',
    cost: { wood: 2, iron_ore: 1 },
    footprint: { w: 1.2, h: 0.85, d: 0.8 },
    collisionRadius: 0.6,
    interactiveLabel: 'Abrir Mochila & Baú',
  },
];

export const DEFAULT_APPEARANCE: PlayerAppearance = {
  name: 'Viajante',
  model: 'adventurer_female',
  tunicTint: '#ffffff',
  accentTint: '#ffffff',
};

export type ClientMessage =
  | { type: 'hello'; appearance: PlayerAppearance }
  | { type: 'move'; position: Vec3; yaw: number; anim: PlayerAnimState }
  | { type: 'appearance'; appearance: PlayerAppearance }
  | { type: 'place_building'; piece: Omit<BuildingPieceData, 'ownerId'> }
  | { type: 'remove_building'; pieceId: string }
  | { type: 'toggle_door'; pieceId: string }
  | { type: 'harvest_node'; nodeId: string; resource: ResourceId; amount: number }
  | { type: 'chat'; text: string };

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      worldTime: number;
      weather: WeatherType;
      players: RemotePlayerState[];
      buildings: BuildingPieceData[];
      depletedNodes: string[];
    }
  | { type: 'player_joined'; player: RemotePlayerState }
  | { type: 'player_left'; playerId: string }
  | { type: 'world_tick'; players: RemotePlayerState[]; worldTime: number }
  | { type: 'building_placed'; piece: BuildingPieceData }
  | { type: 'building_removed'; pieceId: string }
  | { type: 'door_toggled'; pieceId: string; doorOpen: boolean }
  | { type: 'node_harvested'; nodeId: string; playerId: string; resource: ResourceId; amount: number }
  | { type: 'node_regrown'; nodeId: string }
  | { type: 'action_rejected'; reason: string }
  | { type: 'chat'; playerId: string; playerName: string; text: string; timestamp: number };
