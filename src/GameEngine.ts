import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BuildingPieceData,
  CRAFTING_RECIPES,
  DEFAULT_APPEARANCE,
  InventoryMap,
  PlayerAppearance,
  RESOURCE_CATALOG,
  ResourceId,
} from '@shared/protocol';
import { AtmosphereSystem, SeasonType } from './atmosphere/AtmosphereSystem';
import { AudioSystem } from './audio/AudioSystem';
import { BuildingSystem } from './building/BuildingSystem';
import { AssetLibrary } from './core/AssetLibrary';
import { EcosystemManager } from './ecosystem/EcosystemManager';
import { FarmPlotData, ProfessionId, ProfessionsAndFarming } from './gameplay/ProfessionsAndFarming';
import { MultiplayerClient } from './network/MultiplayerClient';
import { PlayerController } from './player/PlayerController';
import { ResourceManager } from './resources/ResourceManager';
import { GameHUD } from './ui/GameHUD';
import { VegetationAndProps } from './world/VegetationAndProps';
import { WaterSystem } from './world/WaterSystem';
import { WATER_LEVEL, WorldTerrain } from './world/WorldTerrain';

const SAVE_KEY = 'aethelgard_terras_vivas_v2_save';

interface SavedProfile {
  appearance: PlayerAppearance;
  inventory: InventoryMap;
  gold: number;
  worldTime: number;
  season: SeasonType;
  buildings: BuildingPieceData[];
  farmPlots?: FarmPlotData[];
  professions?: Partial<Record<ProfessionId, { xp: number; level: number }>>;
}

/**
 * Core GameEngine orchestrating the Milestone 1 Stylized Fantasy Vertical Slice:
 * - Async glTF 2.0 / GLB AssetLibrary preloading with stylized loading overlay.
 * - Real IBL reflections via PMREMGenerator + RoomEnvironment & ACESFilmic tone mapping.
 * - Forest biome, flowing crystal river, wooden bridge, detailed Hero Cottage, rigged
 *   character + animations, rigged deer/wolf/fox/horse/cow AI, living village NPCs,
 *   modular building with Move mode, farming plots, 11 professions, and multiplayer sync.
 */
