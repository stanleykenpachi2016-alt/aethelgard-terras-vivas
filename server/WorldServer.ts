import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import {
  BUILDING_CATALOG,
  BuildingPieceData,
  ClientMessage,
  DEFAULT_APPEARANCE,
  RemotePlayerState,
  ServerMessage,
  WeatherType,
} from '../shared/protocol';

interface PersistedWorldState {
  worldTime: number;
  weather: WeatherType;
  buildings: BuildingPieceData[];
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  state: RemotePlayerState;
}

/**
 * Server-authoritative WebSocket multiplayer server foundation.
 * - Validates and persists modular building structures to disk.
 * - Enforces authoritative cooldown locks on resource nodes to prevent duplication exploits.
 * - Broadcasts player transforms, appearance updates, door toggles, and chat at 20Hz.
 */
export class WorldServer {
  private wss: WebSocketServer | null = null;
  private readonly sessions = new Map<string, ClientSession>();
  private readonly buildings = new Map<string, BuildingPieceData>();
  private readonly depletedNodes = new Map<string, number>(); // nodeId -> regrowTimestampMs
  private tickInterval: ReturnType<typeof setInterval> | null = null;

  public worldTime = 9.5;
  public weather: WeatherType = 'clear';
  private readonly persistenceFile: string;
  private readonly validBuildingTypes = new Set(BUILDING_CATALOG.map((b) => b.type));

  constructor(options?: { persistenceFile?: string }) {
    this.persistenceFile = options?.persistenceFile ?? path.resolve(process.cwd(), 'server', 'world-state.json');
    this.loadState();
  }

  private loadState(): void {
    try {
      if (!fs.existsSync(this.persistenceFile)) return;
      const raw = JSON.parse(fs.readFileSync(this.persistenceFile, 'utf8')) as Partial<PersistedWorldState>;
      if (typeof raw.worldTime === 'number') this.worldTime = raw.worldTime % 24;
      if (raw.weather) this.weather = raw.weather;
      if (Array.isArray(raw.buildings)) {
        for (const b of raw.buildings) this.buildings.set(b.id, b);
      }
    } catch {
      // Fresh state fallback if file is absent or corrupt
    }
  }

