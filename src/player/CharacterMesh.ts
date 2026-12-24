import * as THREE from 'three';
import { HeroModelId, PlayerAnimState, PlayerAppearance } from '@shared/protocol';
import { AssetKey, AssetLibrary } from '../core/AssetLibrary';

const MODEL_TO_ASSET: Record<HeroModelId, AssetKey> = {
  paladin: 'char_paladin',
  ranger: 'char_ranger',
  mage: 'char_mage',
};

/**
 * Commercial-Grade Stylized Fantasy Humanoid Character (~14,000 smooth PBR triangles).
 * Powered by Mixamo skeletal rigs (Paladin, Ranger, Mage) with full face/hands/cloth anatomy,
 * real AnimationMixer crossFadeTo blending across Idle, Walk, Run, Jump, Action, Wave clips,
 * and a soft Ambient Occlusion ground contact shadow.
 */
export class CharacterMesh {
  public readonly root = new THREE.Group();
  private readonly modelHolder = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private currentClipKey = '';
  private appearance: PlayerAppearance;
  private oneShotTimer = 0;

  constructor(
    private readonly assets: AssetLibrary,
    initialAppearance: PlayerAppearance,
    private readonly fixedAssetKey?: AssetKey,
  ) {
    this.appearance = { ...initialAppearance };
    this.root.add(this.assets.createContactShadow(0.72));
    this.root.add(this.modelHolder);
    this.rebuildModel();
  }

  private resolveClip(names: string[]): THREE.AnimationAction | null {
    for (const candidate of names) {
      const exact = this.actions.get(candidate.toLowerCase());
      if (exact) return exact;
      for (const [k, act] of this.actions.entries()) {
        if (k.includes(candidate.toLowerCase())) return act;
      }
    }
    return this.actions.values().next().value ?? null;
  }

  private rebuildModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions.clear();
    this.activeAction = null;
    this.currentClipKey = '';
    this.modelHolder.clear();

    const assetKey = this.fixedAssetKey ?? MODEL_TO_ASSET[this.appearance.model] ?? 'char_paladin';
    const inst = this.assets.instantiate(assetKey);

    const tunicTint = new THREE.Color(this.appearance.tunicTint || '#ffffff');
    const applyTint = this.appearance.tunicTint && this.appearance.tunicTint.toLowerCase() !== '#ffffff';
    if (applyTint) {
      inst.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const cloned = mats.map((m) => {
            if (m instanceof THREE.MeshStandardMaterial) {
              const c = m.clone();
              c.color.lerp(tunicTint, 0.35);
              return c;
            }
            return m;
          });
          obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
        }
      });
    }

    this.modelHolder.add(inst.root);
    this.mixer = new THREE.AnimationMixer(inst.root);
    for (const clip of inst.animations) {
      const act = this.mixer.clipAction(clip);
      this.actions.set(clip.name.toLowerCase(), act);
    }

    this.playClip('idle', 0);
  }

  public applyAppearance(next: PlayerAppearance): void {
    const modelChanged =
      next.model !== this.appearance.model ||
      next.tunicTint !== this.appearance.tunicTint ||
      next.accentTint !== this.appearance.accentTint;
    this.appearance = { ...next };
    if (modelChanged && !this.fixedAssetKey) {
      this.rebuildModel();
    }
  }

  private playClip(semantic: string, fadeDuration = 0.2, timeScale = 1, loopOnce = false): void {
    if (!this.mixer) return;
    if (this.currentClipKey === semantic && !loopOnce) {
      if (this.activeAction) this.activeAction.timeScale = timeScale;
      return;
    }

    const candidates: Record<string, string[]> = {
      idle: ['Idle'],
      walk: ['Walk'],
      run: ['Run', 'Walk'],
      sprint: ['Run', 'Walk'],
      jump: ['Jump', 'Run'],
      fall: ['Jump', 'Idle'],
      swim: ['Walk', 'Idle'],
      climb: ['Walk', 'Jump'],
      gather: ['Action', 'Wave', 'Run'],
      roll: ['Jump', 'Run'],
      sit: ['Idle'],
      wave: ['Wave', 'Action', 'Idle'],
    };

    const next = this.resolveClip(candidates[semantic] ?? ['Idle']);
    if (!next) return;

    next.reset();
    next.setLoop(loopOnce ? THREE.LoopOnce : THREE.LoopRepeat, loopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopOnce;
    next.timeScale = timeScale;
    next.play();

    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fadeDuration, true);
    }
    this.activeAction = next;
    this.currentClipKey = semantic;
  }

  public triggerGatherSwing(): void {
    this.oneShotTimer = 0.55;
    this.playClip('gather', 0.1, 1.3, true);
  }

  public triggerRoll(): void {
    this.oneShotTimer = 0.55;
    this.playClip('roll', 0.1, 1.25, true);
  }

  public triggerWave(): void {
    this.oneShotTimer = 1.1;
    this.playClip('wave', 0.15, 1.0, true);
  }

  public updateAnimation(
    dt: number,
    state: PlayerAnimState,
    moveSpeedRatio = 1,
    turnLean = 0,
    slopePitch = 0,
  ): void {
    if (this.oneShotTimer > 0) {
      this.oneShotTimer = Math.max(0, this.oneShotTimer - dt);
      if (this.oneShotTimer === 0) this.currentClipKey = '';
    }

    if (this.oneShotTimer <= 0) {
      if (state === 'sprint') this.playClip('sprint', 0.18, Math.max(1.12, moveSpeedRatio * 1.32));
      else if (state === 'run') this.playClip('run', 0.2, Math.max(0.88, moveSpeedRatio * 1.04));
      else if (state === 'walk') this.playClip('walk', 0.2, Math.max(0.8, moveSpeedRatio * 1.1));
      else if (state === 'jump' || state === 'fall') this.playClip(state, 0.14, 1.0);
      else if (state === 'swim') this.playClip('swim', 0.22, 0.82);
      else if (state === 'climb') this.playClip('climb', 0.16, 0.9);
      else if (state === 'sit') this.playClip('sit', 0.25, 0.7);
      else this.playClip('idle', 0.24, 1.0);
    }

    const targetBank = THREE.MathUtils.clamp(-turnLean * 0.16, -0.22, 0.22);
    const targetPitch =
      state === 'swim'
        ? 0.45
        : state === 'climb'
          ? -0.22
          : THREE.MathUtils.clamp(slopePitch * 0.28, -0.18, 0.18);
    this.modelHolder.rotation.z += (targetBank - this.modelHolder.rotation.z) * Math.min(1, dt * 10);
    this.modelHolder.rotation.x += (targetPitch - this.modelHolder.rotation.x) * Math.min(1, dt * 10);
    this.modelHolder.position.y = state === 'sit' ? -0.35 : 0;

    this.mixer?.update(dt);
  }
}
