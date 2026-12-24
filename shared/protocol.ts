export type BiomeType = 'meadow' | 'forest' | 'mountain' | 'magical';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow';

export type ResourceId =
  | 'wood'
  | 'stone'
  | 'iron_ore'
  | 'crystal'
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
  | 'stone_foundation'
  | 'wood_floor'
  | 'timber_wall'
  | 'window_wall'
  | 'door_wall'
  | 'pitched_roof'
  | 'wood_stairs'
  | 'fence'
  | 'bed'
  | 'campfire'
  | 'table_chair'
  | 'lantern_post'
  | 'storage_chest';

export type BodySilhouette = 'feminine' | 'masculine' | 'athletic';
export type HairStyle = 'long' | 'short' | 'ponytail' | 'braids';
export type HeldTool = 'none' | 'axe' | 'pickaxe' | 'sword' | 'lantern';

export interface PlayerAppearance {
  name: string;
  body: BodySilhouette;
  skinColor: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyeColor: string;
  tunicColor: string;
  pantsColor: string;
  cloakEnabled: boolean;
  cloakColor: string;
  heldTool: HeldTool;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PlayerAnimState = 'idle' | 'walk' | 'run' | 'jump' | 'gather' | 'sit' | 'sleep' | 'swim';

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
  category: 'estrutura' | 'telhado' | 'mobilia' | 'exterior';
  cost: Partial<Record<ResourceId, number>>;
  footprint: { w: number; h: number; d: number };
  interactiveLabel?: string;
}

export const RESOURCE_CATALOG: Record<ResourceId, ResourceCatalogEntry> = {
  wood: { id: 'wood', name: 'Madeira', icon: '🪵', buyPrice: 6, sellPrice: 3, category: 'material' },
  stone: { id: 'stone', name: 'Pedra', icon: '🪨', buyPrice: 7, sellPrice: 3, category: 'material' },
  iron_ore: { id: 'iron_ore', name: 'Minério de Ferro', icon: '⛓️', buyPrice: 18, sellPrice: 10, category: 'material' },
  crystal: { id: 'crystal', name: 'Cristal Arcano', icon: '💎', buyPrice: 45, sellPrice: 28, category: 'rare' },
  berries: {
    id: 'berries',
    name: 'Frutas Silvestres',
    icon: '🫐',
    buyPrice: 8,
    sellPrice: 4,
    edible: { hunger: 22, health: 8, energy: 6 },
    category: 'food',
  },
  herbs: {
    id: 'herbs',
    name: 'Ervas Medicinais',
    icon: '🌿',
    buyPrice: 12,
    sellPrice: 6,
    edible: { hunger: 8, health: 24, energy: 10 },
    category: 'food',
  },
  mushrooms: {
    id: 'mushrooms',
    name: 'Cogumelo Luminoso',
    icon: '🍄',
    buyPrice: 20,
    sellPrice: 12,
    edible: { hunger: 16, health: 14, energy: 20 },
    category: 'rare',
  },
  stew: {
    id: 'stew',
    name: 'Ensopado da Floresta',
    icon: '🍲',
    buyPrice: 28,
    sellPrice: 16,
    edible: { hunger: 55, health: 35, energy: 30 },
    category: 'food',
  },
  plank: { id: 'plank', name: 'Tábuas Refinadas', icon: '📐', buyPrice: 12, sellPrice: 6, category: 'crafted' },
  stone_brick: { id: 'stone_brick', name: 'Pedra Talhada', icon: '🧱', buyPrice: 14, sellPrice: 7, category: 'crafted' },
  iron_axe: { id: 'iron_axe', name: 'Machado de Ferro', icon: '🪓', buyPrice: 60, sellPrice: 30, category: 'crafted' },
  lantern: { id: 'lantern', name: 'Lanterna Mística', icon: '🏮', buyPrice: 55, sellPrice: 25, category: 'crafted' },
};

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_plank',
    name: 'Tábuas Refinadas (x2)',
    description: 'Madeira serrada para paredes, pisos e móveis.',
    output: { item: 'plank', amount: 2 },
    cost: { wood: 2 },
  },
  {
    id: 'craft_brick',
    name: 'Pedra Talhada (x2)',
    description: 'Alvenaria encaixada para fundações e lareiras.',
    output: { item: 'stone_brick', amount: 2 },
    cost: { stone: 2 },
  },
  {
    id: 'craft_stew',
    name: 'Ensopado da Floresta',
    description: 'Restaura grande quantidade de fome, vida e energia.',
    output: { item: 'stew', amount: 1 },
    cost: { berries: 2, herbs: 1 },
  },
  {
    id: 'craft_iron_axe',
    name: 'Machado de Ferro',
    description: 'Dobra a eficiência ao cortar árvores e minerar.',
    output: { item: 'iron_axe', amount: 1 },
    cost: { wood: 3, iron_ore: 2 },
  },
  {
    id: 'craft_lantern',
    name: 'Lanterna Mística',
    description: 'Ilumina a floresta à noite com luz cristalina.',
    output: { item: 'lantern', amount: 1 },
    cost: { iron_ore: 1, crystal: 1 },
  },
];

