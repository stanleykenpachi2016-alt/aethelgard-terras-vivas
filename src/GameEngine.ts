import * as THREE from 'three';
import {
  BuildingPieceData,
  CRAFTING_RECIPES,
  DEFAULT_APPEARANCE,
  InventoryMap,
  PlayerAppearance,
  RESOURCE_CATALOG,
  ResourceId,
} from '@shared/protocol';
import { AtmosphereSystem } from './atmosphere/AtmosphereSystem';
import { AudioSystem } from './audio/AudioSystem';
import { BuildingSystem } from './building/BuildingSystem';
import { EcosystemManager } from './ecosystem/EcosystemManager';
import { MultiplayerClient } from './network/MultiplayerClient';
import { PlayerController } from './player/PlayerController';
import { ResourceManager } from './resources/ResourceManager';
import { GameHUD } from './ui/GameHUD';
import { VegetationAndProps } from './world/VegetationAndProps';
import { WaterSystem } from './world/WaterSystem';
import { WorldTerrain } from './world/WorldTerrain';

const SAVE_KEY = 'aethelgard_terras_vivas_save_v1';

interface SavedProfile {
  appearance: PlayerAppearance;
  inventory: InventoryMap;
  gold: number;
  worldTime: number;
  buildings: BuildingPieceData[];
}

/**
 * Core GameEngine orchestrating all modular subsystems:
 * - Organic WorldTerrain, WaterSystem, VegetationAndProps
 * - PlayerController & CharacterMesh
 * - Autonomous EcosystemManager (wildlife + Brazilian folklore)
 * - ResourceManager & Traveling Merchant NPC
 * - Modular BuildingSystem
 * - Dynamic AtmosphereSystem, AudioSystem, MultiplayerClient, and GameHUD
 */
