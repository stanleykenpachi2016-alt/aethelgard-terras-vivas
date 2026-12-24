import * as THREE from 'three';
import {
  BuildingPieceData,
  ClientMessage,
  PlayerAnimState,
  PlayerAppearance,
  RemotePlayerState,
  ResourceId,
  ServerMessage,
  Vec3,
} from '@shared/protocol';
import { CharacterMesh } from '../player/CharacterMesh';

interface RemoteAvatar {
  state: RemotePlayerState;
  mesh: CharacterMesh;
  targetPos: THREE.Vector3;
  targetYaw: number;
  labelSprite: THREE.Sprite;
}

export interface MultiplayerHooks {
  onStatusChange: (status: 'offline' | 'connecting' | 'connected', detail: string) => void;
  onWelcome: (msg: Extract<ServerMessage, { type: 'welcome' }>) => void;
  onBuildingPlaced: (piece: BuildingPieceData) => void;
  onBuildingRemoved: (pieceId: string) => void;
  onDoorToggled: (pieceId: string, doorOpen: boolean) => void;
  onNodeHarvested: (nodeId: string) => void;
  onNodeRegrown: (nodeId: string) => void;
  onChat: (playerName: string, text: string) => void;
  onRejected: (reason: string) => void;
}

/**
 * Authoritative Multiplayer WebSocket Client Foundation:
 * - Runs seamlessly offline in single-player by default.
 * - Connects on demand to the Node/WS authoritative world server (`server/index.ts`),
 *   synchronizing player transforms at 20Hz, spawning animated 3D remote player avatars
 *   with nameplates, and relaying authoritative building/resource events.
 */
export class MultiplayerClient {
  public readonly group = new THREE.Group();
  public playerId = `local_${Math.random().toString(36).slice(2, 8)}`;
  public status: 'offline' | 'connecting' | 'connected' = 'offline';
  public serverUrl = 'ws://localhost:8081';

  private ws: WebSocket | null = null;
  private readonly peers = new Map<string, RemoteAvatar>();
  private sendAccum = 0;

  constructor(private readonly hooks: MultiplayerHooks) {
    this.group.name = 'MultiplayerPeers';
  }

  public getPeerCount(): number {
    return this.peers.size;
  }

  public connect(url: string, appearance: PlayerAppearance): void {
    this.disconnect();
    this.serverUrl = url.trim();
    this.status = 'connecting';
    this.hooks.onStatusChange('connecting', `Conectando a ${this.serverUrl}...`);

    try {
      const ws = new WebSocket(this.serverUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.status = 'connected';
        this.hooks.onStatusChange('connected', `Online em ${this.serverUrl}`);
        this.send({ type: 'hello', appearance });
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as ServerMessage;
          this.handleMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        this.status = 'offline';
        this.hooks.onStatusChange('offline', 'Servidor indisponível — modo local ativo.');
      };

      ws.onclose = () => {
        if (this.status !== 'offline') {
          this.status = 'offline';
          this.hooks.onStatusChange('offline', 'Desconectado — modo local ativo.');
        }
        this.clearPeers();
      };
    } catch {
      this.status = 'offline';
      this.hooks.onStatusChange('offline', 'Endereço WebSocket inválido.');
    }
  }

  public disconnect(): void {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.status = 'offline';
    this.clearPeers();
    this.hooks.onStatusChange('offline', 'Modo Solo (Local)');
  }

  public send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public broadcastMove(dt: number, position: Vec3, yaw: number, anim: PlayerAnimState): void {
    if (this.status !== 'connected') return;
    this.sendAccum += dt;
    if (this.sendAccum < 0.05) return; // 20Hz network send rate
    this.sendAccum = 0;
    this.send({ type: 'move', position, yaw, anim });
  }

  public notifyAppearance(appearance: PlayerAppearance): void {
    this.send({ type: 'appearance', appearance });
  }

