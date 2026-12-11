import * as THREE from 'three';
import {
  DEFAULT_EQUIPPED_GEAR,
  getDominantArmorTier,
  type ArmorSetTier,
  type EquippedGearMap,
  type GearPieceSlot,
  type GearSlotTier,
  type UpgradeVisualTier,
} from '../progression';
import type { ProceduralTexturePack } from '../textures';
import type { SkillKitId, SkillSlot } from '../skills';
import {
  _baseRightQuat,
  _ikDirFore,
  _ikDirUpper,
  _ikElbow,
  _ikMat,
  _ikN,
  _ikPole,
  _ikQuat,
  _ikTarget,
  _ikU,
  _ikX,
  _ikY,
  _ikZ,
  _nockWorldMat,
  _nockWorldQuat,
  _strBot,
  _strDiff,
  _strNock,
  _strTop,
  _tmpDir,
  _tmpEuler,
  _tmpVec,
  _yAxis,
  type AttackImpactEvent,
  type CharacterLocomotionState,
  type CharacterRig,
  type CircleLightningSlot,
  type LightningRibbonSlot,
  type SkillEvent,
  smoothEnvelope,
  type WeaponMaterialPaletteRefs,
  type WeaponMode,
} from './types';
import { updateCircleLightningRibbon, updateLightningRibbon } from './geometry';
import {
  createBowAuraGlbInstance,
  createGlbCharacterVisuals,
  createSwordAuraGlbInstance,
  onCharacterGlbModelsReady,
  type GlbCharacterVisualsHandle,
} from './glbModels';
import { buildCharacterRig } from './rigBuilder';
import { evaluateSkillChoreography, type SkillPoseState } from './skillChoreography';

export type {
  AttackImpactEvent,
  CharacterLocomotionState,
  CharacterRig,
  SkillEvent,
  WeaponMode,
} from './types';

export class ArticulatedCharacter {
  public readonly group: THREE.Group;
  public readonly rig: CharacterRig;

  // Gear, weapon & Seraphic transformation toggle
  public armorEquipped = true;
  public armorTier: ArmorSetTier = 'lv1';
  public equippedGear: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
  public weaponMode: WeaponMode = 'sword';
  public transformed = false;
  public weaponUpgradeTier: UpgradeVisualTier = 0;
  public armorButterflyTier: UpgradeVisualTier = 0;
  private baseSwordMeshes: THREE.Object3D[] = [];
  private seraphicSwordMeshes: THREE.Object3D[] = [];
  private seraphicProceduralSwordMeshes: THREE.Object3D[] = [];
  private baseBowMeshes: THREE.Object3D[] = [];
  private seraphicBowMeshes: THREE.Object3D[] = [];
  private seraphicProceduralBowMeshes: THREE.Object3D[] = [];
  private seraphSwordGlbAttached = false;
  private seraphBowGlbAttached = false;
  private glbVisuals: GlbCharacterVisualsHandle | null = null;
  private unsubscribeGlbReady: (() => void) | null = null;

  // Transformation sequence & aura state
  private transformAnimActive = false;
  private transformAnimElapsed = 0;
  private transformAnimDuration = 1.32;
  private transformToSeraphic = true;
  private transformBurstFired = false;
  private pendingTransformBurst = false;
  private transformBlend = 0;
  private hoverBlend = 0;
  private wingPhase = 0;
  private lightningRibbons: LightningRibbonSlot[] = [];
  private circleLightningRibbons: CircleLightningSlot[] = [];
  private handLightningRightSlots: CircleLightningSlot[] = [];
  private handLightningLeftSlots: CircleLightningSlot[] = [];
  private baseSwordLightningSlots: LightningRibbonSlot[] = [];
  private baseBowLightningSlots: CircleLightningSlot[] = [];
  private bladeAuraMat!: THREE.ShaderMaterial;
  private upgradeSwordAuraMat!: THREE.ShaderMaterial;
  private upgradeBowAuraMat!: THREE.ShaderMaterial;
  private gripRingMat!: THREE.ShaderMaterial;
  private baseBowRingMat!: THREE.ShaderMaterial;
  private bowStringMat!: THREE.MeshStandardMaterial;
  private weaponMaterials!: WeaponMaterialPaletteRefs;
  private featherWindUniforms = {
    uTime: { value: 0 },
    uWingFlow: { value: 1 },
  };
  private auraParticlePhases!: Float32Array;
  private auraParticleRadii!: Float32Array;
  private auraParticleSpeeds!: Float32Array;
  private auraParticlePositions!: Float32Array;
  private butterflyMotePositions!: Float32Array;

  // Smooth locomotion state
  private gaitPhase = 0;
  private idleTime = 0;
  private moveBlend = 0; // 0 = idle, 1 = walk, 2 = run
  private leftFistCurl = 0;
  private rightFistCurl = 0;
  private smoothedYawRate = 0;
  private prevCharYaw = Math.PI;

  // Combat state
  private attackActive = false;
  private attackProgress = 0;
  private attackDuration = 0.48;
  private comboStep = 0;
  private attackImpactFired = false;
  private queuedAttack = false;
  private attackCooldown = 0;
  private slideComboMode: 'none' | 'sword_spin' | 'bow_backshot' = 'none';
  private bowBackshotHasTarget = false;
  private combatStanceWeight = 0;
  private pelvisGaitYaw = 0;
  private bowDrawAmount = 0;
  private bowAimPitch = 0;
  private bowIkWeight = 0;

  // Exposed HUD & world-interaction state
  public locomotionState: CharacterLocomotionState = 'idle';
  public currentCombo = 0;
  public slashPulse = 0;
  public combatForwardSpeed = 0;
  public slideForwardSpeed = 0;

  // Jump, Slide, Plunge Flip-Stab & Bow Air Volley state
  private isGrounded = true;
  private verticalVel = 0;
  private airWeight = 0;
  private landingImpact = 0;
  private jumpCrouchActive = false;
  private jumpCrouchProgress = 0;
  private readonly jumpCrouchDuration = 0.11;
  private slideActive = false;
  private slideProgress = 0;
  private slideDuration = 0.48;
  private slideCooldown = 0;
  private plungeActive = false;
  private plungeElapsed = 0;
  private plungeSlamTimer = 0;
  private airVolleyActive = false;
  private airVolleyElapsed = 0;
  private readonly airVolleyDuration = 0.94;
  private airVolleyShotsFired = 0;
  private volleyHideArrowTimer = 0;
  private bowAirVolleyUsedInAir = false;

  // Player defeat / kneeling death state
  public dead = false;
  private deathElapsed = 0;

  // 16-Skill Combat System State (4 kits x 4 slots)
  private skillActive = false;
  private skillKit: SkillKitId = 'normal_sword';
  private skillSlot: SkillSlot = 1;
  private skillElapsed = 0;
  private skillDuration = 0.8;
  private skillBeatsFired = 0;
  private skillCooldowns: [number, number, number, number] = [0, 0, 0, 0];
  private readonly skillMaxCooldowns: [number, number, number, number] = [3.5, 5.0, 6.5, 9.0];
  private shieldHiddenForThrow = false;
  private skillSlamHoldTimer = 0;
  private pendingSkillJumpVel: number | null = null;

  private slashCrescentGeo!: THREE.BufferGeometry;
  private spinCrescentGeo!: THREE.BufferGeometry;
  private slashLightIntensity = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(textures: ProceduralTexturePack) {
    this.group = new THREE.Group();
    this.group.name = 'HeroKnightCharacter';

    const built = buildCharacterRig(this.group, textures);
    this.rig = built.rig;
    this.baseSwordMeshes = built.baseSwordMeshes;
    this.seraphicSwordMeshes = built.seraphicSwordMeshes;
    this.seraphicProceduralSwordMeshes = built.seraphicProceduralSwordMeshes;
    this.baseBowMeshes = built.baseBowMeshes;
    this.seraphicBowMeshes = built.seraphicBowMeshes;
    this.seraphicProceduralBowMeshes = built.seraphicProceduralBowMeshes;
    this.lightningRibbons = built.lightningRibbons;
    this.circleLightningRibbons = built.circleLightningRibbons;
    this.handLightningRightSlots = built.handLightningRightSlots;
    this.handLightningLeftSlots = built.handLightningLeftSlots;
    this.baseSwordLightningSlots = built.baseSwordLightningSlots;
    this.baseBowLightningSlots = built.baseBowLightningSlots;
    this.bladeAuraMat = built.bladeAuraMat;
    this.upgradeSwordAuraMat = built.upgradeSwordAuraMat;
    this.upgradeBowAuraMat = built.upgradeBowAuraMat;
    this.gripRingMat = built.gripRingMat;
    this.baseBowRingMat = built.baseBowRingMat;
    this.bowStringMat = built.bowStringMat;
    this.weaponMaterials = built.weaponMaterials;
    this.featherWindUniforms = built.featherWindUniforms;
    this.auraParticlePhases = built.auraParticlePhases;
    this.auraParticleRadii = built.auraParticleRadii;
    this.auraParticleSpeeds = built.auraParticleSpeeds;
    this.auraParticlePositions = built.auraParticlePositions;
    this.butterflyMotePositions = built.butterflyMotePositions;
    this.slashCrescentGeo = built.slashCrescentGeo;
    this.spinCrescentGeo = built.spinCrescentGeo;
    this.disposables = built.disposables;

    this.unsubscribeGlbReady = onCharacterGlbModelsReady(() => {
      this.attachGlbVisuals();
    });

    this.applyEquippedGear(DEFAULT_EQUIPPED_GEAR, true);
    this.setWeaponMode('sword');
  }

  private attachGlbVisuals(): void {
    if (this.glbVisuals) return;
    const visuals = createGlbCharacterVisuals(this.group, this.rig, this.featherWindUniforms);
    if (!visuals) return;
    this.glbVisuals = visuals;

    // Attach transformed sword GLB (swordaura.glb) onto right & left seraphic mounts while keeping aura/lightning VFX
    if (!this.seraphSwordGlbAttached) {
      const rightSwordGlb = createSwordAuraGlbInstance();
      const leftSwordGlb = createSwordAuraGlbInstance();
      if (rightSwordGlb && leftSwordGlb) {
        this.rig.sSwordMount.add(rightSwordGlb.root);
        this.rig.leftSeraphSwordMount.add(leftSwordGlb.root);
        this.disposables.push(rightSwordGlb, leftSwordGlb);
        this.seraphSwordGlbAttached = true;
      }
    }

    // Attach transformed bow GLB (bowaura.glb) onto seraphBowMount while keeping strings/arrow/grip lightning VFX
    if (!this.seraphBowGlbAttached) {
      const bowGlb = createBowAuraGlbInstance();
      if (bowGlb) {
        this.rig.seraphBowMount.add(bowGlb.root);
        this.disposables.push(bowGlb);
        this.seraphBowGlbAttached = true;
      }
    }

    this.glbVisuals.syncFromRig(this.rig, this.transformed || this.transformBlend > 0.03);
    this.refreshAppearanceVisibility();
  }

  public setUpgradeVisualTiers(weaponTier: UpgradeVisualTier, armorButterflyTier: UpgradeVisualTier): void {
    this.weaponUpgradeTier = weaponTier;
    this.armorButterflyTier = armorButterflyTier;
    this.refreshAppearanceVisibility();
  }

  public setArmorEquipped(equipped: boolean): void {
    this.armorEquipped = equipped;
    this.refreshAppearanceVisibility();
  }

  private applySlotMaterialPalette(slot: GearPieceSlot, tier: GearSlotTier): void {
    const m = this.weaponMaterials;
    if (!m) return;
    const effective: ArmorSetTier = tier === 'none' ? 'lv1' : tier;

    if (slot === 'sword') {
      if (effective === 'lv50') {
        m.swordBladeMat.color.setHex(0xffe4e6);
        m.swordBladeMat.emissive.setHex(0xe11d48);
        m.swordBladeMat.emissiveIntensity = 0.92;
        m.swordGuardMat.color.setHex(0xfde047);
        m.swordGuardMat.emissive.setHex(0xb45309);
        m.swordGuardMat.emissiveIntensity = 0.55;
        m.shieldBodyMat.color.setHex(0xf43f5e);
      } else if (effective === 'lv40') {
        m.swordBladeMat.color.setHex(0xfef3c7);
        m.swordBladeMat.emissive.setHex(0xd97706);
        m.swordBladeMat.emissiveIntensity = 0.72;
        m.swordGuardMat.color.setHex(0xfde047);
        m.swordGuardMat.emissive.setHex(0x92400e);
        m.swordGuardMat.emissiveIntensity = 0.48;
        m.shieldBodyMat.color.setHex(0xfbbf24);
      } else if (effective === 'lv30') {
        m.swordBladeMat.color.setHex(0xf3e8ff);
        m.swordBladeMat.emissive.setHex(0x9333ea);
        m.swordBladeMat.emissiveIntensity = 0.62;
        m.swordGuardMat.color.setHex(0xe9d5ff);
        m.swordGuardMat.emissive.setHex(0x6b21a8);
        m.swordGuardMat.emissiveIntensity = 0.42;
        m.shieldBodyMat.color.setHex(0xa855f7);
      } else if (effective === 'lv20') {
        m.swordBladeMat.color.setHex(0xe0f2fe);
        m.swordBladeMat.emissive.setHex(0x0284c7);
        m.swordBladeMat.emissiveIntensity = 0.48;
        m.swordGuardMat.color.setHex(0xfbbf24);
        m.swordGuardMat.emissive.setHex(0x78350f);
        m.swordGuardMat.emissiveIntensity = 0.35;
        m.shieldBodyMat.color.setHex(0x38bdf8);
      } else if (effective === 'lv10') {
        m.swordBladeMat.color.setHex(0xdcfce7);
        m.swordBladeMat.emissive.setHex(0x16a34a);
        m.swordBladeMat.emissiveIntensity = 0.24;
        m.swordGuardMat.color.setHex(0xd4a359);
        m.swordGuardMat.emissive.setHex(0x000000);
        m.swordGuardMat.emissiveIntensity = 0;
        m.shieldBodyMat.color.setHex(0x4ade80);
      } else {
        m.swordBladeMat.color.setHex(0xdbe3eb);
        m.swordBladeMat.emissive.setHex(0x000000);
        m.swordBladeMat.emissiveIntensity = 0;
        m.swordGuardMat.color.setHex(0xb88b4a);
        m.swordGuardMat.emissive.setHex(0x000000);
        m.swordGuardMat.emissiveIntensity = 0;
        m.shieldBodyMat.color.setHex(0x9099a4);
      }
      return;
    }

    if (slot === 'bow') {
      if (effective === 'lv50') {
        m.bowStaveMat.color.setHex(0xffe4e6);
        m.bowTrimMat.color.setHex(0xfde047);
        m.bowTrimMat.emissive.setHex(0xe11d48);
        m.bowTrimMat.emissiveIntensity = 0.78;
      } else if (effective === 'lv40') {
        m.bowStaveMat.color.setHex(0xfef3c7);
        m.bowTrimMat.color.setHex(0xfbbf24);
        m.bowTrimMat.emissive.setHex(0xd97706);
        m.bowTrimMat.emissiveIntensity = 0.62;
      } else if (effective === 'lv30') {
        m.bowStaveMat.color.setHex(0xf3e8ff);
        m.bowTrimMat.color.setHex(0xd8b4fe);
        m.bowTrimMat.emissive.setHex(0x9333ea);
        m.bowTrimMat.emissiveIntensity = 0.55;
      } else if (effective === 'lv20') {
        m.bowStaveMat.color.setHex(0xe0f2fe);
        m.bowTrimMat.color.setHex(0xfbbf24);
        m.bowTrimMat.emissive.setHex(0x0284c7);
        m.bowTrimMat.emissiveIntensity = 0.42;
      } else if (effective === 'lv10') {
        m.bowStaveMat.color.setHex(0x84cc16);
        m.bowTrimMat.color.setHex(0xbef264);
        m.bowTrimMat.emissive.setHex(0x16a34a);
        m.bowTrimMat.emissiveIntensity = 0.25;
      } else {
        m.bowStaveMat.color.setHex(0x9e714c);
        m.bowTrimMat.color.setHex(0xb88b4a);
        m.bowTrimMat.emissive.setHex(0x000000);
        m.bowTrimMat.emissiveIntensity = 0;
      }
    }
  }

