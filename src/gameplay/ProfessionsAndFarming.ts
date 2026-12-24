import * as THREE from 'three';
import { AssetLibrary } from '../core/AssetLibrary';
import { getProceduralTextures } from '../core/Textures';
import { WorldTerrain } from '../world/WorldTerrain';

export type ProfessionId =
  | 'farmer'
  | 'blacksmith'
  | 'hunter'
  | 'fisherman'
  | 'miner'
  | 'merchant'
  | 'tailor'
  | 'carpenter'
  | 'cook'
  | 'explorer'
  | 'monster_hunter';

export interface ProfessionEntry {
  id: ProfessionId;
  name: string;
  icon: string;
  description: string;
  xp: number;
  level: number;
}

export type CropType = 'wheat' | 'carrot' | 'corn';

export interface FarmPlotData {
  id: string;
  x: number;
  z: number;
  crop: CropType | null;
  watered: boolean;
  growth: number; // 0..1 (1 = ready to harvest!)
}

interface FarmPlotRuntime {
  data: FarmPlotData;
  soilMesh: THREE.Mesh;
  soilMat: THREE.MeshStandardMaterial;
  cropGroup: THREE.Group;
  renderedStage: number; // -1 empty, 0 sprout, 1 mature
}

export const PROFESSION_DEFINITIONS: Array<{ id: ProfessionId; name: string; icon: string; description: string }> = [
  { id: 'farmer', name: 'Agricultor', icon: '🌾', description: 'Plantar, regar, colher safras e cuidar do gado.' },
  { id: 'carpenter', name: 'Carpinteiro', icon: '🪚', description: 'Cortar madeira, refinar tábuas e construir casas.' },
  { id: 'miner', name: 'Minerador', icon: '⛏️', description: 'Extrair pedras, cantaria e minério de ferro.' },
  { id: 'fisherman', name: 'Pescador', icon: '🎣', description: 'Pescar nas margens do Rio Esmeralda.' },
  { id: 'cook', name: 'Cozinheiro', icon: '🍲', description: 'Preparar ensopados e refeições nutritivas na lareira.' },
  { id: 'merchant', name: 'Mercador', icon: '🪙', description: 'Negociar colheitas e recursos por melhores preços.' },
  { id: 'blacksmith', name: 'Ferreiro', icon: '⚒️', description: 'Forjar machados, ferramentas e equipamentos de ferro.' },
  { id: 'hunter', name: 'Caçador', icon: '🏹', description: 'Rastrear fauna selvagem e domar montarias.' },
  { id: 'tailor', name: 'Alfaiate', icon: '🧵', description: 'Personalizar vestes, mantos e tecidos.' },
  { id: 'explorer', name: 'Explorador', icon: '🧭', description: 'Descobrir trilhas, cachoeiras e biomas remotos.' },
  { id: 'monster_hunter', name: 'Caçador de Monstros', icon: '⚔️', description: 'Enfrentar criaturas míticas (Estágio 2).' },
];

/**
 * Manages the 11 Fantasy Professions (XP, Levels, Titles, Yield/Gold bonuses)
 * and the Persistent 3D Crop Farming System (real 3D GLB wheat, carrots & corn
 * growing in response to watering, rain, and seasons).
 */
