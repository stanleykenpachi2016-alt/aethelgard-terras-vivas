import {
  BUILDING_CATALOG,
  BuildingPieceType,
  CRAFTING_RECIPES,
  InventoryMap,
  PlayerAppearance,
  RESOURCE_CATALOG,
  ResourceId,
  WeatherType,
} from '@shared/protocol';
import { AnimalEntity } from '../ecosystem/EcosystemManager';
import { PlayerVitals } from '../player/PlayerController';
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
  onToggleSnap: () => void;
  onDemolishNearest: () => void;
  onSetTime: (hour: number) => void;
  onSetTimeSpeed: (speed: number) => void;
  onSetWeather: (weather: WeatherType) => void;
  onTeleportBiome: (x: number, z: number, label: string) => void;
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
 * Interactive Fantasy HUD:
 * - Organic live minimap radar (biome terrain, lake/river, player heading, wildlife, folklore spirits, merchant, home).
 * - Life-simulation vitals, biome/clock/weather header, contextual interaction prompt, build palette.
 * - Fully functional drawers for Character Customization, Inventory & Crafting, Merchant Trade, World/Biome Explorer, and Multiplayer.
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
            <span id="hud-biome">Planícies do Lago Cristal</span>
            <span id="hud-clock">09:30</span>
          </div>
          <div class="world-meta">
            <span id="hud-weather">☀️ Céu Limpo</span>
            <span id="hud-mp-badge">● Solo</span>
          </div>
        </div>
        <div class="hud-panel vitals-card">
          <div class="vital-row"><span class="vital-label">Vida</span><div class="vital-track"><div id="bar-health" class="vital-fill health" style="width:100%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Vigor</span><div class="vital-track"><div id="bar-stamina" class="vital-fill stamina" style="width:100%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Fome</span><div class="vital-track"><div id="bar-hunger" class="vital-fill hunger" style="width:92%"></div></div></div>
          <div class="vital-row"><span class="vital-label">Energia</span><div class="vital-track"><div id="bar-energy" class="vital-fill energy" style="width:95%"></div></div></div>
          <div class="gold-strip">
            <span>Ouro</span>
            <span id="hud-gold" class="gold-amount">🪙 120</span>
          </div>
        </div>
      </div>

      <div class="hud-top-right">
        <div class="hud-panel minimap-wrap">
          <canvas id="minimap-canvas" width="160" height="160"></canvas>
          <div class="minimap-legend">
            <span>🟢 Fauna</span>
            <span>🟡 Mercador</span>
            <span>🟣 Folclore</span>
          </div>
        </div>
        <div class="mobile-menu-row">
          <button class="hud-btn" id="btn-mobile-menu">☰ Menu</button>
        </div>
        <div class="toolbar-grid" id="toolbar-grid">
          <button class="hud-btn" id="btn-char">👤 Personagem <span class="kbd">C</span></button>
          <button class="hud-btn" id="btn-inv">🎒 Mochila <span class="kbd">I</span></button>
          <button class="hud-btn" id="btn-build">🏡 Construir <span class="kbd">B</span></button>
          <button class="hud-btn" id="btn-world">🧭 Mundo & Clima <span class="kbd">T</span></button>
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
          <span><b>Joystick / WASD</b> Mover</span>
          <span><b>Arrastar Tela</b> Câmera</span>
          <span><b>Pinça</b> Zoom</span>
          <span><b>✋ / E</b> Coletar & Interagir</span>
          <span><b>🏡 / B</b> Construir</span>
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

    // Tapping the contextual prompt pill itself also triggers interact on mobile!
    this.promptEl.addEventListener('click', () => this.callbacks.onInteract());

    // Mobile right-thumb action buttons
    this.touchBuildBtn.addEventListener('click', () => this.callbacks.onToggleBuildMode());
    this.root.querySelector('#touch-jump')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.callbacks.onJump();
    });
    this.touchInteractBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.isBuildModeActive) {
        this.callbacks.onPlaceBuildPiece();
      } else {
        this.callbacks.onInteract();
      }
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
      const normY = -ky / maxRadius; // Up on screen = forward (+Z)
      const sprinting = Math.hypot(normX, normY) > 0.84;
      this.joystickKnobEl.classList.toggle('sprinting', sprinting);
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

  /** Pre-renders the organic multi-biome landscape onto an offscreen canvas for crisp 60fps minimap radar */
  private bakeMinimapTerrain(): void {
    const size = 160;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = (px / size - 0.5) * WORLD_HALF * 1.9;
        const wz = (py / size - 0.5) * WORLD_HALF * 1.9;
        const h = this.terrain.getHeight(wx, wz);
        const biome = this.terrain.getPrimaryBiome(wx, wz);

        let r = 88;
        let g = 142;
        let b = 76;
        if (h < WATER_LEVEL) {
          r = 36;
          g = 122;
          b = 152;
        } else if (biome === 'mountain' && h > 13.5) {
          r = 220;
          g = 230;
          b = 240;
        } else if (biome === 'mountain') {
          r = 108;
          g = 116;
          b = 124;
        } else if (biome === 'magical') {
          r = 45;
          g = 126;
          b = 122;
        } else if (biome === 'forest') {
          r = 56;
          g = 102;
          b = 58;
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
    setTimeout(() => el.remove(), 3800);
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
    weatherLabel: string,
    weather: WeatherType,
    vitals: PlayerVitals,
    gold: number,
  ): void {
    const icon =
      weather === 'clear' ? '☀️' : weather === 'cloudy' ? '⛅' : weather === 'rain' ? '🌧️' : weather === 'storm' ? '⛈️' : '❄️';
    this.biomeEl.textContent = biomeName;
    this.clockEl.textContent = clock;
    this.weatherEl.textContent = `${icon} ${weatherLabel}`;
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
      status === 'connected'
        ? `🟢 Online (${peerCount + 1})`
        : status === 'connecting'
          ? '🟡 Conectando...'
          : '● Solo';
  }

  public appendChat(name: string, text: string): void {
    this.chatMessages.push({ name, text });
    if (this.chatMessages.length > 24) this.chatMessages.shift();
  }

  public renderBuildBar(
    visible: boolean,
    selected: BuildingPieceType,
    snapEnabled: boolean,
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
      if (lbl) lbl.textContent = 'Colocar';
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
      const affordable = Object.entries(b.cost).every(
        ([k, v]) => (inventory[k as ResourceId] ?? 0) >= (v ?? 0),
      );
      return `<button class="build-chip ${b.type === selected ? 'selected' : ''}" data-piece="${b.type}" style="opacity:${affordable ? 1 : 0.52}">
        <span>${b.name}</span>
        <span class="cost">${costStr}</span>
      </button>`;
    }).join('');

    this.buildBarEl.innerHTML = `
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:nowrap">
        <button class="hud-btn" id="bld-place">✅ Colocar</button>
        <button class="hud-btn" id="bld-rot">🔄 Girar</button>
        <button class="hud-btn" id="bld-snap">🧲 ${snapEnabled ? 'ON' : 'OFF'}</button>
        <button class="hud-btn" id="bld-del">🗑️ Demolir</button>
      </div>
      ${piecesHtml}
    `;

    this.buildBarEl.querySelectorAll<HTMLButtonElement>('[data-piece]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onSelectBuildPiece(btn.dataset.piece as BuildingPieceType);
      });
    });
    this.buildBarEl.querySelector('#bld-place')!.addEventListener('click', () => this.callbacks.onPlaceBuildPiece());
    this.buildBarEl.querySelector('#bld-rot')!.addEventListener('click', () => this.callbacks.onRotateBuildPiece());
    this.buildBarEl.querySelector('#bld-snap')!.addEventListener('click', () => this.callbacks.onToggleSnap());
    this.buildBarEl.querySelector('#bld-del')!.addEventListener('click', () => this.callbacks.onDemolishNearest());
  }

  public updateMinimap(
    playerX: number,
    playerZ: number,
    playerYaw: number,
    animals: AnimalEntity[],
    merchantX: number,
    merchantZ: number,
    buildings: Array<{ x: number; z: number }>,
  ): void {
    const ctx = this.minimapCtx;
    const size = 160;
    const toMap = (wx: number, wz: number) => [
      ((wx / (WORLD_HALF * 1.9)) + 0.5) * size,
      ((wz / (WORLD_HALF * 1.9)) + 0.5) * size,
    ];

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(this.minimapTerrainCanvas, 0, 0);

    // Built structures (warm gold squares)
    ctx.fillStyle = '#f5c259';
    for (const b of buildings) {
      const [bx, bz] = toMap(b.x, b.z);
      ctx.fillRect(bx - 2, bz - 2, 4, 4);
    }

    // Animals & Folklore spirits
    for (const a of animals) {
      const [ax, az] = toMap(a.position.x, a.position.z);
      if (a.species === 'boitata' || a.species === 'curupira') {
        ctx.fillStyle = '#c47dff';
        ctx.beginPath();
        ctx.arc(ax, az, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (a.species === 'wolf') {
        ctx.fillStyle = '#f26d6d';
        ctx.fillRect(ax - 1.5, az - 1.5, 3, 3);
      } else {
        ctx.fillStyle = '#8ef0a2';
        ctx.fillRect(ax - 1.2, az - 1.2, 2.4, 2.4);
      }
    }

    // Traveling Merchant
    const [mx, mz] = toMap(merchantX, merchantZ);
    ctx.fillStyle = '#ffe159';
    ctx.beginPath();
    ctx.arc(mx, mz, 3.3, 0, Math.PI * 2);
    ctx.fill();

    // Player heading arrow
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
    gold: number;
    worldTime: number;
    timeSpeed: number;
    weather: WeatherType;
  }): void {
    if (this.activeModal === 'none') return;

    if (this.activeModal === 'character') {
      const a = state.appearance;
      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>👤 Personalização do Personagem</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="grid-2">
          <div class="field-row"><span>Nome</span><input type="text" id="c-name" value="${a.name}" maxlength="18" /></div>
          <div class="field-row"><span>Silhueta</span>
            <select id="c-body">
              <option value="athletic" ${a.body === 'athletic' ? 'selected' : ''}>Atlética</option>
              <option value="feminine" ${a.body === 'feminine' ? 'selected' : ''}>Feminina</option>
              <option value="masculine" ${a.body === 'masculine' ? 'selected' : ''}>Masculina</option>
            </select>
          </div>
          <div class="field-row"><span>Cabelo</span>
            <select id="c-hair">
              <option value="long" ${a.hairStyle === 'long' ? 'selected' : ''}>Longo Solto</option>
              <option value="short" ${a.hairStyle === 'short' ? 'selected' : ''}>Curto Estilizado</option>
              <option value="ponytail" ${a.hairStyle === 'ponytail' ? 'selected' : ''}>Rabo de Cavalo</option>
              <option value="braids" ${a.hairStyle === 'braids' ? 'selected' : ''}>Tranças</option>
            </select>
          </div>
          <div class="field-row"><span>Ferramenta na Mão</span>
            <select id="c-tool">
              <option value="axe" ${a.heldTool === 'axe' ? 'selected' : ''}>🪓 Machado</option>
              <option value="pickaxe" ${a.heldTool === 'pickaxe' ? 'selected' : ''}>⛏️ Picareta</option>
              <option value="sword" ${a.heldTool === 'sword' ? 'selected' : ''}>⚔️ Espada</option>
              <option value="lantern" ${a.heldTool === 'lantern' ? 'selected' : ''}>🏮 Lanterna Mística</option>
              <option value="none" ${a.heldTool === 'none' ? 'selected' : ''}>Mãos Livres</option>
            </select>
          </div>
          <div class="field-row"><span>Tom de Pele</span><input type="color" id="c-skin" value="${a.skinColor}" /></div>
          <div class="field-row"><span>Cor do Cabelo</span><input type="color" id="c-hairc" value="${a.hairColor}" /></div>
          <div class="field-row"><span>Cor dos Olhos</span><input type="color" id="c-eye" value="${a.eyeColor}" /></div>
          <div class="field-row"><span>Cor da Túnica</span><input type="color" id="c-tunic" value="${a.tunicColor}" /></div>
          <div class="field-row"><span>Cor das Calças</span><input type="color" id="c-pants" value="${a.pantsColor}" /></div>
          <div class="field-row"><span>Manto / Capa</span>
            <div style="display:flex;align-items:center;gap:8px">
              <input type="checkbox" id="c-cloak-on" ${a.cloakEnabled ? 'checked' : ''} />
              <input type="color" id="c-cloak" value="${a.cloakColor}" />
            </div>
          </div>
        </div>
        <div style="font-size:11px;color:var(--text-muted)">Todas as alterações são aplicadas ao vivo no modelo 3D e sincronizadas no Multiplayer.</div>
      `;

      const sync = () => {
        const next: PlayerAppearance = {
          name: (this.modalEl.querySelector('#c-name') as HTMLInputElement).value.trim() || 'Viajante',
          body: (this.modalEl.querySelector('#c-body') as HTMLSelectElement).value as PlayerAppearance['body'],
          hairStyle: (this.modalEl.querySelector('#c-hair') as HTMLSelectElement).value as PlayerAppearance['hairStyle'],
          heldTool: (this.modalEl.querySelector('#c-tool') as HTMLSelectElement).value as PlayerAppearance['heldTool'],
          skinColor: (this.modalEl.querySelector('#c-skin') as HTMLInputElement).value,
          hairColor: (this.modalEl.querySelector('#c-hairc') as HTMLInputElement).value,
          eyeColor: (this.modalEl.querySelector('#c-eye') as HTMLInputElement).value,
          tunicColor: (this.modalEl.querySelector('#c-tunic') as HTMLInputElement).value,
          pantsColor: (this.modalEl.querySelector('#c-pants') as HTMLInputElement).value,
          cloakEnabled: (this.modalEl.querySelector('#c-cloak-on') as HTMLInputElement).checked,
          cloakColor: (this.modalEl.querySelector('#c-cloak') as HTMLInputElement).value,
        };
        this.callbacks.onAppearanceChange(next);
      };

      this.modalEl.querySelectorAll('input, select').forEach((el) => el.addEventListener('change', sync));
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'inventory') {
      const itemsHtml = (Object.keys(RESOURCE_CATALOG) as ResourceId[])
        .filter((id) => (state.inventory[id] ?? 0) > 0)
        .map((id) => {
          const entry = RESOURCE_CATALOG[id];
          const qty = state.inventory[id] ?? 0;
          return `<div class="item-card">
            <div><b>${entry.icon} ${entry.name}</b> <span style="color:var(--gold)">x${qty}</span></div>
            ${entry.edible ? `<button class="hud-btn" data-eat="${id}">Consumir</button>` : ''}
          </div>`;
        })
        .join('') || '<div style="font-size:12px;color:var(--text-muted)">Sua mochila está vazia. Explore e colete recursos com [E].</div>';

      const recipesHtml = CRAFTING_RECIPES.map((r) => {
        const costText = Object.entries(r.cost)
          .map(([k, v]) => `${RESOURCE_CATALOG[k as ResourceId].icon}${v}`)
          .join(' + ');
        const canCraft = Object.entries(r.cost).every(([k, v]) => (state.inventory[k as ResourceId] ?? 0) >= (v ?? 0));
        return `<div class="item-card">
          <div>
            <b>${r.name}</b>
            <div style="font-size:11px;color:var(--text-muted)">${costText} — ${r.description}</div>
          </div>
          <button class="hud-btn" data-craft="${r.id}" ${canCraft ? '' : 'disabled style="opacity:0.45"'}>Criar</button>
        </div>`;
      }).join('');

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🎒 Mochila & Artesanato</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="section-label">Seus Recursos e Provisões</div>
        <div class="grid-2">${itemsHtml}</div>
        <div class="section-label">Receitas de Artesanato</div>
        <div style="display:flex;flex-direction:column;gap:7px">${recipesHtml}</div>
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
            <div>
              <b>${item.icon} ${item.name}</b>
              <div style="font-size:11px;color:var(--text-muted)">Você tem: ${owned}</div>
            </div>
            <div style="display:flex;gap:6px">
              <button class="hud-btn" data-buy="${id}">Comprar 🪙${item.buyPrice}</button>
              <button class="hud-btn" data-sell="${id}" ${owned > 0 ? '' : 'disabled style="opacity:0.4"'}>Vender +🪙${item.sellPrice}</button>
            </div>
          </div>`;
        })
        .join('');

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🧳 Bento, o Mercador Viajante — Ouro: 🪙 ${state.gold}</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div style="font-size:12px;color:var(--text-muted)">"Saudações, viajante! Compro materiais raros da Mata Encantada e vendo suprimentos para sua casa."</div>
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
          <h2>🧭 Mundo, Clima & Exploração de Biomas</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div class="section-label">Ciclo Dia & Noite</div>
        <div class="field-row">
          <span>Horário do Mundo (${Math.floor(state.worldTime)}h)</span>
          <input type="range" id="w-hour" min="0" max="23.9" step="0.2" value="${state.worldTime.toFixed(1)}" style="flex:1" />
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="hud-btn" data-preset-h="6.5">🌅 Amanhecer</button>
          <button class="hud-btn" data-preset-h="12.0">☀️ Meio-Dia</button>
          <button class="hud-btn" data-preset-h="17.8">🌇 Pôr do Sol</button>
          <button class="hud-btn" data-preset-h="22.5">🌙 Noite (Boitatá & Vaga-lumes)</button>
        </div>
        <div class="field-row">
          <span>Velocidade do Tempo</span>
          <select id="w-speed">
            <option value="0" ${state.timeSpeed === 0 ? 'selected' : ''}>Pausado</option>
            <option value="1" ${state.timeSpeed === 1 ? 'selected' : ''}>Natural (1x)</option>
            <option value="4" ${state.timeSpeed === 4 ? 'selected' : ''}>Acelerado (4x)</option>
            <option value="12" ${state.timeSpeed === 12 ? 'selected' : ''}>Timelapse (12x)</option>
          </select>
        </div>
        <div class="section-label">Clima Dinâmico</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="hud-btn ${state.weather === 'clear' ? 'active' : ''}" data-weather="clear">☀️ Céu Limpo</button>
          <button class="hud-btn ${state.weather === 'cloudy' ? 'active' : ''}" data-weather="cloudy">⛅ Nublado</button>
          <button class="hud-btn ${state.weather === 'rain' ? 'active' : ''}" data-weather="rain">🌧️ Chuva</button>
          <button class="hud-btn ${state.weather === 'storm' ? 'active' : ''}" data-weather="storm">⛈️ Tempestade</button>
          <button class="hud-btn ${state.weather === 'snow' ? 'active' : ''}" data-weather="snow">❄️ Nevasca</button>
        </div>
        <div class="section-label">Viagem Rápida entre Biomas</div>
        <div class="grid-2">
          <button class="hud-btn" data-tp="14,24,Planícies do Lago Cristal">🌾 Lago Cristal & Píer</button>
          <button class="hud-btn" data-tp="-42,14,Floresta Temperada">🌳 Floresta Temperada</button>
          <button class="hud-btn" data-tp="-32,-64,Montanhas Nevadas">🏔️ Montanhas Nevadas</button>
          <button class="hud-btn" data-tp="64,16,Mata Encantada (Santuário do Curupira)">✨ Mata Encantada</button>
        </div>
      `;

      this.modalEl.querySelector('#w-hour')!.addEventListener('input', (e) => {
        this.callbacks.onSetTime(Number((e.target as HTMLInputElement).value));
      });
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-preset-h]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSetTime(Number(b.dataset.presetH))),
      );
      this.modalEl.querySelector('#w-speed')!.addEventListener('change', (e) => {
        this.callbacks.onSetTimeSpeed(Number((e.target as HTMLSelectElement).value));
      });
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((b) =>
        b.addEventListener('click', () => this.callbacks.onSetWeather(b.dataset.weather as WeatherType)),
      );
      this.modalEl.querySelectorAll<HTMLButtonElement>('[data-tp]').forEach((b) =>
        b.addEventListener('click', () => {
          const [x, z, label] = b.dataset.tp!.split(',');
          this.callbacks.onTeleportBiome(Number(x), Number(z), label);
          this.closeModal();
        }),
      );
      this.modalEl.querySelector('#close-modal')!.addEventListener('click', () => this.closeModal());
      return;
    }

    if (this.activeModal === 'multiplayer') {
      const chatHtml = this.chatMessages.length
        ? this.chatMessages.map((m) => `<div><b style="color:var(--gold)">${m.name}:</b> ${m.text}</div>`).join('')
        : '<div style="color:var(--text-muted)">Conecte-se ao servidor autoritativo WebSocket para conversar e construir em grupo.</div>';

      this.modalEl.innerHTML = `
        <div class="modal-header">
          <h2>🌐 Multiplayer Autoritativo (Fundação)</h2>
          <button class="close-btn" id="close-modal">Fechar</button>
        </div>
        <div style="font-size:12px">Status: <b>${this.mpStatusText}</b> ${this.mpConnected ? `(${this.mpPeerCount + 1} jogadores no mundo)` : ''}</div>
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
        <div style="font-size:11px;color:var(--text-muted)">
          Arquitetura servidor-autoritativa em <code>server/WorldServer.ts</code> com persistência em disco, validação antiduplicação de recursos e sincronização de construções e avatares a 20Hz.
        </div>
      `;

      const urlInput = this.modalEl.querySelector('#mp-url') as HTMLInputElement;
      this.modalEl.querySelector('#mp-conn')?.addEventListener('click', () => {
        this.mpServerUrl = urlInput.value.trim();
        this.callbacks.onConnectMultiplayer(this.mpServerUrl);
      });
      this.modalEl.querySelector('#mp-disc')?.addEventListener('click', () => {
        this.callbacks.onDisconnectMultiplayer();
      });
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