  public applyEquippedGear(gear: EquippedGearMap, armorEquipped?: boolean): void {
    this.equippedGear = { ...gear };
    if (armorEquipped !== undefined) {
      this.armorEquipped = armorEquipped;
    }
    this.armorTier = getDominantArmorTier(this.equippedGear);
    const slots: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'sword', 'bow'];
    for (const s of slots) {
      this.applySlotMaterialPalette(s, this.equippedGear[s]);
    }
    this.refreshAppearanceVisibility();
  }

  public setArmorTier(tier: ArmorSetTier): void {
    this.armorTier = tier;
    this.applyEquippedGear({
      helm: tier,
      armor: tier,
      arms: tier,
      boots: tier,
      ring: tier,
      neck: tier,
      sword: tier,
      bow: tier,
    });
  }

  public setWeaponMode(mode: WeaponMode): void {
    this.weaponMode = mode;
    this.attackActive = false;
    this.queuedAttack = false;
    this.airVolleyActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.bowDrawAmount = 0;
    this.bowAimPitch = 0;
    this.bowIkWeight = 0;
    this.refreshAppearanceVisibility();
  }

  public triggerTransform(): { started: boolean; toSeraphic: boolean } {
    if (this.dead || this.transformAnimActive || this.plungeActive || this.airVolleyActive || this.skillActive) {
      return { started: false, toSeraphic: this.transformed };
    }
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.shieldHiddenForThrow = false;

    const toSeraphic = !this.transformed;
    this.transformToSeraphic = toSeraphic;
    this.transformAnimActive = true;
    this.transformAnimElapsed = 0;
    this.transformAnimDuration = toSeraphic ? 1.32 : 0.44;
    this.transformBurstFired = false;
    this.pendingTransformBurst = false;
    return { started: true, toSeraphic };
  }

  public forceTriggerTransform(toSeraphic?: boolean): boolean {
    if (this.dead) return false;
    const next = typeof toSeraphic === 'boolean' ? toSeraphic : !this.transformed;
    if (this.transformAnimActive && this.transformToSeraphic === next) return false;
    if (next === this.transformed && !this.transformAnimActive) return false;

    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.skillActive = false;
    this.plungeSlamTimer = 0;
    this.shieldHiddenForThrow = false;

    this.transformToSeraphic = next;
    this.transformAnimActive = true;
    this.transformAnimElapsed = 0;
    this.transformAnimDuration = next ? 1.32 : 0.44;
    this.transformBurstFired = false;
    this.pendingTransformBurst = false;
    return true;
  }

  public isTransforming(): boolean {
    return this.transformAnimActive;
  }

  public getSkillKitId(): SkillKitId {
    const prefix = this.transformed ? 'seraph_' : 'normal_';
    return `${prefix}${this.weaponMode}` as SkillKitId;
  }

  public getSkillCooldowns(): [number, number, number, number] {
    return [
      Number(this.skillCooldowns[0].toFixed(2)),
      Number(this.skillCooldowns[1].toFixed(2)),
      Number(this.skillCooldowns[2].toFixed(2)),
      Number(this.skillCooldowns[3].toFixed(2)),
    ];
  }

  public getSkillMaxCooldowns(): [number, number, number, number] {
    return [...this.skillMaxCooldowns];
  }

  public isSkillActive(): boolean {
    return this.skillActive || this.skillSlamHoldTimer > 0.05;
  }

  public consumeSkillJumpVel(): number | null {
    const v = this.pendingSkillJumpVel;
    this.pendingSkillJumpVel = null;
    return v;
  }

  public restoreShieldVisibility(): void {
    if (this.shieldHiddenForThrow) {
      this.shieldHiddenForThrow = false;
      this.refreshAppearanceVisibility();
    }
  }

  public getLeftHandWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    out.set(0, -0.082, 0.012).applyMatrix4(this.rig.leftWrist.matrixWorld);
    return out;
  }

  public getRightHandWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    out.set(0, -0.082, 0.012).applyMatrix4(this.rig.rightWrist.matrixWorld);
    return out;
  }

  public triggerSkill(slot: SkillSlot): { started: boolean; kit: SkillKitId; slot: SkillSlot } {
    const kit = this.getSkillKitId();
    if (
      this.dead ||
      this.transformAnimActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      this.skillActive ||
      this.skillCooldowns[slot - 1] > 0.01
    ) {
      return { started: false, kit, slot };
    }

    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.skillSlamHoldTimer = 0;

    this.skillActive = true;
    this.skillKit = kit;
    this.skillSlot = slot;
    this.skillElapsed = 0;
    this.skillBeatsFired = 0;
    this.skillCooldowns[slot - 1] = this.skillMaxCooldowns[slot - 1];

    if (kit === 'normal_sword') {
      this.skillDuration = slot === 1 ? 0.80 : slot === 2 ? 0.94 : slot === 3 ? 1.04 : 1.12;
      if (!this.armorEquipped) {
        this.setArmorEquipped(true);
      }
    } else if (kit === 'normal_bow') {
      this.skillDuration = slot === 1 ? 0.78 : slot === 2 ? 1.14 : slot === 3 ? 1.02 : 1.04;
      if (slot === 3) {
        this.pendingSkillJumpVel = 9.6;
      }
    } else if (kit === 'seraph_sword') {
      this.skillDuration = slot === 1 ? 1.08 : slot === 2 ? 0.90 : slot === 3 ? 1.24 : 1.52;
    } else {
      this.skillDuration = slot === 1 ? 0.92 : slot === 2 ? 1.14 : slot === 3 ? 1.38 : 2.12;
    }

    return { started: true, kit, slot };
  }

  public notifySkillPlungeLanded(): void {
    if (this.skillActive && this.skillKit === 'seraph_sword' && this.skillSlot === 3) {
      this.skillSlamHoldTimer = 0.36;
      this.landingImpact = 1.0;
    }
  }

  public consumeTransformBurstEvent(): boolean {
    if (this.pendingTransformBurst) {
      this.pendingTransformBurst = false;
      return true;
    }
    return false;
  }

  public isBowDrawing(): boolean {
    return (
      this.weaponMode === 'bow' &&
      ((this.attackActive && !this.attackImpactFired) || this.airVolleyActive)
    );
  }

  public isInBowAction(): boolean {
    if (this.skillActive && (this.skillKit === 'normal_bow' || this.skillKit === 'seraph_bow')) {
      return !(this.skillKit === 'normal_bow' && this.skillSlot === 4) && !(this.skillKit === 'seraph_bow' && this.skillSlot === 4);
    }
    return (
      this.weaponMode === 'bow' &&
      ((this.attackActive && this.attackProgress < 0.82) || this.airVolleyActive)
    );
  }

  public setBowAimPitch(pitch: number): void {
    this.bowAimPitch = THREE.MathUtils.clamp(pitch, -0.78, 0.55);
  }

  public syncTransformState(transformed: boolean): void {
    this.transformed = transformed;
    this.transformBlend = transformed ? 1 : 0;
    this.transformAnimActive = false;
    this.glbVisuals?.syncFromRig(this.rig, transformed);
    this.refreshAppearanceVisibility();
  }

  public forceTriggerSkill(slot: SkillSlot): void {
    this.skillCooldowns[slot - 1] = 0;
    this.skillActive = false;
    this.triggerSkill(slot);
  }

  private refreshAppearanceVisibility(): void {
    const showSeraph = this.transformed;
    const useBow = this.weaponMode === 'bow';

    for (const m of this.baseSwordMeshes) {
      m.visible = !showSeraph;
    }
    for (const m of this.seraphicSwordMeshes) {
      m.visible = showSeraph;
    }
    for (const m of this.seraphicProceduralSwordMeshes) {
      m.visible = showSeraph && !this.seraphSwordGlbAttached;
    }
    for (const m of this.baseBowMeshes) {
      m.visible = !showSeraph;
    }
    for (const m of this.seraphicBowMeshes) {
      m.visible = showSeraph;
    }
    for (const m of this.seraphicProceduralBowMeshes) {
      m.visible = showSeraph && !this.seraphBowGlbAttached;
    }

    this.glbVisuals?.applyVisibility(this.armorEquipped, this.equippedGear, showSeraph);

    if (this.bowStringMat) {
      this.bowStringMat.emissive.setHex(showSeraph ? 0xbae6fd : 0x38bdf8);
      this.bowStringMat.emissiveIntensity = showSeraph ? 1.55 : 0.75;
    }

    if (this.rig) {
      const hasSwordGear = showSeraph || this.equippedGear.sword !== 'none';
      const hasBowGear = showSeraph || this.equippedGear.bow !== 'none';
      const wTier = this.weaponUpgradeTier;
      const bTier = this.armorButterflyTier;

      this.rig.swordGroup.visible = hasSwordGear && !useBow;
      this.rig.leftSwordGroup.visible = showSeraph && !useBow;
      this.rig.shieldGroup.visible = !showSeraph && hasSwordGear && !useBow && !this.shieldHiddenForThrow;
      this.rig.bowGroup.visible = useBow && hasBowGear;
      this.rig.bowGripAuraGroup.visible = showSeraph && useBow;
      this.rig.quiverGroup.visible = useBow && hasBowGear;

      // Weapon upgrade visuals (+6 subtle white, +8 stronger white, +13 hand lightning, +15 flowing lightning)
      this.rig.upgradeSwordAuraGroup.visible = !showSeraph && !useBow && hasSwordGear && wTier >= 6;
      this.rig.upgradeBowAuraGroup.visible = !showSeraph && useBow && hasBowGear && wTier >= 6;
      this.rig.handLightningRightGroup.visible = !useBow && hasSwordGear && wTier >= 13;
      this.rig.handLightningLeftGroup.visible = useBow && hasBowGear && wTier >= 13;
      this.rig.baseSwordLightningGroup.visible = !showSeraph && !useBow && hasSwordGear && wTier >= 15;
      this.rig.baseBowLightningGroup.visible = !showSeraph && useBow && hasBowGear && wTier >= 15;

      // Armor Set Shoulder Butterfly (+6 small, +8 +white flicker, +13 orange, +15 large + white&orange aura)
      const showButterfly = !this.dead && this.armorEquipped && bTier >= 6;
      this.rig.butterflyRoot.visible = showButterfly;
      this.rig.butterflyWhiteAura.visible = showButterfly && (bTier === 8 || bTier === 15);
      this.rig.butterflyOrangeAura.visible = showButterfly && (bTier === 13 || bTier === 15);
      this.rig.butterflyMotes.visible = showButterfly && bTier >= 8;
    }
  }

  public triggerAttack(bowBackshotHasTarget = false): boolean {
    if (
      this.dead ||
      this.transformAnimActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      this.plungeSlamTimer > 0.12 ||
      (!this.isGrounded && this.weaponMode === 'bow')
    ) {
      return false;
    }
    const wasSliding = this.slideActive;
    if (wasSliding) {
      this.slideActive = false;
      this.attackCooldown = 0;
    }
    if (this.attackActive) {
      if (this.weaponMode !== 'bow' && this.attackProgress > 0.44) {
        this.queuedAttack = true;
      }
      return false;
    }
    if (!wasSliding && this.attackCooldown > 0) return false;

    this.startAttack(wasSliding, bowBackshotHasTarget);
    return true;
  }

  public forceTriggerAttack(bowBackshotHasTarget = false, isSlideCombo = false): void {
    if (this.dead || this.transformAnimActive) return;
    this.slideActive = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.attackCooldown = 0;
    this.startAttack(isSlideCombo, bowBackshotHasTarget);
  }

  public isAttacking(): boolean {
    return this.attackActive;
  }

  public canAutoNormalAttack(): boolean {
    return (
      !this.dead &&
      !this.transformAnimActive &&
      !this.plungeActive &&
      !this.airVolleyActive &&
      !this.skillActive &&
      this.skillSlamHoldTimer <= 0.05 &&
      !this.slideActive &&
      !this.jumpCrouchActive &&
      this.plungeSlamTimer <= 0.12 &&
      !this.attackActive &&
      this.attackCooldown <= 0
    );
  }

  public startJumpCrouch(): void {
    if (this.dead) return;
    this.jumpCrouchActive = true;
    this.jumpCrouchProgress = 0;
    this.slideActive = false;
  }

  public clearJumpCrouch(): void {
    this.jumpCrouchActive = false;
    this.jumpCrouchProgress = 0;
  }

  public triggerSlide(): boolean {
    if (
      this.dead ||
      !this.isGrounded ||
      this.slideActive ||
      this.slideCooldown > 0 ||
      this.plungeActive ||
      this.airVolleyActive
    ) {
      return false;
    }
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.plungeSlamTimer = 0;
    this.slideActive = true;
    this.slideProgress = 0;
    this.slideCooldown = 0.68;
    return true;
  }

  public forceTriggerSlide(): void {
    if (this.dead) return;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.plungeSlamTimer = 0;
    this.slideActive = true;
    this.slideProgress = 0;
    this.slideCooldown = 0.2;
  }

  public isSliding(): boolean {
    return this.slideActive;
  }

  public triggerPlungeSlash(): boolean {
    if (this.dead || this.plungeActive || this.airVolleyActive) return false;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeActive = true;
    this.plungeElapsed = 0;
    this.plungeSlamTimer = 0;
    this.comboStep = 3;
    this.currentCombo = 3;
    return true;
  }

  public canTriggerBowAirVolley(): boolean {
    return (
      !this.dead &&
      this.weaponMode === 'bow' &&
      !this.airVolleyActive &&
      !this.bowAirVolleyUsedInAir &&
      !this.plungeActive &&
      !this.transformAnimActive
    );
  }

  public triggerBowAirVolley(): boolean {
    if (!this.canTriggerBowAirVolley()) return false;
    this.bowAirVolleyUsedInAir = true;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = true;
    this.airVolleyElapsed = 0;
    this.airVolleyShotsFired = 0;
    this.volleyHideArrowTimer = 0;
    this.comboStep = 3;
    this.currentCombo = 3;
    return true;
  }

  public isInBowAirVolley(): boolean {
    return this.airVolleyActive;
  }

  public isPlunging(): boolean {
    return this.plungeActive || this.plungeSlamTimer > 0.04;
  }

  public notifyPlungeLanded(): void {
    this.plungeActive = false;
    this.plungeSlamTimer = 0.44;
    this.landingImpact = 1.0;
    this.attackCooldown = 0.14;
  }

  public triggerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.deathElapsed = 0;
    this.attackActive = false;
    this.queuedAttack = false;
    this.jumpCrouchActive = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = false;
    this.transformAnimActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.bowDrawAmount = 0;
    this.bowIkWeight = 0;
    this.combatForwardSpeed = 0;
    this.slideForwardSpeed = 0;
    this.refreshAppearanceVisibility();
  }

  public revive(): void {
    this.dead = false;
    this.deathElapsed = 0;
    this.attackActive = false;
    this.queuedAttack = false;
    this.jumpCrouchActive = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = false;
    this.bowAirVolleyUsedInAir = false;
    this.transformAnimActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.skillCooldowns = [0, 0, 0, 0];
    this.bowDrawAmount = 0;
    this.bowIkWeight = 0;
    this.combatForwardSpeed = 0;
    this.slideForwardSpeed = 0;
    this.landingImpact = 0;
    this.isGrounded = true;
    this.airWeight = 0;
    this.refreshAppearanceVisibility();
  }

  public setAirborneState(grounded: boolean, verticalVel: number, landedJustNow: boolean): void {
    this.isGrounded = grounded;
    this.verticalVel = verticalVel;
    if (grounded) {
      this.bowAirVolleyUsedInAir = false;
    } else {
      this.jumpCrouchActive = false;
    }
    if (landedJustNow && !this.plungeActive) {
      const impact = THREE.MathUtils.clamp(-verticalVel / 13.5, 0.35, 1.0);
      this.landingImpact = Math.max(this.landingImpact, impact);
    }
  }

  private startAttack(fromSlide = false, bowBackshotHasTarget = false): void {
    this.attackActive = true;
    this.attackProgress = 0;
    this.attackImpactFired = false;
    this.queuedAttack = false;
    this.slideComboMode = 'none';
    this.bowBackshotHasTarget = false;

    if (this.weaponMode === 'bow') {
      this.comboStep = 1;
      this.currentCombo = 1;
      if (fromSlide) {
        this.slideComboMode = 'bow_backshot';
        this.bowBackshotHasTarget = bowBackshotHasTarget;
        this.attackDuration = 0.64;
      } else {
        this.attackDuration = 0.72;
      }
    } else if (fromSlide) {
      this.slideComboMode = 'sword_spin';
      this.comboStep = 2;
      this.currentCombo = 2;
      this.attackDuration = 0.66;
    } else {
      this.comboStep = (this.comboStep % 3) + 1;
      this.currentCombo = this.comboStep;
      this.attackDuration = this.comboStep === 1 ? 0.50 : this.comboStep === 2 ? 0.62 : 0.66;
    }
  }

  public update(
    dt: number,
    moveIntensity: number,
    isRunning: boolean,
    onAttackImpact?: (ev: AttackImpactEvent) => void,
    onSkillEvent?: (ev: SkillEvent) => void,
  ): void {
    this.idleTime += dt;
    for (let i = 0; i < 4; i++) {
      if (this.skillCooldowns[i] > 0) {
        this.skillCooldowns[i] = Math.max(0, this.skillCooldowns[i] - dt);
      }
    }
    if (this.skillSlamHoldTimer > 0) {
      this.skillSlamHoldTimer = Math.max(0, this.skillSlamHoldTimer - dt);
    }
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }
    if (this.slideCooldown > 0) {
      this.slideCooldown = Math.max(0, this.slideCooldown - dt);
    }
    if (this.landingImpact > 0) {
      this.landingImpact = Math.max(0, this.landingImpact - dt * 3.4);
    }
    if (this.plungeSlamTimer > 0) {
      this.plungeSlamTimer = Math.max(0, this.plungeSlamTimer - dt);
    }
    if (this.volleyHideArrowTimer > 0) {
      this.volleyHideArrowTimer = Math.max(0, this.volleyHideArrowTimer - dt);
    }
    this.airWeight = THREE.MathUtils.damp(this.airWeight, this.isGrounded ? 0 : 1, this.isGrounded ? 18 : 16, dt);
    this.transformBlend = THREE.MathUtils.damp(this.transformBlend, this.transformed ? 1 : 0, 8.5, dt);
    this.hoverBlend = THREE.MathUtils.damp(
      this.hoverBlend,
      this.transformed && !this.dead && !this.slideActive && !this.plungeActive && !this.skillActive ? 1 : 0,
      6.5,
      dt,
    );

    // Track angular turn velocity for natural lean & cape sway
    let yawDiff = this.group.rotation.y - this.prevCharYaw;
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.prevCharYaw = this.group.rotation.y;
    const rawYawRate = dt > 0.001 ? yawDiff / dt : 0;
    this.smoothedYawRate = THREE.MathUtils.damp(this.smoothedYawRate, THREE.MathUtils.clamp(rawYawRate, -6, 6), 8, dt);

    // Smooth locomotion state blend: 0 = idle, 1 = walk, 2 = run
    let targetBlend = 0;
    if (moveIntensity > 0.04) {
      targetBlend = isRunning
        ? 1 + THREE.MathUtils.clamp((moveIntensity - 0.52) / 0.48, 0, 1)
        : THREE.MathUtils.clamp(moveIntensity / 0.55, 0.3, 1);
      this.locomotionState = isRunning ? 'run' : 'walk';
    } else {
      this.locomotionState = 'idle';
    }

    this.moveBlend = THREE.MathUtils.damp(this.moveBlend, targetBlend, 8.5, dt);

    if (this.moveBlend > 0.02) {
      const walkFreq = 5.8;
      const runFreq = 10.2;
      const freq =
        this.moveBlend <= 1
          ? THREE.MathUtils.lerp(3.8, walkFreq, this.moveBlend)
          : THREE.MathUtils.lerp(walkFreq, runFreq, this.moveBlend - 1);
      this.gaitPhase += dt * freq;
    }

    const walkW = THREE.MathUtils.clamp(this.moveBlend, 0, 1) * (1 - THREE.MathUtils.clamp(this.moveBlend - 1, 0, 1));
    const runW = THREE.MathUtils.clamp(this.moveBlend - 1, 0, 1);
    const idleW = 1 - THREE.MathUtils.clamp(this.moveBlend, 0, 1);

    const isBow = this.weaponMode === 'bow';
    const hasSwordWeapon = this.transformed || this.equippedGear.sword !== 'none';
    const hasArmorStance =
      this.transformed ||
      (this.armorEquipped &&
        (this.equippedGear.helm !== 'none' ||
          this.equippedGear.armor !== 'none' ||
          this.equippedGear.arms !== 'none' ||
          this.equippedGear.boots !== 'none'));
    const hasWeaponGear = hasArmorStance || hasSwordWeapon || isBow;

    // 1. BIOMECHANICAL LOWER-BODY GAIT & WIDE-STANCE CROUCH
    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);
    const activeGait = walkW + runW;

    const hipAmp = walkW * 0.44 + runW * 0.84;
    const kneeMax = walkW * 0.82 + runW * 1.42;

    const idleHipLeftX = hasWeaponGear ? -0.22 : -0.09;
    const idleHipRightX = hasWeaponGear ? -0.18 : -0.07;
    const idleKneeLeft = hasWeaponGear ? 0.42 : 0.18;
    const idleKneeRight = hasWeaponGear ? 0.38 : 0.16;
    const idleSpread = hasWeaponGear ? 0.155 : 0.095;

    let leftHipX = (-s * hipAmp - Math.max(0, -s) * 0.08 * activeGait) + idleW * idleHipLeftX;
    let rightHipX = (s * hipAmp - Math.max(0, s) * 0.08 * activeGait) + idleW * idleHipRightX;
    let leftHipZ = -(idleSpread * idleW + 0.06 * activeGait);
    let rightHipZ = idleSpread * idleW + 0.06 * activeGait;
    let leftHipY = -(0.12 * idleW + 0.05 * activeGait);
    let rightHipY = 0.15 * idleW + 0.05 * activeGait;

    let leftKneeSwing =
      Math.max(0, c) * kneeMax +
      Math.max(0, -s) * 0.22 * activeGait +
      idleW * idleKneeLeft;
    let rightKneeSwing =
      Math.max(0, -c) * kneeMax +
      Math.max(0, s) * 0.22 * activeGait +
      idleW * idleKneeRight;

    const leftPushOff = Math.max(0, s) * (walkW * 0.34 + runW * 0.58);
    const rightPushOff = Math.max(0, -s) * (walkW * 0.34 + runW * 0.58);
    const gaitAnkleLeft = leftPushOff - Math.max(0, -s) * 0.15 * activeGait - leftKneeSwing * 0.18;
    const gaitAnkleRight = rightPushOff - Math.max(0, s) * 0.15 * activeGait - rightKneeSwing * 0.18;
    let leftAnkleX = idleW * -(idleHipLeftX + idleKneeLeft) + activeGait * gaitAnkleLeft;
    let rightAnkleX = idleW * -(idleHipRightX + idleKneeRight) + activeGait * gaitAnkleRight;

    const bounce = Math.abs(Math.sin(this.gaitPhase)) * (walkW * 0.032 + runW * 0.078);
    const breathBob = Math.sin(this.idleTime * 2.0) * 0.006 * idleW;
    const targetPelvisX = c * 0.020 * walkW + c * 0.012 * runW;

    let pelvisYaw = s * (walkW * 0.08 + runW * 0.13) + idleW * (hasSwordWeapon ? -0.10 : 0);
    let pelvisRoll = c * (walkW * 0.032 + runW * 0.044) - this.smoothedYawRate * 0.026 * activeGait;

    // 2. UPPER BODY & READY POSTURE
    let spineLeanX = walkW * 0.06 + runW * 0.22 + idleW * (hasWeaponGear ? 0.08 : 0.03);
    let spineTwistY = -s * (walkW * 0.095 + runW * 0.19) + idleW * (hasWeaponGear ? 0.12 : 0);
    let spineSideZ = 0;

    const armAmp = walkW * 0.36 + runW * 0.78;
    let leftShoulderX = isBow
      ? -0.42 * idleW + (s * armAmp * 0.4 - 0.36 * activeGait)
      : hasSwordWeapon
        ? -0.30 * idleW + (s * armAmp * 0.45 - 0.24 * activeGait)
        : s * armAmp + idleW * (Math.sin(this.idleTime * 1.7) * 0.02);
    let leftShoulderZ = isBow
      ? -(0.09 * idleW + 0.11 * activeGait)
      : hasSwordWeapon
        ? -(0.08 * idleW + 0.10 * activeGait)
        : -(0.07 * idleW + 0.09 * walkW + 0.12 * runW);
    let leftShoulderY = isBow ? 0.14 : hasSwordWeapon ? 0.22 : 0.06;
    let leftElbowX = isBow
      ? -(0.52 * idleW + 0.62 * walkW + 0.80 * runW)
      : hasSwordWeapon
        ? -(0.78 * idleW + 0.82 * walkW + 1.05 * runW)
        : -(idleW * 0.18 + walkW * 0.38 + runW * 1.38);

    let rightShoulderX = isBow
      ? -0.22 * idleW + (-s * armAmp * 0.55 - 0.16 * activeGait)
      : hasSwordWeapon
        ? -0.18 * idleW + (-s * armAmp * 0.70 - 0.14 * activeGait)
        : -s * armAmp + idleW * (-Math.sin(this.idleTime * 1.7) * 0.02);
    let rightShoulderZ = hasWeaponGear
      ? 0.09 * idleW + 0.11 * activeGait
      : 0.07 * idleW + 0.09 * walkW + 0.12 * runW;
    let rightShoulderY = isBow ? -0.10 : hasSwordWeapon ? -0.16 : -0.06;
    let rightElbowX = isBow
      ? -(0.56 * idleW + 0.68 * walkW + 0.92 * runW)
      : hasSwordWeapon
        ? -(0.62 * idleW + 0.66 * walkW + 1.02 * runW)
        : -(idleW * 0.18 + walkW * 0.38 + runW * 1.38);

    let rightWristX = hasSwordWeapon && !isBow ? -0.28 : 0;
    let rightWristY = 0;
    let rightWristZ = hasSwordWeapon && !isBow ? -0.06 : 0;
    let leftWristX = 0;
    let leftWristY = 0;
    let leftWristZ = hasSwordWeapon && !isBow ? 0.06 : 0;

    let targetLeftFist = hasWeaponGear ? 0.94 : runW * 0.85 + walkW * 0.25;
    let targetRightFist = hasWeaponGear ? 0.96 : runW * 0.85 + walkW * 0.25;

    // 3. FLUID ARCHERY DRAW & 3-HIT COMBO
    let slashOpacity = 0;
    let slashScale = 1;
    let slashProgress = 0;
    let leftSlashOpacity = 0;
    let leftSlashScale = 1;
    let leftSlashProgress = 0;
    let bashOpacity = 0;
    let bashScale = 1;
    let bashProgress = 0;
    let targetSlashLight = 0;
    let targetSlashPulse = 0;
    let targetCombatForwardSpeed = 0;
    let targetSlideForwardSpeed = 0;
    let spinYawAdditive = 0;
    let pelvisPitchFlip = 0;
    let customPelvisYOverride: number | null = null;

    // 2A. SERAPHIC FLOATING HOVER POSTURE (elevated levitation with distinct bent-knee silhouette)
    const hoverLift =
      this.hoverBlend *
      (1 - this.airWeight) *
      (0.42 + Math.sin(this.idleTime * 2.15) * 0.055);
    if (this.hoverBlend > 0.01 && !this.attackActive && !this.slideActive && !this.plungeActive && !this.airVolleyActive && !this.transformAnimActive) {
      const hw = this.hoverBlend * (1 - this.airWeight);
      const floatBob = Math.sin(this.idleTime * 2.15) * 0.04;

      const hoverLeftHipX = THREE.MathUtils.lerp(-0.48 + floatBob, -0.38 + s * 0.08, activeGait);
      const hoverRightHipX = THREE.MathUtils.lerp(0.18 - floatBob * 0.5, 0.26 - s * 0.08, activeGait);
      const hoverLeftKnee = THREE.MathUtils.lerp(0.96, 0.84, activeGait);
      const hoverRightKnee = THREE.MathUtils.lerp(0.22, 0.30, activeGait);

      leftHipX = THREE.MathUtils.lerp(leftHipX, hoverLeftHipX, hw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, hoverRightHipX, hw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.10, hw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.10, hw);
      leftHipY = THREE.MathUtils.lerp(leftHipY, -0.06, hw);
      rightHipY = THREE.MathUtils.lerp(rightHipY, 0.08, hw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, hoverLeftKnee, hw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, hoverRightKnee, hw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.42, hw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.48, hw);

      pelvisYaw = THREE.MathUtils.lerp(pelvisYaw, -0.14 * idleW, hw);
      pelvisRoll = THREE.MathUtils.lerp(pelvisRoll, -this.smoothedYawRate * 0.045 * activeGait, hw);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.06 * idleW + 0.24 * walkW + 0.38 * runW, hw);
      spineTwistY = THREE.MathUtils.lerp(spineTwistY, 0.14 * idleW, hw);

      leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.26 + 0.16 * activeGait + floatBob, hw);
      leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, this.transformed && !isBow ? -0.14 : -0.12, hw);
      leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, this.transformed && !isBow ? 0.22 : 0.14, hw);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.68, hw);
      if (this.transformed && !isBow) {
        leftWristX = THREE.MathUtils.lerp(leftWristX, -0.30, hw);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, 0.06, hw);
      }

      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.24 + 0.18 * activeGait - floatBob, hw);
      rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, this.transformed && !isBow ? 0.14 : 0.12, hw);
      rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, this.transformed && !isBow ? -0.22 : -0.14, hw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.64, hw);
      if (this.transformed && !isBow) {
        rightWristX = THREE.MathUtils.lerp(rightWristX, -0.30, hw);
        rightWristZ = THREE.MathUtils.lerp(rightWristZ, -0.06, hw);
      }
    }

    // 2B. PRE-JUMP CROUCH COIL, AIRBORNE LEAP & LANDING ABSORPTION
    if (this.jumpCrouchActive && this.isGrounded) {
      this.jumpCrouchProgress = Math.min(1, this.jumpCrouchProgress + dt / this.jumpCrouchDuration);
      const cw = smoothEnvelope(this.jumpCrouchProgress);
      leftHipX = THREE.MathUtils.lerp(leftHipX, -0.78, cw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, -0.72, cw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, cw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22, cw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.46, cw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.38, cw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.68, cw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -0.66, cw);

      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.42, cw);
      leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, 0.44, cw);
      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, 0.48, cw);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.58, cw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.52, cw);
      customPelvisYOverride = THREE.MathUtils.lerp(0.90, 0.56, cw);
    }

    if (this.airWeight > 0.01 && !this.plungeActive && !this.airVolleyActive && !this.transformAnimActive && !this.skillActive) {
      const aw = this.airWeight;
      const launchStretch = THREE.MathUtils.clamp((this.verticalVel - 5.2) / 5.8, 0, 1);
      const apexTuck = THREE.MathUtils.clamp(1 - Math.abs(this.verticalVel) / 7.5, 0, 1);

      const airLeftHip = THREE.MathUtils.lerp(-0.34, -0.66, apexTuck) + launchStretch * 0.26;
      const airRightHip = THREE.MathUtils.lerp(0.14, -0.24, apexTuck) + launchStretch * 0.34;
      const airLeftKnee = THREE.MathUtils.lerp(0.58, 1.18, apexTuck) * (1 - launchStretch * 0.48);
      const airRightKnee = THREE.MathUtils.lerp(0.46, 0.72, apexTuck) * (1 - launchStretch * 0.42);
      const airLeftAnkle = 0.28 + launchStretch * 0.16;
      const airRightAnkle = 0.34 + launchStretch * 0.18;

      leftHipX = THREE.MathUtils.lerp(leftHipX, airLeftHip, aw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, airRightHip, aw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, aw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, aw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, airLeftKnee, aw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, airRightKnee, aw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, airLeftAnkle, aw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, airRightAnkle, aw);

      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.14 - launchStretch * 0.12, aw);
      if (!this.attackActive) {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.68 - launchStretch * 0.56, aw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.18, aw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.82 + launchStretch * 0.34, aw);
        rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.58 - launchStretch * 0.48, aw);
        rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.18, aw);
        rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.74 + launchStretch * 0.30, aw);
      }
    }

    if (
      this.landingImpact > 0.01 &&
      this.isGrounded &&
      !this.slideActive &&
      !this.jumpCrouchActive &&
      !this.transformed &&
      !this.transformAnimActive &&
      this.plungeSlamTimer <= 0
    ) {
      const lw = Math.sin(this.landingImpact * Math.PI * 0.5);
      leftHipX -= 0.46 * lw;
      rightHipX -= 0.42 * lw;
      leftKneeSwing += 0.74 * lw;
      rightKneeSwing += 0.68 * lw;
      leftAnkleX -= 0.28 * lw;
      rightAnkleX -= 0.25 * lw;
      spineLeanX += 0.26 * lw;
      leftShoulderX -= 0.18 * lw;
      rightShoulderX -= 0.16 * lw;
      targetSlashPulse = Math.max(targetSlashPulse, lw * 0.52);
    }

    this.combatStanceWeight = THREE.MathUtils.damp(
      this.combatStanceWeight,
      this.attackActive || this.plungeActive || this.airVolleyActive || this.plungeSlamTimer > 0 || this.skillActive ? 1 : 0,
      this.attackActive || this.plungeActive || this.airVolleyActive || this.skillActive ? 14 : 8,
      dt,
    );

    let bowIkTarget = 0;
    let bowRecoilFollow = 0;
    let bowHeadYawOverride: number | null = null;
    let bowHeadPitchOverride: number | null = null;
    let nockArrowScale = 1;

    if (this.attackActive) {
      this.attackProgress += dt / this.attackDuration;
      const p = Math.min(this.attackProgress, 1);
      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      const wind = p < 0.26 ? smoothEnvelope(p / 0.26) : 1 - smoothEnvelope((p - 0.26) / 0.22);
      const hipDrive =
        p < 0.14
          ? 0
          : p < 0.46
            ? smoothEnvelope((p - 0.14) / 0.32)
            : 1 - smoothEnvelope((p - 0.46) / 0.54);
      const strike =
        p < 0.20
          ? 0
          : p < 0.52
            ? smoothEnvelope((p - 0.20) / 0.32)
            : 1 - smoothEnvelope((p - 0.52) / 0.48);
      const elbowSnap =
        p < 0.24
          ? 0
          : p < 0.54
            ? smoothEnvelope((p - 0.24) / 0.30)
            : 1 - smoothEnvelope((p - 0.54) / 0.46);

      if (isBow && this.slideComboMode === 'bow_backshot') {
        // SLIDE + BOW ATTACK: Slide lunge forward while whipping 180° backward to shoot
        const stanceW = this.combatStanceWeight;
        const whipIn = p < 0.34 ? smoothEnvelope(p / 0.34) : p < 0.68 ? 1 : 1 - smoothEnvelope((p - 0.68) / 0.32);
        const holdAim = whipIn;
        const drawCurve =
          p < 0.38
            ? 0.18 + 0.82 * smoothEnvelope(p / 0.38)
            : p < 0.45
              ? 1.0
              : Math.max(0, 1 - smoothEnvelope((p - 0.45) / 0.08));
        bowRecoilFollow = p > 0.45 && p < 0.72 ? Math.sin(((p - 0.45) / 0.27) * Math.PI) : 0;

        this.bowDrawAmount = drawCurve;
        bowIkTarget = holdAim;
        const slidePulse = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) : 0;
        targetCombatForwardSpeed = 8.4 * slidePulse;
        spinYawAdditive = this.bowBackshotHasTarget ? 0 : Math.PI * whipIn;
        if (p > 0.78) {
          nockArrowScale = smoothEnvelope((p - 0.78) / 0.22);
        }

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.58 * holdAim, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.38 * holdAim, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.92 * holdAim, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.42 * holdAim, stanceW);
        customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.68, whipIn);

        pelvisYaw = 0.28 * holdAim;
        spineTwistY = 0.62 * holdAim;
        spineLeanX = 0.16 * holdAim - 0.06 * bowRecoilFollow;
        bowHeadYawOverride = -(pelvisYaw * 0.40 + spineTwistY * 0.88);
        bowHeadPitchOverride = -this.bowAimPitch * 0.85;

        leftShoulderX = -1.50 * holdAim - this.bowAimPitch * holdAim;
        leftShoulderZ = -0.95 * holdAim;
        leftShoulderY = 0.14 * holdAim;
        leftElbowX = -0.14 * holdAim;
        leftWristY = 0;

        if (p > 0.40 && p < 0.74) {
          const rWave = Math.sin(((p - 0.40) / 0.34) * Math.PI);
          targetSlashPulse = rWave * 0.85;
          targetSlashLight = rWave * 8.4;
          this.rig.slashLight.color.setHex(0x7ef9ff);
          this.rig.slashLight.position.set(0.0, 1.38, -0.95);
        }
      } else if (isBow) {
        const stanceW = this.combatStanceWeight;
        const holdAim = p < 0.78 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.78) / 0.22);
        const drawCurve =
          p < 0.10
            ? 0.06 * smoothEnvelope(p / 0.10)
            : p < 0.46
              ? 0.06 + 0.94 * smoothEnvelope((p - 0.10) / 0.36)
              : p < 0.54
                ? 1.0
                : Math.max(0, 1 - smoothEnvelope((p - 0.54) / 0.07));
        bowRecoilFollow = p > 0.54 && p < 0.80 ? Math.sin(((p - 0.54) / 0.26) * Math.PI) : 0;

        this.bowDrawAmount = drawCurve;
        bowIkTarget = holdAim;
        targetCombatForwardSpeed = 0;
        if (p > 0.84) {
          nockArrowScale = smoothEnvelope((p - 0.84) / 0.16);
        }

        const archerLeftHipX = -0.32 * holdAim;
        const archerRightHipX = 0.18 * holdAim;
        const archerLeftKnee = 0.54 * holdAim;
        const archerRightKnee = 0.44 * holdAim;

        leftHipX = THREE.MathUtils.lerp(leftHipX, archerLeftHipX, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, archerRightHipX, stanceW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.21 * holdAim, stanceW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.21 * holdAim, stanceW);
        leftHipY = THREE.MathUtils.lerp(leftHipY, -0.20 * holdAim, stanceW);
        rightHipY = THREE.MathUtils.lerp(rightHipY, 0.34 * holdAim, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, archerLeftKnee, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, archerRightKnee, stanceW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(archerLeftHipX + archerLeftKnee), stanceW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(archerRightHipX + archerRightKnee), stanceW);

        pelvisYaw = 0.34 * holdAim;
        spineTwistY = 0.70 * holdAim;
        spineLeanX = 0.06 * holdAim - 0.04 * bowRecoilFollow;
        bowHeadYawOverride = -(pelvisYaw * 0.40 + spineTwistY * 0.88);
        bowHeadPitchOverride = -this.bowAimPitch * 0.85;

        leftShoulderX = -1.50 * holdAim - this.bowAimPitch * holdAim;
        leftShoulderZ = -0.95 * holdAim;
        leftShoulderY = 0.14 * holdAim;
        leftElbowX = -0.14 * holdAim;
        leftWristY = 0;

        if (p > 0.50 && p < 0.80) {
          const rWave = Math.sin(((p - 0.50) / 0.30) * Math.PI);
          targetSlashPulse = rWave * 0.65;
          targetSlashLight = rWave * 7.2;
          this.rig.slashLight.color.setHex(0x7ef9ff);
          this.rig.slashLight.position.set(0.0, 1.42, 0.95);
        }
      } else if (hasSwordWeapon) {
        if (this.comboStep === 1) {
          const stanceW = this.combatStanceWeight * (0.58 + 0.42 * hipDrive);
          const stepPulse = p > 0.12 && p < 0.42 ? Math.sin(((p - 0.12) / 0.30) * Math.PI) : 0;
          targetCombatForwardSpeed = 2.2 * stepPulse;

          const lungeLeftHip = -0.50 * stanceW;
          const lungeRightHip = 0.30 * stanceW;
          const lungeLeftKnee = 0.68 * stanceW;
          const lungeRightKnee = 0.34 * stanceW;
          leftHipX = THREE.MathUtils.lerp(leftHipX, lungeLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, lungeRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.19, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.19, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.14, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.24, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, lungeLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, lungeRightKnee, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(lungeLeftHip + lungeLeftKnee), stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.26 * stanceW, stanceW);

          pelvisYaw = -0.22 * wind + 0.34 * hipDrive;
          pelvisRoll = -0.05 * wind + 0.07 * strike;

          spineTwistY = -0.44 * wind + 0.68 * strike;
          spineLeanX += -0.06 * wind + 0.22 * strike;
          spineSideZ = 0.12 * wind - 0.15 * strike;

          rightShoulderX = -1.24 * wind - 1.16 * strike;
          rightShoulderZ = 0.80 * wind - 0.32 * strike + 0.18;
          rightShoulderY = -0.66 * wind + 0.76 * strike;
          rightElbowX = -1.28 * wind - 0.24 * elbowSnap - 0.24 * (1 - wind) * (1 - elbowSnap);
          rightWristX = 0.20 * wind - 0.58 * elbowSnap;
          rightWristY = -0.26 * wind + 0.40 * strike;
          rightWristZ = 0.22 * wind + 0.44 * strike;

          if (this.transformed) {
            const leftStrike =
              p < 0.24
                ? 0
                : p < 0.58
                  ? smoothEnvelope((p - 0.24) / 0.34)
                  : 1 - smoothEnvelope((p - 0.58) / 0.42);
            leftShoulderX = -1.18 * wind - 1.16 * leftStrike;
            leftShoulderZ = -0.80 * wind + 0.32 * leftStrike - 0.18;
            leftShoulderY = 0.64 * wind - 0.74 * leftStrike;
            leftElbowX = -1.24 * wind - 0.24 * leftStrike - 0.22 * (1 - wind) * (1 - leftStrike);
            leftWristX = 0.18 * wind - 0.56 * leftStrike;
            leftWristY = 0.24 * wind - 0.38 * leftStrike;
            leftWristZ = -0.20 * wind - 0.42 * leftStrike;
          } else {
            leftShoulderX = -0.52 - 0.14 * strike;
            leftShoulderY = 0.38 - 0.16 * strike;
            leftShoulderZ = -0.34 * strike - 0.18;
            leftElbowX = -1.28;
            leftWristY = 0.18;
          }

          if (p > 0.18 && p < 0.80) {
            const localT = (p - 0.18) / 0.62;
            const arc = Math.sin(localT * Math.PI);
            slashOpacity = arc * 0.92;
            slashScale = 1.0 + arc * 0.24;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = arc;
            targetSlashLight = arc * 7.2;
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.28, 0.34);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.48, -0.34, 0.12);
            this.rig.slashLight.color.setHex(0x6ee7ff);
            this.rig.slashLight.position.set(Math.cos(slashProgress * Math.PI) * 0.8, 1.34, 0.92);

            if (this.transformed && p > 0.22) {
              const lLocalT = THREE.MathUtils.clamp((p - 0.22) / 0.58, 0, 1);
              const lArc = Math.sin(lLocalT * Math.PI);
              leftSlashOpacity = lArc * 0.92;
              leftSlashScale = 1.02 + lArc * 0.26;
              leftSlashProgress = smoothEnvelope(lLocalT);
              if (this.rig.leftSlashTrailMesh.geometry !== this.slashCrescentGeo) {
                this.rig.leftSlashTrailMesh.geometry = this.slashCrescentGeo;
              }
              this.rig.leftSlashTrailMesh.position.set(0, 1.32, 0.36);
              this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.48, 0.36, -0.14);
            }
          }
        } else if (this.comboStep === 2) {
          const coil = p < 0.20 ? smoothEnvelope(p / 0.20) : 1 - smoothEnvelope((p - 0.20) / 0.15);
          const spinT = THREE.MathUtils.clamp((p - 0.15) / 0.58, 0, 1);
          const spinProg = smoothEnvelope(spinT);
          const spinActive = p > 0.15 && p < 0.76 ? Math.sin(((p - 0.15) / 0.61) * Math.PI) : 0;
          const settle = p > 0.68 ? smoothEnvelope((p - 0.68) / 0.32) : 0;

          targetCombatForwardSpeed =
            this.slideComboMode === 'sword_spin' ? 7.4 * spinActive : 1.85 * spinActive;

          spinYawAdditive = -Math.PI * 2 * spinProg;
          pelvisYaw = 0.30 * coil * (1 - spinProg);
          pelvisRoll = -0.09 * spinActive;

          const stanceW = this.combatStanceWeight;
          const pivotLeftHip = -0.26 * (1 - spinActive * 0.15) - 0.18 * settle;
          const pivotRightHip = 0.14 * coil - 0.20 * spinActive - 0.30 * settle;
          const pivotLeftKnee = 0.48 + 0.14 * spinActive;
          const pivotRightKnee = 0.58 * spinActive + 0.44 * settle + 0.28 * coil;

          leftHipX = THREE.MathUtils.lerp(leftHipX, pivotLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, pivotRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.20 * stanceW, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, (0.28 * spinActive + 0.16) * stanceW, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.14, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.20, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, pivotLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, pivotRightKnee, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(pivotLeftHip + pivotLeftKnee), stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.28 * spinActive - 0.14 * settle, stanceW);

          spineLeanX += 0.20 * spinActive + 0.08 * settle;
          spineTwistY = 0.36 * coil - 0.44 * spinActive;
          spineSideZ = -0.14 * spinActive;

          rightShoulderX = -1.40 * spinActive - 0.62 * coil - 0.36 * settle;
          rightShoulderZ = 1.22 * spinActive - 0.20 * coil + 0.34;
          rightShoulderY = -0.34 * spinActive + 0.42 * coil;
          rightElbowX = -0.22 * spinActive - 1.20 * coil - 0.48 * settle;
          rightWristX = -0.44 * spinActive;
          rightWristY = -0.50 * spinActive;
          rightWristZ = -0.46 * spinActive;

          if (this.transformed) {
            leftShoulderX = -1.36 * spinActive - 0.58 * coil - 0.34 * settle;
            leftShoulderZ = -1.22 * spinActive + 0.20 * coil - 0.34;
            leftShoulderY = 0.34 * spinActive - 0.42 * coil;
            leftElbowX = -0.22 * spinActive - 1.18 * coil - 0.46 * settle;
            leftWristX = -0.44 * spinActive;
            leftWristY = 0.50 * spinActive;
            leftWristZ = 0.46 * spinActive;
          } else {
            leftShoulderX = -0.78;
            leftShoulderY = 0.42;
            leftShoulderZ = -0.16;
            leftElbowX = -1.34;
          }

          if (p > 0.14 && p < 0.82) {
            const localT = (p - 0.14) / 0.68;
            const arc = Math.sin(localT * Math.PI);
            slashOpacity = arc * 0.96;
            slashScale = 1.06 + arc * 0.22;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = arc * 1.15;
            targetSlashLight = arc * 8.4;
            if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.22, 0.1);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0.06, -spinProg * Math.PI * 0.55);
            this.rig.slashLight.color.setHex(0x67e8f9);
            const orbitAng = spinProg * Math.PI * 2;
            this.rig.slashLight.position.set(Math.sin(orbitAng) * 1.15, 1.3, Math.cos(orbitAng) * 1.15);

            if (this.transformed) {
              leftSlashOpacity = arc * 0.92;
              leftSlashScale = 1.12 + arc * 0.24;
              leftSlashProgress = smoothEnvelope(localT);
              if (this.rig.leftSlashTrailMesh.geometry !== this.spinCrescentGeo) {
                this.rig.leftSlashTrailMesh.geometry = this.spinCrescentGeo;
              }
              this.rig.leftSlashTrailMesh.position.set(0, 1.38, 0.1);
              this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, -0.12, -spinProg * Math.PI * 0.55 + Math.PI);
            }
          }
        } else {
          const coil = p < 0.28 ? smoothEnvelope(p / 0.26) : 1 - smoothEnvelope((p - 0.26) / 0.16);
          const thrust =
            p < 0.24
              ? 0
              : p < 0.55
                ? smoothEnvelope((p - 0.24) / 0.24)
                : 1 - smoothEnvelope((p - 0.55) / 0.45);
          const armExtend =
            p < 0.27
              ? 0
              : p < 0.55
                ? smoothEnvelope((p - 0.27) / 0.21)
                : 1 - smoothEnvelope((p - 0.55) / 0.45);

          const dashBurst = p > 0.24 && p < 0.52 ? Math.sin(((p - 0.24) / 0.28) * Math.PI) : 0;
          targetCombatForwardSpeed = 5.8 * dashBurst;

          const stanceW = this.combatStanceWeight;
          const lungeRightHip = -0.20 * coil - 0.68 * thrust;
          const lungeLeftHip = -0.18 * coil + 0.50 * thrust;
          const lungeRightKnee = 0.58 * coil + 0.90 * thrust;
          const lungeLeftKnee = 0.52 * coil + 0.24 * thrust;

          leftHipX = THREE.MathUtils.lerp(leftHipX, lungeLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, lungeRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.19, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.19, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.26, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.12, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, lungeLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, lungeRightKnee, stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(lungeRightHip + lungeRightKnee), stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.42 * thrust - 0.22 * coil, stanceW);

          pelvisYaw = -0.26 * coil - 0.34 * thrust;
          pelvisRoll = 0.04 * thrust;

          spineTwistY = -0.34 * coil - 0.36 * thrust;
          spineLeanX += 0.08 * coil + 0.32 * thrust;
          spineSideZ = 0.07 * thrust;

          if (this.transformed) {
            leftShoulderX = 0.42 * coil - 1.50 * thrust;
            leftShoulderZ = -0.26 * coil - 0.08 * thrust;
            leftShoulderY = 0.20 * coil - 0.14 * thrust;
            leftElbowX = -1.62 * coil - 0.08 * armExtend;
            leftWristX = 0.18 * coil + 0.22 * armExtend;
            leftWristY = -0.12 * armExtend;
            leftWristZ = 0;
          } else {
            leftShoulderX = -1.14 * coil - 0.44 * thrust;
            leftShoulderY = 0.44 * coil + 0.20 * thrust;
            leftShoulderZ = -0.14 - 0.34 * thrust;
            leftElbowX = -1.12 * coil - 1.05 * thrust;
            leftWristX = 0.22 * coil;
          }

          rightShoulderX = 0.42 * coil - 1.52 * thrust;
          rightShoulderZ = 0.26 * coil + 0.08 * thrust;
          rightShoulderY = -0.20 * coil + 0.14 * thrust;
          rightElbowX = -1.64 * coil - 0.08 * armExtend;
          rightWristX = 0.18 * coil + 0.22 * armExtend;
          rightWristY = 0.12 * armExtend;
          rightWristZ = 0;

          if (p > 0.24 && p < 0.72) {
            const localT = (p - 0.24) / 0.48;
            const pWave = Math.sin(localT * Math.PI);
            bashOpacity = pWave * (this.transformed ? 1.0 : 0.94);
            bashScale = (this.transformed ? 0.98 : 0.88) + pWave * 0.36;
            bashProgress = localT;
            targetSlashPulse = pWave * 1.05;
            targetSlashLight = pWave * (this.transformed ? 11.2 : 9.6);
            this.rig.bashTrailMesh.position.set(this.transformed ? 0 : 0.14, 1.24, 1.12 + thrust * 0.42);
            this.rig.bashTrailMesh.rotation.set(0, 0, localT * 1.6);
            this.rig.slashLight.color.setHex(this.transformed ? 0xbae6fd : 0xfde68a);
            this.rig.slashLight.position.set(this.transformed ? 0 : 0.14, 1.28, 1.35 + thrust * 0.45);
          }
        }
      } else {
        // Unarmored bare-handed 3-hit martial combo
        const isSpin = this.comboStep === 2;
        const isThrust = this.comboStep === 3;
        const stanceW = this.combatStanceWeight * (0.5 + 0.5 * hipDrive);

        if (isSpin) {
          const spinT = THREE.MathUtils.clamp((p - 0.16) / 0.56, 0, 1);
          const spinProg = smoothEnvelope(spinT);
          const spinActive = p > 0.16 && p < 0.74 ? Math.sin(((p - 0.16) / 0.58) * Math.PI) : 0;
          spinYawAdditive = -Math.PI * 2 * spinProg;
          targetCombatForwardSpeed = 1.8 * spinActive;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.25, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.25 * spinActive + 0.14, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.46, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.55 * spinActive + 0.28, stanceW);
          rightShoulderX = -1.42 * spinActive;
          rightShoulderZ = 1.18 * spinActive + 0.25;
          rightElbowX = -0.22 * spinActive;
          leftShoulderX = -0.85;
          leftElbowX = -1.65;
          if (p > 0.16 && p < 0.78) {
            const localT = (p - 0.16) / 0.62;
            const wave = Math.sin(localT * Math.PI);
            slashOpacity = wave * 0.82;
            slashScale = 0.98 + wave * 0.2;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = wave * 0.65;
            targetSlashLight = wave * 6.5;
            if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.24, 0.1);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0, -spinProg * Math.PI * 0.5);
            this.rig.slashLight.color.setHex(0x67e8f9);
            this.rig.slashLight.position.set(0, 1.32, 0.9);
          }
        } else if (isThrust) {
          const lungeWave = p > 0.22 && p < 0.52 ? Math.sin(((p - 0.22) / 0.30) * Math.PI) : 0;
          targetCombatForwardSpeed = 5.0 * lungeWave;
          rightHipX = THREE.MathUtils.lerp(rightHipX, -0.62 * strike, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.82 * strike, stanceW);
          leftHipX = THREE.MathUtils.lerp(leftHipX, 0.46 * strike, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.17, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.17, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.42 * strike, stanceW);
          spineTwistY = -0.45 * strike;
          spineLeanX += 0.32 * strike;
          rightShoulderX = 0.35 * wind - 1.56 * strike;
          rightElbowX = -1.55 * wind - 0.08 * elbowSnap;
          leftShoulderX = -0.75;
          leftElbowX = -1.65;
          if (p > 0.24 && p < 0.72) {
            const localT = (p - 0.24) / 0.48;
            const wave = Math.sin(localT * Math.PI);
            bashOpacity = wave * 0.84;
            bashScale = 0.85 + wave * 0.32;
            bashProgress = localT;
            targetSlashLight = wave * 7.5;
            this.rig.bashTrailMesh.position.set(0.14, 1.24, 1.15 + wave * 0.25);
            this.rig.slashLight.color.setHex(0xfde68a);
            this.rig.slashLight.position.set(0.14, 1.28, 1.35);
          }
        } else {
          targetCombatForwardSpeed = 2.0 * (p > 0.14 && p < 0.42 ? Math.sin(((p - 0.14) / 0.28) * Math.PI) : 0);
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.40 * stanceW, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.56 * stanceW, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.28 * stanceW, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.16, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.16, stanceW);
          pelvisYaw = -0.18 * wind + 0.26 * hipDrive;
          spineTwistY = -0.30 * wind + 0.52 * strike;
          spineLeanX += 0.24 * strike;
          rightShoulderX = 0.35 * wind - 1.58 * strike;
          rightShoulderZ = 0.14 * strike + 0.18 * wind;
          rightElbowX = -1.35 * wind - 0.08 * elbowSnap;
          leftShoulderX = -0.85 * Math.max(strike, wind);
          leftShoulderZ = -0.25;
          leftElbowX = -1.75;
          if (p > 0.20 && p < 0.76) {
            const localT = (p - 0.20) / 0.56;
            const wave = Math.sin(localT * Math.PI);
            slashOpacity = wave * 0.78;
            slashScale = 0.86 + wave * 0.24;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = wave * 0.55;
            targetSlashLight = wave * 5.8;
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.28, 0.36);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0, 0.24);
            this.rig.slashLight.color.setHex(0x6ee7ff);
            this.rig.slashLight.position.set(0, 1.32, 0.9);
          }
        }
      }
    } else {
      this.rig.bashTrailMesh.position.set(-0.22, 1.24, 0.72);
    }

    // 3B. EXPLOSIVE FORWARD-SPRING DASH SLIDE
    if (this.slideActive) {
      this.slideProgress += dt / this.slideDuration;
      const sp = Math.min(this.slideProgress, 1);
      const slideIn = sp < 0.08 ? smoothEnvelope(sp / 0.08) : 1;
      const slideOut = sp > 0.72 ? 1 - smoothEnvelope((sp - 0.72) / 0.28) : 1;
      const sw = slideIn * slideOut;

      const burstCurve =
        sp < 0.06 ? smoothEnvelope(sp / 0.06) : Math.pow(Math.max(0, 1 - (sp - 0.06) / 0.94), 1.25);
      targetSlideForwardSpeed = 16.8 * burstCurve;
      targetSlashPulse = Math.max(targetSlashPulse, sw * 1.18);
      targetLeftFist = 0.94;
      targetRightFist = 0.96;

      leftHipX = THREE.MathUtils.lerp(leftHipX, 0.76, sw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, -1.04, sw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, sw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.16, sw);
      leftHipY = THREE.MathUtils.lerp(leftHipY, -0.10, sw);
      rightHipY = THREE.MathUtils.lerp(rightHipY, 0.08, sw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.26, sw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.88, sw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.50, sw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.16, sw);

      pelvisYaw = THREE.MathUtils.lerp(pelvisYaw, -0.24, sw);
      pelvisRoll = THREE.MathUtils.lerp(pelvisRoll, -0.08, sw);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.48, sw);
      spineTwistY = THREE.MathUtils.lerp(spineTwistY, 0.24, sw);
      spineSideZ = THREE.MathUtils.lerp(spineSideZ, 0.06, sw);

      if (this.transformed && !isBow) {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, 0.84, sw);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.16, sw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.28, sw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.28, sw);
        leftWristX = THREE.MathUtils.lerp(leftWristX, -0.18, sw);
      } else {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.18, sw);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.36, sw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.20, sw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.74, sw);
      }

      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, 0.86, sw);
      rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.28, sw);
      rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.16, sw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.28, sw);
      rightWristX = THREE.MathUtils.lerp(rightWristX, -0.18, sw);

      customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.58, sw);

      if (sp > 0.04 && sp < 0.68) {
        const dashWave = Math.sin(((sp - 0.04) / 0.64) * Math.PI);
        bashOpacity = Math.max(bashOpacity, dashWave * 0.48);
        bashScale = 0.86 + dashWave * 0.24;
        bashProgress = (sp - 0.04) / 0.64;
        this.rig.bashTrailMesh.position.set(0, 0.82, 0.95);
        this.rig.bashTrailMesh.rotation.set(0, 0, sp * 2.2);
      }

      if (sp >= 1) {
        this.slideActive = false;
      }
    }

    // 3C. SWORD JUMP + ATTACK: FORWARD FLIP -> DOWNWARD STAB
    if (this.plungeActive) {
      this.plungeElapsed += dt;
      const flipDuration = 0.42;
      const flipT = THREE.MathUtils.clamp(this.plungeElapsed / flipDuration, 0, 1);
      const flipEase = smoothEnvelope(flipT);
      const diveT = THREE.MathUtils.clamp((this.plungeElapsed - 0.30) / 0.16, 0, 1);
      const diveEase = smoothEnvelope(diveT);

      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      pelvisPitchFlip = Math.PI * 2 * flipEase;
      pelvisYaw = 0;
      pelvisRoll = 0;

      leftHipX = THREE.MathUtils.lerp(-0.96, -0.52, diveEase);
      rightHipX = THREE.MathUtils.lerp(-0.88, 0.20, diveEase);
      leftHipZ = -0.16;
      rightHipZ = 0.16;
      leftKneeSwing = THREE.MathUtils.lerp(1.52, 0.96, diveEase);
      rightKneeSwing = THREE.MathUtils.lerp(1.46, 0.60, diveEase);
      leftAnkleX = THREE.MathUtils.lerp(0.32, 0.22, diveEase);
      rightAnkleX = THREE.MathUtils.lerp(0.32, 0.26, diveEase);

      spineLeanX = THREE.MathUtils.lerp(0.46, 0.34, diveEase);
      spineTwistY = THREE.MathUtils.lerp(0.08, 0.16, diveEase);
      spineSideZ = 0;

      rightShoulderX = THREE.MathUtils.lerp(-1.56, -1.04, diveEase);
      rightShoulderZ = THREE.MathUtils.lerp(0.32, 0.12, diveEase);
      rightShoulderY = 0.04;
      rightElbowX = THREE.MathUtils.lerp(-1.14, -0.14, diveEase);
      rightWristX = THREE.MathUtils.lerp(-0.20, 1.24, diveEase);
      rightWristY = 0;
      rightWristZ = 0;

      if (this.transformed) {
        leftShoulderX = THREE.MathUtils.lerp(-1.56, -1.04, diveEase);
        leftShoulderZ = THREE.MathUtils.lerp(-0.32, -0.12, diveEase);
        leftShoulderY = -0.04;
        leftElbowX = THREE.MathUtils.lerp(-1.14, -0.14, diveEase);
        leftWristX = THREE.MathUtils.lerp(-0.20, 1.24, diveEase);
        leftWristY = 0;
        leftWristZ = 0;
      } else {
        leftShoulderX = THREE.MathUtils.lerp(-1.08, -0.52, diveEase);
        leftShoulderY = 0.28;
        leftShoulderZ = THREE.MathUtils.lerp(-0.20, -0.40, diveEase);
        leftElbowX = THREE.MathUtils.lerp(-1.44, -1.08, diveEase);
      }

      const airArc = Math.min(1, this.plungeElapsed * 5.0);
      slashOpacity = airArc * (1 - diveEase * 0.45) * 0.95;
      slashScale = 1.08 + Math.sin(flipT * Math.PI) * 0.22;
      slashProgress = flipT;
      targetSlashLight = airArc * 9.5;
      if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
        this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
      }
      this.rig.slashTrailMesh.position.set(0, 1.15, 0.12);
      this.rig.slashTrailMesh.rotation.set(0, Math.PI * 0.5, -flipEase * Math.PI * 0.85);
      this.rig.slashLight.color.setHex(0x7ef9ff);
      this.rig.slashLight.position.set(0, 1.0 + (1 - diveEase) * 0.4, 0.85);

      if (this.transformed) {
        leftSlashOpacity = slashOpacity * 0.85;
        leftSlashScale = slashScale * 1.05;
        leftSlashProgress = slashProgress;
        if (this.rig.leftSlashTrailMesh.geometry !== this.spinCrescentGeo) {
          this.rig.leftSlashTrailMesh.geometry = this.spinCrescentGeo;
        }
        this.rig.leftSlashTrailMesh.position.set(-0.2, 1.15, 0.12);
        this.rig.leftSlashTrailMesh.rotation.set(0, Math.PI * 0.5, -flipEase * Math.PI * 0.85 + 0.4);
      }

      if (diveEase > 0.35) {
        const beamW = (diveEase - 0.35) / 0.65;
        bashOpacity = beamW * 0.72;
        bashScale = 0.92 + beamW * 0.25;
        bashProgress = (this.plungeElapsed * 2.5) % 1;
        this.rig.bashTrailMesh.position.set(this.transformed ? 0 : 0.14, 0.65, 0.65);
        this.rig.bashTrailMesh.rotation.set(Math.PI * 0.5, 0, this.plungeElapsed * 6.0);
      }
    } else if (this.plungeSlamTimer > 0) {
      const slamNorm = this.plungeSlamTimer / 0.44;
      const slamW = smoothEnvelope(Math.min(1, slamNorm * 1.45));

      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      leftHipX = THREE.MathUtils.lerp(leftHipX, -0.88, slamW);
      rightHipX = THREE.MathUtils.lerp(rightHipX, 0.36, slamW);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, slamW);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22, slamW);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.50, slamW);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.56, slamW);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.62, slamW);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.42, slamW);

      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.48, slamW);
      spineTwistY = THREE.MathUtils.lerp(spineTwistY, this.transformed ? 0 : 0.22, slamW);

      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.04, slamW);
      rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.12, slamW);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.12, slamW);
      rightWristX = THREE.MathUtils.lerp(rightWristX, 1.34, slamW);
      rightWristY = 0;
      rightWristZ = 0;

      if (this.transformed) {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.04, slamW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.14, slamW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.12, slamW);
        leftWristX = THREE.MathUtils.lerp(leftWristX, 1.34, slamW);
        leftWristY = 0;
        leftWristZ = 0;
      } else {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.48, slamW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.46, slamW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.12, slamW);
      }

      customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.54, slamW);
      targetSlashPulse = Math.max(targetSlashPulse, slamW * 1.85);
      targetSlashLight = Math.max(targetSlashLight, slamW * 11.5);
      this.rig.slashLight.color.setHex(0x9ef9ff);
      this.rig.slashLight.position.set(this.transformed ? 0 : 0.14, 0.42, 0.85);
    }

    // 3D. BOW JUMP + ATTACK: MID-AIR HOVER VOLLEY
    if (this.airVolleyActive && isBow) {
      this.airVolleyElapsed += dt;
      const t = this.airVolleyElapsed;
      const vt = Math.min(t / this.airVolleyDuration, 1);
      const holdAim = vt < 0.84 ? smoothEnvelope(vt / 0.16) : 1 - smoothEnvelope((vt - 0.84) / 0.16);

      let volleyDraw = 0;
      if (t < 0.26) {
        volleyDraw = 0.15 + 0.85 * smoothEnvelope(t / 0.22);
      } else if (t < 0.30) {
        volleyDraw = 1.0 - smoothEnvelope((t - 0.26) / 0.04);
      } else if (t < 0.50) {
        volleyDraw = 0.12 + 0.88 * smoothEnvelope((t - 0.30) / 0.17);
      } else if (t < 0.54) {
        volleyDraw = 1.0 - smoothEnvelope((t - 0.50) / 0.04);
      } else if (t < 0.74) {
        volleyDraw = 0.12 + 0.88 * smoothEnvelope((t - 0.54) / 0.17);
      } else {
        volleyDraw = Math.max(0, 1.0 - smoothEnvelope((t - 0.74) / 0.06));
      }

      const recoil1 = t >= 0.26 && t < 0.35 ? Math.sin(((t - 0.26) / 0.09) * Math.PI) : 0;
      const recoil2 = t >= 0.50 && t < 0.59 ? Math.sin(((t - 0.50) / 0.09) * Math.PI) : 0;
      const recoil3 = t >= 0.74 && t < 0.85 ? Math.sin(((t - 0.74) / 0.11) * Math.PI) : 0;
      bowRecoilFollow = Math.max(recoil1, recoil2, recoil3);

      this.bowDrawAmount = volleyDraw;
      bowIkTarget = holdAim;
      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      leftHipX = -0.64 * holdAim;
      rightHipX = 0.28 * holdAim;
      leftHipZ = -0.20 * holdAim;
      rightHipZ = 0.20 * holdAim;
      leftHipY = -0.14 * holdAim;
      rightHipY = 0.24 * holdAim;
      leftKneeSwing = 1.22 * holdAim;
      rightKneeSwing = 0.62 * holdAim;
      leftAnkleX = 0.32 * holdAim;
      rightAnkleX = 0.38 * holdAim;

      const downwardPitch = Math.min(-0.56, this.bowAimPitch - 0.25);
      pelvisYaw = 0.34 * holdAim;
      spineTwistY = 0.70 * holdAim;
      spineLeanX = 0.24 * holdAim - 0.05 * bowRecoilFollow;
      bowHeadYawOverride = -(pelvisYaw * 0.40 + spineTwistY * 0.88);
      bowHeadPitchOverride = -downwardPitch * 0.78;

      leftShoulderX = -1.50 * holdAim - downwardPitch * holdAim;
      leftShoulderZ = -0.95 * holdAim;
      leftShoulderY = 0.14 * holdAim;
      leftElbowX = -0.14 * holdAim;
      leftWristY = 0;

      targetSlashLight = Math.max(targetSlashLight, (0.4 + bowRecoilFollow * 1.4) * 5.2 * holdAim);
      this.rig.slashLight.color.setHex(0x7ef9ff);
      this.rig.slashLight.position.set(0, 1.38, 0.95);

      if (vt >= 1) {
        this.airVolleyActive = false;
        this.attackCooldown = 0.12;
      }
    }

    // 3E. TRANSFORMATION CHOREOGRAPHY
    let transformAuraBoost = 0;
    let transformBeamOpacity = 0;
    let wingBurstSpread = 0;
    if (this.transformAnimActive) {
      this.transformAnimElapsed += dt;
      const tp = Math.min(this.transformAnimElapsed / this.transformAnimDuration, 1);

      if (this.transformToSeraphic) {
        if (tp < 0.40) {
          const cw = smoothEnvelope(tp / 0.24);
          transformAuraBoost = cw * 0.9;

          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.44, cw);
          rightHipX = THREE.MathUtils.lerp(rightHipX, -0.40, cw);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, cw);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, cw);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.84, cw);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.78, cw);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.38, cw);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -0.36, cw);

          spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.24, cw);
          spineTwistY = 0;
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.96, cw);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.72, cw);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, 0.36, cw);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.52, cw);

          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.06, cw);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.74, cw);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, -0.36, cw);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.54, cw);

          targetLeftFist = 1.0;
          targetRightFist = 1.0;
          customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.74, cw);
        } else {
          if (!this.transformBurstFired) {
            this.transformBurstFired = true;
            this.pendingTransformBurst = true;
            this.transformed = true;
            this.refreshAppearanceVisibility();
          }

          const spreadT = THREE.MathUtils.clamp((tp - 0.40) / 0.24, 0, 1);
          const settleT = THREE.MathUtils.clamp((tp - 0.74) / 0.26, 0, 1);
          const spreadW = smoothEnvelope(spreadT) * (1 - smoothEnvelope(settleT));
          const beamEnv = tp < 0.78 ? Math.sin(((tp - 0.40) / 0.38) * Math.PI) : 0;

          transformAuraBoost = 1.0 + Math.max(0, beamEnv) * 1.4;
          transformBeamOpacity = Math.max(0, beamEnv);
          wingBurstSpread = smoothEnvelope(spreadT) * (1 - smoothEnvelope(settleT) * 0.75);
          targetSlashLight = Math.max(targetSlashLight, Math.max(0, beamEnv) * 12.0);
          this.rig.slashLight.color.setHex(0xe0f2fe);
          this.rig.slashLight.position.set(0, 1.5, 0.4);

          leftHipX = THREE.MathUtils.lerp(-0.44, -0.66, spreadW);
          rightHipX = THREE.MathUtils.lerp(-0.40, 0.24, spreadW);
          leftKneeSwing = THREE.MathUtils.lerp(0.84, 1.24, spreadW);
          rightKneeSwing = THREE.MathUtils.lerp(0.78, 0.32, spreadW);
          leftAnkleX = 0.42;
          rightAnkleX = 0.48;

          spineLeanX = THREE.MathUtils.lerp(0.24, -0.22, spreadW);
          spineTwistY = 0;

          leftShoulderX = THREE.MathUtils.lerp(-0.96, -0.26, smoothEnvelope(spreadT));
          leftShoulderY = THREE.MathUtils.lerp(0.72, -0.44, smoothEnvelope(spreadT));
          leftShoulderZ = THREE.MathUtils.lerp(0.36, -1.32, smoothEnvelope(spreadT));
          leftElbowX = THREE.MathUtils.lerp(-1.52, -0.18, smoothEnvelope(spreadT));

          rightShoulderX = THREE.MathUtils.lerp(-1.06, -0.26, smoothEnvelope(spreadT));
          rightShoulderY = THREE.MathUtils.lerp(-0.74, 0.44, smoothEnvelope(spreadT));
          rightShoulderZ = THREE.MathUtils.lerp(-0.36, 1.32, smoothEnvelope(spreadT));
          rightElbowX = THREE.MathUtils.lerp(-1.54, -0.18, smoothEnvelope(spreadT));

          if (settleT > 0) {
            const se = smoothEnvelope(settleT);
            leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.14, se);
            leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.22, se);
            leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.68, se);
            rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.14, se);
            rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.22, se);
            rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.64, se);
            spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.06, se);
          }

          targetLeftFist = isBow ? 0.35 : 0.96;
          targetRightFist = 0.96;
        }
      } else {
        if (!this.transformBurstFired && tp >= 0.38) {
          this.transformBurstFired = true;
          this.pendingTransformBurst = true;
          this.transformed = false;
          this.refreshAppearanceVisibility();
        }
        transformAuraBoost = (1 - tp) * 0.85;
      }

      if (tp >= 1) {
        this.transformAnimActive = false;
      }
    }

    // 3F. KNIGHT DEFEAT: SLOWLY SINK ONTO BOTH KNEES
    if (this.dead) {
      this.deathElapsed += dt;
      const tDrop = smoothEnvelope(this.deathElapsed / 0.52);
      const tKneel = smoothEnvelope((this.deathElapsed - 0.42) / 0.88);
      const breathFaint = Math.sin(this.idleTime * 1.4) * 0.012 * (1 - tKneel * 0.6);

      leftHipX = THREE.MathUtils.lerp(-0.74 * tDrop, -0.32, tKneel);
      rightHipX = THREE.MathUtils.lerp(0.24 * tDrop, -0.28, tKneel);
      leftHipZ = THREE.MathUtils.lerp(-0.18, -0.14, tKneel);
      rightHipZ = THREE.MathUtils.lerp(0.18, 0.14, tKneel);
      leftHipY = THREE.MathUtils.lerp(-0.10, -0.06, tKneel);
      rightHipY = THREE.MathUtils.lerp(0.12, 0.06, tKneel);
      leftKneeSwing = THREE.MathUtils.lerp(1.26 * tDrop, 1.84, tKneel);
      rightKneeSwing = THREE.MathUtils.lerp(1.52 * tDrop, 1.88, tKneel);
      leftAnkleX = THREE.MathUtils.lerp(-0.48 * tDrop, 0.34, tKneel);
      rightAnkleX = THREE.MathUtils.lerp(0.42 * tDrop, 0.34, tKneel);

      pelvisYaw = THREE.MathUtils.lerp(-0.14 * tDrop, 0, tKneel);
      pelvisRoll = THREE.MathUtils.lerp(0.06 * tDrop, 0, tKneel);
      spineLeanX = THREE.MathUtils.lerp(0.28 * tDrop, 0.62, tKneel) + breathFaint;
      spineTwistY = THREE.MathUtils.lerp(-0.18 * tDrop, 0, tKneel);
      spineSideZ = 0;

      leftShoulderX = THREE.MathUtils.lerp(-0.62 * tDrop, -0.18, tKneel);
      leftShoulderZ = THREE.MathUtils.lerp(-0.24, -0.16, tKneel);
      leftShoulderY = THREE.MathUtils.lerp(0.28 * tDrop, 0.08, tKneel);
      leftElbowX = THREE.MathUtils.lerp(-1.24 * tDrop, -0.44, tKneel);
      leftWristX = THREE.MathUtils.lerp(0, 0.24, tKneel);
      leftWristY = 0;
      leftWristZ = 0;

      rightShoulderX = THREE.MathUtils.lerp(-0.68 * tDrop, -0.14, tKneel);
      rightShoulderZ = THREE.MathUtils.lerp(0.24, 0.18, tKneel);
      rightShoulderY = THREE.MathUtils.lerp(-0.22 * tDrop, -0.06, tKneel);
      rightElbowX = THREE.MathUtils.lerp(-1.32 * tDrop, -0.36, tKneel);
      rightWristX = THREE.MathUtils.lerp(0, 0.42, tKneel);
      rightWristY = 0;
      rightWristZ = 0;

      bowHeadPitchOverride = THREE.MathUtils.lerp(-0.18 * tDrop, 0.56, tKneel);
      bowHeadYawOverride = THREE.MathUtils.lerp(0.12 * tDrop, 0, tKneel);
      bowIkTarget = 0;
      this.bowDrawAmount = 0;
      targetLeftFist = 0.45;
      targetRightFist = hasWeaponGear ? 0.72 : 0.45;
      targetCombatForwardSpeed = 0;
      targetSlideForwardSpeed = 0;
      targetSlashLight = 0;
      slashOpacity = 0;
      leftSlashOpacity = 0;
      bashOpacity = 0;

      customPelvisYOverride = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.92, 0.62, tDrop),
        0.45,
        tKneel,
      );
    }

    // 3G. 16-SKILL CHOREOGRAPHY (modular evaluator)
    if (this.skillActive && !this.dead) {
      this.skillElapsed += dt;
      targetLeftFist = isBow ? 0.94 : 1.0;
      targetRightFist = 1.0;

      const skillState: SkillPoseState = {
        skillKit: this.skillKit,
        skillSlot: this.skillSlot,
        skillElapsed: this.skillElapsed,
        skillDuration: this.skillDuration,
        skillBeatsFired: this.skillBeatsFired,
        shieldHiddenForThrow: this.shieldHiddenForThrow,
        bowAimPitch: this.bowAimPitch,
        bowDrawAmount: this.bowDrawAmount,
        bowIkTarget,
        bowRecoilFollow,
        bowHeadYawOverride,
        bowHeadPitchOverride,
        targetCombatForwardSpeed,
        targetSlashLight,
        pelvisYaw,
        pelvisPitchFlip,
        spinYawAdditive,
        spineLeanX,
        spineTwistY,
        leftHipX,
        rightHipX,
        leftKneeSwing,
        rightKneeSwing,
        leftShoulderX,
        leftShoulderY,
        leftShoulderZ,
        leftElbowX,
        leftWristX,
        leftWristY,
        rightShoulderX,
        rightShoulderY,
        rightShoulderZ,
        rightElbowX,
        rightWristX,
        rightWristY,
        slashOpacity,
        slashScale,
        slashProgress,
        leftSlashOpacity,
        leftSlashScale,
        leftSlashProgress,
        bashOpacity,
        bashScale,
        bashProgress,
        wingBurstSpread,
        transformAuraBoost,
        customPelvisYOverride,
        pendingSkillJumpVel: this.pendingSkillJumpVel,
        refreshVisibilityNeeded: false,
        skillFinished: false,
      };

      evaluateSkillChoreography(
        skillState,
        this.group,
        this.rig,
        this.slashCrescentGeo,
        (out) => this.getLeftHandWorldPos(out),
        onSkillEvent,
      );

      this.skillBeatsFired = skillState.skillBeatsFired;
      this.shieldHiddenForThrow = skillState.shieldHiddenForThrow;
      this.bowDrawAmount = skillState.bowDrawAmount;
      this.pendingSkillJumpVel = skillState.pendingSkillJumpVel;

      bowIkTarget = skillState.bowIkTarget;
      bowRecoilFollow = skillState.bowRecoilFollow;
      bowHeadYawOverride = skillState.bowHeadYawOverride;
      bowHeadPitchOverride = skillState.bowHeadPitchOverride;
      targetCombatForwardSpeed = skillState.targetCombatForwardSpeed;
      targetSlashLight = skillState.targetSlashLight;
      pelvisYaw = skillState.pelvisYaw;
      pelvisPitchFlip = skillState.pelvisPitchFlip;
      spinYawAdditive = skillState.spinYawAdditive;
      spineLeanX = skillState.spineLeanX;
      spineTwistY = skillState.spineTwistY;
      leftHipX = skillState.leftHipX;
      rightHipX = skillState.rightHipX;
      leftKneeSwing = skillState.leftKneeSwing;
      rightKneeSwing = skillState.rightKneeSwing;
      leftShoulderX = skillState.leftShoulderX;
      leftShoulderY = skillState.leftShoulderY;
      leftShoulderZ = skillState.leftShoulderZ;
      leftElbowX = skillState.leftElbowX;
      leftWristX = skillState.leftWristX;
      leftWristY = skillState.leftWristY;
      rightShoulderX = skillState.rightShoulderX;
      rightShoulderY = skillState.rightShoulderY;
      rightShoulderZ = skillState.rightShoulderZ;
      rightElbowX = skillState.rightElbowX;
      rightWristX = skillState.rightWristX;
      rightWristY = skillState.rightWristY;
      slashOpacity = skillState.slashOpacity;
      slashScale = skillState.slashScale;
      slashProgress = skillState.slashProgress;
      leftSlashOpacity = skillState.leftSlashOpacity;
      leftSlashScale = skillState.leftSlashScale;
      leftSlashProgress = skillState.leftSlashProgress;
      bashOpacity = skillState.bashOpacity;
      bashScale = skillState.bashScale;
      bashProgress = skillState.bashProgress;
      wingBurstSpread = skillState.wingBurstSpread;
      transformAuraBoost = skillState.transformAuraBoost;
      customPelvisYOverride = skillState.customPelvisYOverride;

      if (skillState.skillFinished) {
        this.skillActive = false;
      }
      if (skillState.refreshVisibilityNeeded) {
        this.refreshAppearanceVisibility();
      }
    } else if (this.skillSlamHoldTimer > 0) {
      const w = smoothEnvelope(Math.min(1, (this.skillSlamHoldTimer / 0.36) * 1.4));
      leftHipX = THREE.MathUtils.lerp(leftHipX, -0.88, w);
      rightHipX = THREE.MathUtils.lerp(rightHipX, 0.36, w);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.5, w);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.54, w);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.46, w);
      leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.04, w);
      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.04, w);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.12, w);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.12, w);
      leftWristX = THREE.MathUtils.lerp(leftWristX, 1.34, w);
      rightWristX = THREE.MathUtils.lerp(rightWristX, 1.34, w);
      customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.54, w);
    }

    // Grounded crouch height calculation
    const hLeft = (0.46 * Math.cos(leftHipX) + 0.40 * Math.cos(leftHipX + leftKneeSwing)) * Math.cos(leftHipZ);
    const hRight = (0.46 * Math.cos(rightHipX) + 0.40 * Math.cos(rightHipX + rightKneeSwing)) * Math.cos(rightHipZ);
    const stancePelvisY = 0.080 + (0.72 * Math.min(hLeft, hRight) + 0.28 * Math.max(hLeft, hRight)) + breathBob;
    const locoPelvisY = 0.935 - runW * 0.045 + bounce * (1 - this.airWeight);
    const stanceWeight = Math.max(idleW, this.combatStanceWeight);
    let targetPelvisY = THREE.MathUtils.lerp(locoPelvisY, stancePelvisY, stanceWeight);
    if (this.airWeight > 0.02 && !this.plungeActive) {
      targetPelvisY = THREE.MathUtils.lerp(targetPelvisY, 0.95, this.airWeight);
    }
    if (customPelvisYOverride !== null) {
      targetPelvisY = customPelvisYOverride;
    }
    targetPelvisY += hoverLift;

    this.slashPulse = THREE.MathUtils.damp(this.slashPulse, targetSlashPulse, 15, dt);
    this.combatForwardSpeed = THREE.MathUtils.damp(this.combatForwardSpeed, targetCombatForwardSpeed, 17, dt);
    this.slideForwardSpeed = THREE.MathUtils.damp(this.slideForwardSpeed, targetSlideForwardSpeed, 22, dt);

    // Apply Smooth Lower-Body, Grounded Ankle Roll & Pelvis Damping
    this.rig.leftHip.rotation.x = THREE.MathUtils.damp(this.rig.leftHip.rotation.x, leftHipX, 15, dt);
    this.rig.rightHip.rotation.x = THREE.MathUtils.damp(this.rig.rightHip.rotation.x, rightHipX, 15, dt);
    this.rig.leftHip.rotation.z = THREE.MathUtils.damp(this.rig.leftHip.rotation.z, leftHipZ, 14, dt);
    this.rig.rightHip.rotation.z = THREE.MathUtils.damp(this.rig.rightHip.rotation.z, rightHipZ, 14, dt);
    this.rig.leftHip.rotation.y = THREE.MathUtils.damp(this.rig.leftHip.rotation.y, leftHipY, 14, dt);
    this.rig.rightHip.rotation.y = THREE.MathUtils.damp(this.rig.rightHip.rotation.y, rightHipY, 14, dt);

    this.rig.leftKnee.rotation.x = THREE.MathUtils.damp(this.rig.leftKnee.rotation.x, leftKneeSwing, 15, dt);
    this.rig.rightKnee.rotation.x = THREE.MathUtils.damp(this.rig.rightKnee.rotation.x, rightKneeSwing, 15, dt);

    this.rig.leftAnkle.rotation.x = THREE.MathUtils.damp(this.rig.leftAnkle.rotation.x, leftAnkleX, 14, dt);
    this.rig.rightAnkle.rotation.x = THREE.MathUtils.damp(this.rig.rightAnkle.rotation.x, rightAnkleX, 14, dt);
    this.rig.leftAnkle.rotation.z = THREE.MathUtils.damp(this.rig.leftAnkle.rotation.z, -leftHipZ * 0.94, 14, dt);
    this.rig.rightAnkle.rotation.z = THREE.MathUtils.damp(this.rig.rightAnkle.rotation.z, -rightHipZ * 0.94, 14, dt);

    this.rig.leftTasset.rotation.z = THREE.MathUtils.damp(
      this.rig.leftTasset.rotation.z,
      -0.06 + leftHipZ * 0.85 - Math.max(0, -leftHipX) * 0.35,
      12,
      dt,
    );
    this.rig.rightTasset.rotation.z = THREE.MathUtils.damp(
      this.rig.rightTasset.rotation.z,
      0.06 + rightHipZ * 0.85 + Math.max(0, -rightHipX) * 0.35,
      12,
      dt,
    );

    this.rig.pelvis.position.x = THREE.MathUtils.damp(this.rig.pelvis.position.x, targetPelvisX, 12, dt);
    this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, targetPelvisY, 15, dt);
    this.pelvisGaitYaw = THREE.MathUtils.damp(this.pelvisGaitYaw, pelvisYaw, 13, dt);
    this.rig.pelvis.rotation.x = pelvisPitchFlip;
    this.rig.pelvis.rotation.y = this.pelvisGaitYaw + spinYawAdditive;
    this.rig.pelvis.rotation.z = THREE.MathUtils.damp(this.rig.pelvis.rotation.z, pelvisRoll, 12, dt);

    // Apply Smooth Exponential Damping to Spine, Neck, Head, Arms & Wrists
    this.rig.waist.rotation.x = THREE.MathUtils.damp(this.rig.waist.rotation.x, spineLeanX * 0.48, 14, dt);
    this.rig.waist.rotation.y = THREE.MathUtils.damp(this.rig.waist.rotation.y, spineTwistY * 0.45, 15, dt);
    this.rig.waist.rotation.z = THREE.MathUtils.damp(this.rig.waist.rotation.z, spineSideZ * 0.45, 13, dt);

    this.rig.chest.rotation.x = THREE.MathUtils.damp(this.rig.chest.rotation.x, spineLeanX * 0.52, 14, dt);
    this.rig.chest.rotation.y = THREE.MathUtils.damp(this.rig.chest.rotation.y, spineTwistY * 0.55, 15, dt);
    this.rig.chest.rotation.z = THREE.MathUtils.damp(this.rig.chest.rotation.z, spineSideZ * 0.55, 13, dt);

    // Keep strict rigid unit scale on chest bone so child arm/wing matrices never shear or stretch
    this.rig.chest.scale.set(1, 1, 1);

    const totalLookPitch =
      bowHeadPitchOverride !== null
        ? bowHeadPitchOverride
        : -spineLeanX * 0.68 + Math.sin(this.idleTime * 1.35) * 0.02 * idleW;
    const totalLookYaw = bowHeadYawOverride !== null ? bowHeadYawOverride : -spineTwistY * 0.62;
    this.rig.neck.rotation.x = THREE.MathUtils.damp(this.rig.neck.rotation.x, totalLookPitch * 0.35, 14, dt);
    this.rig.neck.rotation.y = THREE.MathUtils.damp(this.rig.neck.rotation.y, totalLookYaw * 0.38, 15, dt);
    this.rig.head.rotation.x = THREE.MathUtils.damp(this.rig.head.rotation.x, totalLookPitch * 0.65, 14, dt);
    this.rig.head.rotation.y = THREE.MathUtils.damp(this.rig.head.rotation.y, totalLookYaw * 0.62, 15, dt);

    this.rig.leftShoulder.rotation.x = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.x, leftShoulderX, 16, dt);
    this.rig.leftShoulder.rotation.z = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.z, leftShoulderZ, 16, dt);
    this.rig.leftShoulder.rotation.y = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.y, leftShoulderY, 16, dt);
    this.rig.leftElbow.rotation.x = THREE.MathUtils.damp(this.rig.leftElbow.rotation.x, leftElbowX, 17, dt);
    this.rig.leftWrist.rotation.x = THREE.MathUtils.damp(this.rig.leftWrist.rotation.x, leftWristX, 16, dt);
    this.rig.leftWrist.rotation.y = THREE.MathUtils.damp(this.rig.leftWrist.rotation.y, leftWristY, 16, dt);
    this.rig.leftWrist.rotation.z = THREE.MathUtils.damp(this.rig.leftWrist.rotation.z, leftWristZ, 16, dt);

    // Update dynamic Bowstring vertices & Nocked Arrow position
    if (!this.attackActive && !this.airVolleyActive && !this.skillActive) {
      this.bowDrawAmount = THREE.MathUtils.damp(this.bowDrawAmount, 0, 20, dt);
    }
    this.bowIkWeight = THREE.MathUtils.damp(this.bowIkWeight, bowIkTarget, 15, dt);

    if (isBow) {
      const pullZ = -0.25 - this.bowDrawAmount * 0.36;
      _strNock.set(0, 0, pullZ);
      const arrowVisible =
        this.skillActive
          ? bowIkTarget > 0.1 && this.bowDrawAmount > 0.05
          : this.airVolleyActive
            ? this.volleyHideArrowTimer <= 0 && this.airVolleyElapsed < 0.80
            : !this.attackActive || !this.attackImpactFired || this.attackProgress > 0.84;
      this.rig.nockedArrow.visible = arrowVisible;
      this.rig.nockedArrow.scale.setScalar(nockArrowScale);
      this.rig.nockedArrow.position.set(0.024, 0.02, pullZ);

      const updateStringHalf = (seg: THREE.Mesh, endPt: THREE.Vector3) => {
        _strDiff.subVectors(endPt, _strNock);
        const len = Math.max(0.05, _strDiff.length());
        seg.position.copy(_strNock).addScaledVector(_strDiff, 0.5);
        seg.scale.set(1, len, 1);
        _strDiff.divideScalar(len);
        seg.quaternion.setFromUnitVectors(_yAxis, _strDiff);
      };
      updateStringHalf(this.rig.bowStringTop, _strTop);
      updateStringHalf(this.rig.bowStringBottom, _strBot);
    }

    // Solve 2-Bone Right Arm IK for Archery
    if (isBow && this.bowIkWeight > 0.01) {
      this.rig.chest.updateMatrixWorld(true);
      _ikTarget.copy(_strNock);
      this.rig.bowGroup.localToWorld(_ikTarget);
      this.rig.chest.worldToLocal(_ikTarget);
      _ikTarget.x += 0.014;
      _ikTarget.y -= 0.008;

      if (bowRecoilFollow > 0.005) {
        _ikTarget.x += 0.065 * bowRecoilFollow;
        _ikTarget.y += 0.035 * bowRecoilFollow;
        _ikTarget.z -= 0.12 * bowRecoilFollow;
      }

      const S = this.rig.rightShoulder.position;
      _ikU.subVectors(_ikTarget, S);
      const rawDist = _ikU.length();
      const L1 = 0.265;
      const L2 = 0.415;
      const dist = THREE.MathUtils.clamp(rawDist, 0.14, L1 + L2 - 0.02);
      if (rawDist > 0.0001) {
        _ikU.divideScalar(rawDist);
      } else {
        _ikU.set(0, 0, 1);
      }

      _ikPole.set(0.82, 0.38, -0.44).normalize();
      _ikN.copy(_ikPole).addScaledVector(_ikU, -_ikPole.dot(_ikU));
      if (_ikN.lengthSq() < 0.0001) {
        _ikN.set(0, 1, 0);
      } else {
        _ikN.normalize();
      }

      const a = THREE.MathUtils.clamp((L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), -L1 * 0.96, L1 * 0.96);
      const h = Math.sqrt(Math.max(0.0001, L1 * L1 - a * a));
      _ikElbow.copy(S).addScaledVector(_ikU, a).addScaledVector(_ikN, h);

      _ikDirUpper.subVectors(_ikElbow, S).normalize();
      _ikDirFore.subVectors(_ikElbow, S).negate().addScaledVector(_ikU, dist).normalize();

      _ikX.crossVectors(_ikDirFore, _ikDirUpper);
      if (_ikX.lengthSq() < 0.0001) {
        _ikX.set(0, 1, 0);
      } else {
        _ikX.normalize();
      }
      _ikY.copy(_ikDirUpper).negate();
      _ikZ.crossVectors(_ikX, _ikY).normalize();
      _ikMat.makeBasis(_ikX, _ikY, _ikZ);
      _ikQuat.setFromRotationMatrix(_ikMat);

      const elbowBend = Math.acos(THREE.MathUtils.clamp(_ikDirUpper.dot(_ikDirFore), -1, 1));
      _tmpEuler.set(rightShoulderX, rightShoulderY, rightShoulderZ, 'XYZ');
      _baseRightQuat.setFromEuler(_tmpEuler);
      _baseRightQuat.slerp(_ikQuat, this.bowIkWeight);

      const slerpAlpha = 1 - Math.exp(-22 * dt);
      this.rig.rightShoulder.quaternion.slerp(_baseRightQuat, slerpAlpha);
      const targetElbow = THREE.MathUtils.lerp(rightElbowX, -elbowBend, this.bowIkWeight);
      this.rig.rightElbow.rotation.x = THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, targetElbow, 22, dt);
      this.rig.rightWrist.rotation.x = THREE.MathUtils.damp(this.rig.rightWrist.rotation.x, 0, 18, dt);
      this.rig.rightWrist.rotation.y = THREE.MathUtils.damp(this.rig.rightWrist.rotation.y, -0.32 * this.bowIkWeight, 18, dt);
      this.rig.rightWrist.rotation.z = THREE.MathUtils.damp(this.rig.rightWrist.rotation.z, -0.18 * this.bowIkWeight, 18, dt);
    } else {
      this.rig.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.x, rightShoulderX, 17, dt);
      this.rig.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.z, rightShoulderZ, 16, dt);
      this.rig.rightShoulder.rotation.y = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.y, rightShoulderY, 16, dt);
      this.rig.rightElbow.rotation.x = THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, rightElbowX, 18, dt);
      this.rig.rightWrist.rotation.x = THREE.MathUtils.damp(this.rig.rightWrist.rotation.x, rightWristX, 17, dt);
      this.rig.rightWrist.rotation.y = THREE.MathUtils.damp(this.rig.rightWrist.rotation.y, rightWristY, 17, dt);
      this.rig.rightWrist.rotation.z = THREE.MathUtils.damp(this.rig.rightWrist.rotation.z, rightWristZ, 17, dt);
    }

    // Trigger attack impact / arrow release
    if (this.attackActive) {
      const p = Math.min(this.attackProgress, 1);
      const isBowBackshot = isBow && this.slideComboMode === 'bow_backshot';
      const isSwordSlideSpin = !isBow && this.slideComboMode === 'sword_spin';
      const impactTime = isBowBackshot ? 0.44 : isBow ? 0.54 : this.comboStep === 2 ? 0.40 : this.comboStep === 3 ? 0.39 : 0.36;
      if (p >= impactTime && !this.attackImpactFired) {
        this.attackImpactFired = true;
        if (onAttackImpact) {
          this.group.updateMatrixWorld(true);
          if (isBow) {
            this.rig.nockedArrow.updateMatrixWorld(true);
            _tmpVec.set(0, 0, 0.38).applyMatrix4(this.rig.nockedArrow.matrixWorld);
            if (isBowBackshot && !this.bowBackshotHasTarget) {
              _tmpDir.set(0, 0, -1).applyQuaternion(this.group.quaternion).normalize();
            } else {
              _nockWorldMat.copy(this.rig.nockedArrow.matrixWorld);
              _nockWorldQuat.setFromRotationMatrix(_nockWorldMat);
              _tmpDir.set(0, 0, 1).applyQuaternion(_nockWorldQuat).normalize();
            }
            this.rig.nockedArrow.visible = false;
          } else {
            _tmpDir.set(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
            const reachForward = isSwordSlideSpin ? 0.35 : this.comboStep === 3 ? 1.85 : this.comboStep === 2 ? 0.55 : 1.48;
            _tmpVec.copy(this.group.position).addScaledVector(_tmpDir, hasSwordWeapon ? reachForward : 1.08);
            _tmpVec.y += 1.25;
          }
          onAttackImpact({
            worldOrigin: _tmpVec.clone(),
            forwardDir: _tmpDir.clone(),
            comboStep: this.comboStep,
            isShieldBash: !isBow && hasSwordWeapon && this.comboStep === 3,
            weapon: this.weaponMode,
            isSlideCombo: isBowBackshot || isSwordSlideSpin,
          });
        }
      }

      if (p >= 1) {
        this.attackActive = false;
        this.slideComboMode = 'none';
        this.bowBackshotHasTarget = false;
        this.attackCooldown = 0.04;
        if (this.queuedAttack) {
          this.startAttack();
        }
      }
    }

    // Trigger 3 downward arrows during Bow Mid-Air Hover Volley
    if (this.airVolleyActive && isBow && onAttackImpact) {
      const shotTimes = [0.26, 0.50, 0.74];
      if (
        this.airVolleyShotsFired < shotTimes.length &&
        this.airVolleyElapsed >= shotTimes[this.airVolleyShotsFired]
      ) {
        const shotIdx = this.airVolleyShotsFired;
        this.airVolleyShotsFired += 1;
        this.volleyHideArrowTimer = 0.06;

        this.group.updateMatrixWorld(true);
        this.rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(this.rig.nockedArrow.matrixWorld);
        _nockWorldMat.copy(this.rig.nockedArrow.matrixWorld);
        _nockWorldQuat.setFromRotationMatrix(_nockWorldMat);
        _tmpDir.set(0, 0, 1).applyQuaternion(_nockWorldQuat).normalize();
        this.rig.nockedArrow.visible = false;

        onAttackImpact({
          worldOrigin: _tmpVec.clone(),
          forwardDir: _tmpDir.clone(),
          comboStep: shotIdx + 1,
          isShieldBash: false,
          weapon: 'bow',
          isAerialVolley: true,
          volleyShotIndex: shotIdx,
        });
      }
    }

    // Finger grip curl
    this.leftFistCurl = THREE.MathUtils.damp(this.leftFistCurl, targetLeftFist, 15, dt);
    this.rightFistCurl = THREE.MathUtils.damp(this.rightFistCurl, targetRightFist, 15, dt);
    this.rig.leftFingers.rotation.z = this.leftFistCurl * 1.45;
    this.rig.rightFingers.rotation.z = -this.rightFistCurl * 1.45;
    this.rig.leftThumb.rotation.z = this.leftFistCurl * 0.78;
    this.rig.rightThumb.rotation.z = -this.rightFistCurl * 0.78;

    // 4. DYNAMIC FLOWING CAPE CLOTH SIMULATION (Bone transform reference)
    const airCapeLift = this.airWeight * 0.48 + (this.slideActive ? 0.36 : 0) + (this.plungeActive ? 0.42 : 0);
    const speedLift =
      walkW * 0.18 +
      runW * 0.46 +
      targetSlashPulse * 0.28 +
      airCapeLift +
      Math.min((targetCombatForwardSpeed + targetSlideForwardSpeed) * 0.06, 0.45);
    const flutter = Math.sin(this.idleTime * (2.6 + runW * 6.5 + this.airWeight * 5.0)) * (0.04 + runW * 0.08 + this.airWeight * 0.06);
    const flutter2 = Math.cos(this.idleTime * (3.1 + runW * 7.2 + this.airWeight * 5.5) - 0.8) * (0.05 + runW * 0.11 + this.airWeight * 0.08);

    this.rig.capeUpper.rotation.x = THREE.MathUtils.damp(
      this.rig.capeUpper.rotation.x,
      0.08 + speedLift + flutter * 0.5,
      9,
      dt,
    );
    this.rig.capeUpper.rotation.z = THREE.MathUtils.damp(
      this.rig.capeUpper.rotation.z,
      this.smoothedYawRate * 0.09 + ((this.comboStep === 2 && this.attackActive) || this.plungeActive ? 0.35 : 0),
      8,
      dt,
    );
    this.rig.capeMid.rotation.x = THREE.MathUtils.damp(
      this.rig.capeMid.rotation.x,
      0.06 + speedLift * 0.55 + flutter,
      8,
      dt,
    );
    this.rig.capeLower.rotation.x = THREE.MathUtils.damp(
      this.rig.capeLower.rotation.x,
      0.04 + speedLift * 0.35 + flutter2,
      7,
      dt,
    );

    // Fluid Combat Slash, Left Dual-Slash, Thrust Shockwave Cone & Dynamic Lighting Uniforms
    const slashMat = this.rig.slashTrailMesh.material as THREE.ShaderMaterial;
    slashMat.uniforms.uOpacity.value = slashOpacity;
    slashMat.uniforms.uProgress.value = slashProgress;
    slashMat.uniforms.uTime.value = this.idleTime;
    this.rig.slashTrailMesh.visible = slashOpacity > 0.004;
    this.rig.slashTrailMesh.scale.setScalar(slashScale);

    const leftSlashMat = this.rig.leftSlashTrailMesh.material as THREE.ShaderMaterial;
    leftSlashMat.uniforms.uOpacity.value = leftSlashOpacity;
    leftSlashMat.uniforms.uProgress.value = leftSlashProgress;
    leftSlashMat.uniforms.uTime.value = this.idleTime;
    this.rig.leftSlashTrailMesh.visible = leftSlashOpacity > 0.004;
    this.rig.leftSlashTrailMesh.scale.setScalar(leftSlashScale);

    const bashMat = this.rig.bashTrailMesh.material as THREE.ShaderMaterial;
    bashMat.uniforms.uOpacity.value = bashOpacity;
    bashMat.uniforms.uProgress.value = bashProgress;
    bashMat.uniforms.uTime.value = this.idleTime;
    this.rig.bashTrailMesh.visible = bashOpacity > 0.004;
    this.rig.bashTrailMesh.scale.setScalar(bashScale);

    this.slashLightIntensity = THREE.MathUtils.damp(
      this.slashLightIntensity,
      targetSlashLight,
      targetSlashLight > this.slashLightIntensity ? 28 : 14,
      dt,
    );
    this.rig.slashLight.intensity = this.slashLightIntensity;

    // 5. SILKY MULTI-AXIS SERAPHIC WING WAVES, FANTASY AURA & LIGHTNING BLADES
    const wingBeatFreq = 2.05 + runW * 2.15 + this.airWeight * 1.2 + wingBurstSpread * 1.9;
    this.wingPhase += dt * wingBeatFreq;
    this.featherWindUniforms.uTime.value = this.idleTime;
    this.featherWindUniforms.uWingFlow.value =
      0.88 + runW * 0.72 + (this.slideActive ? 0.65 : 0) + wingBurstSpread * 0.9 + (this.attackActive ? 0.35 : 0);

    const showWings = this.transformed || this.transformBlend > 0.03;
    if (showWings) {
      const wScale = THREE.MathUtils.clamp((this.transformBlend + wingBurstSpread * 0.06) * 0.94, 0.01, 1.0);
      this.rig.leftWingRoot.scale.setScalar(wScale);
      this.rig.rightWingRoot.scale.setScalar(wScale);

      const flapRoot = Math.sin(this.wingPhase);
      const flapMid = Math.sin(this.wingPhase - 0.56);
      const flapTip = Math.sin(this.wingPhase - 1.16);
      const pitchRoot = Math.cos(this.wingPhase);
      const pitchMid = Math.cos(this.wingPhase - 0.56);
      const pitchTip = Math.cos(this.wingPhase - 1.16);

      const tuckFold = this.plungeActive ? 0.34 : 0;
      const deathWingDroop = this.dead ? smoothEnvelope(this.deathElapsed / 1.1) : 0;
      const sweepBack =
        0.16 +
        runW * 0.28 +
        (this.slideActive ? 0.30 : 0) -
        wingBurstSpread * 0.16 +
        tuckFold +
        deathWingDroop * 0.30;

      // Negative yaw on left wing & positive yaw on right wing sweeps wings backward (-Z) smoothly
      this.rig.leftWingRoot.rotation.x = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.x,
        0.05 + pitchRoot * 0.08 - runW * 0.08,
        9.5,
        dt,
      );
      this.rig.leftWingRoot.rotation.y = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.y,
        -(sweepBack + flapRoot * (0.17 + wingBurstSpread * 0.08)),
        10.0,
        dt,
      );
      this.rig.leftWingRoot.rotation.z = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.z,
        -0.02 - flapRoot * (1 - deathWingDroop * 0.75) * 0.11 - wingBurstSpread * 0.15 + tuckFold * 0.26 + deathWingDroop * 0.38,
        10.0,
        dt,
      );

      // Mid & Tip follow phase-lagged Y-wave + soft pitch with restrained Z-camber so flyaura-v1 never stretches or tears
      this.rig.leftWingMid.rotation.x = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.x, pitchMid * 0.08, 8.0, dt);
      this.rig.leftWingMid.rotation.y = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.y, -(0.11 + flapMid * 0.15), 8.2, dt);
      this.rig.leftWingMid.rotation.z = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.z, -0.02 - flapMid * 0.045, 8.2, dt);

      this.rig.leftWingTip.rotation.x = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.x, pitchTip * 0.10, 6.2, dt);
      this.rig.leftWingTip.rotation.y = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.y, -(0.08 + flapTip * 0.19), 6.4, dt);
      this.rig.leftWingTip.rotation.z = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.z, -0.015 - flapTip * 0.055, 6.4, dt);

      this.rig.rightWingRoot.rotation.x = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.x,
        0.05 + pitchRoot * 0.08 - runW * 0.08,
        9.5,
        dt,
      );
      this.rig.rightWingRoot.rotation.y = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.y,
        sweepBack + flapRoot * (0.17 + wingBurstSpread * 0.08),
        10.0,
        dt,
      );
      this.rig.rightWingRoot.rotation.z = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.z,
        0.02 + flapRoot * (1 - deathWingDroop * 0.75) * 0.11 + wingBurstSpread * 0.15 - tuckFold * 0.26 - deathWingDroop * 0.38,
        10.0,
        dt,
      );

      this.rig.rightWingMid.rotation.x = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.x, pitchMid * 0.08, 8.0, dt);
      this.rig.rightWingMid.rotation.y = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.y, 0.11 + flapMid * 0.15, 8.2, dt);
      this.rig.rightWingMid.rotation.z = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.z, 0.02 + flapMid * 0.045, 8.2, dt);

      this.rig.rightWingTip.rotation.x = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.x, pitchTip * 0.10, 6.2, dt);
      this.rig.rightWingTip.rotation.y = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.y, 0.08 + flapTip * 0.19, 6.4, dt);
      this.rig.rightWingTip.rotation.z = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.z, 0.015 + flapTip * 0.055, 6.4, dt);
    }

    this.glbVisuals?.syncFromRig(this.rig, showWings);

    if (this.transformed && this.weaponMode === 'sword') {
      for (let i = 0; i < this.lightningRibbons.length; i++) {
        updateLightningRibbon(this.lightningRibbons[i], this.idleTime);
      }
      this.bladeAuraMat.uniforms.uTime.value = this.idleTime;
      this.bladeAuraMat.uniforms.uIntensity.value =
        0.85 + Math.sin(this.idleTime * 7.5) * 0.15 + (this.attackActive || this.skillActive ? 0.65 : 0);
    } else if (this.transformed && this.weaponMode === 'bow') {
      const drawBoost = this.bowDrawAmount + (this.skillActive ? 0.45 : 0);
      for (let i = 0; i < this.circleLightningRibbons.length; i++) {
        updateCircleLightningRibbon(this.circleLightningRibbons[i], this.idleTime, drawBoost);
      }
      this.gripRingMat.uniforms.uTime.value = this.idleTime;
      this.gripRingMat.uniforms.uIntensity.value = 0.88 + Math.sin(this.idleTime * 6.5) * 0.12 + drawBoost * 0.45;
      this.rig.bowGripAuraGroup.scale.setScalar(1 + drawBoost * 0.14);
    }

    // Weapon Upgrade Effects (+6 subtle white, +8 stronger white, +13 hand lightning, +15 flowing weapon lightning)
    const wTier = this.weaponUpgradeTier;
    if (!this.transformed && wTier >= 6) {
      const glowLevel = wTier >= 15 ? 1.05 : wTier >= 13 ? 0.88 : wTier >= 8 ? 0.72 : 0.36;
      const combatBoost = this.attackActive || this.skillActive ? 0.28 : 0;
      if (this.weaponMode === 'sword') {
        this.upgradeSwordAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeSwordAuraMat.uniforms.uIntensity.value = glowLevel + combatBoost;
      } else {
        this.upgradeBowAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeBowAuraMat.uniforms.uIntensity.value = glowLevel + combatBoost;
      }
    }
    if (wTier >= 13) {
      if (this.weaponMode === 'sword' && this.rig.handLightningRightGroup.visible) {
        this.rig.handLightningRightGroup.rotation.y = this.idleTime * 3.4;
        this.rig.handLightningRightGroup.rotation.z = this.idleTime * 2.1;
        for (let i = 0; i < this.handLightningRightSlots.length; i++) {
          updateCircleLightningRibbon(this.handLightningRightSlots[i], this.idleTime, wTier >= 15 ? 0.35 : 0.05);
        }
      } else if (this.weaponMode === 'bow' && this.rig.handLightningLeftGroup.visible) {
        this.rig.handLightningLeftGroup.rotation.y = -this.idleTime * 3.4;
        this.rig.handLightningLeftGroup.rotation.z = this.idleTime * 2.1;
        for (let i = 0; i < this.handLightningLeftSlots.length; i++) {
          updateCircleLightningRibbon(this.handLightningLeftSlots[i], this.idleTime, wTier >= 15 ? 0.35 : 0.05);
        }
      }
    }
    if (!this.transformed && wTier >= 15) {
      if (this.weaponMode === 'sword' && this.rig.baseSwordLightningGroup.visible) {
        for (let i = 0; i < this.baseSwordLightningSlots.length; i++) {
          updateLightningRibbon(this.baseSwordLightningSlots[i], this.idleTime);
        }
        this.bladeAuraMat.uniforms.uTime.value = this.idleTime;
        this.bladeAuraMat.uniforms.uIntensity.value =
          0.85 + Math.sin(this.idleTime * 7.5) * 0.15 + (this.attackActive || this.skillActive ? 0.55 : 0);
      } else if (this.weaponMode === 'bow' && this.rig.baseBowLightningGroup.visible) {
        const drawBoost = this.bowDrawAmount + (this.skillActive ? 0.4 : 0);
        for (let i = 0; i < this.baseBowLightningSlots.length; i++) {
          updateCircleLightningRibbon(this.baseBowLightningSlots[i], this.idleTime, drawBoost);
        }
        this.baseBowRingMat.uniforms.uTime.value = this.idleTime;
        this.baseBowRingMat.uniforms.uIntensity.value =
          0.86 + Math.sin(this.idleTime * 6.5) * 0.12 + drawBoost * 0.4;
      }
    }

    // Shoulder Butterfly Companion (+6 small, +8 white flicker, +13 orange, +15 large white+orange aura)
    const bTier = this.armorButterflyTier;
    if (this.rig.butterflyRoot.visible && bTier >= 6) {
      const bt = this.idleTime;
      const bfScale = bTier >= 15 ? 1.22 : bTier >= 13 ? 0.98 : bTier >= 8 ? 0.92 : 0.72;
      this.rig.butterflyMotion.scale.setScalar(bfScale);
      // Gentle hover & wandering movement around the right shoulder
      this.rig.butterflyMotion.position.set(
        Math.sin(bt * 1.85) * 0.048,
        Math.sin(bt * 2.95) * 0.032 + 0.015,
        Math.cos(bt * 1.45) * 0.036,
      );
      this.rig.butterflyMotion.rotation.set(
        Math.sin(bt * 2.4) * 0.14,
        Math.sin(bt * 1.35) * 0.42,
        Math.cos(bt * 2.05) * 0.16,
      );
      const wingFlap = 0.22 + Math.sin(bt * 12.2) * 0.66;
      this.rig.butterflyLeftWing.rotation.y = wingFlap;
      this.rig.butterflyRightWing.rotation.y = -wingFlap;

      if (this.rig.butterflyWhiteAura.visible) {
        const wMat = this.rig.butterflyWhiteAura.material as THREE.ShaderMaterial;
        wMat.uniforms.uTime.value = bt;
        const flicker = 0.68 + 0.32 * Math.sin(bt * 14.0) * Math.cos(bt * 8.5);
        wMat.uniforms.uOpacity.value = (bTier === 15 ? 0.92 : 0.85) * flicker;
        this.rig.butterflyWhiteAura.scale.setScalar(bTier === 15 ? 1.18 : 0.95);
      }
      if (this.rig.butterflyOrangeAura.visible) {
        const oMat = this.rig.butterflyOrangeAura.material as THREE.ShaderMaterial;
        oMat.uniforms.uTime.value = bt + 1.3;
        const flicker = 0.72 + 0.28 * Math.sin(bt * 10.8 + 0.8);
        oMat.uniforms.uOpacity.value = (bTier === 15 ? 1.0 : 0.95) * flicker;
        this.rig.butterflyOrangeAura.scale.setScalar(bTier === 15 ? 1.42 : 1.08);
      }
      if (this.rig.butterflyMotes.visible) {
        const mMat = this.rig.butterflyMotes.material as THREE.PointsMaterial;
        mMat.color.setHex(bTier === 13 ? 0xfb923c : bTier === 15 ? 0xffedd5 : 0xffffff);
        mMat.opacity = 0.75 + Math.sin(bt * 7.5) * 0.2;
        for (let i = 0; i < 6; i++) {
          const ang = bt * (2.2 + (i % 2) * 0.9) + i * 1.047;
          const r = 0.085 + (i % 3) * 0.022;
          this.butterflyMotePositions[i * 3] = Math.cos(ang) * r;
          this.butterflyMotePositions[i * 3 + 1] = Math.sin(bt * 3.1 + i) * 0.045;
          this.butterflyMotePositions[i * 3 + 2] = Math.sin(ang) * r;
        }
        (this.rig.butterflyMotes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    const auraVis = Math.max(this.transformBlend, transformAuraBoost * 0.72);
    this.rig.auraGroup.visible = auraVis > 0.015;
    if (this.rig.auraGroup.visible) {
      const veilMat = this.rig.auraVeilMesh.material as THREE.ShaderMaterial;
      veilMat.uniforms.uTime.value = this.idleTime;
      const steadyVeil = auraVis * 0.06 + transformBeamOpacity * 0.55;
      veilMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(steadyVeil, 0, 0.75);
      veilMat.uniforms.uBoost.value = transformAuraBoost;
      this.rig.auraVeilMesh.visible = steadyVeil > 0.015;
      this.rig.auraVeilMesh.position.y = 1.15 + hoverLift;
      const veilScale = 0.92 + Math.sin(this.idleTime * 2.8) * 0.04 + transformAuraBoost * 0.12;
      this.rig.auraVeilMesh.scale.set(veilScale, 1 + transformAuraBoost * 0.15, veilScale);

      const runeMat = this.rig.auraRuneMesh.material as THREE.MeshBasicMaterial;
      runeMat.opacity = THREE.MathUtils.clamp(auraVis * 0.55 + transformBeamOpacity * 0.38, 0, 0.9);
      this.rig.auraRuneMesh.rotation.y = this.idleTime * 0.85;
      const runeScale = 0.86 + transformAuraBoost * 0.28 + Math.sin(this.idleTime * 2.2) * 0.03;
      this.rig.auraRuneMesh.scale.setScalar(runeScale);

      const beamMat = this.rig.transformBeamMesh.material as THREE.ShaderMaterial;
      beamMat.uniforms.uTime.value = this.idleTime;
      beamMat.uniforms.uOpacity.value = transformBeamOpacity;
      this.rig.transformBeamMesh.visible = transformBeamOpacity > 0.005;

      const moteMat = this.rig.auraParticles.material as THREE.PointsMaterial;
      moteMat.opacity = THREE.MathUtils.clamp(auraVis * 0.62 + transformBeamOpacity * 0.28, 0, 0.9);
      const moteCount = this.auraParticlePhases.length;
      for (let i = 0; i < moteCount; i++) {
        const yCycle = (this.idleTime * this.auraParticleSpeeds[i] + i * 0.17) % 1;
        const ang = this.auraParticlePhases[i] + this.idleTime * (1.2 + (i % 3) * 0.35);
        const rad = this.auraParticleRadii[i] * (0.88 + yCycle * 0.25 + transformAuraBoost * 0.15);
        this.auraParticlePositions[i * 3] = Math.cos(ang) * rad;
        this.auraParticlePositions[i * 3 + 1] = 0.18 + hoverLift * 0.5 + yCycle * 2.35;
        this.auraParticlePositions[i * 3 + 2] = Math.sin(ang) * rad;
      }
      (this.rig.auraParticles.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public dispose(): void {
    this.unsubscribeGlbReady?.();
    this.unsubscribeGlbReady = null;
    this.glbVisuals?.dispose();
    this.glbVisuals = null;
    this.disposables.forEach((d) => d.dispose());
  }
}
