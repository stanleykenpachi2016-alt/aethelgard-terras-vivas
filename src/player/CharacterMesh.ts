import * as THREE from 'three';
import { HeldTool, PlayerAnimState, PlayerAppearance } from '@shared/protocol';

/**
 * Articulated stylized-realistic 3D humanoid character rig.
 * Uses smooth organic capsule/sphere/lathe silhouettes (never blocky cubes).
 * Shared by the local player, remote multiplayer avatars, and the Traveling Merchant NPC.
 */
export class CharacterMesh {
  public readonly root = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly cloakPivot = new THREE.Group();
  private readonly toolHolder = new THREE.Group();
  private readonly hairGroup = new THREE.Group();

  private skinMat!: THREE.MeshStandardMaterial;
  private hairMat!: THREE.MeshStandardMaterial;
  private eyeMat!: THREE.MeshStandardMaterial;
  private tunicMat!: THREE.MeshStandardMaterial;
  private pantsMat!: THREE.MeshStandardMaterial;
  private cloakMat!: THREE.MeshStandardMaterial;
  private bootMat!: THREE.MeshStandardMaterial;

  private torsoMesh!: THREE.Mesh;
  private skirtHem!: THREE.Mesh;
  private lanternLight: THREE.PointLight | null = null;
  private appearance: PlayerAppearance;
  private animPhase = 0;
  private gatherTimer = 0;

  constructor(initialAppearance: PlayerAppearance) {
    this.appearance = { ...initialAppearance };
    this.buildRig();
    this.applyAppearance(this.appearance);
  }

