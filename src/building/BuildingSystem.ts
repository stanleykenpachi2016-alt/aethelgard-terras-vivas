import * as THREE from 'three';
import {
  BUILDING_CATALOG,
  BuildingCatalogEntry,
  BuildingPieceData,
  BuildingPieceType,
  InventoryMap,
} from '@shared/protocol';
import { getProceduralTextures } from '../core/Textures';
import { WATER_LEVEL, WorldTerrain } from '../world/WorldTerrain';

interface PlacedBuilding {
  data: BuildingPieceData;
  mesh: THREE.Group;
  doorPivot?: THREE.Group;
  doorAngle: number;
  flameMeshes?: THREE.Object3D[];
  nightLight?: THREE.PointLight;
  windowGlowMat?: THREE.MeshStandardMaterial;
}

/**
 * Modular architectural construction system (ZERO Minecraft cubes).
 * Supports 13 fantasy timber-frame, stonework, shingled roof, and interactive furniture pieces
 * with real-time placement holograms, socket snapping, rotation, demolition, doors, beds, and campfires.
 */
export class BuildingSystem {
  public readonly group = new THREE.Group();
  public readonly placed: PlacedBuilding[] = [];

  public isBuildMode = false;
  public isDemolishMode = false;
  public snapEnabled = true;
  public selectedType: BuildingPieceType = 'stone_foundation';
  public rotationY = 0;

  private ghostGroup: THREE.Group | null = null;
  private ghostValid = false;
  private ghostPosition = new THREE.Vector3();
  private ghostMatValid: THREE.MeshStandardMaterial;
  private ghostMatInvalid: THREE.MeshStandardMaterial;