export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly assets = new AssetLibrary();

  private terrain!: WorldTerrain;
  private water!: WaterSystem;
  private flora!: VegetationAndProps;
  private atmosphere!: AtmosphereSystem;
  private ecosystem!: EcosystemManager;
  private resources!: ResourceManager;
  private farming!: ProfessionsAndFarming;
  private building!: BuildingSystem;
  private player!: PlayerController;
  private audio!: AudioSystem;
  private multiplayer!: MultiplayerClient;
  private hud!: GameHUD;

  private appearance: PlayerAppearance = { ...DEFAULT_APPEARANCE };
  private inventory: InventoryMap = {
    wood: 14,
    stone: 12,
    iron_ore: 3,
    berries: 5,
    herbs: 3,
  };
  private gold = 150;

  private clock = new THREE.Clock();
  private hudSyncAccum = 0;
  private exploreXpAccum = 0;
  private rafId = 0;
  private ready = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly hudRoot: HTMLElement,
  ) {
    const isMobile = window.innerWidth <= 860 || 'ontouchstart' in window;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGL = /swiftshader|llvmpipe|software/i.test(rendererStr);

    this.renderer.setPixelRatio(isSoftwareGL ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isSoftwareGL ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    // Real PBR Image-Based Lighting (IBL) for rich reflections & cohesive BotW lighting
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = envRT.texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(isMobile ? 62 : 55, window.innerWidth / window.innerHeight, 0.2, 340);

    void this.boot(isMobile, isSoftwareGL);
  }

  private isSoftwareGL = false;
  private frameCounter = 0;

  private async boot(isMobile: boolean, isSoftwareGL: boolean): Promise<void> {
    this.isSoftwareGL = isSoftwareGL;
    // Stylized loading overlay while real glTF 2.0 / GLB assets stream in
    this.hudRoot.innerHTML = `
      <div class="loading-screen" id="loading-screen">
        <div class="loading-card">
          <div class="loading-title">AETHELGARD: TERRAS VIVAS</div>
          <div class="loading-sub">Carregando modelos 3D esqueléticos, floresta estilizada e vila...</div>
          <div class="loading-bar-track"><div class="loading-bar-fill" id="load-fill" style="width:4%"></div></div>
          <div class="loading-pct" id="load-pct">0%</div>
        </div>
      </div>
    `;

    const fillEl = this.hudRoot.querySelector('#load-fill') as HTMLElement | null;
    const pctEl = this.hudRoot.querySelector('#load-pct') as HTMLElement | null;

    await this.assets.preloadAll((loaded, total) => {
      const pct = Math.round((loaded / total) * 100);
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (pctEl) pctEl.textContent = `${pct}% (${loaded}/${total} assets 3D)`;
    });

    const saved = this.loadProfile();
    if (saved) {
      this.appearance = { ...DEFAULT_APPEARANCE, ...saved.appearance };
      this.inventory = { ...saved.inventory };
      this.gold = saved.gold;
    }

    // Build vertical slice world subsystems
    this.terrain = new WorldTerrain(5129);
    this.scene.add(this.terrain.mesh);

    this.water = new WaterSystem(this.terrain);
    this.scene.add(this.water.group);

    this.flora = new VegetationAndProps(this.terrain, this.assets);
    this.scene.add(this.flora.group);

    this.atmosphere = new AtmosphereSystem(this.scene, isMobile);
    if (saved) {
      this.atmosphere.worldTime = saved.worldTime;
      if (saved.season) this.atmosphere.season = saved.season;
    }
    this.scene.add(this.atmosphere.group);

    this.ecosystem = new EcosystemManager(this.terrain, this.assets);
    this.scene.add(this.ecosystem.group);

    this.resources = new ResourceManager(this.terrain, this.assets);
    this.scene.add(this.resources.group);

    this.farming = new ProfessionsAndFarming(this.terrain, this.assets);
    if (saved) {
      this.farming.loadPlots(saved.farmPlots);
      this.farming.loadProfessions(saved.professions);
    }
    this.scene.add(this.farming.group);

    this.building = new BuildingSystem(this.terrain, this.assets);
    if (saved?.buildings?.length) this.building.loadAll(saved.buildings);
    else this.building.seedStarterPlot();
    this.scene.add(this.building.group);

    this.audio = new AudioSystem();

    this.player = new PlayerController(
      this.terrain,
      this.assets,
      this.camera,
      this.canvas,
      this.appearance,
      () => this.building.getColliders(),
      (inWater) => this.audio.playFootstep(inWater),
      () => this.handleContextInteract(),
    );
    this.scene.add(this.player.character.root);

    this.multiplayer = new MultiplayerClient(this.assets, {
      onStatusChange: (status, detail) => {
        this.hud.updateMultiplayerBadge(status, detail, this.multiplayer.getPeerCount());
        this.refreshModal();
      },
      onWelcome: (msg) => {
        this.atmosphere.worldTime = msg.worldTime;
        this.atmosphere.weather = msg.weather;
        if (msg.buildings.length > 0) this.building.loadAll(msg.buildings);
        for (const id of msg.depletedNodes) this.resources.setNodeDepletedRemote(id, true);
        this.hud.showToast('Conectado ao mundo multiplayer!');
        this.refreshModal();
      },
      onBuildingPlaced: (piece) => this.building.addPieceFromData(piece),
      onBuildingRemoved: (pieceId) => this.building.removePieceById(pieceId),
      onDoorToggled: (pieceId, doorOpen) => this.building.toggleDoor(pieceId, doorOpen),
      onNodeHarvested: (nodeId) => this.resources.setNodeDepletedRemote(nodeId, true),
      onNodeRegrown: (nodeId) => this.resources.setNodeDepletedRemote(nodeId, false),
      onChat: (name, text) => {
        this.hud.appendChat(name, text);
        this.hud.showToast(`${name}: ${text}`);
        this.refreshModal();
      },
      onRejected: (reason) => this.hud.showToast(`⚠️ ${reason}`),
    });
    this.scene.add(this.multiplayer.group);

    this.hud = new GameHUD(this.hudRoot, this.terrain, {
      onAppearanceChange: (next) => {
        this.appearance = next;
        this.player.character.applyAppearance(next);
        this.multiplayer.notifyAppearance(next);
        this.awardProfessionXp('tailor', 8);
        this.saveProfile(false);
      },
      onEatItem: (item) => this.eatItem(item),
      onCraftRecipe: (recipeId) => this.craftRecipe(recipeId),
      onBuyItem: (item) => this.buyItem(item),
      onSellItem: (item) => this.sellItem(item),
      onSelectBuildPiece: (type) => {
        this.building.selectPiece(type);
        this.refreshBuildBar();
      },
      onToggleBuildMode: () => this.toggleBuildMode(),
      onPlaceBuildPiece: () => this.placeCurrentBuilding(),
      onRotateBuildPiece: () => {
        this.building.rotatePiece();
        this.audio.playDoor();
      },
      onMoveBuildPiece: () => this.moveNearestBuilding(),
      onToggleSnap: () => {
        const on = this.building.toggleSnap();
        this.hud.showToast(`Encaixe estrutural: ${on ? 'Ativado' : 'Livre'}`);
        this.refreshBuildBar();
      },
      onDemolishNearest: () => this.demolishNearestBuilding(),
      onSetTime: (h) => {
        this.atmosphere.worldTime = h;
      },
      onSetTimeSpeed: (spd) => {
        this.atmosphere.timeSpeed = spd;
      },
      onSetWeather: (w) => {
        this.atmosphere.weather = w;
        this.atmosphere.autoWeather = false;
        this.refreshModal();
      },
      onSetSeason: (s) => {
        this.atmosphere.season = s;
        this.hud.showToast(`Estação alterada para ${this.atmosphere.getSeasonDisplayName(s)}`);
        this.refreshModal();
      },
      onTeleportLocation: (x, z, label) => {
        this.player.teleportTo(x, z);
        this.hud.showToast(`Viajou para ${label}`);
      },
      onToggleAudio: () => this.audio.toggleMute(),
      onSaveGame: () => this.saveProfile(true),
      onConnectMultiplayer: (url) => this.multiplayer.connect(url, this.appearance),
      onDisconnectMultiplayer: () => this.multiplayer.disconnect(),
      onSendChat: (text) => this.multiplayer.sendChat(text),
      onModalStateChange: (open) => {
        this.player.inputBlocked = open;
        if (open) this.refreshModal();
      },
      onVirtualJoystick: (x, y) => this.player.setVirtualJoystick(x, y),
      onJump: () => this.player.triggerJump(),
      onInteract: () => this.handleContextInteract(),
    });

    this.bindHotkeys();
    window.addEventListener('resize', () => this.onResize());

    this.ready = true;
    this.clock.start();
    this.hud.showToast('Bem-vindo a Aethelgard! Explore a Vila da Floresta, dome o cavalo, cultive na horta ou construa sua casa!');
    this.startLoop();
  }

  private awardProfessionXp(id: ProfessionId, xp: number): void {
    const res = this.farming.addXp(id, xp);
    if (res.leveledUp) {
      this.audio.playCoin();
      this.hud.showToast(`🌟 Subiu de nível em ${res.name}: Nível ${res.level}!`);
    }
  }

  private bindHotkeys(): void {
    const unlockAudio = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });
    window.addEventListener('keydown', unlockAudio, { once: true });

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.code === 'Escape') {
        if (this.hud.activeModal !== 'none') this.hud.closeModal();
        else if (this.building.isBuildMode) this.toggleBuildMode();
        return;
      }
      if (e.code === 'KeyC') return this.hud.toggleModal('character');
      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        return this.hud.toggleModal('inventory');
      }
      if (e.code === 'KeyT') return this.hud.toggleModal('world');
      if (e.code === 'KeyM') return this.hud.toggleModal('multiplayer');
      if (e.code === 'KeyB') {
        if (this.hud.activeModal !== 'none') this.hud.closeModal();
        return this.toggleBuildMode();
      }
      if (this.hud.activeModal !== 'none') return;

      if (e.code === 'KeyE') {
        this.handleContextInteract();
      } else if (this.building.isBuildMode) {
        if (e.code === 'KeyF') this.placeCurrentBuilding();
        else if (e.code === 'KeyR') this.building.rotatePiece();
        else if (e.code === 'KeyG') {
          this.building.toggleSnap();
          this.refreshBuildBar();
        } else if (e.code === 'KeyX') this.demolishNearestBuilding();
        else if (e.code === 'KeyU') this.moveNearestBuilding();
      }
    });

    this.canvas.addEventListener('dblclick', () => {
      if (this.building.isBuildMode && this.hud.activeModal === 'none') {
        this.placeCurrentBuilding();
      }
    });
  }

  private toggleBuildMode(): void {
    this.building.setBuildMode(!this.building.isBuildMode);
    this.refreshBuildBar();
    if (this.building.isBuildMode) {
      this.hud.showToast('Modo Construção: toque ✅ Colocar, 🔄 Girar, ✋ Mover ou 🗑️ Remover.');
    }
  }

  private refreshBuildBar(): void {
    this.hud.renderBuildBar(
      this.building.isBuildMode,
      this.building.selectedType,
      this.building.snapEnabled,
      Boolean(this.building.movingPieceData),
      this.inventory,
    );
  }

  private refreshModal(): void {
    this.hud.renderActiveModal({
      appearance: this.appearance,
      inventory: this.inventory,
      professions: Object.values(this.farming.professions),
      gold: this.gold,
      worldTime: this.atmosphere.worldTime,
      timeSpeed: this.atmosphere.timeSpeed,
      weather: this.atmosphere.weather,
      season: this.atmosphere.season,
    });
  }

  private placeCurrentBuilding(): void {
    const res = this.building.tryPlaceCurrent(this.multiplayer.playerId, this.inventory);
    if (!res.ok || !res.piece) {
      this.hud.showToast(`⚠️ ${res.reason ?? 'Não foi possível construir aqui.'}`);
      return;
    }
    this.player.character.triggerGatherSwing();
    this.audio.playBuild();
    this.multiplayer.notifyBuildingPlaced(res.piece);
    if (!res.moved) this.awardProfessionXp('carpenter', 18);
    this.refreshBuildBar();
    this.saveProfile(false);
    const label = this.building.getCatalogEntry(res.piece.type).name;
    this.hud.showToast(res.moved ? `✋ Reposicionado: ${label}` : `🏡 Construído: ${label}`);
  }

  private moveNearestBuilding(): void {
    if (this.building.movingPieceData) {
      this.building.cancelMoveIfActive();
      this.refreshBuildBar();
      this.hud.showToast('Movimentação cancelada.');
      return;
    }
    const picked = this.building.startMoveNearest(this.player.position);
    if (!picked) {
      this.hud.showToast('Aproxime-se de uma peça construída para movê-la.');
      return;
    }
    this.audio.playDoor();
    this.refreshBuildBar();
    this.hud.showToast(`✋ Movendo ${this.building.getCatalogEntry(picked.type).name} — posicione e toque ✅ Soltar.`);
  }

  private demolishNearestBuilding(): void {
    const removed = this.building.removeNearestPiece(this.player.position);
    if (!removed) {
      this.hud.showToast('Nenhuma estrutura próxima para remover.');
      return;
    }
    const entry = this.building.getCatalogEntry(removed.type);
    for (const [k, v] of Object.entries(entry.cost)) {
      const resId = k as ResourceId;
      this.inventory[resId] = (this.inventory[resId] ?? 0) + Math.max(1, Math.floor((v ?? 1) / 2));
    }
    this.audio.playGather(false);
    this.multiplayer.notifyBuildingRemoved(removed.id);
    this.refreshBuildBar();
    this.saveProfile(false);
    this.hud.showToast(`🗑️ Removido: ${entry.name}`);
  }

  private isOnRiverbankForFishing(): boolean {
    const h = this.terrain.getHeight(this.player.position.x, this.player.position.z);
    return !this.player.activeMount && this.terrain.getRiverFactor(this.player.position.x, this.player.position.z) > 0.2 && h > WATER_LEVEL - 0.15 && h < 1.65;
  }

  private handleContextInteract(): void {
    // 0. If currently riding a horse, E dismounts safely
    if (this.player.activeMount) {
      this.player.dismountHorse();
      this.ecosystem.releaseHorse('horse_0');
      this.hud.showToast('🐴 Você desmontou do cavalo.');
      return;
    }

    // 1. Living Settlement NPCs (Merchant Bento opens shop; Clara & Aldric speak)
    const npc = this.resources.findNearestNPC(this.player.position);
    if (npc) {
      npc.character.triggerWave();
      if (npc.role === 'merchant') {
        this.hud.toggleModal('merchant');
      } else {
        const line = npc.dialogues[Math.floor(Math.random() * npc.dialogues.length)];
        this.hud.showToast(`💬 ${npc.name} (${npc.title}): "${line}"`);
      }
      return;
    }

    // 2. Wild/Tamed Horse Mount & Dairy Cows
    const animal = this.ecosystem.findNearestInteractableAnimal(this.player.position);
    if (animal) {
      if (animal.species === 'horse') {
        if (!animal.tamed) {
          animal.tameProgress = (animal.tameProgress ?? 0) + 50;
          this.player.character.triggerWave();
          if (animal.tameProgress >= 100) {
            animal.tamed = true;
            animal.displayName = 'Cavalo Domado (Montaria)';
            this.audio.playCoin();
            this.awardProfessionXp('hunter', 30);
            this.hud.showToast('🐴 Cavalo domado com sucesso! Toque novamente para montar!');
          } else {
            this.hud.showToast('🐴 Você acalmou o cavalo (50%) — aproxime-se e toque novamente para domar!');
          }
          return;
        }
        const adapter = this.ecosystem.createRideAdapter(animal);
        this.player.mountHorse(adapter);
        this.audio.playDoor();
        this.hud.showToast('🐴 Montado! Use o joystick/WASD para galopar e [E] para desmontar.');
        return;
      }
      if (animal.species === 'cow') {
        if (animal.milkReady) {
          animal.milkReady = false;
          animal.milkTimer = 40;
          this.gold += 12;
          this.player.character.triggerGatherSwing();
          this.audio.playCoin();
          this.awardProfessionXp('farmer', 16);
          this.hud.showToast('🥛 Leite fresco ordenhado e vendido! (+🪙12, +16 XP Agricultor)');
        } else {
          this.hud.showToast('🐄 A vaca foi alimentada e está descansando — leite pronto em breve.');
        }
        return;
      }
    }

    // 3. Persistent Crop Farming Plots
    const plot = this.farming.findNearestPlot(this.player.position);
    if (plot) {
      this.player.character.triggerGatherSwing();
      const res = this.farming.interactPlot(plot);
      if (res.action === 'harvested') {
        this.gold += res.goldReward ?? 15;
        this.inventory.berries = (this.inventory.berries ?? 0) + 2;
        this.audio.playCoin();
        this.awardProfessionXp('farmer', 25);
        this.saveProfile(false);
      } else if (res.action === 'planted') {
        this.audio.playBuild();
        this.awardProfessionXp('farmer', 12);
        this.saveProfile(false);
      } else if (res.action === 'watered') {
        this.audio.playFootstep(true);
        this.awardProfessionXp('farmer', 8);
      }
      this.hud.showToast(res.message);
      return;
    }

    // 4. Interactive Modular Buildings (Door, Bed, Fireplace, Chair, Chest)
    const interactive = this.building.findNearestInteractive(this.player.position);
    if (interactive) {
      const t = interactive.data.type;
      if (t === 'door_wall') {
        const opened = this.building.toggleDoor(interactive.data.id);
        this.audio.playDoor();
        this.multiplayer.notifyDoorToggled(interactive.data.id);
        this.hud.showToast(opened ? '🚪 Porta aberta.' : '🚪 Porta fechada.');
        return;
      }
      if (t === 'bed' || t === 'bed_king') {
        this.atmosphere.advanceToDawn();
        this.player.vitals.energy = this.player.vitals.maxEnergy;
        this.player.vitals.health = this.player.vitals.maxHealth;
        this.audio.playCoin();
        this.hud.showToast('🌅 Você dormiu profundamente até o amanhecer! Energia e Vida restauradas.');
        return;
      }
      if (t === 'fireplace') {
        if ((this.inventory.berries ?? 0) >= 2 && (this.inventory.herbs ?? 0) >= 1) {
          this.inventory.berries = (this.inventory.berries ?? 0) - 2;
          this.inventory.herbs = (this.inventory.herbs ?? 0) - 1;
          this.inventory.stew = (this.inventory.stew ?? 0) + 1;
          this.audio.playCoin();
          this.awardProfessionXp('cook', 24);
          this.hud.showToast('🍲 Preparou um Ensopado Quente na lareira! (+24 XP Cozinheiro)');
        } else {
          this.hud.showToast('🔥 Lareira acesa! Traga 2x Frutas + 1x Erva para cozinhar Ensopado.');
        }
        return;
      }
      if (t === 'chair') {
        this.player.sitAt(
          new THREE.Vector3(interactive.data.position.x, interactive.data.position.y + 0.1, interactive.data.position.z),
          interactive.data.rotationY,
        );
        this.hud.showToast('🪑 Sentado descansando. Mova ou pule para levantar.');
        return;
      }
      if (t === 'storage_chest') {
        this.hud.toggleModal('inventory');
        return;
      }
    }

    // 5. Harvestable Forest Resources
    const node = this.resources.findNearestHarvestable(this.player.position);
    if (node) {
      const hasAxe = (this.inventory.iron_axe ?? 0) > 0;
      const mult = hasAxe && (node.resource === 'wood' || node.resource === 'stone' || node.resource === 'iron_ore') ? 1.5 : 1;
      const result = this.resources.harvestNode(node, mult);
      if (result) {
        this.player.character.triggerGatherSwing();
        this.audio.playGather(result.resource === 'mushrooms');
        this.inventory[result.resource] = (this.inventory[result.resource] ?? 0) + result.amount;
        this.player.vitals.stamina = Math.max(0, this.player.vitals.stamina - 6);
        this.multiplayer.notifyHarvest(node.id, result.resource, result.amount);
        if (result.resource === 'wood') this.awardProfessionXp('carpenter', 12);
        else if (result.resource === 'stone' || result.resource === 'iron_ore') this.awardProfessionXp('miner', 14);
        else this.awardProfessionXp('farmer', 10);
        this.refreshBuildBar();
        const cat = RESOURCE_CATALOG[result.resource];
        this.hud.showToast(`+${result.amount} ${cat.icon} ${cat.name}`);
      }
      return;
    }

    // 6. Peaceful River Fishing along the Emerald Riverbank
    if (this.isOnRiverbankForFishing()) {
      this.player.character.triggerGatherSwing();
      this.audio.playFootstep(true);
      const reward = 10 + this.farming.professions.fisherman.level * 3;
      this.gold += reward;
      this.inventory.berries = (this.inventory.berries ?? 0) + 1;
      this.awardProfessionXp('fisherman', 22);
      this.hud.showToast(`🎣 Pescou uma Truta do Rio Esmeralda! (+🪙${reward}, +22 XP Pescador)`);
    }
  }

  private eatItem(item: ResourceId): void {
    const entry = RESOURCE_CATALOG[item];
    if (!entry.edible || (this.inventory[item] ?? 0) <= 0) return;
    this.inventory[item] = (this.inventory[item] ?? 0) - 1;
    this.player.vitals.hunger = Math.min(100, this.player.vitals.hunger + entry.edible.hunger);
    this.player.vitals.health = Math.min(100, this.player.vitals.health + entry.edible.health);
    this.player.vitals.energy = Math.min(100, this.player.vitals.energy + entry.edible.energy);
    this.audio.playCoin();
    this.hud.showToast(`Consumiu ${entry.icon} ${entry.name}!`);
    this.refreshModal();
  }

  private craftRecipe(recipeId: string): void {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    for (const [k, v] of Object.entries(recipe.cost)) {
      if ((this.inventory[k as ResourceId] ?? 0) < (v ?? 0)) {
        this.hud.showToast('Recursos insuficientes para fabricar.');
        return;
      }
    }
    for (const [k, v] of Object.entries(recipe.cost)) {
      const id = k as ResourceId;
      this.inventory[id] = (this.inventory[id] ?? 0) - (v ?? 0);
    }
    this.inventory[recipe.output.item] = (this.inventory[recipe.output.item] ?? 0) + recipe.output.amount;
    if (recipe.output.item === 'iron_axe') this.awardProfessionXp('blacksmith', 28);
    else if (recipe.output.item === 'stew') this.awardProfessionXp('cook', 22);
    else this.awardProfessionXp('carpenter', 16);
    this.audio.playBuild();
    this.hud.showToast(`✨ Fabricado: ${recipe.name}`);
    this.refreshBuildBar();
    this.refreshModal();
    this.saveProfile(false);
  }

  private buyItem(item: ResourceId): void {
    const entry = RESOURCE_CATALOG[item];
    if (this.gold < entry.buyPrice) {
      this.hud.showToast('Ouro insuficiente!');
      return;
    }
    this.gold -= entry.buyPrice;
    this.inventory[item] = (this.inventory[item] ?? 0) + 1;
    this.audio.playCoin();
    this.awardProfessionXp('merchant', 8);
    this.hud.showToast(`Comprou ${entry.icon} ${entry.name} por 🪙${entry.buyPrice}`);
    this.refreshBuildBar();
    this.refreshModal();
    this.saveProfile(false);
  }

  private sellItem(item: ResourceId): void {
    const entry = RESOURCE_CATALOG[item];
    if ((this.inventory[item] ?? 0) <= 0) return;
    this.inventory[item] = (this.inventory[item] ?? 0) - 1;
    const bonus = Math.floor(this.farming.professions.merchant.level * 0.5);
    const total = entry.sellPrice + bonus;
    this.gold += total;
    this.audio.playCoin();
    this.awardProfessionXp('merchant', 12);
    this.hud.showToast(`Vendeu ${entry.icon} ${entry.name} por +🪙${total}`);
    this.refreshBuildBar();
    this.refreshModal();
    this.saveProfile(false);
  }

  private saveProfile(notify: boolean): void {
    try {
      const payload: SavedProfile = {
        appearance: this.appearance,
        inventory: this.inventory,
        gold: this.gold,
        worldTime: this.atmosphere.worldTime,
        season: this.atmosphere.season,
        buildings: this.building.exportData(),
        farmPlots: this.farming.exportPlots(),
        professions: this.farming.exportProfessions(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (notify) this.hud.showToast('💾 Casa, fazenda, profissões e progresso salvos!');
    } catch {
      if (notify) this.hud.showToast('⚠️ Armazenamento local indisponível.');
    }
  }

  private loadProfile(): SavedProfile | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      return raw ? (JSON.parse(raw) as SavedProfile) : null;
    } catch {
      return null;
    }
  }

  private updateContextualPrompt(): void {
    if (this.hud.activeModal !== 'none') {
      this.hud.setInteractionPrompt(null);
      return;
    }
    if (this.player.activeMount) {
      this.hud.setInteractionPrompt(
        `🐴 ${this.player.activeMount.displayName} (Vigor ${Math.round(this.player.activeMount.stamina)}%) — [E] Desmontar`,
      );
      return;
    }
    const npc = this.resources.findNearestNPC(this.player.position);
    if (npc) {
      this.hud.setInteractionPrompt(
        npc.role === 'merchant' ? `[E] Negociar com ${npc.name} (${npc.title})` : `[E] Conversar com ${npc.name} (${npc.title})`,
      );
      return;
    }
    const animal = this.ecosystem.findNearestInteractableAnimal(this.player.position);
    if (animal) {
      if (animal.species === 'horse') {
        this.hud.setInteractionPrompt(animal.tamed ? '[E] Montar no Cavalo' : '[E] Acalmar / Domar Cavalo Selvagem');
      } else {
        this.hud.setInteractionPrompt(animal.milkReady ? '[E] Ordenhar Vaca Leiteira' : '[E] Fazer Carinho na Vaca');
      }
      return;
    }
    const plot = this.farming.findNearestPlot(this.player.position);
    if (plot) {
      this.hud.setInteractionPrompt(this.farming.getPlotPrompt(plot));
      return;
    }
    const interactive = this.building.findNearestInteractive(this.player.position);
    if (interactive) {
      const entry = this.building.getCatalogEntry(interactive.data.type);
      this.hud.setInteractionPrompt(`[E] ${entry.interactiveLabel}`);
      return;
    }
    const node = this.resources.findNearestHarvestable(this.player.position);
    if (node) {
      const cat = RESOURCE_CATALOG[node.resource];
      this.hud.setInteractionPrompt(`[E] Coletar ${cat.icon} ${cat.name}`);
      return;
    }
    if (this.isOnRiverbankForFishing()) {
      this.hud.setInteractionPrompt('[E] Pescar no Rio Esmeralda 🎣');
      return;
    }
    this.hud.setInteractionPrompt(null);
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private startLoop(): void {
    const stepFrame = () => {
      if (this.isSoftwareGL) {
        this.rafId = window.setTimeout(() => {
          requestAnimationFrame(stepFrame);
        }, 55);
      } else {
        this.rafId = requestAnimationFrame(stepFrame);
      }
      if (!this.ready) return;

      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;
      const currentBiome = this.terrain.getPrimaryBiome(this.player.position.x, this.player.position.z);

      this.atmosphere.update(dt, elapsed, this.player.position);
      this.player.update(dt);
      this.water.update(
        dt,
        elapsed,
        this.atmosphere.sunDirection,
        this.atmosphere.sunColor,
        this.atmosphere.skyColor,
        this.atmosphere.fogColor,
      );
      this.flora.update(elapsed, this.atmosphere.nightFactor);
      this.ecosystem.update(
        dt,
        this.player.position,
        this.player.isSprinting,
        this.atmosphere.nightFactor,
        this.atmosphere.weather,
        this.atmosphere.season === 'winter',
      );
      this.resources.update(dt, this.player.position, this.atmosphere.nightFactor);
      this.farming.update(
        dt,
        this.atmosphere.weather === 'rain' || this.atmosphere.weather === 'storm',
        this.atmosphere.getSeasonGrowthMultiplier(),
      );
      this.building.updateGhost(this.player.position, this.player.yaw, this.inventory);
      this.building.update(dt, elapsed, this.atmosphere.nightFactor);
      this.audio.updateAmbience(dt, this.atmosphere.nightFactor, this.atmosphere.weather);

      // Gentle Explorer XP while roaming the forest valley
      if (this.player.animState === 'walk' || this.player.animState === 'run' || this.player.animState === 'sprint') {
        this.exploreXpAccum += dt;
        if (this.exploreXpAccum >= 12) {
          this.exploreXpAccum = 0;
          this.awardProfessionXp('explorer', 6);
        }
      }

      this.multiplayer.broadcastMove(
        dt,
        {
          x: Number(this.player.position.x.toFixed(2)),
          y: Number(this.player.position.y.toFixed(2)),
          z: Number(this.player.position.z.toFixed(2)),
        },
        Number(this.player.yaw.toFixed(3)),
        this.player.animState,
      );
      this.multiplayer.update(dt);

      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.1) {
        this.hudSyncAccum = 0;
        this.hud.updateStatus(
          this.terrain.getBiomeDisplayName(currentBiome),
          this.atmosphere.formatClock(),
          this.atmosphere.getSeasonDisplayName(),
          this.atmosphere.getWeatherDisplayName(),
          this.player.vitals,
          this.gold,
        );
        this.hud.updateMinimap(
          this.player.position.x,
          this.player.position.z,
          this.player.yaw,
          this.ecosystem.animals,
          this.resources.npcs,
          this.building.placed.map((b) => ({ x: b.data.position.x, z: b.data.position.z })),
        );
        this.updateContextualPrompt();
      }

      this.frameCounter++;
      if (this.frameCounter % (this.isSoftwareGL ? 6 : 2) === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.renderer.render(this.scene, this.camera);
    };
    stepFrame();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.multiplayer.disconnect();
    this.renderer.dispose();
  }
}
