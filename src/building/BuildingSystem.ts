import * as THREE from 'three';
import {
  BUILDING_CATALOG,
  BuildingCatalogEntry,
  BuildingPieceData,
  BuildingPieceType,
  InventoryMap,
} from '@shared/protocol';
import { AssetKey, AssetLibrary } from '../core/AssetLibrary';
import { getProceduralTextures } from '../core/Textures';
import { CircleCollider, WATER_LEVEL, WorldTerrain } from '../world/WorldTerrain';

interface PlacedBuilding {
  data: BuildingPieceData;
  mesh: THREE.Group;
  doorPivot?: THREE.Group;
  doorAngle: number;
  flameMeshes?: THREE.Object3D[];
  nightLight?: THREE.PointLight;
  windowGlowMat?: THREE.MeshStandardMaterial;
}

const GLB_PIECE_ASSETS: Partial<Record<BuildingPieceType, AssetKey>> = {
  fence: 'bld_fence',
  bed: 'int_bed_single',
  bed_king: 'int_bed_king',
  table: 'int_table',
  chair: 'int_chair',
  fireplace: 'int_fireplace',
  shelf: 'int_shelf',
  storage_chest: 'bld_crate',
};

/**
 * Complete Modular House Construction System (Milestone 1):
 * - 22 distinct modular components: Wooden/Stone Foundations, Floors, Timber/Stone/Half/Window/Door Walls,
 *   Cedar Gable & Slate Roofs, Columns, Stairs, Balconies, Rustic Fences, Lanterns, and REAL 3D GLB Furniture.
 * - Placement hologram + ground ring indicator, intelligent structural snapping + grid-free toggle,
 *   collision overlap validation, Move existing piece mode, Rotate, Remove, Save & Load.
 */
export class BuildingSystem {
  public readonly group = new THREE.Group();
  public readonly placed: PlacedBuilding[] = [];

  public isBuildMode = false;
  public snapEnabled = true;
  public selectedType: BuildingPieceType = 'wood_foundation';
  public rotationY = 0;
  public movingPieceData: BuildingPieceData | null = null;

  private ghostGroup: THREE.Group | null = null;
  private indicatorRing: THREE.Mesh;
  private ghostValid = false;
  private ghostPosition = new THREE.Vector3();
  private ghostMatValid: THREE.MeshStandardMaterial;
  private ghostMatInvalid: THREE.MeshStandardMaterial;