  private buildRig(): void {
    this.skinMat = new THREE.MeshStandardMaterial({ color: this.appearance.skinColor, roughness: 0.65 });
    this.hairMat = new THREE.MeshStandardMaterial({ color: this.appearance.hairColor, roughness: 0.72 });
    this.eyeMat = new THREE.MeshStandardMaterial({ color: this.appearance.eyeColor, roughness: 0.2 });
    this.tunicMat = new THREE.MeshStandardMaterial({ color: this.appearance.tunicColor, roughness: 0.75 });
    this.pantsMat = new THREE.MeshStandardMaterial({ color: this.appearance.pantsColor, roughness: 0.8 });
    this.cloakMat = new THREE.MeshStandardMaterial({
      color: this.appearance.cloakColor,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    this.bootMat = new THREE.MeshStandardMaterial({ color: '#3b281c', roughness: 0.85 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: '#5b3c24', roughness: 0.75 });
    const goldMat = new THREE.MeshStandardMaterial({ color: '#d8b25c', roughness: 0.35, metalness: 0.75 });

    this.hips.position.y = 0.92;
    this.root.add(this.hips);

    // Sculpted upper torso (tapered capsule)
    const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.36, 8, 12);
    this.torsoMesh = new THREE.Mesh(torsoGeo, this.tunicMat);
    this.torsoMesh.position.y = 0.34;
    this.torsoMesh.scale.set(1.08, 1.0, 0.76);
    this.torsoMesh.castShadow = true;
    this.torso.add(this.torsoMesh);

    // Tapered tunic hem & leather belt with gold buckle
    const hemGeo = new THREE.CylinderGeometry(0.24, 0.31, 0.24, 12);
    this.skirtHem = new THREE.Mesh(hemGeo, this.tunicMat);
    this.skirtHem.position.y = 0.06;
    this.skirtHem.scale.set(1.05, 1, 0.78);
    this.skirtHem.castShadow = true;
    this.torso.add(this.skirtHem);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.036, 6, 16), leatherMat);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.07, 0.82, 1);
    belt.position.y = 0.14;
    this.torso.add(belt);

    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.04), goldMat);
    buckle.position.set(0, 0.14, 0.21);
    this.torso.add(buckle);

    this.hips.add(this.torso);

    // Flowing fantasy cloak attached at shoulders
    this.cloakPivot.position.set(0, 0.58, -0.14);
    const cloakGeo = new THREE.CylinderGeometry(0.19, 0.44, 0.95, 10, 4, true, Math.PI * 0.65, Math.PI * 0.7);
    cloakGeo.translate(0, -0.47, 0);
    const cloakMesh = new THREE.Mesh(cloakGeo, this.cloakMat);
    cloakMesh.castShadow = true;
    this.cloakPivot.add(cloakMesh);
    this.torso.add(this.cloakPivot);

    // Neck & Head
    this.headGroup.position.set(0, 0.64, 0);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.14, 10), this.skinMat);
    neck.position.y = 0.06;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.195, 16, 14), this.skinMat);
    head.scale.set(0.95, 1.08, 0.98);
    head.position.y = 0.24;
    head.castShadow = true;
    this.headGroup.add(head);

    // Subtle sculpted nose & expressive eyes
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.06, 6), this.skinMat);
    nose.rotation.x = Math.PI * 0.45;
    nose.position.set(0, 0.22, 0.19);
    this.headGroup.add(nose);

    const scleraMat = new THREE.MeshStandardMaterial({ color: '#f7f8fa', roughness: 0.3 });
    for (const side of [-1, 1]) {
      const eyeWhite = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), scleraMat);
      eyeWhite.position.set(side * 0.068, 0.255, 0.165);
      this.headGroup.add(eyeWhite);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), this.eyeMat);
      iris.position.set(side * 0.068, 0.255, 0.186);
      this.headGroup.add(iris);

      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.045, 4, 6), this.hairMat);
      brow.rotation.z = Math.PI / 2 + side * -0.1;
      brow.position.set(side * 0.07, 0.305, 0.175);
      this.headGroup.add(brow);
    }

    this.headGroup.add(this.hairGroup);
    this.torso.add(this.headGroup);

    // Arms (organic capsules + shoulder pads + sculpted hands)
    const buildArm = (pivot: THREE.Group, side: number) => {
      pivot.position.set(side * 0.31, 0.56, 0);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), this.tunicMat);
      pivot.add(shoulder);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.26, 6, 8), this.tunicMat);
      upper.position.y = -0.17;
      upper.castShadow = true;
      pivot.add(upper);
      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.22, 6, 8), this.skinMat);
      forearm.position.y = -0.42;
      forearm.castShadow = true;
      pivot.add(forearm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), this.skinMat);
      hand.position.y = -0.57;
      pivot.add(hand);
      this.torso.add(pivot);
    };
    buildArm(this.leftArm, -1);
    buildArm(this.rightArm, 1);

    this.toolHolder.position.set(0, -0.56, 0.08);
    this.rightArm.add(this.toolHolder);

    // Legs (organic pants + sculpted fantasy boots)
    const buildLeg = (pivot: THREE.Group, side: number) => {
      pivot.position.set(side * 0.125, -0.02, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.34, 6, 10), this.pantsMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      pivot.add(thigh);
      const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.32, 6, 10), this.bootMat);
      boot.position.y = -0.62;
      boot.castShadow = true;
      pivot.add(boot);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), this.bootMat);
      foot.scale.set(0.95, 0.65, 1.55);
      foot.position.set(0, -0.82, 0.055);
      foot.castShadow = true;
      pivot.add(foot);
      this.hips.add(pivot);
    };
    buildLeg(this.leftLeg, -1);
    buildLeg(this.rightLeg, 1);
  }

  private rebuildHair(): void {
    this.hairGroup.clear();
    // Base cranial cap
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.208, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      this.hairMat,
    );
    cap.position.y = 0.255;
    cap.rotation.x = -0.18;
    cap.castShadow = true;
    this.hairGroup.add(cap);

    // Soft side bangs
    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.12, 5, 8), this.hairMat);
      bang.position.set(side * 0.15, 0.26, 0.09);
      bang.rotation.z = side * 0.22;
      this.hairGroup.add(bang);
    }

    const style = this.appearance.hairStyle;
    if (style === 'long') {
      const flow = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.32, 8, 10), this.hairMat);
      flow.scale.set(1.1, 1.0, 0.6);
      flow.position.set(0, 0.04, -0.14);
      flow.rotation.x = 0.15;
      flow.castShadow = true;
      this.hairGroup.add(flow);
    } else if (style === 'ponytail') {
      const tie = new THREE.Mesh(
        new THREE.TorusGeometry(0.055, 0.018, 6, 10),
        new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.4 }),
      );
      tie.position.set(0, 0.32, -0.19);
      this.hairGroup.add(tie);

      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.46, 10), this.hairMat);
      tail.position.set(0, 0.12, -0.25);
      tail.rotation.x = 0.28;
      tail.castShadow = true;
      this.hairGroup.add(tail);
    } else if (style === 'braids') {
      for (const side of [-1, 1]) {
        for (let b = 0; b < 4; b++) {
          const bead = new THREE.Mesh(new THREE.SphereGeometry(0.052 - b * 0.006, 8, 8), this.hairMat);
          bead.position.set(side * (0.16 + b * 0.012), 0.14 - b * 0.095, -0.04 - b * 0.02);
          this.hairGroup.add(bead);
        }
      }
    } else {
      // Short tousled locks
      for (let i = 0; i < 6; i++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.13, 6), this.hairMat);
        const a = (i / 6) * Math.PI * 2;
        tuft.position.set(Math.cos(a) * 0.11, 0.42, Math.sin(a) * 0.11);
        tuft.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
        this.hairGroup.add(tuft);
      }
    }
  }

  private rebuildTool(tool: HeldTool): void {
    this.toolHolder.clear();
    this.lanternLight = null;
    if (tool === 'none') return;

    const woodMat = new THREE.MeshStandardMaterial({ color: '#6f4c30', roughness: 0.85 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#b7c4cf', roughness: 0.3, metalness: 0.82 });

    if (tool === 'axe') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.85, 8), woodMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.z = 0.25;
      this.toolHolder.add(handle);

      const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 8, 1, false, 0, Math.PI), steelMat);
      blade.rotation.z = Math.PI / 2;
      blade.position.set(0, 0.08, 0.56);
      this.toolHolder.add(blade);
    } else if (tool === 'pickaxe') {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.88, 8), woodMat);
      handle.rotation.x = Math.PI / 2;
      handle.position.z = 0.26;
      this.toolHolder.add(handle);

      const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.52, 6), steelMat);
      head.position.set(0, 0, 0.58);
      this.toolHolder.add(head);
    } else if (tool === 'sword') {
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.24, 8), woodMat);
      hilt.rotation.x = Math.PI / 2;
      this.toolHolder.add(hilt);
      const guard = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.04, 0.04),
        new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.3, metalness: 0.8 }),
      );
      guard.position.z = 0.12;
      this.toolHolder.add(guard);
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.88, 4), steelMat);
      blade.rotation.x = Math.PI / 2;
      blade.scale.set(0.5, 1, 1.15);
      blade.position.z = 0.56;
      this.toolHolder.add(blade);
    } else if (tool === 'lantern') {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.32, 6), steelMat);
      rod.rotation.x = Math.PI / 2;
      rod.position.z = 0.14;
      this.toolHolder.add(rod);
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.12, 1),
        new THREE.MeshStandardMaterial({ color: '#9cf9ff', emissive: '#3be3ff', emissiveIntensity: 1.6 }),
      );
      orb.position.set(0, -0.08, 0.3);
      this.toolHolder.add(orb);
      this.lanternLight = new THREE.PointLight('#6ce9ff', 2.4, 16, 1.5);
      this.lanternLight.position.set(0, -0.08, 0.3);
      this.toolHolder.add(this.lanternLight);
    }
  }

  public applyAppearance(next: PlayerAppearance): void {
    this.appearance = { ...next };
    this.skinMat.color.set(next.skinColor);
    this.hairMat.color.set(next.hairColor);
    this.eyeMat.color.set(next.eyeColor);
    this.tunicMat.color.set(next.tunicColor);
    this.pantsMat.color.set(next.pantsColor);
    this.cloakMat.color.set(next.cloakColor);
    this.cloakPivot.visible = next.cloakEnabled;

    // Body silhouette proportions
    if (next.body === 'feminine') {
      this.torsoMesh.scale.set(0.92, 0.98, 0.72);
      this.skirtHem.scale.set(1.16, 1.15, 0.92);
      this.root.scale.set(0.95, 0.97, 0.95);
    } else if (next.body === 'masculine') {
      this.torsoMesh.scale.set(1.18, 1.04, 0.84);
      this.skirtHem.scale.set(1.0, 0.92, 0.78);
      this.root.scale.set(1.03, 1.03, 1.03);
    } else {
      this.torsoMesh.scale.set(1.06, 1.0, 0.78);
      this.skirtHem.scale.set(1.04, 1.0, 0.8);
      this.root.scale.set(1, 1, 1);
    }

    this.rebuildHair();
    this.rebuildTool(next.heldTool);
  }

  public triggerGatherSwing(): void {
    this.gatherTimer = 0.45;
  }

  public updateAnimation(dt: number, state: PlayerAnimState, nightFactor = 0): void {
    if (this.lanternLight) {
      this.lanternLight.intensity = 1.4 + nightFactor * 2.4;
    }

    if (this.gatherTimer > 0) {
      this.gatherTimer = Math.max(0, this.gatherTimer - dt);
    }

    const speed = state === 'run' ? 11.5 : state === 'walk' ? 7.2 : state === 'swim' ? 5.2 : 2.2;
    this.animPhase += dt * speed;
    const s = Math.sin(this.animPhase);
    const c = Math.cos(this.animPhase);

    // Smooth defaults
    this.hips.position.y = 0.92;
    this.hips.rotation.set(0, 0, 0);
    this.torso.rotation.set(0, 0, 0);
    this.headGroup.rotation.set(0, 0, 0);

    if (state === 'idle') {
      this.hips.position.y = 0.92 + Math.sin(this.animPhase * 0.7) * 0.015;
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      this.leftArm.rotation.x = Math.sin(this.animPhase * 0.7) * 0.06;
      this.rightArm.rotation.x = -Math.sin(this.animPhase * 0.7) * 0.06;
      this.cloakPivot.rotation.x = 0.08 + Math.sin(this.animPhase * 0.6) * 0.03;
    } else if (state === 'walk' || state === 'run') {
      const amp = state === 'run' ? 0.78 : 0.48;
      this.hips.position.y = 0.92 + Math.abs(c) * (state === 'run' ? 0.08 : 0.04);
      this.torso.rotation.x = state === 'run' ? 0.16 : 0.05;
      this.leftLeg.rotation.x = s * amp;
      this.rightLeg.rotation.x = -s * amp;
      this.leftArm.rotation.x = -s * amp * 0.9;
      this.rightArm.rotation.x = s * amp * 0.9;
      this.cloakPivot.rotation.x = (state === 'run' ? 0.45 : 0.2) + Math.abs(s) * 0.12;
    } else if (state === 'jump') {
      this.leftLeg.rotation.x = 0.35;
      this.rightLeg.rotation.x = -0.28;
      this.leftArm.rotation.x = -0.55;
      this.rightArm.rotation.x = -0.55;
      this.cloakPivot.rotation.x = 0.55;
    } else if (state === 'swim') {
      this.torso.rotation.x = 0.55;
      this.leftArm.rotation.x = -0.8 + s * 0.6;
      this.rightArm.rotation.x = -0.8 - s * 0.6;
      this.leftLeg.rotation.x = 0.4 + s * 0.35;
      this.rightLeg.rotation.x = 0.4 - s * 0.35;
      this.cloakPivot.rotation.x = 0.6;
    } else if (state === 'sit') {
      this.hips.position.y = 0.56;
      this.leftLeg.rotation.x = -1.35;
      this.rightLeg.rotation.x = -1.35;
      this.leftArm.rotation.x = -0.35;
      this.rightArm.rotation.x = -0.35;
    } else if (state === 'sleep') {
      this.hips.position.y = 0.35;
      this.hips.rotation.x = -Math.PI / 2;
      this.leftArm.rotation.x = 0.1;
      this.rightArm.rotation.x = 0.1;
    }

    // Overlay gathering / chopping swing
    if (this.gatherTimer > 0) {
      const p = 1 - this.gatherTimer / 0.45;
      const swing = Math.sin(p * Math.PI * 1.15) * 1.45;
      this.rightArm.rotation.x = -1.3 + swing;
      this.torso.rotation.y = Math.sin(p * Math.PI) * 0.25;
    }
  }
}
