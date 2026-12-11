import * as THREE from 'three';
import type { NetworkMonsterState } from '../shared/multiplayer';
import {
  instantiateMonsterGlbModel,
  type MonsterAnimUniforms,
  onMonsterGlbReady,
  preloadMonsterGlbFile,
} from './monsterGlbModels';
import {
  MONSTER_TIER_STATS,
  type MonsterKind,
  type MonsterTierStats,
} from './progression';
import { groundHeightAt, PLAYABLE_RADIUS } from './terrain';
import type { ProceduralTexturePack } from './textures';
import type { WorldCollider } from './world';

export type { MonsterKind };
export type MonsterAIState = 'patrol' | 'chase' | 'windup' | 'attack' | 'hitstun' | 'dead';
export const PORTAL_SAFE_ZONE_RADIUS = 11.0;
export const MONSTER_PORTAL_KEEP_OUT_RADIUS = 12.0;

export function isPointInsidePortalSafeZone(
  x: number,
  z: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
  radius = PORTAL_SAFE_ZONE_RADIUS,
): boolean {
  const rSq = radius * radius;
  for (let i = 0; i < portals.length; i++) {
    const dx = x - portals[i].x;
    const dz = z - portals[i].z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

export interface MonsterAttackEvent {
  origin: THREE.Vector3;
  atk: number;
  level: number;
  attackMult: number;
  isBossSlam?: boolean;
  isRanged?: boolean;
  targetPos?: THREE.Vector3;
  vfxColorHex?: number;
  projectileSpeed?: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

const _toPlayer = new THREE.Vector3();
const _toHome = new THREE.Vector3();
const _muzzleWorld = new THREE.Vector3();
const _targetWorld = new THREE.Vector3();
const _baseEmissiveScratch = new THREE.Color();

const levelLabelTexCache = new Map<string, THREE.CanvasTexture>();

function getSharedLevelLabelTexture(name: string, level: number, isBoss: boolean): THREE.CanvasTexture {
  const key = `${isBoss ? 'boss' : 'mob'}_${name}_${level}`;
  const cached = levelLabelTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 320, 64);

  ctx.fillStyle = isBoss ? 'rgba(69, 10, 10, 0.92)' : 'rgba(15, 18, 28, 0.88)';
  ctx.strokeStyle = isBoss ? '#fbbf24' : level >= 33 ? '#c084fc' : level >= 20 ? '#f87171' : '#fcd34d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(8, 8, 304, 48, 12);
  ctx.fill();
  ctx.stroke();

  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isBoss ? '#fde68a' : '#fef3c7';
  ctx.fillText(isBoss ? `BOSS ${name} Lv.${level}` : `${name} Lv.${level}`, 160, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  levelLabelTexCache.set(key, tex);
  return tex;
}

function buildMonsterCrescentGeo(
  innerR: number,
  outerR: number,
  arcSpan: number,
  arcSegs = 36,
  radSegs = 5,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= arcSegs; i++) {
    const u = i / arcSegs;
    const angle = Math.PI * 0.5 - arcSpan * 0.5 + u * arcSpan;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const belly = Math.pow(Math.sin(u * Math.PI), 0.48);
    const rOut = innerR + (outerR - innerR) * (0.14 + 0.86 * belly);

    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const r = THREE.MathUtils.lerp(innerR, rOut, v);
      const camber = Math.sin(u * Math.PI) * 0.07 * (v - 0.5);
      positions.push(cosA * r, sinA * r, camber);
      uvs.push(u, v);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < arcSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createMonsterSwipeShaderMaterial(
  coreHex: [number, number, number],
  edgeHex: [number, number, number],
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(coreHex[0], coreHex[1], coreHex[2]) },
      uEdgeColor: { value: new THREE.Color(edgeHex[0], edgeHex[1], edgeHex[2]) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.002) discard;

        float head = mix(-0.14, 1.38, uProgress);
        float behind = head - vUv.x;
        float leadMask = smoothstep(-0.05, 0.11, behind);
        float tailMask = 1.0 - smoothstep(0.06, 0.68, behind);
        float sweepMask = leadMask * tailMask;

        float endFade = pow(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 0.42);
        float outerFeather = smoothstep(1.0, 0.60, vUv.y);
        float innerFeather = smoothstep(0.0, 0.52, vUv.y);
        float radialProfile = pow(clamp(outerFeather * innerFeather * 2.35, 0.0, 1.0), 1.45);

        float claw1 = exp(-pow((vUv.y - 0.50) * 8.2, 2.0));
        float claw2 = exp(-pow((vUv.y - 0.67) * 8.6, 2.0));
        float claw3 = exp(-pow((vUv.y - 0.82) * 9.5, 2.0));
        float clawBands = claw1 * 0.65 + claw2 * 0.92 + claw3 * 0.80;

        float smoke1 = 0.5 + 0.5 * sin(vUv.y * 19.0 - vUv.x * 8.0 + uTime * 15.0);
        float wisp = mix(0.65, 1.15, smoke1);

        float alpha = clamp(
          sweepMask * endFade * (radialProfile * 0.48 + radialProfile * clawBands * 0.85) * wisp * uOpacity * 1.25,
          0.0,
          1.0
        );
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(clawBands * 0.72 + leadMask * (1.0 - tailMask) * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col * (0.85 + clawBands * 0.5), alpha);
      }
    `,
  });
}

export class DemonMonster {
  public readonly kind: MonsterKind;
  public readonly stats: MonsterTierStats;
  public readonly level: number;
  public readonly name: string;
  public readonly atk: number;
  public readonly def: number;
  public readonly xpReward: number;
  public readonly isBoss: boolean;
  public readonly hitReach: number;

  public readonly group: THREE.Group;
  public readonly homePos: THREE.Vector3;
  public readonly position: THREE.Vector3;
  public yaw = 0;

  public networkId = '';
  public maxHp: number;
  public hp: number;
  public state: MonsterAIState = 'patrol';
  public autoRespawn = true;

  // Rigid stretch-free GLB animation hierarchy (no non-uniform scaling anywhere)
  private scaleRoot: THREE.Group;
  private hoverPivot: THREE.Group;
  private groundPivot: THREE.Group;
  private centerPivot: THREE.Group;
  private modelOffsetPivot: THREE.Group;
  private yawAlignGroup: THREE.Group;
  private headAnchor: THREE.Object3D;
  private muzzleAnchor: THREE.Object3D;

  private glbMeshes: THREE.Mesh[] = [];
  private glbMaterials: THREE.MeshStandardMaterial[] = [];
  private glbBaseEmissives: THREE.Color[] = [];
  private animUniforms: MonsterAnimUniforms | null = null;
  private glbReadyUnsub: (() => void) | null = null;
  private centerPivotY: number;
  private inPlayerSight = true;
  private castShadowEnabled = true;

  // Attack & Telegraph VFX
  private swipeArcMesh: THREE.Mesh;
  private swipeMat: THREE.ShaderMaterial;
  private windupRingMesh: THREE.Mesh;
  private windupRingMat: THREE.MeshBasicMaterial;
  private attackBurstRingMesh: THREE.Mesh;
  private attackBurstRingMat: THREE.MeshBasicMaterial;
  private chargeOrbGroup: THREE.Group;
  private chargeOrbCore: THREE.Mesh;
  private chargeOrbHalo: THREE.Mesh;
  private chargeOrbMat: THREE.MeshBasicMaterial;
  private chargeHaloMat: THREE.MeshBasicMaterial;

  // Target & Status UI
  private hpBarGroup: THREE.Group;
  private hpBarFill: THREE.Mesh;
  private targetLockRing: THREE.Mesh;
  private isLocked = false;

  // Animation & AI state
  private gaitPhase = Math.random() * Math.PI * 2;
  private animTime = Math.random() * 10;
  private patrolAngle = Math.random() * Math.PI * 2;
  private patrolTimer = 2.2 + Math.random() * 2.5;
  private holdingRange = false;
  private stateTimer = 0;
  private attackCooldown = 0;
  private attackSwingHand: 'left' | 'right' = 'right';
  private attackCount = 0;
  private bossSlamMode = false;
  private attackHitFired = false;
  private hitFlash = 0;
  private spawnFade = 1;
  private knockbackVel = new THREE.Vector3();

  // Smooth locomotion & network dead-reckoning state (prevents 20Hz stepping jitter)
  private netInitialized = false;
  private netLastX = 0;
  private netLastZ = 0;
  private netEstVx = 0;
  private netEstVz = 0;
  private netPacketAge = 0;
  private netLastPacketMs = 0;
  private smoothedSpeed = 0;
  private walkAmp = 0;
  private windupAnim = 0;
  private strikeAnim = 0;
  private hitRecoilAnim = 0;

  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    spawnX: number,
    spawnZ: number,
    textures: ProceduralTexturePack,
    kind: MonsterKind = 'lv3_deer',
    initialGroundY?: number,
  ) {
    this.kind = kind;
    this.stats = MONSTER_TIER_STATS[kind] ?? MONSTER_TIER_STATS.lv3_deer;
    this.level = this.stats.level;
    this.name = this.stats.name;
    this.atk = this.stats.atk;
    this.def = this.stats.def;
    this.xpReward = this.stats.xpReward;
    this.maxHp = this.stats.maxHp;
    this.hp = this.stats.maxHp;
    this.isBoss = this.stats.isBoss;
    this.hitReach = this.stats.hitReach;
    this.autoRespawn = !this.isBoss;

    this.group = new THREE.Group();
    this.group.name = `${kind}_Lv${this.level}`;

    const gy = initialGroundY ?? groundHeightAt(spawnX, spawnZ);
    this.homePos = new THREE.Vector3(spawnX, gy, spawnZ);
    this.position = new THREE.Vector3(spawnX, gy, spawnZ);
    this.yaw = this.isBoss ? 0 : Math.random() * Math.PI * 2;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    const track = <T extends { dispose: () => void }>(item: T): T => {
      this.disposables.push(item);
      return item;
    };

    // Rigid nested pivot rig around ground contact & center-of-mass
    this.centerPivotY = this.stats.targetHeight * 0.48;
    this.scaleRoot = new THREE.Group();
    this.hoverPivot = new THREE.Group();
    this.hoverPivot.position.y = this.stats.hoverHeight;
    this.groundPivot = new THREE.Group();
    this.centerPivot = new THREE.Group();
    this.centerPivot.position.y = this.centerPivotY;
    this.modelOffsetPivot = new THREE.Group();
    this.modelOffsetPivot.position.y = -this.centerPivotY;
    this.yawAlignGroup = new THREE.Group();
    this.yawAlignGroup.rotation.y = this.stats.yawOffset;

    this.group.add(this.scaleRoot);
    this.scaleRoot.add(this.hoverPivot);
    this.hoverPivot.add(this.groundPivot);
    this.groundPivot.add(this.centerPivot);
    this.centerPivot.add(this.modelOffsetPivot);
    this.modelOffsetPivot.add(this.yawAlignGroup);

    // Anchor references attached inside body hierarchy for crisp ray/target/muzzle tracking
    this.headAnchor = new THREE.Object3D();
    this.headAnchor.position.set(0, this.stats.targetHeight * 0.88, 0);
    this.modelOffsetPivot.add(this.headAnchor);

    const muzzleY =
      this.stats.archetype === 'worm_boss'
        ? this.stats.targetHeight * 0.68
        : this.stats.targetHeight * 0.56;
    const muzzleZ = Math.max(0.55, this.stats.bodyRadius * 0.92);
    this.muzzleAnchor = new THREE.Object3D();
    this.muzzleAnchor.position.set(0, muzzleY, muzzleZ);
    this.modelOffsetPivot.add(this.muzzleAnchor);

    // Attach normalized GLB model immediately if cached, or asynchronously when loaded
    const attachModel = () => {
      const inst = instantiateMonsterGlbModel(this.stats, track);
      if (!inst) return false;
      this.yawAlignGroup.add(inst.root);
      this.glbMeshes = inst.meshes;
      this.glbMaterials = inst.materials;
      this.glbBaseEmissives = inst.materials.map((m) => m.emissive.clone());
      this.animUniforms = inst.animUniforms;
      for (let i = 0; i < this.glbMeshes.length; i++) {
        this.glbMeshes[i].castShadow = this.castShadowEnabled;
      }
      return true;
    };

    if (!attachModel()) {
      void preloadMonsterGlbFile(this.stats.glbFile);
      this.glbReadyUnsub = onMonsterGlbReady(this.stats.glbFile, () => {
        attachModel();
      });
    }

    // Contact shadow disc (grounded regardless of hover height)
    const shadowSize = Math.max(1.2, this.stats.bodyRadius * 2.5);
    const shadowGeo = track(new THREE.PlaneGeometry(shadowSize, shadowSize));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: this.isBoss ? 0.68 : 0.48,
      }),
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Windup Ground Telegraph Ring (pulses smoothly before monster attacks)
    const telegraphR = this.isBoss ? this.stats.bodyRadius * 1.45 : this.stats.bodyRadius * 1.25;
    const windupGeo = track(new THREE.RingGeometry(telegraphR * 0.78, telegraphR, 36));
    this.windupRingMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.attackLightHex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.windupRingMesh = new THREE.Mesh(windupGeo, this.windupRingMat);
    this.windupRingMesh.rotation.x = -Math.PI * 0.5;
    this.windupRingMesh.position.set(0, 0.08, this.stats.combatStyle === 'ranged' ? 0 : 0.35);
    this.windupRingMesh.visible = false;
    this.group.add(this.windupRingMesh);

    // Attack Impact / Shockwave Ring (expands cleanly during heavy strikes or boss slams)
    const burstGeo = track(new THREE.RingGeometry(0.45, 0.9, 32));
    this.attackBurstRingMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.accentHex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.attackBurstRingMesh = new THREE.Mesh(burstGeo, this.attackBurstRingMat);
    this.attackBurstRingMesh.rotation.x = -Math.PI * 0.5;
    this.attackBurstRingMesh.position.set(0, 0.11, this.stats.combatStyle === 'ranged' ? 0.4 : 0.75);
    this.attackBurstRingMesh.visible = false;
    this.group.add(this.attackBurstRingMesh);

    // Volumetric Swipe Crescent (melee slash arc tuned to each monster's palette)
    this.swipeMat = track(
      createMonsterSwipeShaderMaterial(this.stats.vfxCoreColor, this.stats.vfxEdgeColor),
    );
    const swipeScale = this.isBoss ? 1.95 : Math.max(0.85, this.stats.targetHeight * 0.56);
    const swipeGeo = track(buildMonsterCrescentGeo(0.58 * swipeScale, 1.36 * swipeScale, Math.PI * 0.96, 36, 5));
    this.swipeArcMesh = new THREE.Mesh(swipeGeo, this.swipeMat);
    this.swipeArcMesh.position.set(
      0,
      this.stats.hoverHeight + this.stats.targetHeight * 0.52,
      Math.max(0.5, this.stats.bodyRadius * 0.75),
    );
    this.swipeArcMesh.rotation.set(Math.PI * 0.48, -0.34, 0.14);
    this.swipeArcMesh.visible = false;
    this.swipeArcMesh.frustumCulled = false;
    this.group.add(this.swipeArcMesh);

    // Ranged Attack Charge Orb (used by ranged monsters: Worm Boss Lv.31 & Demon Spirit Lv.44)
    this.chargeOrbGroup = new THREE.Group();
    this.chargeOrbGroup.visible = false;
    this.muzzleAnchor.add(this.chargeOrbGroup);

    const orbRadius = this.isBoss ? 0.42 : 0.24;
    this.chargeOrbMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
      }),
    );
    this.chargeHaloMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.attackLightHex,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.chargeOrbCore = new THREE.Mesh(track(new THREE.SphereGeometry(orbRadius, 12, 10)), this.chargeOrbMat);
    this.chargeOrbHalo = new THREE.Mesh(track(new THREE.SphereGeometry(orbRadius * 1.75, 12, 10)), this.chargeHaloMat);
    this.chargeOrbGroup.add(this.chargeOrbHalo, this.chargeOrbCore);

    // Floating Overhead HP Bar + Level Crest Badge (shown only when locked & within range)
    this.hpBarGroup = new THREE.Group();
    this.hpBarGroup.position.set(0, this.stats.hpBarHeight, 0);
    this.hpBarGroup.visible = false;
    this.group.add(this.hpBarGroup);

    const barWidth = this.isBoss ? 2.45 : 1.15;
    const barHeight = this.isBoss ? 0.2 : 0.125;
    const barBgMat = track(new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide }));
    const barFillMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.accentHex,
        side: THREE.DoubleSide,
      }),
    );
    const lvTex = getSharedLevelLabelTexture(this.name, this.level, this.isBoss);
    const lvMat = track(
      new THREE.MeshBasicMaterial({
        map: lvTex,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );

    const barBg = new THREE.Mesh(track(new THREE.PlaneGeometry(barWidth, barHeight)), barBgMat);
    this.hpBarFill = new THREE.Mesh(track(new THREE.PlaneGeometry(barWidth - 0.08, barHeight * 0.68)), barFillMat);
    this.hpBarFill.position.z = 0.005;

    const lvBadge = new THREE.Mesh(
      track(new THREE.PlaneGeometry(this.isBoss ? 1.85 : 1.15, this.isBoss ? 0.38 : 0.24)),
      lvMat,
    );
    lvBadge.position.set(0, this.isBoss ? 0.34 : 0.23, 0.005);
    this.hpBarGroup.add(barBg, this.hpBarFill, lvBadge);

    // Ground Lock-On Reticle Ring
    const lockRingInner = this.stats.bodyRadius * 0.95;
    const lockRingOuter = this.stats.bodyRadius * 1.22;
    const lockRingGeo = track(new THREE.RingGeometry(lockRingInner, lockRingOuter, 28));
    const lockRingMat = track(
      new THREE.MeshBasicMaterial({
        color: this.stats.accentHex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.targetLockRing = new THREE.Mesh(lockRingGeo, lockRingMat);
    this.targetLockRing.rotation.x = -Math.PI * 0.5;
    this.targetLockRing.position.set(0, 0.06, 0);
    this.targetLockRing.visible = false;
    this.group.add(this.targetLockRing);
  }

  public setLocked(locked: boolean): void {
    this.isLocked = locked && this.state !== 'dead';
    if (!this.isLocked) {
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
    } else {
      this.targetLockRing.visible = true;
    }
  }

  public getHeadWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.headAnchor.getWorldPosition(out);
    return out;
  }

  public getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.muzzleAnchor.getWorldPosition(out);
    return out;
  }

  public forceRespawn(x: number, z: number, groundY?: number): void {
    const gy = groundY ?? groundHeightAt(x, z);
    this.homePos.set(x, gy, z);
    this.position.set(x, gy, z);
    this.hp = this.maxHp;
    this.state = 'patrol';
    this.stateTimer = 0;
    this.attackCooldown = 0.5;
    this.holdingRange = false;
    this.hitFlash = 0;
    this.spawnFade = 1;
    this.knockbackVel.set(0, 0, 0);
    this.netInitialized = true;
    this.netLastX = x;
    this.netLastZ = z;
    this.netEstVx = 0;
    this.netEstVz = 0;
    this.netPacketAge = 0;
    this.smoothedSpeed = 0;
    this.walkAmp = 0;
    this.windupAnim = 0;
    this.strikeAnim = 0;
    this.hitRecoilAnim = 0;
    this.resetHitEmissive();

    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.yaw, 0);
    this.group.scale.setScalar(1);
    this.group.visible = this.inPlayerSight;

    this.scaleRoot.scale.setScalar(1);
    this.hoverPivot.position.set(0, this.stats.hoverHeight, 0);
    this.groundPivot.position.set(0, 0, 0);
    this.groundPivot.rotation.set(0, 0, 0);
    this.centerPivot.rotation.set(0, 0, 0);

    this.hideAttackVfx();
    this.isLocked = false;
    this.hpBarGroup.visible = false;
    this.targetLockRing.visible = false;
  }

  public isVisibleInSight(): boolean {
    return this.inPlayerSight;
  }

  public setCastShadow(enabled: boolean): void {
    if (this.castShadowEnabled === enabled) return;
    this.castShadowEnabled = enabled;
    for (let i = 0; i < this.glbMeshes.length; i++) {
      this.glbMeshes[i].castShadow = enabled;
    }
  }

  public setSightVisible(visible: boolean, animateReveal = true): void {
    if (this.inPlayerSight === visible) return;
    this.inPlayerSight = visible;
    if (!visible) {
      this.group.visible = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
      return;
    }
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    if (this.state === 'dead') {
      this.group.visible = false;
      return;
    }
    this.spawnFade = animateReveal ? 0.32 : 1;
    this.group.scale.setScalar(this.spawnFade);
    this.group.visible = true;
  }

  public stepOutOfSight(
    dt: number,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    net?: NetworkMonsterState,
  ): void {
    this.animTime += dt;
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    if (net) {
      this.hp = net.hp;
      this.maxHp = net.maxHp;
      this.bossSlamMode = net.bossSlamMode;
      this.state = net.state;
      this.position.set(net.x, net.y, net.z);
      this.yaw = net.yaw;
      this.netLastX = net.x;
      this.netLastZ = net.z;
      this.netEstVx = 0;
      this.netEstVz = 0;
      this.netInitialized = true;
      return;
    }

    if (this.state === 'dead') {
      this.stateTimer += dt;
      if (this.autoRespawn && this.stateTimer >= 12.0) {
        this.forceRespawn(this.homePos.x, this.homePos.z, getSurfaceHeight(this.homePos.x, this.homePos.z));
      }
      return;
    }

    // Gentle lightweight patrol around home anchor while outside player sight
    this.state = 'patrol';
    this.patrolTimer -= dt;
    if (this.patrolTimer <= 0) {
      this.patrolTimer = 3.2 + Math.random() * 2.8;
      this.patrolAngle += (Math.random() - 0.5) * 1.15;
    }
    const distFromHome = Math.hypot(this.position.x - this.homePos.x, this.position.z - this.homePos.z);
    const desiredYaw =
      distFromHome > (this.isBoss ? 9.5 : 4.5)
        ? Math.atan2(this.homePos.x - this.position.x, this.homePos.z - this.position.z)
        : this.patrolAngle;
    this.yaw += shortestAngleDiff(this.yaw, desiredYaw) * Math.min(1, dt * 4.5);
    const speed = this.isBoss ? 1.6 : 1.35;
    this.position.x += Math.sin(this.yaw) * speed * dt;
    this.position.z += Math.cos(this.yaw) * speed * dt;
    this.position.y = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
  }

  private hideAttackVfx(): void {
    this.swipeMat.uniforms.uOpacity.value = 0;
    this.swipeArcMesh.visible = false;
    this.windupRingMesh.visible = false;
    this.windupRingMat.opacity = 0;
    this.attackBurstRingMesh.visible = false;
    this.attackBurstRingMat.opacity = 0;
    this.chargeOrbGroup.visible = false;
  }

  private resetHitEmissive(): void {
    for (let i = 0; i < this.glbMaterials.length; i++) {
      const mat = this.glbMaterials[i];
      const base = this.glbBaseEmissives[i];
      if (base) mat.emissive.copy(base);
    }
  }

  private updateHitFlash(dt: number): void {
    if (this.hitFlash <= 0) return;
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
    for (let i = 0; i < this.glbMaterials.length; i++) {
      const mat = this.glbMaterials[i];
      const base = this.glbBaseEmissives[i] ?? _baseEmissiveScratch.setHex(0x000000);
      mat.emissive.setRGB(
        base.r + this.hitFlash * 0.85,
        base.g + this.hitFlash * 0.25,
        base.b + this.hitFlash * 0.08,
      );
    }
  }

  public takeDamage(amount: number, attackerPos: THREE.Vector3): boolean {
    if (this.state === 'dead') return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 1.0;

    _toPlayer.copy(this.position).sub(attackerPos);
    _toPlayer.y = 0;
    if (_toPlayer.lengthSq() > 0.001) {
      _toPlayer.normalize();
      this.knockbackVel.copy(_toPlayer).multiplyScalar(this.isBoss ? 2.2 : 6.5);
    }

    if (this.hp <= 0) {
      this.state = 'dead';
      this.stateTimer = 0;
      this.isLocked = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
      return true;
    }

    if (this.state !== 'attack' && (!this.isBoss || Math.random() < 0.32)) {
      this.state = 'hitstun';
      this.stateTimer = this.isBoss ? 0.14 : 0.24;
    }
    return false;
  }

  public triggerLocalHitFeedback(attackerPos: THREE.Vector3): void {
    if (this.state === 'dead') return;
    this.hitFlash = 1.0;
    _toPlayer.copy(this.position).sub(attackerPos);
    _toPlayer.y = 0;
    if (_toPlayer.lengthSq() > 0.001) {
      _toPlayer.normalize();
      this.knockbackVel.copy(_toPlayer).multiplyScalar(this.isBoss ? 1.4 : 4.2);
    }
  }

  public markDeadFromNetwork(): void {
    this.hp = 0;
    if (this.state !== 'dead') {
      this.state = 'dead';
      this.stateTimer = 0;
      this.isLocked = false;
      this.hpBarGroup.visible = false;
      this.targetLockRing.visible = false;
      this.hideAttackVfx();
    }
  }

  public syncFromNetwork(
    net: NetworkMonsterState,
    dt: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    hpDisplayRange = 6.0,
  ): void {
    this.animTime += dt;
    this.hp = net.hp;
    this.maxHp = net.maxHp;
    this.bossSlamMode = net.bossSlamMode;

    this.updateHitFlash(dt);

    if (net.state === 'dead') {
      if (this.state !== 'dead') {
        this.state = 'dead';
        this.stateTimer = 0;
        this.isLocked = false;
        this.hpBarGroup.visible = false;
        this.targetLockRing.visible = false;
        this.hideAttackVfx();
      }
      this.updateDeadPose(dt, getSurfaceHeight);
      return;
    }

    if (this.state === 'dead') {
      this.forceRespawn(net.x, net.z, net.y);
    }

    const prevState = this.state;
    this.state = net.state;
    if (prevState !== net.state) {
      this.stateTimer = 0;
      if (net.state === 'attack') {
        this.attackSwingHand = this.isBoss ? 'right' : this.attackSwingHand === 'right' ? 'left' : 'right';
      }
    } else {
      this.stateTimer += dt;
    }

    const prevX = this.position.x;
    const prevZ = this.position.z;
    const nowMs = performance.now();

    if (!this.netInitialized) {
      this.netInitialized = true;
      this.netLastX = net.x;
      this.netLastZ = net.z;
      this.netLastPacketMs = nowMs;
      this.position.set(net.x, net.y, net.z);
      this.yaw = net.yaw;
    } else {
      const pktDx = net.x - this.netLastX;
      const pktDz = net.z - this.netLastZ;
      if (Math.abs(pktDx) > 0.0005 || Math.abs(pktDz) > 0.0005) {
        const pktDt = THREE.MathUtils.clamp((nowMs - this.netLastPacketMs) * 0.001, 0.025, 0.25);
        const maxAllowedSpeed = this.stats.moveSpeed * 1.45;
        let vx = pktDx / pktDt;
        let vz = pktDz / pktDt;
        const vMag = Math.hypot(vx, vz);
        if (vMag > maxAllowedSpeed && vMag > 0.001) {
          vx = (vx / vMag) * maxAllowedSpeed;
          vz = (vz / vMag) * maxAllowedSpeed;
        }
        this.netEstVx = THREE.MathUtils.lerp(this.netEstVx, vx, 0.65);
        this.netEstVz = THREE.MathUtils.lerp(this.netEstVz, vz, 0.65);
        this.netLastX = net.x;
        this.netLastZ = net.z;
        this.netLastPacketMs = nowMs;
        this.netPacketAge = 0;
      } else {
        this.netPacketAge = Math.min(0.18, this.netPacketAge + dt);
        if (this.netPacketAge > 0.075) {
          const decay = Math.max(0, 1 - dt * 10);
          this.netEstVx *= decay;
          this.netEstVz *= decay;
        }
      }

      const dx = net.x - this.position.x;
      const dz = net.z - this.position.z;
      if (dx * dx + dz * dz > 64) {
        this.position.set(net.x, net.y, net.z);
        this.yaw = net.yaw;
        this.netEstVx = 0;
        this.netEstVz = 0;
      } else {
        const lookAhead = Math.min(0.052, this.netPacketAge);
        const targetX = net.x + this.netEstVx * lookAhead;
        const targetZ = net.z + this.netEstVz * lookAhead;
        this.position.x = THREE.MathUtils.damp(this.position.x, targetX, 11.5, dt);
        this.position.z = THREE.MathUtils.damp(this.position.z, targetZ, 11.5, dt);
        const targetGroundY = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
        this.position.y = THREE.MathUtils.damp(this.position.y, Math.max(net.y, targetGroundY), 15, dt);
        const yawRate = this.state === 'patrol' ? 5.8 : 10.5;
        this.yaw += shortestAngleDiff(this.yaw, net.yaw) * Math.min(1, dt * yawRate);
      }
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.updateOverheadBars(playerPos, cameraPos, hpDisplayRange);

    const displacedSpeed = Math.hypot(this.position.x - prevX, this.position.z - prevZ) / Math.max(0.004, dt);
    const velEstimateSpeed = Math.hypot(this.netEstVx, this.netEstVz);
    const targetVisualSpeed =
      this.state === 'windup' || this.state === 'hitstun'
        ? 0
        : this.state === 'attack'
          ? displacedSpeed * 0.6
          : Math.min(this.stats.moveSpeed * 1.1, Math.max(displacedSpeed, velEstimateSpeed * 0.85));
    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, targetVisualSpeed, 7.5, dt);

    const windupDur = this.isBoss ? (this.bossSlamMode ? 0.72 : 0.55) : 0.45;
    const attackDur = this.isBoss ? 0.62 : 0.5;
    this.applyMotionAndAttackVfx(dt, this.smoothedSpeed, windupDur, attackDur);
  }

  private updateDeadPose(
    dt: number,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number,
  ): void {
    this.stateTimer += dt;
    const t = this.stateTimer;

    this.hideAttackVfx();

    const fall = smoothstep01(0.08, 0.85, t);
    const groundAt = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.position.y = THREE.MathUtils.damp(this.position.y, groundAt, 16, dt);
    this.group.position.copy(this.position);

    const arch = this.stats.archetype;
    // Tip cleanly onto ground without distorting or stretching the mesh
    const isQuadruped = arch.startsWith('quadruped');
    const isFlyer = arch === 'flyer' || arch === 'flyer_spirit';

    const targetHoverY = isFlyer ? 0.14 : 0;
    const dropOffset = isQuadruped
      ? this.stats.targetHeight * 0.26 * fall
      : arch === 'worm_boss'
        ? this.stats.targetHeight * 0.2 * fall
        : this.stats.targetHeight * 0.15 * fall;

    this.hoverPivot.position.y = THREE.MathUtils.damp(this.hoverPivot.position.y, targetHoverY + dropOffset * 0.15, 9, dt);

    if (arch === 'arachnid') {
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0.35 * fall, 8, dt);
      this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, 2.95 * fall, 8, dt);
      this.groundPivot.position.y = THREE.MathUtils.damp(
        this.groundPivot.position.y,
        this.stats.targetHeight * 0.35 * fall,
        8,
        dt,
      );
    } else if (isQuadruped) {
      this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, 1.42 * fall, 9, dt);
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0.14 * fall, 9, dt);
      this.groundPivot.position.y = THREE.MathUtils.damp(
        this.groundPivot.position.y,
        -this.stats.targetHeight * 0.22 * fall,
        9,
        dt,
      );
    } else {
      this.groundPivot.rotation.x = THREE.MathUtils.damp(this.groundPivot.rotation.x, -1.42 * fall, 9, dt);
      this.groundPivot.rotation.z = THREE.MathUtils.damp(this.groundPivot.rotation.z, 0.18 * fall, 9, dt);
      this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, 0, 9, dt);
    }

    const fadeStart = this.isBoss ? 3.5 : 2.4;
    const shrink = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) * 1.35) : 1;
    // Strictly uniform scale fade -> zero mesh stretching
    this.group.scale.setScalar(shrink);
    this.group.visible = this.inPlayerSight && shrink > 0.01;
  }

  private updateOverheadBars(playerPos: THREE.Vector3, cameraPos: THREE.Vector3, hpDisplayRange: number): void {
    const distToPlayer = Math.hypot(playerPos.x - this.position.x, playerPos.z - this.position.z);
    const showHp = this.isLocked && distToPlayer <= hpDisplayRange;
    this.hpBarGroup.visible = showHp;
    if (showHp) {
      const ratio = THREE.MathUtils.clamp(this.hp / this.maxHp, 0.01, 1);
      const fillWidth = (this.isBoss ? 2.45 : 1.15) - 0.08;
      this.hpBarFill.scale.x = ratio;
      this.hpBarFill.position.x = -(1 - ratio) * (fillWidth * 0.5);
      this.hpBarGroup.lookAt(cameraPos);
    }
    this.targetLockRing.visible = this.isLocked;
    if (this.isLocked) {
      this.targetLockRing.rotation.z = this.animTime * 1.6;
      const pulse = 1 + Math.sin(this.animTime * 5.2) * 0.05;
      this.targetLockRing.scale.setScalar(pulse);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    colliders: WorldCollider[],
    onMonsterAttackHit: (ev: MonsterAttackEvent) => void,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number = (x, z) => groundHeightAt(x, z),
    playerAlive = true,
    hpDisplayRange = 6.0,
    playableRadius = PLAYABLE_RADIUS,
    portals: ReadonlyArray<{ x: number; z: number }> = [],
  ): void {
    this.animTime += dt;
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    this.updateHitFlash(dt);

    if (this.knockbackVel.lengthSq() > 0.01) {
      this.position.x += this.knockbackVel.x * dt;
      this.position.z += this.knockbackVel.z * dt;
      this.knockbackVel.multiplyScalar(Math.max(0, 1 - dt * 9));
    }

    if (this.state === 'dead') {
      this.updateDeadPose(dt, getSurfaceHeight);
      if (this.autoRespawn && this.stateTimer >= 12.0) {
        this.forceRespawn(this.homePos.x, this.homePos.z, getSurfaceHeight(this.homePos.x, this.homePos.z));
      }
      return;
    }

    _toPlayer.copy(playerPos).sub(this.position);
    const distToPlayer = Math.hypot(_toPlayer.x, _toPlayer.z);
    const distFromHome = Math.hypot(this.position.x - this.homePos.x, this.position.z - this.homePos.z);

    this.updateOverheadBars(playerPos, cameraPos, hpDisplayRange);

    let moveSpeed = 0;
    let desiredYaw = this.yaw;

    const playerProtected =
      !playerAlive || isPointInsidePortalSafeZone(playerPos.x, playerPos.z, portals, PORTAL_SAFE_ZONE_RADIUS);

    const isRanged = this.stats.combatStyle === 'ranged';
    const windupDur = this.isBoss ? (this.bossSlamMode ? 0.72 : 0.55) : 0.45;
    const attackDur = this.isBoss ? 0.62 : 0.5;

    if (playerProtected && (this.state === 'chase' || this.state === 'windup' || this.state === 'attack')) {
      this.state = 'patrol';
      this.stateTimer = 0;
      this.attackHitFired = true;
    }

    if (this.state === 'hitstun') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state =
          !playerProtected && distToPlayer < this.stats.aggroRange + 2 && distFromHome < this.stats.leashRange
            ? 'chase'
            : 'patrol';
      }
    } else if (this.state === 'windup') {
      this.stateTimer += dt;
      desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      if (this.stateTimer >= windupDur) {
        this.state = 'attack';
        this.stateTimer = 0;
        this.attackHitFired = false;
        this.attackCount++;
        this.attackSwingHand = this.isBoss ? 'right' : this.attackSwingHand === 'right' ? 'left' : 'right';
      }
    } else if (this.state === 'attack') {
      this.stateTimer += dt;
      desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      if (!isRanged && this.stateTimer < 0.24 && distToPlayer > this.stats.bodyRadius + 0.85) {
        moveSpeed = this.isBoss ? 4.4 : 3.0;
      }
      if (this.stateTimer >= 0.2 && !this.attackHitFired) {
        this.attackHitFired = true;
        const reach = this.bossSlamMode ? this.stats.hitReach + 1.3 : this.stats.hitReach;
        if (!playerProtected && distToPlayer < reach) {
          if (isRanged) {
            this.muzzleAnchor.getWorldPosition(_muzzleWorld);
            _targetWorld.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
            onMonsterAttackHit({
              origin: _muzzleWorld.clone(),
              targetPos: _targetWorld.clone(),
              atk: this.atk,
              level: this.level,
              attackMult: this.bossSlamMode ? 1.4 : 1.0,
              isBossSlam: this.bossSlamMode,
              isRanged: true,
              vfxColorHex: this.stats.attackLightHex,
              projectileSpeed: this.stats.projectileSpeed ?? 18,
            });
          } else {
            onMonsterAttackHit({
              origin: this.position.clone(),
              atk: this.atk,
              level: this.level,
              attackMult: this.bossSlamMode ? 1.45 : 1.0,
              isBossSlam: this.bossSlamMode,
              isRanged: false,
              vfxColorHex: this.stats.attackLightHex,
            });
          }
        }
      }
      if (this.stateTimer >= attackDur) {
        this.state = !playerProtected && distFromHome < this.stats.leashRange ? 'chase' : 'patrol';
        this.stateTimer = 0;
        this.attackCooldown = this.isBoss ? 1.25 : 1.05;
      }
    } else if (!playerProtected && distToPlayer < this.stats.aggroRange && distFromHome < this.stats.leashRange) {
      this.state = 'chase';
      desiredYaw = Math.atan2(_toPlayer.x, _toPlayer.z);
      const stopChaseDist = isRanged
        ? this.stats.attackRange * 0.85
        : this.isBoss
          ? 3.1
          : 1.75;
      if (this.holdingRange && distToPlayer > stopChaseDist + 0.45) {
        this.holdingRange = false;
      } else if (!this.holdingRange && distToPlayer <= stopChaseDist) {
        this.holdingRange = true;
      }
      if (distToPlayer <= this.stats.attackRange && this.attackCooldown <= 0) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.holdingRange = true;
        this.bossSlamMode = this.isBoss && this.attackCount % 3 === 2;
      } else if (!this.holdingRange) {
        moveSpeed = this.stats.moveSpeed;
      }
    } else {
      this.state = 'patrol';
      this.holdingRange = false;
      this.patrolTimer -= dt;
      if (this.patrolTimer <= 0) {
        this.patrolTimer = 3.0 + Math.random() * 2.8;
        this.patrolAngle += (Math.random() - 0.5) * 1.15;
      }
      if (distFromHome > (this.isBoss ? 9.5 : 4.5)) {
        _toHome.copy(this.homePos).sub(this.position);
        desiredYaw = Math.atan2(_toHome.x, _toHome.z);
      } else {
        desiredYaw = this.patrolAngle;
      }
      moveSpeed = this.isBoss ? 1.8 : 1.55;
    }

    const yawRate = this.state === 'patrol' ? 4.8 : 8.5;
    this.yaw += shortestAngleDiff(this.yaw, desiredYaw) * Math.min(1, dt * yawRate);
    if (moveSpeed > 0.05) {
      this.position.x += Math.sin(this.yaw) * moveSpeed * dt;
      this.position.z += Math.cos(this.yaw) * moveSpeed * dt;
    }

    const mRadius = this.stats.bodyRadius;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const dx = this.position.x - col.x;
      const dz = this.position.z - col.z;
      const d = Math.hypot(dx, dz);
      const minD = col.radius + mRadius;
      if (d < minD && d > 0.001) {
        this.position.x += (dx / d) * (minD - d);
        this.position.z += (dz / d) * (minD - d);
      }
    }

    const pdx = this.position.x - playerPos.x;
    const pdz = this.position.z - playerPos.z;
    const pDist = Math.hypot(pdx, pdz);
    const minPlayerDist = mRadius + 0.52;
    if (pDist < minPlayerDist && pDist > 0.001) {
      const push = minPlayerDist - pDist;
      this.position.x += (pdx / pDist) * push * 0.3;
      this.position.z += (pdz / pDist) * push * 0.3;
    }

    // Keep monsters safely outside every warp portal perimeter
    for (let i = 0; i < portals.length; i++) {
      const pr = portals[i];
      const kx = this.position.x - pr.x;
      const kz = this.position.z - pr.z;
      const kDist = Math.hypot(kx, kz);
      const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + mRadius;
      if (kDist < minPortalDist) {
        if (kDist > 0.001) {
          this.position.x = pr.x + (kx / kDist) * minPortalDist;
          this.position.z = pr.z + (kz / kDist) * minPortalDist;
        } else {
          this.position.x = this.homePos.x;
          this.position.z = this.homePos.z;
        }
        this.patrolAngle = Math.atan2(this.homePos.x - this.position.x, this.homePos.z - this.position.z);
      }
    }

    const rDist = Math.hypot(this.position.x, this.position.z);
    const maxR = Math.max(18, playableRadius - 3.5);
    if (rDist > maxR) {
      const s = maxR / rDist;
      this.position.x *= s;
      this.position.z *= s;
    }

    const targetGroundY = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.position.y = THREE.MathUtils.damp(this.position.y, targetGroundY, targetGroundY > this.position.y ? 20 : 15, dt);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.smoothedSpeed = THREE.MathUtils.damp(this.smoothedSpeed, moveSpeed, 8, dt);
    this.applyMotionAndAttackVfx(dt, this.smoothedSpeed, windupDur, attackDur);
  }

  private applyMotionAndAttackVfx(
    dt: number,
    moveSpeed: number,
    windupDur: number,
    attackDur: number,
  ): void {
    const isWindup = this.state === 'windup';
    const isAttack = this.state === 'attack';
    const isHitstun = this.state === 'hitstun';
    const isRanged = this.stats.combatStyle === 'ranged';
    const arch = this.stats.archetype;

    const targetWalkAmp =
      isWindup || isAttack || isHitstun
        ? 0
        : THREE.MathUtils.clamp(moveSpeed / Math.max(2.0, this.stats.moveSpeed), 0, 1);
    this.walkAmp = THREE.MathUtils.damp(this.walkAmp, targetWalkAmp, 7.5, dt);

    if (this.walkAmp > 0.02) {
      // Stride cadence scales proportionally with ground speed for grounded footwork
      const strideRate = (this.isBoss ? 2.1 : 2.8) + moveSpeed * (this.isBoss ? 1.15 : 1.48);
      this.gaitPhase += dt * strideRate;
    }

    // Gentle body motion (leg & arm articulation runs smoothly in vertex shader)
    const smoothLift = 0.5 - 0.5 * Math.cos(this.gaitPhase * 2);
    const breath = Math.sin(this.animTime * 2.1);

    let targetHoverY = this.stats.hoverHeight;
    let groundPosX = 0;
    let groundPosY = 0;
    let groundPosZ = 0;
    let groundRotX = 0;
    let groundRotY = 0;
    let groundRotZ = 0;
    let centerRotX = 0;
    let centerRotY = 0;
    let centerRotZ = 0;

    if (!isWindup && !isAttack && !isHitstun) {
      if (arch === 'flyer') {
        targetHoverY += Math.sin(this.animTime * (5.2 + this.walkAmp * 2.8)) * 0.13;
        centerRotX = 0.06 + this.walkAmp * 0.14;
        centerRotZ = Math.sin(this.animTime * 1.9) * 0.05;
      } else if (arch === 'flyer_spirit') {
        targetHoverY += Math.sin(this.animTime * 2.6) * 0.14;
        centerRotX = 0.04 + this.walkAmp * 0.11;
        centerRotZ = Math.cos(this.animTime * 1.4) * 0.04;
      } else if (arch === 'serpent' || arch === 'worm_boss') {
        targetHoverY += smoothLift * 0.02 * this.walkAmp;
        centerRotX = 0.025 * this.walkAmp + breath * 0.018;
      } else if (arch === 'arachnid') {
        targetHoverY += smoothLift * 0.015 * this.walkAmp;
        centerRotX = 0.025 * this.walkAmp;
      } else {
        // Minimal root bob so articulated knee/hip strides feel grounded and steady
        const bounceScale = arch === 'quadruped_agile' || arch === 'quadruped_boss' ? 0.036 : 0.022;
        targetHoverY += smoothLift * bounceScale * this.walkAmp + breath * 0.01 * (1 - this.walkAmp);
        centerRotX = 0.035 * this.walkAmp + breath * 0.012 * (1 - this.walkAmp);
      }
    }

    // Combat Windup / Attack / Hitstun Poses + VFX
    let swipeOpacity = 0;
    let swipeProgress = 0;
    let windupOpacity = 0;
    let windupScale = 1;
    let burstOpacity = 0;
    let burstScale = 1;
    let chargeOrbVisible = false;
    let chargeOrbScale = 0.01;
    let targetWindupShader = 0;
    let targetStrikeShader = 0;
    let targetHitRecoilShader = 0;

    if (isWindup) {
      const k = THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1);
      const easeWindup = smoothstep01(0, 0.9, k);
      targetWindupShader = easeWindup;

      const isRight = this.attackSwingHand === 'right';
      const slam = this.bossSlamMode;

      windupOpacity = (0.28 + 0.52 * k) * (0.85 + 0.15 * Math.sin(this.animTime * 14));
      windupScale = 1.08 - 0.16 * easeWindup;

      if (isRanged) {
        centerRotX = (arch === 'worm_boss' ? -0.14 : -0.12) * easeWindup;
        groundPosZ = -0.18 * easeWindup;
        if (arch === 'flyer_spirit') {
          targetHoverY += 0.2 * easeWindup;
        }
        chargeOrbVisible = true;
        chargeOrbScale = 0.25 + 0.85 * smoothstep01(0.05, 0.92, k);
      } else if (arch === 'quadruped_heavy' || (arch === 'biped_colossus' && slam) || slam) {
        groundRotX = -0.12 * easeWindup;
        targetHoverY += (this.isBoss ? 0.22 : 0.14) * easeWindup;
        groundPosZ = -0.22 * easeWindup;
      } else if (arch === 'flyer') {
        targetHoverY += 0.36 * easeWindup;
        groundPosZ = -0.24 * easeWindup;
      } else if (arch === 'arachnid' || arch === 'serpent') {
        groundPosZ = -0.22 * easeWindup;
      } else {
        groundPosY = -this.stats.targetHeight * 0.04 * easeWindup;
        groundPosZ = -0.2 * easeWindup;
        centerRotY = (isRight ? -0.14 : 0.14) * easeWindup;
      }
    } else if (isAttack) {
      const p = THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1);
      // Fast snap forward into strike peak around p = 0.34, then graceful recovery ease-out
      const strike =
        p < 0.34
          ? smoothstep01(0, 0.34, p)
          : Math.pow(Math.max(0, 1 - (p - 0.34) / 0.66), 1.35);
      targetStrikeShader = strike;

      const isRight = this.attackSwingHand === 'right';
      const slam = this.bossSlamMode;

      if (isRanged) {
        const releasePulse = Math.sin(Math.min(p * 2.1, 1) * Math.PI);
        groundPosZ = 0.28 * releasePulse;

        if (p < 0.36) {
          chargeOrbVisible = true;
          chargeOrbScale = 1.25 * (1 - p / 0.36);
        }
        if (p > 0.18 && p < 0.72) {
          const bt = (p - 0.18) / 0.54;
          burstOpacity = (1 - bt) * 0.85;
          burstScale = 0.7 + bt * (this.isBoss ? 4.2 : 2.1);
        }
      } else {
        const lungeDist = this.isBoss ? (slam ? 0.72 : 0.58) : 0.48;
        groundPosZ = lungeDist * strike;
        centerRotX = (slam ? 0.16 : 0.12) * strike;
        centerRotY = (slam ? 0 : isRight ? 0.16 : -0.16) * strike;

        if (arch === 'flyer') {
          targetHoverY -= 0.24 * strike;
        } else if (slam || arch === 'quadruped_heavy' || arch === 'biped_colossus') {
          groundRotX = 0.12 * strike;
          if (p > 0.22 && p < 0.8) {
            const bt = (p - 0.22) / 0.58;
            burstOpacity = (1 - bt) * (slam ? 0.92 : 0.65);
            burstScale = 0.75 + bt * (this.isBoss ? 5.2 : 2.6);
          }
        }

        if (p < 0.78) {
          const localT = p / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.94;
          swipeProgress = localT;

          this.swipeArcMesh.scale.setScalar(1);
          if (slam || arch === 'quadruped_heavy' || arch === 'biped_colossus') {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.42 : 0.42,
              isRight ? -0.68 : 0.68,
            );
          } else if (arch === 'arachnid' || arch === 'serpent') {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.25 : 0.25,
              isRight ? -0.35 : 0.35,
            );
          } else {
            this.swipeArcMesh.rotation.set(
              Math.PI * 0.48,
              isRight ? -0.36 : 0.36,
              isRight ? -0.14 : 0.14,
            );
            if (!isRight) {
              this.swipeArcMesh.rotation.z += Math.PI;
            }
          }
        }
      }
    } else if (isHitstun) {
      targetHitRecoilShader = 1.0;
      groundPosZ = -0.16;
    }

    // Smoothly blend shader kinematics uniforms so transitions between walk -> windup -> strike -> walk never pop
    this.windupAnim = THREE.MathUtils.damp(this.windupAnim, targetWindupShader, 18, dt);
    this.strikeAnim = THREE.MathUtils.damp(this.strikeAnim, targetStrikeShader, 22, dt);
    this.hitRecoilAnim = THREE.MathUtils.damp(this.hitRecoilAnim, targetHitRecoilShader, 20, dt);

    if (this.animUniforms) {
      this.animUniforms.uAnimTime.value = this.animTime;
      this.animUniforms.uWalkCycle.value = this.gaitPhase;
      this.animUniforms.uWalkAmp.value = this.walkAmp;
      this.animUniforms.uWindupAmt.value = this.windupAnim;
      this.animUniforms.uStrikeAmt.value = this.strikeAnim;
      this.animUniforms.uSlamMode.value = this.bossSlamMode ? 1 : 0;
      this.animUniforms.uSwingSide.value = this.attackSwingHand === 'right' ? 1 : -1;
      this.animUniforms.uHitRecoil.value = this.hitRecoilAnim;
    }

    // Apply smooth damped rigid transforms across pivots
    this.hoverPivot.position.y = THREE.MathUtils.damp(this.hoverPivot.position.y, targetHoverY, 12, dt);
    this.groundPivot.position.x = THREE.MathUtils.damp(this.groundPivot.position.x, groundPosX, 13, dt);
    this.groundPivot.position.y = THREE.MathUtils.damp(this.groundPivot.position.y, groundPosY, 13, dt);
    this.groundPivot.position.z = THREE.MathUtils.damp(this.groundPivot.position.z, groundPosZ, 15, dt);
    this.groundPivot.rotation.x = THREE.MathUtils.damp(this.groundPivot.rotation.x, groundRotX, 13, dt);
    this.groundPivot.rotation.y = THREE.MathUtils.damp(this.groundPivot.rotation.y, groundRotY, 13, dt);
    this.groundPivot.rotation.z = THREE.MathUtils.damp(this.groundPivot.rotation.z, groundRotZ, 13, dt);

    this.centerPivot.rotation.x = THREE.MathUtils.damp(this.centerPivot.rotation.x, centerRotX, 14, dt);
    this.centerPivot.rotation.y = THREE.MathUtils.damp(this.centerPivot.rotation.y, centerRotY, 13, dt);
    this.centerPivot.rotation.z = THREE.MathUtils.damp(this.centerPivot.rotation.z, centerRotZ, 13, dt);

    // Ensure group scale stays 1.0 uniformly when alive
    if (this.spawnFade < 1) {
      this.spawnFade = Math.min(1, this.spawnFade + dt * 3);
      this.group.scale.setScalar(this.spawnFade);
    }

    // Update Melee Swipe Crescent
    this.swipeMat.uniforms.uOpacity.value = swipeOpacity;
    this.swipeMat.uniforms.uProgress.value = swipeProgress;
    this.swipeMat.uniforms.uTime.value = this.animTime;
    this.swipeArcMesh.visible = swipeOpacity > 0.005;

    // Update Windup Telegraph Ring (uniform XZ scale on flat ring)
    this.windupRingMat.opacity = THREE.MathUtils.damp(this.windupRingMat.opacity, windupOpacity, 16, dt);
    this.windupRingMesh.visible = this.windupRingMat.opacity > 0.01;
    if (this.windupRingMesh.visible) {
      this.windupRingMesh.scale.setScalar(windupScale);
      this.windupRingMesh.rotation.z = this.animTime * 2.2;
    }

    // Update Attack Impact Ring
    this.attackBurstRingMat.opacity = burstOpacity;
    this.attackBurstRingMesh.visible = burstOpacity > 0.01;
    if (this.attackBurstRingMesh.visible) {
      this.attackBurstRingMesh.scale.setScalar(burstScale);
    }

    // Update Ranged Charge Orb (uniform sphere scale)
    this.chargeOrbGroup.visible = chargeOrbVisible;
    if (chargeOrbVisible) {
      this.chargeOrbGroup.scale.setScalar(chargeOrbScale);
      const pulse = 0.8 + 0.25 * Math.sin(this.animTime * 22);
      this.chargeHaloMat.opacity = 0.55 * pulse;
    }
  }

  public dispose(): void {
    if (this.glbReadyUnsub) {
      this.glbReadyUnsub();
      this.glbReadyUnsub = null;
    }
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