export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;

  private readonly terrain: WorldTerrain;
  private readonly water: WaterSystem;
  private readonly flora: VegetationAndProps;
  private readonly atmosphere: AtmosphereSystem;
  private readonly ecosystem: EcosystemManager;
  private readonly resources: ResourceManager;
  private readonly building: BuildingSystem;
  private readonly player: PlayerController;
  private readonly audio: AudioSystem;
  private readonly multiplayer: MultiplayerClient;
  private readonly hud: GameHUD;

  private appearance: PlayerAppearance = { ...DEFAULT_APPEARANCE };
  private inventory: InventoryMap = {
    wood: 10,
    stone: 8,
    iron_ore: 2,
    berries: 4,
    herbs: 2,
  };
  private gold = 120;

  private clock = new THREE.Clock();
  private hudSyncAccum = 0;
  private rafId = 0;

  constructor(canvas: HTMLCanvasElement, hudRoot: HTMLElement) {
    // 1. High-craft WebGL2 renderer with mobile-friendly pixel ratio & ACES tone mapping
    const isMobile = window.innerWidth <= 860 || 'ontouchstart' in window;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(isMobile ? 64 : 58, window.innerWidth / window.innerHeight, 0.25, 420);

    // 2. Load saved profile if present
    const saved = this.loadProfile();
    if (saved) {
      this.appearance = { ...DEFAULT_APPEARANCE, ...saved.appearance };
      this.inventory = { ...saved.inventory };
      this.gold = saved.gold;
    }

    // 3. Instantiate world subsystems
    this.terrain = new WorldTerrain(4207);
    this.scene.add(this.terrain.mesh);

    this.water = new WaterSystem(this.terrain);
    this.scene.add(this.water.group);

    this.flora = new VegetationAndProps(this.terrain);
    this.scene.add(this.flora.group);

    this.atmosphere = new AtmosphereSystem(this.scene);
    if (saved) this.atmosphere.worldTime = saved.worldTime;
    this.scene.add(this.atmosphere.group);

    this.ecosystem = new EcosystemManager(this.terrain);
    this.scene.add(this.ecosystem.group);

    this.resources = new ResourceManager(this.terrain);
    this.scene.add(this.resources.group);

    this.building = new BuildingSystem(this.terrain);
    if (saved?.buildings?.length) {
      this.building.loadAll(saved.buildings);
    } else {
      this.building.seedStarterCamp();
    }
    this.scene.add(this.building.group);

    this.audio = new AudioSystem();

    this.player = new PlayerController(
      this.terrain,
      this.camera,
      canvas,
      this.appearance,
      (inWater) => this.audio.playFootstep(inWater),
    );
    this.scene.add(this.player.character.root);

    // 4. Authoritative Multiplayer client foundation
    this.multiplayer = new MultiplayerClient({
      onStatusChange: (status, detail) => {
        this.hud.updateMultiplayerBadge(status, detail, this.multiplayer.getPeerCount());
        this.refreshModal();
      },
      onWelcome: (msg) => {
        this.atmosphere.worldTime = msg.worldTime;
        this.atmosphere.weather = msg.weather;
        if (msg.buildings.length > 0) this.building.loadAll(msg.buildings);
        for (const id of msg.depletedNodes) this.resources.setNodeDepletedRemote(id, true);
        this.hud.showToast('Conectado ao mundo multiplayer! Estruturas sincronizadas.');
        this.refreshModal();
      },
      onBuildingPlaced: (piece) => {
        this.building.addPieceFromData(piece);
      },
      onBuildingRemoved: (pieceId) => {
        this.building.removePieceById(pieceId);
      },
      onDoorToggled: (pieceId, doorOpen) => {
        this.building.toggleDoor(pieceId, doorOpen);
      },
      onNodeHarvested: (nodeId) => {
        this.resources.setNodeDepletedRemote(nodeId, true);
      },
      onNodeRegrown: (nodeId) => {
        this.resources.setNodeDepletedRemote(nodeId, false);
      },
      onChat: (name, text) => {
        this.hud.appendChat(name, text);
        this.hud.showToast(`${name}: ${text}`);
        this.refreshModal();
      },
      onRejected: (reason) => {
        this.hud.showToast(`⚠️ ${reason}`);
      },
    });
    this.scene.add(this.multiplayer.group);

    // 5. Interactive Fantasy HUD (Mobile + Desktop)
    this.hud = new GameHUD(hudRoot, this.terrain, {
      onAppearanceChange: (next) => {
        this.appearance = next;
        this.player.character.applyAppearance(next);
        this.multiplayer.notifyAppearance(next);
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
      onToggleSnap: () => {
        const on = this.building.toggleSnap();
        this.hud.showToast(`Encaixe arquitetônico: ${on ? 'Ativado' : 'Livre'}`);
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
      onTeleportBiome: (x, z, label) => {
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

    this.bindHotkeys(canvas);
    window.addEventListener('resize', () => this.onResize());

    this.hud.showToast('Bem-vindo a Aethelgard! Use o joystick para explorar, arraste a tela para girar a câmera e toque ✋ ou 🏡.');
    this.startLoop();
  }

  private bindHotkeys(canvas: HTMLCanvasElement): void {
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

      if (e.code === 'KeyC') {
        this.hud.toggleModal('character');
        return;
      }
      if (e.code === 'KeyI' || e.code === 'Tab') {
        e.preventDefault();
        this.hud.toggleModal('inventory');
        return;
      }
      if (e.code === 'KeyT') {
        this.hud.toggleModal('world');
        return;
      }
      if (e.code === 'KeyM') {
        this.hud.toggleModal('multiplayer');
        return;
      }
      if (e.code === 'KeyB') {
        if (this.hud.activeModal !== 'none') this.hud.closeModal();
        this.toggleBuildMode();
        return;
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
        } else if (e.code === 'KeyX') {
          this.demolishNearestBuilding();
        }
      }
    });

    // Double-click canvas in Build Mode places current architectural piece smoothly
    canvas.addEventListener('dblclick', () => {
      if (this.building.isBuildMode && this.hud.activeModal === 'none') {
        this.placeCurrentBuilding();
      }
    });
  }

  private toggleBuildMode(): void {
    this.building.setBuildMode(!this.building.isBuildMode);
    this.refreshBuildBar();
    if (this.building.isBuildMode) {
      this.hud.showToast('Modo Construção: [F] ou Duplo-Clique para posicionar, [R] girar, [X] demolir.');
    }
  }

  private refreshBuildBar(): void {
    this.hud.renderBuildBar(
      this.building.isBuildMode,
      this.building.selectedType,
      this.building.snapEnabled,
      this.inventory,
    );
  }

  private refreshModal(): void {
    this.hud.renderActiveModal({
      appearance: this.appearance,
      inventory: this.inventory,
      gold: this.gold,
      worldTime: this.atmosphere.worldTime,
      timeSpeed: this.atmosphere.timeSpeed,
      weather: this.atmosphere.weather,
    });
  }

  private placeCurrentBuilding(): void {
    const res = this.building.tryPlaceCurrent(this.multiplayer.playerId, this.inventory);
    if (!res.ok || !res.piece) {
      this.hud.showToast(`⚠️ ${res.reason ?? 'Não foi possível construir aqui.'}`);
      return;
    }
    this.audio.playBuild();
    this.multiplayer.notifyBuildingPlaced(res.piece);
    this.refreshBuildBar();
    this.saveProfile(false);
    this.hud.showToast(`🏡 Construído: ${this.building.getCatalogEntry(res.piece.type).name}`);
  }

  private demolishNearestBuilding(): void {
    const removed = this.building.removeNearestPiece(this.player.position);
    if (!removed) {
      this.hud.showToast('Nenhuma estrutura próxima para demolir.');
      return;
    }
    // Refund 50% of primary material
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

  private handleContextInteract(): void {
    // 1. Check Traveling Merchant proximity
    if (this.resources.isNearMerchant(this.player.position)) {
      this.hud.toggleModal('merchant');
      return;
    }

    // 2. Check interactive built furniture/doors (Door, Bed, Campfire, Chair, Chest)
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
      if (t === 'bed') {
        this.atmosphere.advanceToDawn();
        this.player.vitals.energy = this.player.vitals.maxEnergy;
        this.player.vitals.health = this.player.vitals.maxHealth;
        this.audio.playCoin();
        this.hud.showToast('🌅 Você descansou profundamente até o amanhecer! Energia restaurada.');
        return;
      }
      if (t === 'campfire') {
        if ((this.inventory.berries ?? 0) >= 2 && (this.inventory.herbs ?? 0) >= 1) {
          this.inventory.berries = (this.inventory.berries ?? 0) - 2;
          this.inventory.herbs = (this.inventory.herbs ?? 0) - 1;
          this.inventory.stew = (this.inventory.stew ?? 0) + 1;
          this.audio.playCoin();
          this.hud.showToast('🍲 Você preparou um Ensopado da Floresta na fogueira!');
        } else {
          this.hud.showToast('🔥 Fogueira acesa! Junte 2x Frutas + 1x Erva para cozinhar Ensopado.');
        }
        return;
      }
      if (t === 'table_chair') {
        const sitPos = new THREE.Vector3(
          interactive.data.position.x,
          interactive.data.position.y + 0.15,
          interactive.data.position.z + 1.05,
        );
        this.player.sitAt(sitPos, interactive.data.rotationY + Math.PI);
        this.hud.showToast('🪑 Sentado descansando. Pressione WASD ou Espaço para levantar.');
        return;
      }
      if (t === 'storage_chest') {
        this.hud.toggleModal('inventory');
        return;
      }
    }

    // 3. Check harvestable resource nodes
    const node = this.resources.findNearestHarvestable(this.player.position);
    if (node) {
      const hasAxe = (this.inventory.iron_axe ?? 0) > 0;
      const mult = hasAxe && (node.resource === 'wood' || node.resource === 'stone' || node.resource === 'iron_ore') ? 1.5 : 1;
      const result = this.resources.harvestNode(node, mult);
      if (result) {
        this.player.character.triggerGatherSwing();
        this.audio.playGather(result.resource === 'crystal' || result.resource === 'mushrooms');
        this.inventory[result.resource] = (this.inventory[result.resource] ?? 0) + result.amount;
        this.player.vitals.stamina = Math.max(0, this.player.vitals.stamina - 7);
        this.multiplayer.notifyHarvest(node.id, result.resource, result.amount);
        this.refreshBuildBar();
        const cat = RESOURCE_CATALOG[result.resource];
        this.hud.showToast(`+${result.amount} ${cat.icon} ${cat.name}`);
      }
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
    if (recipe.output.item === 'lantern') {
      this.appearance.heldTool = 'lantern';
      this.player.character.applyAppearance(this.appearance);
    }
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
    this.hud.showToast(`Comprou ${entry.icon} ${entry.name} por 🪙${entry.buyPrice}`);
    this.refreshBuildBar();
    this.refreshModal();
    this.saveProfile(false);
  }

  private sellItem(item: ResourceId): void {
    const entry = RESOURCE_CATALOG[item];
    if ((this.inventory[item] ?? 0) <= 0) return;
    this.inventory[item] = (this.inventory[item] ?? 0) - 1;
    this.gold += entry.sellPrice;
    this.audio.playCoin();
    this.hud.showToast(`Vendeu ${entry.icon} ${entry.name} por +🪙${entry.sellPrice}`);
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
        buildings: this.building.exportData(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (notify) this.hud.showToast('💾 Progresso e construções salvos localmente!');
    } catch {
      if (notify) this.hud.showToast('⚠️ Armazenamento local indisponível neste navegador.');
    }
  }

  private loadProfile(): SavedProfile | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as SavedProfile;
    } catch {
      return null;
    }
  }

  private updateContextualPrompt(): void {
    if (this.hud.activeModal !== 'none') {
      this.hud.setInteractionPrompt(null);
      return;
    }
    if (this.resources.isNearMerchant(this.player.position)) {
      this.hud.setInteractionPrompt('[E] Negociar com Bento, o Mercador Viajante');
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
    this.hud.setInteractionPrompt(null);
  }

  private onResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  private startLoop(): void {
    const animate = () => {
      this.rafId = requestAnimationFrame(animate);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;

      const currentBiome = this.terrain.getPrimaryBiome(this.player.position.x, this.player.position.z);

      this.atmosphere.update(dt, elapsed, this.player.position, currentBiome);
      this.player.update(dt, this.atmosphere.nightFactor);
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
        elapsed,
        this.player.position,
        this.player.isSprinting,
        this.atmosphere.nightFactor,
        this.atmosphere.weather,
      );
      this.resources.update(dt, elapsed, this.player.position, this.atmosphere.nightFactor);
      this.building.updateGhost(this.player.position, this.player.yaw, this.inventory);
      this.building.update(dt, elapsed, this.atmosphere.nightFactor);
      this.audio.updateAmbience(dt, this.atmosphere.nightFactor, this.atmosphere.weather);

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
      this.multiplayer.update(dt, this.atmosphere.nightFactor);

      // Refresh HUD & Minimap at 10Hz to keep main loop buttery smooth
      this.hudSyncAccum += dt;
      if (this.hudSyncAccum >= 0.1) {
        this.hudSyncAccum = 0;
        this.hud.updateStatus(
          this.terrain.getBiomeDisplayName(currentBiome),
          this.atmosphere.formatClock(),
          this.atmosphere.getWeatherDisplayName(),
          this.atmosphere.weather,
          this.player.vitals,
          this.gold,
        );
        this.hud.updateMinimap(
          this.player.position.x,
          this.player.position.z,
          this.player.yaw,
          this.ecosystem.animals,
          this.resources.merchantPos.x,
          this.resources.merchantPos.z,
          this.building.placed.map((b) => ({ x: b.data.position.x, z: b.data.position.z })),
        );
        this.updateContextualPrompt();
      }

      this.renderer.render(this.scene, this.camera);
    };
    animate();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.multiplayer.disconnect();
    this.renderer.dispose();
  }
}