export const BUILDING_CATALOG: BuildingCatalogEntry[] = [
  {
    type: 'stone_foundation',
    name: 'Fundação de Pedra',
    category: 'estrutura',
    cost: { stone: 3 },
    footprint: { w: 4, h: 1.0, d: 4 },
  },
  {
    type: 'wood_floor',
    name: 'Piso de Carvalho',
    category: 'estrutura',
    cost: { wood: 2 },
    footprint: { w: 4, h: 0.25, d: 4 },
  },
  {
    type: 'timber_wall',
    name: 'Parede Enxaimel',
    category: 'estrutura',
    cost: { wood: 2, stone: 1 },
    footprint: { w: 4, h: 3.1, d: 0.35 },
  },
  {
    type: 'window_wall',
    name: 'Parede c/ Janela',
    category: 'estrutura',
    cost: { wood: 2, stone: 1 },
    footprint: { w: 4, h: 3.1, d: 0.35 },
  },
  {
    type: 'door_wall',
    name: 'Parede c/ Porta',
    category: 'estrutura',
    cost: { wood: 3 },
    footprint: { w: 4, h: 3.1, d: 0.35 },
    interactiveLabel: 'Abrir/Fechar Porta',
  },
  {
    type: 'pitched_roof',
    name: 'Telhado Inclinado',
    category: 'telhado',
    cost: { wood: 3 },
    footprint: { w: 4.3, h: 2.1, d: 4.3 },
  },
  {
    type: 'wood_stairs',
    name: 'Escada de Madeira',
    category: 'estrutura',
    cost: { wood: 2 },
    footprint: { w: 2.2, h: 1.2, d: 2.8 },
  },
  {
    type: 'fence',
    name: 'Cerca Rústica',
    category: 'exterior',
    cost: { wood: 1 },
    footprint: { w: 3.6, h: 1.1, d: 0.3 },
  },
  {
    type: 'bed',
    name: 'Cama Artesanal',
    category: 'mobilia',
    cost: { wood: 3, herbs: 1 },
    footprint: { w: 1.5, h: 0.9, d: 2.2 },
    interactiveLabel: 'Dormir até o Amanhecer',
  },
  {
    type: 'campfire',
    name: 'Fogueira de Pedra',
    category: 'exterior',
    cost: { wood: 2, stone: 2 },
    footprint: { w: 1.4, h: 0.6, d: 1.4 },
    interactiveLabel: 'Cozinhar Ensopado',
  },
  {
    type: 'table_chair',
    name: 'Mesa e Cadeira',
    category: 'mobilia',
    cost: { wood: 3 },
    footprint: { w: 1.8, h: 1.1, d: 1.8 },
    interactiveLabel: 'Sentar e Descansar',
  },
  {
    type: 'lantern_post',
    name: 'Poste de Lanterna',
    category: 'exterior',
    cost: { wood: 1, iron_ore: 1 },
    footprint: { w: 0.6, h: 3.2, d: 0.6 },
  },
  {
    type: 'storage_chest',
    name: 'Baú de Suprimentos',
    category: 'mobilia',
    cost: { wood: 2, iron_ore: 1 },
    footprint: { w: 1.2, h: 0.85, d: 0.8 },
    interactiveLabel: 'Abrir Baú',
  },
];

export const DEFAULT_APPEARANCE: PlayerAppearance = {
  name: 'Viajante',
  body: 'athletic',
  skinColor: '#d9a47c',
  hairStyle: 'long',
  hairColor: '#3a2518',
  eyeColor: '#2d6a4f',
  tunicColor: '#2c5f4b',
  pantsColor: '#3e352d',
  cloakEnabled: true,
  cloakColor: '#7b2d26',
  heldTool: 'axe',
};

// WebSocket Client -> Server protocol messages
export type ClientMessage =
  | { type: 'hello'; appearance: PlayerAppearance }
  | { type: 'move'; position: Vec3; yaw: number; anim: PlayerAnimState }
  | { type: 'appearance'; appearance: PlayerAppearance }
  | { type: 'place_building'; piece: Omit<BuildingPieceData, 'ownerId'> }
  | { type: 'remove_building'; pieceId: string }
  | { type: 'toggle_door'; pieceId: string }
  | { type: 'harvest_node'; nodeId: string; resource: ResourceId; amount: number }
  | { type: 'chat'; text: string };

// WebSocket Server -> Client protocol messages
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
