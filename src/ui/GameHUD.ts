import {
  BUILDING_CATALOG,
  BuildingPieceType,
  CRAFTING_RECIPES,
  HeroModelId,
  InventoryMap,
  PlayerAppearance,
  RESOURCE_CATALOG,
  ResourceId,
  WeatherType,
} from '@shared/protocol';
import { SeasonType } from '../atmosphere/AtmosphereSystem';
import { AnimalEntity } from '../ecosystem/EcosystemManager';
import { ProfessionEntry } from '../gameplay/ProfessionsAndFarming';
import { PlayerVitals } from '../player/PlayerController';
import { SettlementNPC } from '../resources/ResourceManager';
import { WATER_LEVEL, WORLD_HALF, WorldTerrain } from '../world/WorldTerrain';

export type ModalId = 'none' | 'character' | 'inventory' | 'merchant' | 'world' | 'multiplayer';

export interface HUDCallbacks {
  onAppearanceChange: (next: PlayerAppearance) => void;
  onEatItem: (item: ResourceId) => void;
  onCraftRecipe: (recipeId: string) => void;
  onBuyItem: (item: ResourceId) => void;
  onSellItem: (item: ResourceId) => void;
  onSelectBuildPiece: (type: BuildingPieceType) => void;
  onToggleBuildMode: () => void;
  onPlaceBuildPiece: () => void;
  onRotateBuildPiece: () => void;
  onMoveBuildPiece: () => void;
  onToggleSnap: () => void;
  onDemolishNearest: () => void;
  onSetTime: (hour: number) => void;
  onSetTimeSpeed: (speed: number) => void;
  onSetWeather: (weather: WeatherType) => void;
  onSetSeason: (season: SeasonType) => void;
  onTeleportLocation: (x: number, z: number, label: string) => void;
  onToggleAudio: () => boolean;
  onSaveGame: () => void;
  onConnectMultiplayer: (url: string) => void;
  onDisconnectMultiplayer: () => void;
  onSendChat: (text: string) => void;
  onModalStateChange: (open: boolean) => void;
  onVirtualJoystick: (x: number, y: number) => void;
  onJump: () => void;
  onInteract: () => void;
}

/**
 * Adaptive Mobile + Desktop Fantasy HUD (Milestone 1):
 * - Native virtual analog joystick (left thumb) + action arc (right thumb) + collapsible mobile Menu.
 * - Organic live minimap radar (forest clearing, river, bridge, cottage, wildlife, villagers, horse, buildings).
 * - Drawers for Rigged Hero Customizer, Backpack/Crafting/11 Professions, Merchant Shop,
 *   Seasons/Weather/Locations, and Authoritative Multiplayer.
 * - Build bar with Select, Place, Rotate, Move Existing Piece, Snap Toggle, and Demolish.
 */
export class GameHUD {
  public activeModal: ModalId = 'none';

  private readonly root: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private minimapTerrainCanvas!: HTMLCanvasElement;

  private biomeEl!: HTMLElement;
  private clockEl!: HTMLElement;
  private weatherEl!: HTMLElement;
  private mpBadgeEl!: HTMLElement;
  private goldEl!: HTMLElement;
  private healthBar!: HTMLElement;
  private staminaBar!: HTMLElement;
  private hungerBar!: HTMLElement;
  private energyBar!: HTMLElement;
  private promptEl!: HTMLElement;
  private buildBarEl!: HTMLElement;
  private modalEl!: HTMLElement;
  private toastStackEl!: HTMLElement;
  private buildBtnEl!: HTMLButtonElement;
  private audioBtnEl!: HTMLButtonElement;
  private toolbarEl!: HTMLElement;
  private touchControlsEl!: HTMLElement;
  private touchInteractBtn!: HTMLButtonElement;
  private touchBuildBtn!: HTMLButtonElement;
  private joystickKnobEl!: HTMLElement;
  private isBuildModeActive = false;

  private mpStatusText = 'Modo Solo (Local)';
  private mpConnected = false;
  private mpServerUrl = 'ws://localhost:8081';
  private mpPeerCount = 0;
  private readonly chatMessages: Array<{ name: string; text: string }> = [];