  public notifyBuildingPlaced(piece: BuildingPieceData): void {
    this.send({
      type: 'place_building',
      piece: {
        id: piece.id,
        type: piece.type,
        position: piece.position,
        rotationY: piece.rotationY,
        doorOpen: piece.doorOpen,
      },
    });
  }

  public notifyBuildingRemoved(pieceId: string): void {
    this.send({ type: 'remove_building', pieceId });
  }

  public notifyDoorToggled(pieceId: string): void {
    this.send({ type: 'toggle_door', pieceId });
  }

  public notifyHarvest(nodeId: string, resource: ResourceId, amount: number): void {
    this.send({ type: 'harvest_node', nodeId, resource, amount });
  }

  public sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  private handleMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome':
        this.playerId = msg.playerId;
        this.clearPeers();
        for (const p of msg.players) {
          if (p.id !== this.playerId) this.upsertPeer(p);
        }
        this.hooks.onWelcome(msg);
        break;
      case 'player_joined':
        if (msg.player.id !== this.playerId) this.upsertPeer(msg.player);
        break;
      case 'player_left':
        this.removePeer(msg.playerId);
        break;
      case 'world_tick':
        for (const p of msg.players) {
          if (p.id !== this.playerId) this.upsertPeer(p);
        }
        break;
      case 'building_placed':
        this.hooks.onBuildingPlaced(msg.piece);
        break;
      case 'building_removed':
        this.hooks.onBuildingRemoved(msg.pieceId);
        break;
      case 'door_toggled':
        this.hooks.onDoorToggled(msg.pieceId, msg.doorOpen);
        break;
      case 'node_harvested':
        this.hooks.onNodeHarvested(msg.nodeId);
        break;
      case 'node_regrown':
        this.hooks.onNodeRegrown(msg.nodeId);
        break;
      case 'chat':
        this.hooks.onChat(msg.playerName, msg.text);
        break;
      case 'action_rejected':
        this.hooks.onRejected(msg.reason);
        break;
    }
  }

  private createNameplate(name: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(14, 22, 32, 0.72)';
    ctx.beginPath();
    ctx.roundRect(16, 12, 224, 40, 14);
    ctx.fill();
    ctx.fillStyle = '#f8f4e8';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 16), 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(2.0, 0.5, 1);
    sprite.position.y = 2.25;
    return sprite;
  }

  private upsertPeer(state: RemotePlayerState): void {
    const existing = this.peers.get(state.id);
    if (existing) {
      existing.targetPos.set(state.position.x, state.position.y, state.position.z);
      existing.targetYaw = state.yaw;
      existing.state.anim = state.anim;
      if (JSON.stringify(existing.state.appearance) !== JSON.stringify(state.appearance)) {
        existing.state.appearance = state.appearance;
        existing.mesh.applyAppearance(state.appearance);
      }
      return;
    }

    const mesh = new CharacterMesh(state.appearance);
    mesh.root.position.set(state.position.x, state.position.y, state.position.z);
    mesh.root.rotation.y = state.yaw;
    const labelSprite = this.createNameplate(state.appearance.name);
    mesh.root.add(labelSprite);
    this.group.add(mesh.root);

    this.peers.set(state.id, {
      state,
      mesh,
      targetPos: new THREE.Vector3(state.position.x, state.position.y, state.position.z),
      targetYaw: state.yaw,
      labelSprite,
    });
  }

  private removePeer(id: string): void {
    const p = this.peers.get(id);
    if (!p) return;
    this.group.remove(p.mesh.root);
    this.peers.delete(id);
  }

  private clearPeers(): void {
    for (const p of this.peers.values()) {
      this.group.remove(p.mesh.root);
    }
    this.peers.clear();
  }

  public update(dt: number, nightFactor: number): void {
    const t = Math.min(1, dt * 12);
    for (const peer of this.peers.values()) {
      peer.mesh.root.position.lerp(peer.targetPos, t);
      let diff = peer.targetYaw - peer.mesh.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      peer.mesh.root.rotation.y += diff * t;
      peer.mesh.updateAnimation(dt, peer.state.anim, nightFactor);
    }
  }
}