  constructor(private readonly terrain: WorldTerrain) {
    this.group.name = 'ModularBuildingSystem';
    this.ghostMatValid = new THREE.MeshStandardMaterial({
      color: '#46f0a5',
      emissive: '#1ea36d',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.ghostMatInvalid = new THREE.MeshStandardMaterial({
      color: '#f25555',
      emissive: '#a82222',
      emissiveIntensity: 0.55,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
  }

  public getCatalogEntry(type: BuildingPieceType): BuildingCatalogEntry {
    return BUILDING_CATALOG.find((c) => c.type === type) ?? BUILDING_CATALOG[0];
  }

  public setBuildMode(enabled: boolean): void {
    this.isBuildMode = enabled;
    if (!enabled) {
      this.isDemolishMode = false;
      this.clearGhost();
    } else {
      this.rebuildGhost();
    }
  }

  public selectPiece(type: BuildingPieceType): void {
    this.selectedType = type;
    this.isDemolishMode = false;
    if (this.isBuildMode) this.rebuildGhost();
  }

  public rotatePiece(step = Math.PI / 4): void {
    this.rotationY = (this.rotationY + step) % (Math.PI * 2);
  }

  public toggleSnap(): boolean {
    this.snapEnabled = !this.snapEnabled;
    return this.snapEnabled;
  }

  private clearGhost(): void {
    if (this.ghostGroup) {
      this.group.remove(this.ghostGroup);
      this.ghostGroup = null;
    }
  }

  private rebuildGhost(): void {
    this.clearGhost();
    if (!this.isBuildMode || this.isDemolishMode) return;
    const built = this.createPieceMesh(this.selectedType, true);
    this.ghostGroup = built.mesh;
    this.group.add(this.ghostGroup);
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

    const woodMat = new THREE.MeshStandardMaterial({ map: textures.woodPlank, roughness: 0.82 });
    const darkBeamMat = new THREE.MeshStandardMaterial({ map: textures.bark, color: '#533926', roughness: 0.9 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: textures.stoneMasonry, roughness: 0.9 });
    const plasterMat = new THREE.MeshStandardMaterial({ map: textures.plaster, roughness: 0.86 });
    const roofMat = new THREE.MeshStandardMaterial({ map: textures.roofShingle, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#3b4047', roughness: 0.42, metalness: 0.78 });

    let doorPivot: THREE.Group | undefined;
    let flameMeshes: THREE.Object3D[] | undefined;
    let nightLight: THREE.PointLight | undefined;
    let windowGlowMat: THREE.MeshStandardMaterial | undefined;

    if (type === 'stone_foundation') {
      // Tapered stonework plinth with oak deck border (levels uneven slopes naturally)
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.8, 4.0), stoneMat);
      base.position.y = -0.35;
      base.castShadow = !isGhost;
      base.receiveShadow = !isGhost;
      g.add(base);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.16, 4.12), woodMat);
      deck.position.y = 0.6;
      deck.receiveShadow = !isGhost;
      g.add(deck);
    } else if (type === 'wood_floor') {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.22, 4.0), woodMat);
      floor.position.y = 0.11;
      floor.receiveShadow = !isGhost;
      floor.castShadow = !isGhost;
      g.add(floor);
      for (const s of [-1.92, 1.92]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.25, 0.14), darkBeamMat);
        trim.position.set(0, 0.12, s);
        g.add(trim);
      }
    } else if (type === 'timber_wall' || type === 'window_wall' || type === 'door_wall') {
      // Stone wainscot + half-timbered plaster fantasy architecture
      const wainscot = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.65, 0.34), stoneMat);
      wainscot.position.y = 0.325;
      wainscot.castShadow = !isGhost;
      wainscot.receiveShadow = !isGhost;
      if (type !== 'door_wall') g.add(wainscot);

      // Corner & top oak beams
      for (const sx of [-1.9, 1.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.38), darkBeamMat);
        post.position.set(sx, 1.55, 0);
        post.castShadow = !isGhost;
        g.add(post);
      }
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.24, 0.4), darkBeamMat);
      topBeam.position.set(0, 3.05, 0);
      topBeam.castShadow = !isGhost;
      g.add(topBeam);

      if (type === 'timber_wall') {
        const wallBody = new THREE.Mesh(new THREE.BoxGeometry(3.62, 2.35, 0.26), plasterMat);
        wallBody.position.y = 1.82;
        wallBody.castShadow = !isGhost;
        wallBody.receiveShadow = !isGhost;
        g.add(wallBody);
        // Decorative diagonal half-timber braces
        for (const side of [-1, 1]) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.8, 0.32), darkBeamMat);
          brace.position.set(side * 0.9, 1.82, 0);
          brace.rotation.z = side * 0.62;
          g.add(brace);
        }
      } else if (type === 'window_wall') {
        // Plaster segments around recessed mullioned fantasy window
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

        // Glowing warm glass pane + wooden sill & mullions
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
        // Doorway wall with real hinged interactive door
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
    } else if (type === 'pitched_roof') {
      // Sloped gable shingle roof with projecting eaves & ridge timber
      const slopeLen = 3.15;
      const slopeL = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.2, slopeLen), roofMat);
      slopeL.position.set(0, 1.05, -1.12);
      slopeL.rotation.x = -0.68;
      slopeL.castShadow = !isGhost;
      slopeL.receiveShadow = !isGhost;
      g.add(slopeL);

      const slopeR = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.2, slopeLen), roofMat);
      slopeR.position.set(0, 1.05, 1.12);
      slopeR.rotation.x = 0.68;
      slopeR.castShadow = !isGhost;
      slopeR.receiveShadow = !isGhost;
      g.add(slopeR);

      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 4.55, 8), darkBeamMat);
      ridge.rotation.z = Math.PI / 2;
      ridge.position.set(0, 2.04, 0);
      g.add(ridge);

      // Triangular gable end infill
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
    } else if (type === 'wood_stairs') {
      for (let i = 0; i < 5; i++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 0.56), woodMat);
        step.position.set(0, 0.11 + i * 0.24, -1.1 + i * 0.52);
        step.castShadow = !isGhost;
        step.receiveShadow = !isGhost;
        g.add(step);
      }
      for (const side of [-1.02, 1.02]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 2.95), darkBeamMat);
        rail.position.set(side, 1.18, 0);
        rail.rotation.x = -0.43;
        g.add(rail);
      }
    } else if (type === 'fence') {
      for (const px of [-1.6, 0, 1.6]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 1.15, 7), darkBeamMat);
        post.position.set(px, 0.57, 0);
        post.castShadow = !isGhost;
        g.add(post);
      }
      for (const ry of [0.42, 0.84]) {
        const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 3.55, 7), woodMat);
        rail.rotation.z = Math.PI / 2;
        rail.position.set(0, ry, 0);
        g.add(rail);
      }
    } else if (type === 'bed') {
      const quiltMat = new THREE.MeshStandardMaterial({ color: '#9c3430', roughness: 0.85 });
      const pillowMat = new THREE.MeshStandardMaterial({ color: '#f3ece0', roughness: 0.8 });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.34, 2.15), darkBeamMat);
      frame.position.y = 0.32;
      frame.castShadow = !isGhost;
      g.add(frame);
      const headboard = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 0.14), darkBeamMat);
      headboard.position.set(0, 0.62, -1.04);
      g.add(headboard);
      const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 1.95), pillowMat);
      mattress.position.y = 0.56;
      g.add(mattress);
      const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.26, 1.38), quiltMat);
      quilt.position.set(0, 0.58, 0.28);
      g.add(quilt);
      const pillow = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.65, 6, 8), pillowMat);
      pillow.rotation.z = Math.PI / 2;
      pillow.position.set(0, 0.74, -0.68);
      g.add(pillow);
    } else if (type === 'campfire') {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneMat);
        rock.position.set(Math.cos(a) * 0.62, 0.14, Math.sin(a) * 0.62);
        rock.scale.set(1.1, 0.72, 1.0);
        g.add(rock);
      }
      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.95, 7), darkBeamMat);
        log.rotation.set(0.45, (i * Math.PI) / 3, 1.15);
        log.position.y = 0.2;
        g.add(log);
      }
      flameMeshes = [];
      const f1 = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.82, 7),
        new THREE.MeshStandardMaterial({ color: '#ff8a1f', emissive: '#ff5500', emissiveIntensity: 1.8, transparent: true, opacity: 0.9 }),
      );
      f1.position.y = 0.5;
      g.add(f1);
      flameMeshes.push(f1);

      const f2 = new THREE.Mesh(
        new THREE.ConeGeometry(0.17, 0.58, 6),
        new THREE.MeshStandardMaterial({ color: '#ffe066', emissive: '#ffaa11', emissiveIntensity: 2.2 }),
      );
      f2.position.set(0.05, 0.42, -0.04);
      g.add(f2);
      flameMeshes.push(f2);

      if (!isGhost) {
        nightLight = new THREE.PointLight('#ff8f32', 2.6, 18, 1.5);
        nightLight.position.y = 0.95;
        g.add(nightLight);
      }
    } else if (type === 'table_chair') {
      // Rustic oak dining table + sculpted chair
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.72, 0.1, 14), woodMat);
      top.position.y = 0.85;
      top.castShadow = !isGhost;
      g.add(top);
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 0.82, 8), darkBeamMat);
      ped.position.y = 0.42;
      g.add(ped);
      // Chair
      const chair = new THREE.Group();
      chair.position.set(0, 0, 1.05);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.52), woodMat);
      seat.position.y = 0.48;
      chair.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.58, 0.07), darkBeamMat);
      back.position.set(0, 0.78, 0.23);
      chair.add(back);
      for (const [cx, cz] of [[-0.22, -0.2], [0.22, -0.2], [-0.22, 0.2], [0.22, 0.2]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.48, 6), darkBeamMat);
        leg.position.set(cx, 0.24, cz);
        chair.add(leg);
      }
      g.add(chair);
    } else if (type === 'lantern_post') {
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
    } else {
      // Storage Chest
      const chestBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.54, 0.72), woodMat);
      chestBase.position.y = 0.27;
      chestBase.castShadow = !isGhost;
      g.add(chestBase);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.18, 10, 1, false, 0, Math.PI), darkBeamMat);
      lid.rotation.z = Math.PI / 2;
      lid.position.y = 0.54;
      g.add(lid);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.08), ironMat);
      clasp.position.set(0, 0.5, 0.37);
      g.add(clasp);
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
    const entry = this.getCatalogEntry(type);
    for (const [res, amt] of Object.entries(entry.cost)) {
      if ((inventory[res as keyof InventoryMap] ?? 0) < (amt ?? 0)) return false;
    }
    return true;
  }

  /** Computes snapped or free placement position directly in front of player */
  public updateGhost(playerPos: THREE.Vector3, playerYaw: number, inventory: InventoryMap): void {
    if (!this.isBuildMode || this.isDemolishMode || !this.ghostGroup) return;

    const dist = 5.0;
    let tx = playerPos.x + Math.sin(playerYaw) * dist;
    let tz = playerPos.z + Math.cos(playerYaw) * dist;
    let ty = this.terrain.getHeight(tx, tz);

    if (this.snapEnabled) {
      // Snap to clean 2m architectural grid or elevate walls/roofs atop nearby foundations/walls
      tx = Math.round(tx / 2) * 2;
      tz = Math.round(tz / 2) * 2;
      ty = this.terrain.getHeight(tx, tz);

      // Snap onto existing foundations / floors / walls for effortless cozy cottage building
      for (const p of this.placed) {
        const horiz = Math.hypot(p.data.position.x - tx, p.data.position.z - tz);
        if (
          (p.data.type === 'stone_foundation' || p.data.type === 'wood_floor') &&
          horiz < 2.6 &&
          this.selectedType !== 'stone_foundation'
        ) {
          const topY = p.data.position.y + (p.data.type === 'stone_foundation' ? 0.68 : 0.22);
          ty = Math.max(ty, topY);
        }
        if (
          this.selectedType === 'pitched_roof' &&
          (p.data.type === 'timber_wall' || p.data.type === 'window_wall' || p.data.type === 'door_wall') &&
          horiz < 2.8
        ) {
          ty = Math.max(ty, p.data.position.y + 3.05);
        }
      }
    }

    this.ghostPosition.set(tx, ty, tz);
    this.ghostGroup.position.copy(this.ghostPosition);
    this.ghostGroup.rotation.y = this.rotationY;

    const affordable = this.canAfford(this.selectedType, inventory);
    const aboveWater = ty >= WATER_LEVEL - 0.25;
    this.ghostValid = affordable && aboveWater;

    const mat = this.ghostValid ? this.ghostMatValid : this.ghostMatInvalid;
    this.ghostGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.material = mat;
    });
  }

  public tryPlaceCurrent(
    ownerId: string,
    inventory: InventoryMap,
  ): { ok: boolean; piece?: BuildingPieceData; reason?: string } {
    if (!this.isBuildMode || this.isDemolishMode) return { ok: false, reason: 'Modo de construção inativo.' };
    if (!this.canAfford(this.selectedType, inventory)) {
      return { ok: false, reason: 'Recursos insuficientes para esta peça.' };
    }
    if (!this.ghostValid) {
      return { ok: false, reason: 'Posição inválida (não é possível construir em água profunda).' };
    }

    const entry = this.getCatalogEntry(this.selectedType);
    for (const [res, amt] of Object.entries(entry.cost)) {
      const k = res as keyof InventoryMap;
      inventory[k] = Math.max(0, (inventory[k] ?? 0) - (amt ?? 0));
    }

    const piece: BuildingPieceData = {
      id: `bld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: this.selectedType,
      position: {
        x: Number(this.ghostPosition.x.toFixed(2)),
        y: Number(this.ghostPosition.y.toFixed(2)),
        z: Number(this.ghostPosition.z.toFixed(2)),
      },
      rotationY: Number(this.rotationY.toFixed(3)),
      ownerId,
      doorOpen: false,
    };

    this.addPieceFromData(piece);
    return { ok: true, piece };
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

  public removeNearestPiece(playerPos: THREE.Vector3, maxDist = 6.2): BuildingPieceData | null {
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

  /** Places a welcoming starter hearth & lantern near the lakeside meadow if world is fresh */
  public seedStarterCamp(): void {
    if (this.placed.length > 0) return;
    const cx = 21;
    const cz = 25;
    this.addPieceFromData({
      id: 'starter_campfire',
      type: 'campfire',
      position: { x: cx, y: this.terrain.getHeight(cx, cz), z: cz },
      rotationY: 0,
      ownerId: 'world',
    });
    const lx = 18.5;
    const lz = 23.2;
    this.addPieceFromData({
      id: 'starter_lantern',
      type: 'lantern_post',
      position: { x: lx, y: this.terrain.getHeight(lx, lz), z: lz },
      rotationY: 0.7,
      ownerId: 'world',
    });
  }

  public update(dt: number, elapsed: number, nightFactor: number): void {
    for (const b of this.placed) {
      // Smooth hinged door rotation
      if (b.doorPivot) {
        const target = b.data.doorOpen ? Math.PI * 0.58 : 0;
        b.doorAngle += (target - b.doorAngle) * Math.min(1, dt * 7);
        b.doorPivot.rotation.y = b.doorAngle;
      }
      // Flickering campfire flames & warm hearth light
      if (b.flameMeshes) {
        b.flameMeshes.forEach((f, idx) => {
          const flick = 0.85 + Math.sin(elapsed * 12 + idx * 3.1) * 0.18;
          f.scale.set(0.95 + Math.cos(elapsed * 9) * 0.08, flick, 0.95);
        });
        if (b.nightLight) {
          b.nightLight.intensity = 2.1 + nightFactor * 2.2 + Math.sin(elapsed * 14) * 0.35;
        }
      } else if (b.nightLight) {
        b.nightLight.intensity = nightFactor * 3.2;
      }
      // Warm cottage window glow at dusk & night
      if (b.windowGlowMat) {
        b.windowGlowMat.emissiveIntensity = 0.08 + nightFactor * 1.15;
      }
    }
  }
}