  constructor(
    root: HTMLElement,
    private readonly terrain: WorldTerrain,
    private readonly callbacks: HUDCallbacks,
  ) {
    this.root = root;
    this.renderShell();
    this.bakeMinimapTerrain();
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="hud-top-left">
        <div class="hud-panel world-banner">
          <div class="world-title">
            <span id="hud-biome">Clareira da Vila</span>
            <span id="hud-clock">10:00</span>
          </div>
          <div class="world-meta">
            <span id="hud-weather">🌸 Primavera · ☀️ Céu Limpo</span>
            <span id="hud-mp-badge">● Solo</span>
          </div>
        </div>
        <div class="hud-panel vitals-card">
          <div class="vital-row"><span class="vital-label">Vida</span><div class="vital-track"><div id="bar-health" class="vital-fill health" style="width:100%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Vigor</span><div class="vital-track"><div id="bar-stamina" class="vital-fill stamina" style="width:100%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Fome</span><div class="vital-track"><div id="bar-hunger" class="vital-fill hunger" style="width:94%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Energia</span><div class="vital-track"><div id="bar-energy" class="vital-fill energy" style="width:96%"></div></div></div>
          <div class="gold-strip">
            <span>Ouro</span>
            <span id="hud-gold" class="gold-amount">🪙 150</span>
          </div>
        </div>
      </div>

      <div class="hud-top-right">
        <div class="hud-panel minimap-wrap">
          <canvas id="minimap-canvas" width="160" height="160"></canvas>
          <div class="minimap-legend">
            <span>🟢 Fauna</span>
            <span>🟡 Vila</span>
            <span>🔴 Lobo</span>
          </div>
        </div>
        <div class="mobile-menu-row">
          <button class="hud-btn" id="btn-mobile-menu">☰ Menu</button>
        </div>
        <div class="toolbar-grid" id="toolbar-grid">
          <button class="hud-btn" id="btn-char">👤 Personagem <span class="kbd">C</span></button>
          <button class="hud-btn" id="btn-inv">🎒 Mochila & Profissões <span class="kbd">I</span></button>
          <button class="hud-btn" id="btn-build">🏡 Construir <span class="kbd">B</span></button>
          <button class="hud-btn" id="btn-world">🧭 Estações & Clima <span class="kbd">T</span></button>
          <button class="hud-btn" id="btn-mp">🌐 Multiplayer <span class="kbd">M</span></button>
          <button class="hud-btn" id="btn-audio">🔊 Som</button>
          <button class="hud-btn" id="btn-save">💾 Salvar</button>
        </div>
      </div>

      <div class="toast-stack" id="toast-stack"></div>

      <div class="touch-controls" id="touch-controls">
        <div class="joystick-zone" id="joystick-zone" aria-label="Joystick de Movimento">
          <div class="joystick-base">
            <div class="joystick-ring-sprint"></div>
            <div class="joystick-knob" id="joystick-knob"></div>
          </div>
        </div>
        <div class="touch-action-pad">
          <button class="touch-btn touch-btn-build" id="touch-build" aria-label="Modo Construção">
            <span>🏡</span>
            <span class="lbl">Casa</span>
          </button>
          <button class="touch-btn touch-btn-jump" id="touch-jump" aria-label="Pular">
            <span>⬆️</span>
            <span class="lbl">Pular</span>
          </button>
          <button class="touch-btn touch-btn-interact" id="touch-interact" aria-label="Interagir ou Coletar">
            <span id="touch-interact-icon">✋</span>
            <span class="lbl" id="touch-interact-lbl">Ação</span>
          </button>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="hud-panel interact-prompt" id="interact-prompt"></div>
        <div class="hud-panel build-bar" id="build-bar"></div>
        <div class="hud-panel controls-strip">
          <span><b>Joystick / WASD / Gamepad</b> Mover</span>
          <span><b>Arrastar</b> Câmera</span>
          <span><b>Shift</b> Correr</span>
          <span><b>Espaço</b> Pular</span>
          <span><b>E</b> Interagir / Montar / Pescar</span>
          <span><b>B</b> Construir</span>
        </div>
      </div>

      <div class="hud-panel modal-drawer" id="modal-drawer"></div>
    `;

    this.biomeEl = this.root.querySelector('#hud-biome')!;
    this.clockEl = this.root.querySelector('#hud-clock')!;
    this.weatherEl = this.root.querySelector('#hud-weather')!;
    this.mpBadgeEl = this.root.querySelector('#hud-mp-badge')!;
    this.goldEl = this.root.querySelector('#hud-gold')!;
    this.healthBar = this.root.querySelector('#bar-health')!;
    this.staminaBar = this.root.querySelector('#bar-stamina')!;
    this.hungerBar = this.root.querySelector('#bar-hunger')!;
    this.energyBar = this.root.querySelector('#bar-energy')!;
    this.promptEl = this.root.querySelector('#interact-prompt')!;
    this.buildBarEl = this.root.querySelector('#build-bar')!;
    this.modalEl = this.root.querySelector('#modal-drawer')!;
    this.toastStackEl = this.root.querySelector('#toast-stack')!;
    this.buildBtnEl = this.root.querySelector('#btn-build')!;
    this.audioBtnEl = this.root.querySelector('#btn-audio')!;
    this.toolbarEl = this.root.querySelector('#toolbar-grid')!;
    this.touchControlsEl = this.root.querySelector('#touch-controls')!;
    this.touchInteractBtn = this.root.querySelector('#touch-interact')!;
    this.touchBuildBtn = this.root.querySelector('#touch-build')!;
    this.joystickKnobEl = this.root.querySelector('#joystick-knob')!;

    const mapCanvas = this.root.querySelector('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = mapCanvas.getContext('2d')!;

    const closeMobileMenu = () => this.toolbarEl.classList.remove('mobile-open');

    this.root.querySelector('#btn-mobile-menu')!.addEventListener('click', () => {
      this.toolbarEl.classList.toggle('mobile-open');
    });
    this.root.querySelector('#btn-char')!.addEventListener('click', () => {
      closeMobileMenu();
      this.toggleModal('character');
    });
    this.root.querySelector('#btn-inv')!.addEventListener('click', () => {
      closeMobileMenu();
      this.toggleModal('inventory');
    });
    this.buildBtnEl.addEventListener('click', () => {
      closeMobileMenu();
      this.callbacks.onToggleBuildMode();
    });
    this.root.querySelector('#btn-world')!.addEventListener('click', () => {
      closeMobileMenu();
      this.toggleModal('world');
    });
    this.root.querySelector('#btn-mp')!.addEventListener('click', () => {
      closeMobileMenu();
      this.toggleModal('multiplayer');
    });
    this.audioBtnEl.addEventListener('click', () => {
      const enabled = this.callbacks.onToggleAudio();
      this.audioBtnEl.textContent = enabled ? '🔊 Som' : '🔇 Mudo';
    });
    this.root.querySelector('#btn-save')!.addEventListener('click', () => {
      closeMobileMenu();
      this.callbacks.onSaveGame();
    });

    this.promptEl.addEventListener('click', () => this.callbacks.onInteract());
    this.touchBuildBtn.addEventListener('click', () => this.callbacks.onToggleBuildMode());
    this.root.querySelector('#touch-jump')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.callbacks.onJump();
    });
    this.touchInteractBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.isBuildModeActive) this.callbacks.onPlaceBuildPiece();
      else this.callbacks.onInteract();
    });

    this.bindVirtualJoystick();
  }

  private bindVirtualJoystick(): void {
    const zone = this.root.querySelector('#joystick-zone') as HTMLElement;
    const maxRadius = 38;
    let activePointerId: number | null = null;
    let centerX = 0;
    let centerY = 0;

    const updateStick = (clientX: number, clientY: number) => {
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxRadius);
      const angle = Math.atan2(dy, dx);
      const kx = Math.cos(angle) * clamped;
      const ky = Math.sin(angle) * clamped;

      this.joystickKnobEl.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
      const normX = kx / maxRadius;
      const normY = -ky / maxRadius;
      this.joystickKnobEl.classList.toggle('sprinting', Math.hypot(normX, normY) > 0.84);
      this.callbacks.onVirtualJoystick(normX, normY);
    };

    const resetStick = () => {
      activePointerId = null;
      this.joystickKnobEl.style.transform = 'translate3d(0, 0, 0)';
      this.joystickKnobEl.classList.remove('sprinting');
      this.callbacks.onVirtualJoystick(0, 0);
    };

    zone.addEventListener('pointerdown', (e) => {
      if (activePointerId !== null) return;
      e.preventDefault();
      e.stopPropagation();
      zone.setPointerCapture(e.pointerId);
      activePointerId = e.pointerId;
      const rect = zone.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointerId) return;
      e.preventDefault();
      updateStick(e.clientX, e.clientY);
    });
    zone.addEventListener('pointerup', (e) => {
      if (e.pointerId !== activePointerId) return;
      resetStick();
    });
    zone.addEventListener('pointercancel', (e) => {
      if (e.pointerId !== activePointerId) return;
      resetStick();
    });
  }

  private bakeMinimapTerrain(): void {
    const size = 160;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = (px / size - 0.5) * WORLD_HALF * 1.85;
        const wz = (py / size - 0.5) * WORLD_HALF * 1.85;
        const h = this.terrain.getHeight(wx, wz);
        const pathT = this.terrain.getPathFactor(wx, wz);

        let r = 82;
        let g = 138;
        let b = 68;
        if (h < WATER_LEVEL) {
          r = 38;
          g = 148;
          b = 162;
        } else if (pathT > 0.3) {
          r = 178;
          g = 146;
          b = 98;
        } else if (h > 11.5) {
          r = 104;
          g = 122;
          b = 96;
        } else if (Math.hypot(wx - 4, wz - 8) < 34) {
          r = 110;
          g = 164;
          b = 76;
        }

        const idx = (py * size + px) * 4;
        img.data[idx] = r;
        img.data[idx + 1] = g;
        img.data[idx + 2] = b;
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.minimapTerrainCanvas = c;
  }

  public showToast(message: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    this.toastStackEl.appendChild(el);
    while (this.toastStackEl.children.length > 4) {
      this.toastStackEl.removeChild(this.toastStackEl.firstChild!);
    }
    setTimeout(() => el.remove(), 4000);
  }

  public setInteractionPrompt(text: string | null): void {
    const hasPrompt = Boolean(text);
    if (!this.isBuildModeActive) {
      this.touchInteractBtn.classList.toggle('highlighted', hasPrompt);
      const lbl = this.root.querySelector('#touch-interact-lbl');
      const icon = this.root.querySelector('#touch-interact-icon');
      if (lbl) lbl.textContent = hasPrompt ? 'Usar' : 'Ação';
      if (icon) icon.textContent = hasPrompt ? '✨' : '✋';
    }
    if (!text) {
      this.promptEl.classList.remove('visible');
      return;
    }
    this.promptEl.textContent = text;
    this.promptEl.classList.add('visible');
  }

  public updateStatus(
    biomeName: string,
    clock: string,
    seasonLabel: string,
    weatherLabel: string,
    vitals: PlayerVitals,
    gold: number,
  ): void {
    this.biomeEl.textContent = biomeName;
    this.clockEl.textContent = clock;
    this.weatherEl.textContent = `${seasonLabel} · ${weatherLabel}`;
    this.goldEl.textContent = `🪙 ${gold}`;
    this.healthBar.style.width = `${Math.round((vitals.health / vitals.maxHealth) * 100)}%`;
    this.staminaBar.style.width = `${Math.round((vitals.stamina / vitals.maxStamina) * 100)}%`;
    this.hungerBar.style.width = `${Math.round((vitals.hunger / vitals.maxHunger) * 100)}%`;
    this.energyBar.style.width = `${Math.round((vitals.energy / vitals.maxEnergy) * 100)}%`;
  }

  public updateMultiplayerBadge(status: 'offline' | 'connecting' | 'connected', detail: string, peerCount: number): void {
    this.mpConnected = status === 'connected';
    this.mpStatusText = detail;
    this.mpPeerCount = peerCount;
    this.mpBadgeEl.textContent =
      status === 'connected' ? `🟢 Online (${peerCount + 1})` : status === 'connecting' ? '🟡 Conectando...' : '● Solo';
  }

  public appendChat(name: string, text: string): void {
    this.chatMessages.push({ name, text });
    if (this.chatMessages.length > 24) this.chatMessages.shift();
  }

  public renderBuildBar(
    visible: boolean,
    selected: BuildingPieceType,
    snapEnabled: boolean,
    isMoving: boolean,
    inventory: InventoryMap,
  ): void {
    this.isBuildModeActive = visible;
    this.buildBtnEl.classList.toggle('active', visible);
    this.touchBuildBtn.classList.toggle('active', visible);
    this.buildBarEl.classList.toggle('visible', visible);

    const lbl = this.root.querySelector('#touch-interact-lbl');
    const icon = this.root.querySelector('#touch-interact-icon');
    if (visible) {
      this.touchInteractBtn.classList.add('highlighted');
      if (lbl) lbl.textContent = isMoving ? 'Soltar' : 'Colocar';
      if (icon) icon.textContent = '✅';
    } else {
      this.touchInteractBtn.classList.remove('highlighted');
      if (lbl) lbl.textContent = 'Ação';
      if (icon) icon.textContent = '✋';
    }

    if (!visible) return;

    const piecesHtml = BUILDING_CATALOG.map((b) => {
      const costStr = Object.entries(b.cost)
        .map(([k, v]) => `${RESOURCE_CATALOG[k as ResourceId].icon}${v}`)
        .join(' ');
      const affordable = Object.entries(b.cost).every(([k, v]) => (inventory[k as ResourceId] ?? 0) >= (v ?? 0));
      return `<button class="build-chip ${b.type === selected ? 'selected' : ''}" data-piece="${b.type}" style="opacity:${affordable ? 1 : 0.52}">
        <span>${b.name}</span>
        <span class="cost">${costStr}</span>
      </button>`;
    }).join('');

    this.buildBarEl.innerHTML = `
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap">
        <button class="hud-btn" id="bld-place">✅ ${isMoving ? 'Soltar' : 'Colocar'}</button>
        <button class="hud-btn" id="bld-rot">🔄 Girar</button>
        <button class="hud-btn ${isMoving ? 'active' : ''}" id="bld-move">✋ Mover</button>
        <button class="hud-btn" id="bld-snap">🧲 ${snapEnabled ? 'ON' : 'OFF'}</button>
        <button class="hud-btn" id="bld-del">🗑️ Remover</button>
      </div>
      ${piecesHtml}
    `;

    this.buildBarEl.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach((btn) => {
      btn.addEventListener('click', () => this.callbacks.onSelectBuildPiece(btn.dataset.piece as BuildingPieceType));
    });
    this.buildBarEl.querySelector('#bld-place')!.addEventListener('click', () => this.callbacks.onPlaceBuildPiece());
    this.buildBarEl.querySelector('#bld-rot')!.addEventListener('click', () => this.callbacks.onRotateBuildPiece());
    this.buildBarEl.querySelector('#bld-move')!.addEventListener('click', () => this.callbacks.onMoveBuildPiece());
    this.buildBarEl.querySelector('#bld-snap')!.addEventListener('click', () => this.callbacks.onToggleSnap());
    this.buildBarEl.querySelector('#bld-del')!.addEventListener('click', () => this.callbacks.onDemolishNearest());
  }

  public updateMinimap(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    animals: AnimalEntity[],
    npcs: SettlementNPC[],
    buildings: Array<{ x: number; z: number }>,
  ): void {
    const ctx = this.minimapCtx;
    const size = 160;
    const toMap = (wx: number, wz: number) => [
      wx / (WORLD_HALF * 1.85) + 0.5,
      wz / (WORLD_HALF * 1.85) + 0.5,
    ].map((v) => v * size);

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.minimapTerrainCanvas, 0, 0);

    // Hero cottage landmark
    const [hx, hz] = toMap(this.terrain.cottageCenter.x, this.terrain.cottageCenter.y);
    ctx.fillStyle = '#e89d4a';
    ctx.fillRect(hx - 3.5, hz - 3.5, 7, 7);

    // Player modular buildings
    ctx.fillStyle = '#f5c259';
    for (const b of buildings) {
      const [bx, bz] = toMap(b.x, b.z);
      ctx.fillRect(bx - 2, bz - 2, 4, 4);
    }

    // Wildlife & Mounts
    for (const a of animals) {
      const [ax, az] = toMap(a.position.x, a.position.z);
      if (a.species === 'wolf') {
        ctx.fillStyle = '#f26d6d';
        ctx.fillRect(ax - 2, az - 2, 4, 4);
      } else if (a.species === 'horse') {
        ctx.fillStyle = '#6ce2ff';
        ctx.beginPath();
        ctx.arc(ax, az, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#92f5a8';
        ctx.fillRect(ax - 1.5, az - 1.5, 3, 3);
      }
    }

    // Village NPCs
    ctx.fillStyle = '#ffe45e';
    for (const npc of npcs) {
      const [nx, nz] = toMap(npc.position.x, npc.position.z);
      ctx.beginPath();
      ctx.arc(nx, nz, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player directional chevron
    const [px, pz] = toMap(playerX, playerZ);
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  public toggleModal(id: ModalId): void {
    if (this.activeModal === id) {
      this.closeModal();
    } else {
      this.activeModal = id;
      this.modalEl.classList.add('open');
      this.touchControlsEl.classList.add('hidden');
      this.callbacks.onModalStateChange(true);
    }
  }

  public closeModal(): void {
    this.activeModal = 'none';
    this.modalEl.classList.remove('open');
    this.touchControlsEl.classList.remove('hidden');
    this.callbacks.onModalStateChange(false);
  }

  public renderActiveModal(state: {
    appearance: PlayerAppearance;
    inventory: InventoryMap;
    professions: ProfessionEntry[];
    gold: number;
    worldTime: number;
    timeSpeed: number;
    weather: WeatherType;
    season: SeasonType;
  }): void {
    if (this.activeModal === 'none') return;

    if (this.activeModal === 'character') {
      const a = state.appearance;
      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>👤 Herói & Aparência (Modelos 3D Rigged)</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="grid-2">
          <div class="field-row"><span>Nome</span><input type="text" id="c-name" value="${a.name}" maxlength="18" /></div>
          <div class="field-row"><span>Modelo 3D</span>
            <select id="c-model">
              <option value="adventurer_female" ${a.model === 'adventurer_female' ? 'selected' : ''}>Aventureira da Floresta</option>
              <option value="adventurer_male" ${a.model === 'adventurer_male' ? 'selected' : ''}>Aventureiro Explorador</option>
              <option value="medieval_female" ${a.model === 'medieval_female' ? 'selected' : ''}>Aldeã Medieval</option>
              <option value="knight" ${a.model === 'knight' ? 'selected' : ''}>Cavaleiro Guardião</option>
            </select>
          </div>
          <div class="field-row"><span>Matiz da Roupa</span><input type="color" id="c-tint" value="${a.tunicTint}" /></div>
        </div>
        <div style="font-size:11px;color:var(--text-muted)">Todos os modelos possuem malha esquelética completa (SkinnedMesh) com animações suaves de caminhada, corrida, salto, rolamento e interação.</div>
      `;

      const sync = () => {
        const next: PlayerAppearance = {
          name: (this.modalEl.querySelector('#c-name') as HTMLInputElement).value.trim() || 'Viajante',
          model: (this.modalEl.querySelector('#c-model') as HTMLSelectElement).value as HeroModelId,
          tunicTint: (this.modalEl.querySelector('#c-tint') as HTMLInputElement).value,
          accentTint: '#ffffff',
        };
        this.callbacks.onAppearanceChange(next);
      };
      this.modalEl.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', sync));
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'inventory') {
      const itemsHtml =
        (Object.keys(RESOURCE_CATALOG) as ResourceId[])
          .filter((id) => (state.inventory[id] ?? 0) > 0)
          .map((id) => {
            const entry = RESOURCE_CATALOG[id];
            const qty = state.inventory[id] ?? 0;
            return `<div class="item-card">
              <div><b>${entry.icon} ${entry.name}</b> <span style="color:var(--gold)">x${qty}</span></div>
              ${entry.edible ? `<button class="hud-btn" data-eat="${id}">Comer</button>` : ''}
            </div>`;
          })
          .join('') || '<div style="font-size:12px;color:var(--text-muted)">Mochila vazia. Colete madeira, pedras, frutas ou colha na horta!</div>';

      const recipesHtml = CRAFTING_RECIPES.map((r) => {
        const costText = Object.entries(r.cost)
          .map(([k, v]) => `${RESOURCE_CATALOG[k as ResourceId].icon}${v}`)
          .join(' + ');
        const canCraft = Object.entries(r.cost).every(([k, v]) => (state.inventory[k as ResourceId] ?? 0) >= (v ?? 0));
        return `<div class="item-card">
          <div><b>${r.name}</b><div style="font-size:11px;color:var(--text-muted)">${costText} — ${r.description}</div></div>
          <button class="hud-btn" data-craft="${r.id}" ${canCraft ? '' : 'disabled style="opacity:0.45"'}>Criar</button>
        </div>`;
      }).join('');

      const profHtml = state.professions
        .map((p) => {
          const pct = Math.min(100, Math.round((p.xp / (p.level * 50)) * 100));
          return `<div class="item-card" style="flex-direction:column;align-items:stretch;gap:4px">
            <div style="display:flex;justify-content:space-between"><b>${p.icon} ${p.name}</b><span style="color:var(--gold)">Nv. ${p.level}</span></div>
            <div class="vital-track"><div class="vital-fill stamina" style="width:${pct}%"></div></div>
            <div style="font-size:10.5px;color:var(--text-muted)">${p.description}</div>
          </div>`;
        })
        .join('');

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🎒 Mochila, Artesanato & 11 Profissões</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="section-label">Recursos & Provisões</div>
        <div class="grid-2">${itemsHtml}</div>
        <div class="section-label">Artesanato</div>
        <div style="display:flex;flex-direction:column;gap:6px">${recipesHtml}</div>
        <div class="section-label">Suas Profissões (Progressão Pacífica & Exploração)</div>
        <div class="grid-2">${profHtml}</div>
      `;

      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-eat]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onEatItem(b.dataset.eat as ResourceId)),
      );
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-craft]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onCraftRecipe(b.dataset.craft!)),
      );
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'merchant') {
      const rows = (Object.keys(RESOURCE_CATALOG) as ResourceId[])
        .map((id) => {
          const item = RESOURCE_CATALOG[id];
          const owned = state.inventory[id] ?? 0;
          return `<div class="item-card">
            <div><b>${item.icon} ${item.name}</b><div style="font-size:11px;color:var(--text-muted)">Você tem: ${owned}</div></div>
            <div style="display:flex;gap:6px">
              <button class="hud-btn" data-buy="${id}">Comprar 🪙${item.buyPrice}</button>
              <button class="hud-btn" data-sell="${id}" ${owned > 0 ? '' : 'disabled style="opacity:0.4"'}>Vender +🪙${item.sellPrice}</button>
            </div>
          </div>`;
        })
        .join('');

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🧳 Bento, Mercador da Vila — Ouro: 🪙 ${state.gold}</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div style="font-size:12px;color:var(--text-muted)">"Bem-vindo à nossa clareira! Venda safras, peixes, madeira e minérios ou compre materiais para sua casa."</div>
        <div style="display:flex;flex-direction:column;gap:7px">${rows}</div>
      `;

      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onBuyItem(b.dataset.buy as ResourceId)),
      );
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-sell]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSellItem(b.dataset.sell as ResourceId)),
      );
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'world') {
      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🧭 Estações, Clima & Locais do Vale</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="section-label">Estação do Ano</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="hud-btn ${state.season === 'spring' ? 'active' : ''}" data-season="spring">🌸 Primavera</button>
          <button class="hud-btn ${state.season === 'summer' ? 'active' : ''}" data-season="summer">☀️ Verão</button>
          <button class="hud-btn ${state.season === 'autumn' ? 'active' : ''}" data-season="autumn">🍂 Outono</button>
          <button class="hud-btn ${state.season === 'winter' ? 'active' : ''}" data-season="winter">❄️ Inverno</button>
        </div>
        <div class="section-label">Ciclo Dia & Noite</div>
        <div class="field-row">
          <span>Horário (${Math.floor(state.worldTime)}h)</span>
          <input type="range" id="w-hour" min="0" max="23.9" step="0.2" value="${state.worldTime.toFixed(1)}" style="flex:1" />
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="hud-btn" data-preset-h="6.6">🌅 Amanhecer</button>
          <button class="hud-btn" data-preset-h="11.5">☀️ Manhã</button>
          <button class="hud-btn" data-preset-h="17.7">🌇 Pôr do Sol</button>
          <button class="hud-btn" data-preset-h="22.2">🌙 Noite</button>
        </div>
        <div class="section-label">Clima Dinâmico</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="hud-btn ${state.weather === 'clear' ? 'active' : ''}" data-weather="clear">☀️ Céu Limpo</button>
          <button class="hud-btn ${state.weather === 'cloudy' ? 'active' : ''}" data-weather="cloudy">⛅ Nublado</button>
          <button class="hud-btn ${state.weather === 'rain' ? 'active' : ''}" data-weather="rain">🌧️ Chuva</button>
          <button class="hud-btn ${state.weather === 'storm' ? 'active' : ''}" data-weather="storm">⛈️ Tempestade</button>
        </div>
        <div class="section-label">Explorar Pontos de Interesse</div>
        <div class="grid-2">
          <button class="hud-btn" data-tp="6.5,16.5,Clareira da Vila & Casa de Madeira">🏡 Casa & Ponte do Rio</button>
          <button class="hud-btn" data-tp="22,12,Terreno de Construção & Cavalo">🐴 Montaria & Terreno</button>
          <button class="hud-btn" data-tp="1,-25,Clareira dos Cervos & Cachoeira">🦌 Cervos & Cachoeira</button>
          <button class="hud-btn" data-tp="-32,-16,Bosque Antigo (Alcateia de Lobos)">🐺 Bosque dos Lobos</button>
        </div>
      `;

      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSetSeason(b.dataset.season as SeasonType)),
      );
      this.modalEl.querySelector('#w-hour')!.addEventListener('input', (e) => {
        this.callbacks.onSetTime(Number((e.target as HTMLInputElement).value));
      });
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-preset-h]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSetTime(Number(b.dataset.presetH))),
      );
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSetWeather(b.dataset.weather as WeatherType)),
      );
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) =>
        b.addEventListener('click', () => {
          const [x, z, label] = b.dataset.tp!.split(',');
          this.callbacks.onTeleportLocation(Number(x), Number(z), label);
          this.closeModal();
        }),
      );
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'multiplayer') {
      const chatHtml = this.chatMessages.length
        ? this.chatMessages.map((m) => `<div><b style="color:var(--gold)">${m.name}:</b> ${m.text}</div>`).join('')
        : '<div style="color:var(--text-muted)">Conecte-se ao servidor autoritativo WebSocket para jogar em grupo.</div>';

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🌐 Multiplayer Autoritativo</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div style="font-size:12px">Status: <b>${this.mpStatusText}</b> ${this.mpConnected ? `(${this.mpPeerCount + 1} jogadores)` : ''}</div>
        <div class="field-row">
          <span>Servidor WS</span>
          <input type="text" id="mp-url" value="${this.mpServerUrl}" style="flex:1" />
          ${
            this.mpConnected
              ? '<button class="hud-btn" id="mp-disc">Desconectar</button>'
              : '<button class="hud-btn" id="mp-conn">Conectar</button>'
          }
        </div>
        <div class="section-label">Chat do Mundo</div>
        <div class="chat-log">${chatHtml}</div>
        <div class="field-row">
          <input type="text" id="mp-chat-in" placeholder="Digite uma mensagem..." style="flex:1" ${this.mpConnected ? '' : 'disabled'} />
          <button class="hud-btn" id="mp-chat-send" ${this.mpConnected ? '' : 'disabled'}>Enviar</button>
        </div>
      `;

      const urlInput = this.modalEl.querySelector('#mp-url') as HTMLInputElement;
      this.modalEl.querySelector('#mp-conn')?.addEventListener('click', () => {
        this.mpServerUrl = urlInput.value.trim();
        this.callbacks.onConnectMultiplayer(this.mpServerUrl);
      });
      this.modalEl.querySelector('#mp-disc')?.addEventListener('click', () => this.callbacks.onDisconnectMultiplayer());
      const chatIn = this.modalEl.querySelector('#mp-chat-in') as HTMLInputElement;
      this.modalEl.querySelector('#mp-chat-send')?.addEventListener('click', () => {
        if (!chatIn.value.trim()) return;
        this.callbacks.onSendChat(chatIn.value.trim());
        chatIn.value = '';
      });
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
    }
  }
}