export class ProfessionsAndFarming {
  public readonly group = new THREE.Group();
  public readonly professions: Record<ProfessionId, ProfessionEntry>;
  private readonly plots: FarmPlotRuntime[] = [];

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
  ) {
    this.group.name = 'PersistentFarmPlots';
    this.professions = {} as Record<ProfessionId, ProfessionEntry>;
    for (const def of PROFESSION_DEFINITIONS) {
      this.professions[def.id] = { ...def, xp: 0, level: 1 };
    }
    this.seedDefaultGardenPlots();
  }

  public addXp(id: ProfessionId, amount: number): { leveledUp: boolean; level: number; name: string } {
    const p = this.professions[id];
    p.xp += amount;
    const needed = p.level * 50;
    let leveledUp = false;
    while (p.xp >= p.level * 50) {
      p.xp -= p.level * 50;
      p.level++;
      leveledUp = true;
    }
    void needed;
    return { leveledUp, level: p.level, name: p.name };
  }

  public exportProfessions(): Record<ProfessionId, { xp: number; level: number }> {
    const out = {} as Record<ProfessionId, { xp: number; level: number }>;
    for (const key of Object.keys(this.professions) as ProfessionId[]) {
      out[key] = { xp: this.professions[key].xp, level: this.professions[key].level };
    }
    return out;
  }

  public loadProfessions(saved?: Partial<Record<ProfessionId, { xp: number; level: number }>>): void {
    if (!saved) return;
    for (const key of Object.keys(this.professions) as ProfessionId[]) {
      const s = saved[key];
      if (s) {
        this.professions[key].xp = s.xp;
        this.professions[key].level = Math.max(1, s.level);
      }
    }
  }

  private seedDefaultGardenPlots(): void {
    // 6 tilled garden beds neatly placed right beside the Hero Cottage clearing
    const baseX = -8.5;
    const baseZ = 14.8;
    const initialCrops: Array<CropType | null> = ['wheat', 'carrot', 'corn', 'wheat', null, null];
    let idx = 0;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3; col++) {
        const px = baseX + col * 2.35;
        const pz = baseZ + row * 2.35;
        this.createPlot({
          id: `plot_${idx}`,
          x: px,
          z: pz,
          crop: initialCrops[idx],
          watered: idx < 2,
          growth: idx < 2 ? 0.95 : idx < 4 ? 0.4 : 0,
        });
        idx++;
      }
    }
  }

  private createPlot(data: FarmPlotData): void {
    const textures = getProceduralTextures();
    const soilMat = new THREE.MeshStandardMaterial({
      map: textures.terrainDetail,
      color: data.watered ? '#4a3220' : '#7b5839',
      roughness: 0.95,
    });
    const soilMesh = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 1.9), soilMat);
    const y = this.terrain.getHeight(data.x, data.z);
    soilMesh.position.set(data.x, y + 0.04, data.z);
    soilMesh.receiveShadow = true;
    this.group.add(soilMesh);

    const cropGroup = new THREE.Group();
    cropGroup.position.set(data.x, y + 0.1, data.z);
    this.group.add(cropGroup);

    const runtime: FarmPlotRuntime = {
      data: { ...data },
      soilMesh,
      soilMat,
      cropGroup,
      renderedStage: -2,
    };
    this.plots.push(runtime);
    this.refreshPlotVisual(runtime);
  }

  private refreshPlotVisual(plot: FarmPlotRuntime): void {
    plot.soilMat.color.set(plot.data.watered ? '#4a3220' : '#7b5839');

    const desiredStage = !plot.data.crop ? -1 : plot.data.growth >= 0.85 ? 1 : 0;
    if (desiredStage === plot.renderedStage) {
      if (desiredStage >= 0) {
        const scale = 0.45 + plot.data.growth * 0.65;
        plot.cropGroup.scale.setScalar(scale);
      }
      return;
    }

    plot.cropGroup.clear();
    plot.renderedStage = desiredStage;
    if (desiredStage === -1 || !plot.data.crop) return;

    const key =
      desiredStage === 0
        ? 'crop_wheat_1'
        : plot.data.crop === 'wheat'
          ? 'crop_wheat_3'
          : plot.data.crop === 'carrot'
            ? 'crop_carrot_3'
            : 'crop_corn_3';

    // Cluster 4 real 3D GLB crop plants naturally inside the tilled garden bed
    const offsets: Array<[number, number]> = [
      [-0.45, -0.45],
      [0.45, -0.45],
      [-0.45, 0.45],
      [0.45, 0.45],
    ];
    for (const [ox, oz] of offsets) {
      const inst = this.assets.instantiate(key);
      inst.root.position.set(ox, 0, oz);
      inst.root.rotation.y = (ox + oz) * 2.1;
      plot.cropGroup.add(inst.root);
    }
    plot.cropGroup.scale.setScalar(0.45 + plot.data.growth * 0.65);
  }

  public findNearestPlot(playerPos: THREE.Vector3, maxDist = 2.8): FarmPlotRuntime | null {
    let best: FarmPlotRuntime | null = null;
    let bestDist = maxDist;
    for (const p of this.plots) {
      const d = Math.hypot(p.data.x - playerPos.x, p.data.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  public getPlotPrompt(plot: FarmPlotRuntime): string {
    if (!plot.data.crop) return '[E] Plantar Sementes (Trigo / Cenoura / Milho)';
    if (plot.data.growth >= 0.85) {
      const label = plot.data.crop === 'wheat' ? 'Trigo' : plot.data.crop === 'carrot' ? 'Cenouras' : 'Milho';
      return `[E] Colher ${label} Maduro!`;
    }
    if (!plot.data.watered) return '[E] Regar Plantação';
    return `🌱 Crescendo (${Math.round(plot.data.growth * 100)}%)`;
  }

  public interactPlot(plot: FarmPlotRuntime): { action: 'planted' | 'watered' | 'harvested' | 'growing'; message: string; goldReward?: number } {
    if (!plot.data.crop) {
      const cycle: CropType[] = ['wheat', 'carrot', 'corn'];
      plot.data.crop = cycle[Math.floor(Math.random() * cycle.length)];
      plot.data.growth = 0.08;
      plot.data.watered = true;
      this.refreshPlotVisual(plot);
      return { action: 'planted', message: '🌱 Sementes plantadas e regadas! (+12 XP Agricultor)' };
    }
    if (plot.data.growth >= 0.85) {
      const crop = plot.data.crop;
      plot.data.crop = null;
      plot.data.growth = 0;
      plot.data.watered = false;
      this.refreshPlotVisual(plot);
      const bonus = 14 + this.professions.farmer.level * 3;
      const name = crop === 'wheat' ? 'Trigo Dourado' : crop === 'carrot' ? 'Cenouras Frescas' : 'Milho Doce';
      return { action: 'harvested', message: `🌾 Colheu ${name}! (+🪙${bonus}, +2 Frutas, +25 XP Agricultor)`, goldReward: bonus };
    }
    if (!plot.data.watered) {
      plot.data.watered = true;
      this.refreshPlotVisual(plot);
      return { action: 'watered', message: '💧 Plantação regada! Crescimento acelerado (+8 XP Agricultor).' };
    }
    return { action: 'growing', message: `🌱 Safra crescendo (${Math.round(plot.data.growth * 100)}%)...` };
  }

  public exportPlots(): FarmPlotData[] {
    return this.plots.map((p) => ({ ...p.data }));
  }

  public loadPlots(saved?: FarmPlotData[]): void {
    if (!saved || saved.length === 0) return;
    for (const p of this.plots) {
      const match = saved.find((s) => s.id === p.data.id);
      if (match) {
        p.data = { ...match };
        this.refreshPlotVisual(p);
      }
    }
  }

  public update(dt: number, isRaining: boolean, seasonGrowthMult: number): void {
    for (const p of this.plots) {
      if (!p.data.crop) continue;
      if (isRaining && !p.data.watered) {
        p.data.watered = true;
      }
      if (p.data.growth < 1) {
        const rate = (p.data.watered ? 0.022 : 0.006) * seasonGrowthMult;
        p.data.growth = Math.min(1, p.data.growth + rate * dt);
      }
      this.refreshPlotVisual(p);
    }
  }
}