  public saveState(): void {
    try {
      fs.mkdirSync(path.dirname(this.persistenceFile), { recursive: true });
      const payload: PersistedWorldState = {
        worldTime: Number(this.worldTime.toFixed(3)),
        weather: this.weather,
        buildings: Array.from(this.buildings.values()),
      };
      fs.writeFileSync(this.persistenceFile, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only test scenarios
    }
  }

  public start(port = 8081): Promise<number> {
    return new Promise((resolve) => {
      this.wss = new WebSocketServer({ port }, () => {
        const addr = this.wss?.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve(boundPort);
      });

      this.wss.on('connection', (ws) => this.handleConnection(ws));

      // 20Hz authoritative world simulation & player state broadcast tick
      this.tickInterval = setInterval(() => this.tick(0.05), 50);
    });
  }

  public async stop(): Promise<void> {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    this.saveState();
    for (const s of this.sessions.values()) {
      s.ws.close();
    }
    this.sessions.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss?.close(() => resolve()));
      this.wss = null;
    }
  }

  private handleConnection(ws: WebSocket): void {
    const id = `plr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const session: ClientSession = {
      id,
      ws,
      state: {
        id,
        position: { x: 14, y: 3.1, z: 24 },
        yaw: Math.PI,
        anim: 'idle',
        appearance: { ...DEFAULT_APPEARANCE },
        updatedAt: Date.now(),
      },
    };
    this.sessions.set(id, session);

    // Send full authoritative snapshot on join
    this.send(ws, {
      type: 'welcome',
      playerId: id,
      worldTime: this.worldTime,
      weather: this.weather,
      players: Array.from(this.sessions.values()).map((s) => s.state),
      buildings: Array.from(this.buildings.values()),
      depletedNodes: Array.from(this.depletedNodes.keys()),
    });

    this.broadcast({ type: 'player_joined', player: session.state }, id);

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data)) as ClientMessage;
        this.handleClientMessage(session, msg);
      } catch {
        this.send(ws, { type: 'action_rejected', reason: 'Mensagem JSON inválida.' });
      }
    });

    ws.on('close', () => {
      this.sessions.delete(id);
      this.broadcast({ type: 'player_left', playerId: id });
    });
  }

  private handleClientMessage(session: ClientSession, msg: ClientMessage): void {
    switch (msg.type) {
      case 'hello':
      case 'appearance': {
        session.state.appearance = {
          ...DEFAULT_APPEARANCE,
          ...msg.appearance,
          name: String(msg.appearance?.name ?? 'Viajante').slice(0, 20),
        };
        session.state.updatedAt = Date.now();
        break;
      }

      case 'move': {
        // Basic authoritative bounds clamping to prevent out-of-world teleport exploits
        const clampCoord = (n: number) => Math.max(-165, Math.min(165, Number.isFinite(n) ? n : 0));
        session.state.position = {
          x: clampCoord(msg.position.x),
          y: Math.max(-10, Math.min(80, Number.isFinite(msg.position.y) ? msg.position.y : 0)),
          z: clampCoord(msg.position.z),
        };
        session.state.yaw = Number.isFinite(msg.yaw) ? msg.yaw : 0;
        session.state.anim = msg.anim;
        session.state.updatedAt = Date.now();
        break;
      }

      case 'place_building': {
        if (!this.validBuildingTypes.has(msg.piece.type)) {
          this.send(session.ws, { type: 'action_rejected', reason: 'Tipo de construção inválido.' });
          return;
        }
        if (this.buildings.size >= 400) {
          this.send(session.ws, { type: 'action_rejected', reason: 'Limite máximo de estruturas no mundo atingido.' });
          return;
        }
        const piece: BuildingPieceData = {
          id: msg.piece.id || `bld_${Date.now().toString(36)}`,
          type: msg.piece.type,
          position: msg.piece.position,
          rotationY: msg.piece.rotationY,
          ownerId: session.id,
          doorOpen: Boolean(msg.piece.doorOpen),
        };
        this.buildings.set(piece.id, piece);
        this.saveState();
        this.broadcast({ type: 'building_placed', piece });
        break;
      }

      case 'remove_building': {
        if (!this.buildings.has(msg.pieceId)) {
          this.send(session.ws, { type: 'action_rejected', reason: 'Estrutura não encontrada.' });
          return;
        }
        this.buildings.delete(msg.pieceId);
        this.saveState();
        this.broadcast({ type: 'building_removed', pieceId: msg.pieceId });
        break;
      }

      case 'toggle_door': {
        const piece = this.buildings.get(msg.pieceId);
        if (!piece || piece.type !== 'door_wall') {
          this.send(session.ws, { type: 'action_rejected', reason: 'Porta inválida.' });
          return;
        }
        piece.doorOpen = !piece.doorOpen;
        this.saveState();
        this.broadcast({ type: 'door_toggled', pieceId: piece.id, doorOpen: piece.doorOpen });
        break;
      }

      case 'harvest_node': {
        const now = Date.now();
        const lockUntil = this.depletedNodes.get(msg.nodeId);
        if (lockUntil && lockUntil > now) {
          this.send(session.ws, {
            type: 'action_rejected',
            reason: 'Recurso já foi coletado recentemente (proteção antiduplicação).',
          });
          return;
        }
        const safeAmount = Math.max(1, Math.min(4, Math.floor(msg.amount || 1)));
        this.depletedNodes.set(msg.nodeId, now + 40_000);
        this.broadcast({
          type: 'node_harvested',
          nodeId: msg.nodeId,
          playerId: session.id,
          resource: msg.resource,
          amount: safeAmount,
        });
        break;
      }

      case 'chat': {
        const clean = String(msg.text ?? '').trim().slice(0, 160);
        if (!clean) return;
        this.broadcast({
          type: 'chat',
          playerId: session.id,
          playerName: session.state.appearance.name,
          text: clean,
          timestamp: Date.now(),
        });
        break;
      }
    }
  }

  private tick(dt: number): void {
    this.worldTime = (this.worldTime + dt / 36) % 24;

    // Check node regrowth timers
    const now = Date.now();
    for (const [nodeId, regrowAt] of this.depletedNodes.entries()) {
      if (now >= regrowAt) {
        this.depletedNodes.delete(nodeId);
        this.broadcast({ type: 'node_regrown', nodeId });
      }
    }

    if (this.sessions.size === 0) return;
    this.broadcast({
      type: 'world_tick',
      players: Array.from(this.sessions.values()).map((s) => s.state),
      worldTime: this.worldTime,
    });
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: ServerMessage, excludeId?: string): void {
    const raw = JSON.stringify(msg);
    for (const s of this.sessions.values()) {
      if (s.id === excludeId) continue;
      if (s.ws.readyState === WebSocket.OPEN) {
        s.ws.send(raw);
      }
    }
  }
}