  constructor(
    private readonly terrain: WorldTerrain,
    private readonly assets: AssetLibrary,
  ) {
    this.group.name = 'ModularBuildingSystem';
    this.ghostMatValid = new THREE.MeshStandardMaterial({
      color: '#46f0a5',
      emissive: '#1ea36d',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.ghostMatInvalid = new THREE.MeshStandardMaterial({
      color: '#f25555',
      emissive: '#a82222',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });

    const ringGeo = new THREE.RingGeometry(1.65, 1.95, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.indicatorRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: '#46f0a5', transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.indicatorRing.visible = false;
    this.group.add(this.indicatorRing);
  }

  public getCatalogEntry(type: BuildingPieceType): BuildingCatalogEntry {
    return BUILDING_CATALOG.find((c) => c.type === type) ?? BUILDING_CATALOG[0];
  }

  public getColliders(): CircleCollider[] {
    const list: CircleCollider[] = [];
    for (const p of this.placed) {
      const entry = this.getCatalogEntry(p.data.type);
      if (entry.collisionRadius > 0) {
        list.push({ x: p.data.position.x, z: p.data.position.z, radius: entry.collisionRadius });
      }
    }
    return list;
  }

  public setBuildMode(enabled: boolean): void {
    this.isBuildMode = enabled;
    if (!enabled) {
      this.cancelMoveIfActive();
      this.clearGhost();
    } else {
      this.rebuildGhost();
    }
  }

  public selectPiece(type: BuildingPieceType): void {
    this.cancelMoveIfActive();
    this.selectedType = type;
    if (this.isBuildMode) this.rebuildGhost();
  }

  public rotatePiece(step = Math.PI / 4): void {
    this.rotationY = (this.rotationY + step) % (Math.PI * 2);
  }

  public toggleSnap(): boolean {
    this.snapEnabled = !this.snapEnabled;
    return this.snapEnabled;
  }

  /** Picks up the nearest placed structure so the player can reposition and rotate it cleanly */
  public startMoveNearest(playerPos: THREE.Vector3, maxDist = 6.5): BuildingPieceData | null {
    if (this.movingPieceData) {
      this.cancelMoveIfActive();
      return null;
    }
    const removed = this.removeNearestPiece(playerPos, maxDist);
    if (!removed) return null;
    this.movingPieceData = removed;
    this.selectedType = removed.type;
    this.rotationY = removed.rotationY;
    this.isBuildMode = true;
    this.rebuildGhost();
    return removed;
  }

  public cancelMoveIfActive(): void {
    if (!this.movingPieceData) return;
    this.addPieceFromData(this.movingPieceData);
    this.movingPieceData = null;
  }

  private clearGhost(): void {
    if (this.ghostGroup) {
      this.group.remove(this.ghostGroup);
      this.ghostGroup = null;
    }
    this.indicatorRing.visible = false;
  }

  private rebuildGhost(): void {
    this.clearGhost();
    if (!this.isBuildMode) return;
    const built = this.createPieceMesh(this.selectedType, true);
    this.ghostGroup = built.mesh;
    this.group.add(this.ghostGroup);
    this.indicatorRing.visible = true;
  }

  private createPieceMesh(
    type: BuildingPieceType,
    isGhost = false,
  ): {
    mesh: THREE.Group;
    doorPivot?: THREE.Group;
    flameMeshes?: THREE.Object3D[];
    nightLight?: THREE.PointLight;
    windowGlowMat?: THREE.MeshStandardMaterial;
  } {
    const g = new THREE.Group();
    const textures = getProceduralTextures();

    const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, roughness: 0.8 });
    const darkBeamMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#533926', roughness: 0.88 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stoneMasonry, roughness: 0.88 });
    const plasterMat = new THREE.MeshStandardMaterial({ map: textures.plaster, roughness: 0.86 });
    const cedarRoofMat = new THREE.MeshStandardMaterial({ map: textures.roofShingle, roughness: 0.84 });
    const slateRoofMat = new THREE.MeshStandardMaterial({ map: textures.roofShingle, color: '#5a6b7d', roughness: 0.82 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#3b4047', roughness: 0.4, metalness: 0.8 });

    let doorPivot: THREE.Group | undefined;
    let flameMeshes: THREE.Object3D[] | undefined;
    let nightLight: THREE.PointLight | undefined;
    let windowGlowMat: THREE.MeshStandardMaterial | undefined;

    // 1. Real 3D GLB Interior Furniture & Props
    const glbKey = GLB_PIECE_ASSETS[type];
    if (glbKey) {
      const inst = this.assets.instantiate(glbKey);
      g.add(inst.root);
      if (type === 'fireplace' && !isGhost) {
        flameMeshes = [];
        const f1 = new THREE.Mesh(
          new THREE.ConeGeometry(0.24, 0.65, 7),
          new THREE.MeshStandardMaterial({ color: '#ff8a1f', emissive: '#ff5500', emissiveIntensity: 1.9 }),
        );
        f1.position.set(0, 0.45, 0.15);
        g.add(f1);
        flameMeshes.push(f1);
        nightLight = new THREE.PointLight('#ff9234', 2.8, 16, 1.5);
        nightLight.position.set(0, 0.9, 0.45);
        g.add(nightLight);
      }
    } else if (type === 'wood_foundation') {
      // Timber-beam deck raised on carved corner posts & cross-braces
      for (const [px, pz] of [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]]) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.7, 8), darkBeamMat);
        pier.position.set(px, -0.35, pz);
        pier.castShadow = !isGhost;
        g.add(pier);
      }
      const frame = new THREE.Mesh(new THREE.BoxGeometry(4.08, 0.28, 4.08), darkBeamMat);
      frame.position.y = 0.42;
      g.add(frame);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.16, 4.0), woodMat);
      deck.position.y = 0.6;
      deck.receiveShadow = !isGhost;
      g.add(deck);
    } else if (type === 'stone_foundation') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.8, 4.0), stoneMat);
      base.position.y = -0.35;
      base.castShadow = !isGhost;
      base.receiveShadow = !isGhost;
      g.add(base);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(4.14, 0.18, 4.14), woodMat);
      trim.position.y = 0.6;
      trim.receiveShadow = !isGhost;
      g.add(trim);
    } else if (type === 'wood_floor') {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.22, 4.0), woodMat);
      floor.position.y = 0.11;
      floor.receiveShadow = !isGhost;
      floor.castShadow = !isGhost;
      g.add(floor);
      for (const s of [-1.92, 1.92]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(4.06, 0.26, 0.14), darkBeamMat);
        trim.position.set(0, 0.12, s);
        g.add(trim);
      }
    } else if (type === 'half_wall') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.72, 0.34), stoneMat);
      base.position.y = 0.36;
      base.castShadow = !isGhost;
      g.add(base);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(3.88, 0.54, 0.28), woodMat);
      upper.position.y = 0.99;
      g.add(upper);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.14, 0.42), darkBeamMat);
      cap.position.y = 1.3;
      g.add(cap);
    } else if (type === 'stone_wall') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(4.0, 3.05, 0.4), stoneMat);
      body.position.y = 1.525;
      body.castShadow = !isGhost;
      body.receiveShadow = !isGhost;
      g.add(body);
      const crown = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.2, 0.46), darkBeamMat);
      crown.position.y = 3.05;
      g.add(crown);
    } else if (type === 'timber_wall' || type === 'window_wall' || type === 'door_wall') {
      const wainscot = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.65, 0.34), stoneMat);
      wainscot.position.y = 0.325;
      wainscot.castShadow = !isGhost;
      if (type !== 'door_wall') g.add(wainscot);

      for (const sx of [-1.9, 1.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.38), darkBeamMat);
        post.position.set(sx, 1.55, 0);
        post.castShadow = !isGhost;
        g.add(post);
      }
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.24, 0.42), darkBeamMat);
      topBeam.position.set(0, 3.05, 0);
      g.add(topBeam);

      if (type === 'timber_wall') {
        const wallBody = new THREE.Mesh(new THREE.BoxGeometry(3.62, 2.35, 0.26), plasterMat);
        wallBody.position.y = 1.82;
        wallBody.castShadow = !isGhost;
        wallBody.receiveShadow = !isGhost;
        g.add(wallBody);
        for (const side of [-1, 1]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.32), darkBeamMat);
          brace.position.set(side * 0.9, 1.82, 0);
          brace.rotation.z = side * 0.62;
          g.add(brace);
        }
      } else if (type === 'window_wall') {
        for (const side of [-1.25, 1.25]) {
          const seg = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.35, 0.26), plasterMat);
          seg.position.set(side, 1.82, 0);
          seg.castShadow = !isGhost;
          g.add(seg);
        }
        const bot = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.6, 0.26), plasterMat);
        bot.position.set(0, 0.95, 0);
        g.add(bot);
        const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.26), plasterMat);
        top.position.set(0, 2.7, 0);
        g.add(top);

        windowGlowMat = new THREE.MeshStandardMaterial({
          color: '#b7dce8',
          emissive: '#ffaa44',
          emissiveIntensity: 0.15,
          roughness: 0.15,
          metalness: 0.2,
          transparent: true,
          opacity: 0.85,
        });
        const glass = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.18, 0.08), windowGlowMat);
        glass.position.set(0, 1.84, 0);
        g.add(glass);

        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 0.44), darkBeamMat);
        sill.position.set(0, 1.24, 0);
        g.add(sill);
        const mullV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.16), darkBeamMat);
        mullV.position.set(0, 1.84, 0);
        g.add(mullV);
        const mullH = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.08, 0.16), darkBeamMat);
        mullH.position.set(0, 1.84, 0);
        g.add(mullH);
      } else {
        for (const side of [-1.28, 1.28]) {
          const baseSide = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.65, 0.34), stoneMat);
          baseSide.position.set(side, 0.325, 0);
          g.add(baseSide);
          const upperSide = new THREE.Mesh(new THREE.BoxGeometry(1.12, 2.35, 0.26), plasterMat);
          upperSide.position.set(side, 1.82, 0);
          upperSide.castShadow = !isGhost;
          g.add(upperSide);
        }
        const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.72, 0.28), plasterMat);
        lintel.position.set(0, 2.64, 0);
        g.add(lintel);

        doorPivot = new THREE.Group();
        doorPivot.position.set(-0.68, 0, 0);
        const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.24, 0.12), woodMat);
        doorLeaf.position.set(0.66, 1.12, 0);
        doorLeaf.castShadow = !isGhost;
        doorPivot.add(doorLeaf);
        const handle = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), ironMat);
        handle.position.set(1.14, 1.08, 0.09);
        doorPivot.add(handle);
        const handleBack = handle.clone();
        handleBack.position.z = -0.09;
        doorPivot.add(handleBack);
        g.add(doorPivot);
      }
    } else if (type === 'gable_roof' || type === 'slate_roof') {
      const mat = type === 'slate_roof' ? slateRoofMat : cedarRoofMat;
      const slopeL = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.2, 3.15), mat);
      slopeL.position.set(0, 1.05, -1.12);
      slopeL.rotation.x = -0.68;
      slopeL.castShadow = !isGhost;
      g.add(slopeL);

      const slopeR = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.2, 3.15), mat);
      slopeR.position.set(0, 1.05, 1.12);
      slopeR.rotation.x = 0.68;
      slopeR.castShadow = !isGhost;
      g.add(slopeR);

      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4.55, 8), darkBeamMat);
      ridge.rotation.z = Math.PI / 2;
      ridge.position.set(0, 2.04, 0);
      g.add(ridge);

      const gableShape = new THREE.Shape();
      gableShape.moveTo(-2.05, 0);
      gableShape.lineTo(2.05, 0);
      gableShape.lineTo(0, 1.98);
      gableShape.closePath();
      const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.16, bevelEnabled: false });
      gableGeo.rotateY(Math.PI / 2);
      for (const sx of [-2.02, 1.86]) {
        const gable = new THREE.Mesh(gableGeo, plasterMat);
        gable.position.set(sx, 0.05, 0);
        g.add(gable);
      }
    } else if (type === 'column') {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.4, 0.56), stoneMat);
      plinth.position.y = 0.2;
      g.add(plinth);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 2.6, 10), darkBeamMat);
      shaft.position.y = 1.6;
      shaft.castShadow = !isGhost;
      g.add(shaft);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.24, 0.54), darkBeamMat);
      cap.position.y = 2.98;
      g.add(cap);
    } else if (type === 'balcony') {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.22, 2.1), woodMat);
      deck.position.y = 0.11;
      deck.castShadow = !isGhost;
      g.add(deck);
      for (const px of [-1.85, -0.6, 0.6, 1.85]) {
        const baluster = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.05, 7), darkBeamMat);
        baluster.position.set(px, 0.62, 0.95);
        g.add(baluster);
      }
      const railFront = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.1, 0.12), darkBeamMat);
      railFront.position.set(0, 1.12, 0.95);
      g.add(railFront);
      for (const sx of [-1.92, 1.92]) {
        const railSide = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 2.1), darkBeamMat);
        railSide.position.set(sx, 1.12, 0);
        g.add(railSide);
      }
    } else if (type === 'wood_stairs') {
      for (let i = 0; i < 5; i++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 0.56), woodMat);
        step.position.set(0, 0.11 + i * 0.24, -1.1 + i * 0.52);
        step.castShadow = !isGhost;
        g.add(step);
      }
      for (const side of [-1.02, 1.02]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 2.95), darkBeamMat);
        rail.position.set(side, 1.18, 0);
        rail.rotation.x = -0.43;
        g.add(rail);
      }
    } else {
      // Lantern post
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 3.1, 8), ironMat);
      pole.position.y = 1.55;
      pole.castShadow = !isGhost;
      g.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.07, 0.07), ironMat);
      arm.position.set(0.3, 3.02, 0);
      g.add(arm);
      const bulb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22, 1),
        new THREE.MeshStandardMaterial({ color: '#ffebb3', emissive: '#ff9d2e', emissiveIntensity: 1.6 }),
      );
      bulb.position.set(0.58, 2.75, 0);
      g.add(bulb);
      if (!isGhost) {
        nightLight = new THREE.PointLight('#ffaa44', 0.4, 20, 1.5);
        nightLight.position.set(0.58, 2.7, 0);
        g.add(nightLight);
      }
    }

    if (isGhost) {
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.material = this.ghostMatValid;
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });
    }

    return { mesh: g, doorPivot, flameMeshes, nightLight, windowGlowMat };
  }

  public canAfford(type: BuildingPieceType, inventory: InventoryMap): boolean {
    if (this.movingPieceData) return true; // Moving an existing owned piece is free!
    const entry = this.getCatalogEntry(type);
    for (const [res, amt] of Object.entries(entry.cost)) {
      if ((inventory[res as keyof InventoryMap] ?? 0) < (amt ?? 0)) return false;
    }
    return true;
  }

  /** Checks collision overlap with existing identical/blocking structures & cottages */
  private hasPlacementOverlap(tx: number, ty: number, tz: number): boolean {
    // Prevent placing inside Hero Cottage
    if (Math.hypot(tx - this.terrain.cottageCenter.x, tz - this.terrain.cottageCenter.y) < 5.5) return true;
    for (const p of this.placed) {
      const sameType = p.data.type === this.selectedType;
      const dx = p.data.position.x - tx;
      const dy = p.data.position.y - ty;
      const dz = p.data.position.z - tz;
      if (sameType && Math.hypot(dx, dz) < 0.8 && Math.abs(dy) < 0.8) return true;
    }
    return false;
  }

  public updateGhost(playerPos: THREE.Vector3, playerYaw: number, inventory: InventoryMap): void {
    if (!this.isBuildMode || !this.ghostGroup) return;

    const dist = 5.0;
    let tx = playerPos.x + Math.sin(playerYaw) * dist;
    let tz = playerPos.z + Math.cos(playerYaw) * dist;
    let ty = this.terrain.getWalkableHeight(tx, tz);

    if (this.snapEnabled) {
      tx = Math.round(tx / 2) * 2;
      tz = Math.round(tz / 2) * 2;
      ty = this.terrain.getWalkableHeight(tx, tz);

      // Intelligent structural snapping onto foundations, floors, and wall crowns
      for (const p of this.placed) {
        const horiz = Math.hypot(p.data.position.x - tx, p.data.position.z - tz);
        const isFoundation =
          p.data.type === 'stone_foundation' || p.data.type === 'wood_foundation' || p.data.type === 'wood_floor';
        if (
          isFoundation &&
          horiz < 2.6 &&
          this.selectedType !== 'stone_foundation' &&
          this.selectedType !== 'wood_foundation'
        ) {
          const topY = p.data.position.y + (p.data.type === 'wood_floor' ? 0.22 : 0.68);
          ty = Math.max(ty, topY);
        }
        const isWall =
          p.data.type === 'timber_wall' ||
          p.data.type === 'stone_wall' ||
          p.data.type === 'window_wall' ||
          p.data.type === 'door_wall';
        if (
          (this.selectedType === 'gable_roof' || this.selectedType === 'slate_roof' || this.selectedType === 'balcony') &&
          isWall &&
          horiz < 2.8
        ) {
          ty = Math.max(ty, p.data.position.y + 3.05);
        }
      }
    }

    this.ghostPosition.set(tx, ty, tz);
    this.ghostGroup.position.copy(this.ghostPosition);
    this.ghostGroup.rotation.y = this.rotationY;

    this.indicatorRing.position.set(tx, ty + 0.08, tz);
    const affordable = this.canAfford(this.selectedType, inventory);
    const aboveWater = ty >= WATER_LEVEL - 0.15;
    const overlap = this.hasPlacementOverlap(tx, ty, tz);
    this.ghostValid = affordable && aboveWater && !overlap;

    const mat = this.ghostValid ? this.ghostMatValid : this.ghostMatInvalid;
    (this.indicatorRing.material as THREE.MeshBasicMaterial).color.set(this.ghostValid ? '#46f0a5' : '#f25555');
    this.ghostGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.material = mat;
    });
  }

  public tryPlaceCurrent(
    ownerId: string,
    inventory: InventoryMap,
  ): { ok: boolean; piece?: BuildingPieceData; moved?: boolean; reason?: string } {
    if (!this.isBuildMode) return { ok: false, reason: 'Modo de construção inativo.' };
    if (!this.canAfford(this.selectedType, inventory)) {
      return { ok: false, reason: 'Recursos insuficientes para esta peça.' };
    }
    if (!this.ghostValid) {
      return { ok: false, reason: 'Posição bloqueada ou sobre água profunda.' };
    }

    const wasMoving = Boolean(this.movingPieceData);
    if (!wasMoving) {
      const entry = this.getCatalogEntry(this.selectedType);
      for (const [res, amt] of Object.entries(entry.cost)) {
        const k = res as keyof InventoryMap;
        inventory[k] = Math.max(0, (inventory[k] ?? 0) - (amt ?? 0));
      }
    }

    const piece: BuildingPieceData = {
      id: this.movingPieceData?.id ?? `bld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: this.selectedType,
      position: {
        x: Number(this.ghostPosition.x.toFixed(2)),
        y: Number(this.ghostPosition.y.toFixed(2)),
        z: Number(this.ghostPosition.z.toFixed(2)),
      },
      rotationY: Number(this.rotationY.toFixed(3)),
      ownerId: this.movingPieceData?.ownerId ?? ownerId,
      doorOpen: this.movingPieceData?.doorOpen ?? false,
    };

    this.movingPieceData = null;
    this.addPieceFromData(piece);
    return { ok: true, piece, moved: wasMoving };
  }

  public addPieceFromData(data: BuildingPieceData): void {
    if (this.placed.some((p) => p.data.id === data.id)) return;
    const built = this.createPieceMesh(data.type, false);
    built.mesh.position.set(data.position.x, data.position.y, data.position.z);
    built.mesh.rotation.y = data.rotationY;
    this.group.add(built.mesh);

    this.placed.push({
      data: { ...data },
      mesh: built.mesh,
      doorPivot: built.doorPivot,
      doorAngle: data.doorOpen ? Math.PI * 0.58 : 0,
      flameMeshes: built.flameMeshes,
      nightLight: built.nightLight,
      windowGlowMat: built.windowGlowMat,
    });
  }

  public removeNearestPiece(playerPos: THREE.Vector3, maxDist = 6.5): BuildingPieceData | null {
    let bestIdx = -1;
    let bestDist = maxDist;
    for (let i = 0; i < this.placed.length; i++) {
      const p = this.placed[i].data.position;
      const d = Math.hypot(p.x - playerPos.x, p.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return null;
    const [removed] = this.placed.splice(bestIdx, 1);
    this.group.remove(removed.mesh);
    return removed.data;
  }

  public removePieceById(pieceId: string): void {
    const idx = this.placed.findIndex((p) => p.data.id === pieceId);
    if (idx === -1) return;
    const [removed] = this.placed.splice(idx, 1);
    this.group.remove(removed.mesh);
  }

  public findNearestInteractive(playerPos: THREE.Vector3, maxDist = 4.2): PlacedBuilding | null {
    let best: PlacedBuilding | null = null;
    let bestDist = maxDist;
    for (const p of this.placed) {
      const entry = this.getCatalogEntry(p.data.type);
      if (!entry.interactiveLabel) continue;
      const d = Math.hypot(p.data.position.x - playerPos.x, p.data.position.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  public toggleDoor(pieceId: string, forceState?: boolean): boolean | null {
    const b = this.placed.find((p) => p.data.id === pieceId);
    if (!b || !b.doorPivot) return null;
    b.data.doorOpen = forceState !== undefined ? forceState : !b.data.doorOpen;
    return b.data.doorOpen;
  }

  public exportData(): BuildingPieceData[] {
    return this.placed.map((p) => ({ ...p.data }));
  }

  public loadAll(pieces: BuildingPieceData[]): void {
    for (const p of this.placed) this.group.remove(p.mesh);
    this.placed.length = 0;
    for (const data of pieces) this.addPieceFromData(data);
  }

  /** Seeds a welcoming lantern post & starter garden bench at the player's build meadow */
  public seedStarterPlot(): void {
    if (this.placed.length > 0) return;
    const lx = 18.5;
    const lz = 9.5;
    this.addPieceFromData({
      id: 'starter_lantern_meadow',
      type: 'lantern_post',
      position: { x: lx, y: this.terrain.getHeight(lx, lz), z: lz },
      rotationY: -0.6,
      ownerId: 'world',
    });
  }

  public update(dt: number, elapsed: number, nightFactor: number): void {
    for (const b of this.placed) {
      if (b.doorPivot) {
        const target = b.data.doorOpen ? Math.PI * 0.58 : 0;
        b.doorAngle += (target - b.doorAngle) * Math.min(1, dt * 7);
        b.doorPivot.rotation.y = b.doorAngle;
      }
      if (b.flameMeshes) {
        b.flameMeshes.forEach((f, idx) => {
          const flick = 0.85 + Math.sin(elapsed * 12 + idx * 3.1) * 0.18;
          f.scale.set(0.95 + Math.cos(elapsed * 9) * 0.08, flick, 0.95);
        });
        if (b.nightLight) {
          b.nightLight.intensity = 2.3 + nightFactor * 2.2 + Math.sin(elapsed * 14) * 0.35;
        }
      } else if (b.nightLight) {
        b.nightLight.intensity = nightFactor * 3.2;
      }
      if (b.windowGlowMat) {
        b.windowGlowMat.emissiveIntensity = 0.08 + nightFactor * 1.15;
      }
    }
  }
}
