import * as THREE from 'three';
import { buildMonsterRig, type BuiltMonsterRig } from './monsterRigBuilder';
import {
  MONSTER_TIER_STATS,
  type MonsterKind,
  type MonsterTierStats,
} from './progression';
import { groundHeightAt, PLAYABLE_RADIUS } from './terrain';
import type { NetworkMonsterState } from '../shared/multiplayer';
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
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

const _toPlayer = new THREE.Vector3();
const _toHome = new THREE.Vector3();

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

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
  ctx.strokeStyle = isBoss ? '#fbbf24' : level >= 20 ? '#c084fc' : level >= 10 ? '#f87171' : '#fcd34d';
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

  private rig: BuiltMonsterRig;
  private basePelvisY: number;
  private swipeArcMesh: THREE.Mesh;
  private swipeMat: THREE.ShaderMaterial;
  private attackLight: THREE.PointLight;
  private attackLightIntensity = 0;
  private hpBarGroup: THREE.Group;
  private hpBarFill: THREE.Mesh;
  private targetLockRing: THREE.Mesh;
  private isLocked = false;

  private gaitPhase = Math.random() * Math.PI * 2;
  private animTime = Math.random() * 10;
  private patrolAngle = Math.random() * Math.PI * 2;
  private patrolTimer = 1.5 + Math.random() * 2;
  private stateTimer = 0;
  private attackCooldown = 0;
  private attackSwingHand: 'left' | 'right' = 'right';
  private attackCount = 0;
  private bossSlamMode = false;
  private attackHitFired = false;
  private hitFlash = 0;
  private knockbackVel = new THREE.Vector3();
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    spawnX: number,
    spawnZ: number,
    textures: ProceduralTexturePack,
    kind: MonsterKind = 'lv3_leopard',
    initialGroundY?: number,
  ) {
    this.kind = kind;
    this.stats = MONSTER_TIER_STATS[kind];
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

    this.rig = buildMonsterRig(this.stats, textures, track);
    this.basePelvisY = this.rig.pelvis.position.y;
    this.group.add(this.rig.scaleRoot);

    // Contact shadow disc
    const shadowSize = this.stats.bodyRadius * 2.4;
    const shadowGeo = track(new THREE.PlaneGeometry(shadowSize, shadowSize));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: this.isBoss ? 0.68 : 0.5,
      }),
    );
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.y = 0.03;
    this.group.add(shadow);

    // Volumetric Swipe Crescent & Dynamic Attack PointLight
    this.swipeMat = track(
      createMonsterSwipeShaderMaterial(this.rig.swipeCoreColor, this.rig.swipeEdgeColor),
    );
    const swipeScale = this.isBoss ? 2.0 : 1.0;
    const swipeGeo = track(buildMonsterCrescentGeo(0.62 * swipeScale, 1.38 * swipeScale, Math.PI * 0.96, 36, 5));
    this.swipeArcMesh = new THREE.Mesh(swipeGeo, this.swipeMat);
    this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
    this.swipeArcMesh.rotation.set(Math.PI * 0.48, -0.34, 0.14);
    this.swipeArcMesh.visible = false;
    this.swipeArcMesh.frustumCulled = false;
    this.group.add(this.swipeArcMesh);

    this.attackLight = new THREE.PointLight(
      this.rig.attackLightHex,
      0,
      this.isBoss ? 11.5 : 5.6,
      2,
    );
    this.attackLight.castShadow = false;
    this.attackLight.position.set(0, this.stats.hpBarHeight * 0.55, 0.9);
    this.group.add(this.attackLight);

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
    this.rig.head.getWorldPosition(out);
    out.y += 0.1 * this.stats.scale;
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
    this.hitFlash = 0;
    this.knockbackVel.set(0, 0, 0);
    this.group.position.copy(this.position);
    this.group.rotation.set(0, this.yaw, 0);
    this.group.scale.setScalar(1);
    this.group.visible = true;
    this.rig.pelvis.position.y = this.basePelvisY;
    this.rig.pelvis.rotation.set(0, 0, 0);
    this.rig.waist.rotation.set(0, 0, 0);
    this.rig.chest.rotation.set(0, 0, 0);
    this.rig.neck.rotation.set(0, 0, 0);
    this.rig.head.rotation.set(0, 0, 0);
    this.rig.leftShoulder.rotation.set(0, 0, 0);
    this.rig.rightShoulder.rotation.set(0, 0, 0);
    this.rig.leftElbow.rotation.set(0, 0, 0);
    this.rig.rightElbow.rotation.set(0, 0, 0);
    this.rig.leftHip.rotation.set(0, 0, 0);
    this.rig.rightHip.rotation.set(0, 0, 0);
    this.rig.leftKnee.rotation.set(0, 0, 0);
    this.rig.rightKnee.rotation.set(0, 0, 0);
    this.rig.leftWing.rotation.set(0, 0, 0);
    this.rig.leftWingTip.rotation.set(0, 0, 0);
    this.rig.rightWing.rotation.set(0, 0, 0);
    this.rig.rightWingTip.rotation.set(0, 0, 0);
    this.rig.tail1.rotation.set(0, 0, 0);
    this.rig.tail2.rotation.set(0, 0, 0);
    this.rig.tail3.rotation.set(0, 0, 0);
    for (let i = 0; i < this.rig.spiderLegs.length; i++) {
      const side = i < 4 ? -1 : 1;
      const idx = i % 4;
      this.rig.spiderLegs[i].rotation.set(0, side * (0.68 - idx * 0.42), 0);
      if (this.rig.spiderLegKnees[i]) {
        this.rig.spiderLegKnees[i].rotation.set(0, 0, 0);
      }
    }
    for (let i = 0; i < this.rig.wormSegments.length; i++) {
      this.rig.wormSegments[i].rotation.set(0, 0, 0);
    }
    this.isLocked = false;
    this.hpBarGroup.visible = false;
    this.targetLockRing.visible = false;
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
      this.swipeMat.uniforms.uOpacity.value = 0;
      this.swipeArcMesh.visible = false;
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
      this.swipeMat.uniforms.uOpacity.value = 0;
      this.swipeArcMesh.visible = false;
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

    if (this.rig.bossCoreMat) {
      this.rig.bossCoreMat.emissiveIntensity = 1.85 + Math.sin(this.animTime * 4.5) * 0.55;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
      this.rig.skinMat.emissive.setRGB(this.hitFlash * 0.85, this.hitFlash * 0.25, 0.05 * this.hitFlash);
    }

    if (net.state === 'dead') {
      if (this.state !== 'dead') {
        this.state = 'dead';
        this.stateTimer = 0;
        this.isLocked = false;
        this.hpBarGroup.visible = false;
        this.targetLockRing.visible = false;
        this.swipeMat.uniforms.uOpacity.value = 0;
        this.swipeArcMesh.visible = false;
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

    const dx = net.x - this.position.x;
    const dz = net.z - this.position.z;
    if (dx * dx + dz * dz > 64) {
      this.position.set(net.x, net.y, net.z);
      this.yaw = net.yaw;
    } else {
      this.position.x = THREE.MathUtils.damp(this.position.x, net.x, 16, dt);
      this.position.z = THREE.MathUtils.damp(this.position.z, net.z, 16, dt);
      const targetGroundY = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
      this.position.y = THREE.MathUtils.damp(this.position.y, Math.max(net.y, targetGroundY), 18, dt);
      this.yaw += shortestAngleDiff(this.yaw, net.yaw) * Math.min(1, dt * 12);
    }

    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.updateOverheadBars(playerPos, cameraPos, hpDisplayRange);

    const approxSpeed =
      this.state === 'chase'
        ? this.stats.moveSpeed
        : this.state === 'patrol'
          ? this.isBoss
            ? 1.9
            : 1.65
          : this.state === 'attack' && this.stateTimer < 0.24
            ? 2.8
            : 0;
    const windupDur = this.isBoss ? (this.bossSlamMode ? 0.72 : 0.55) : 0.45;
    const attackDur = this.isBoss ? 0.62 : 0.5;
    this.applyProceduralPose(dt, approxSpeed, windupDur, attackDur);
  }

  private updateDeadPose(
    dt: number,
    getSurfaceHeight: (x: number, z: number, currentFootY?: number) => number,
  ): void {
    this.stateTimer += dt;
    const t = this.stateTimer;

    this.attackLightIntensity = THREE.MathUtils.damp(this.attackLightIntensity, 0, 14, dt);
    this.attackLight.intensity = this.attackLightIntensity;
    (this.rig.leftClawGlow.material as THREE.SpriteMaterial).opacity = 0;
    (this.rig.rightClawGlow.material as THREE.SpriteMaterial).opacity = 0;
    this.swipeMat.uniforms.uOpacity.value = 0;
    this.swipeArcMesh.visible = false;

    const fall = smoothstep01(0.12, 1.15, t);
    const groundAt = getSurfaceHeight(this.position.x, this.position.z, this.position.y);
    this.position.y = THREE.MathUtils.damp(this.position.y, groundAt, 16, dt);
    this.group.position.copy(this.position);

    const cat = this.rig.category;
    if (cat === 'spider') {
      this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, 0.24, 9, dt);
      this.rig.pelvis.rotation.z = THREE.MathUtils.damp(this.rig.pelvis.rotation.z, 0.28 * fall, 8, dt);
      for (let i = 0; i < this.rig.spiderLegs.length; i++) {
        const side = i < 4 ? -1 : 1;
        this.rig.spiderLegs[i].rotation.z = THREE.MathUtils.damp(this.rig.spiderLegs[i].rotation.z, side * -0.58 * fall, 8, dt);
        if (this.rig.spiderLegKnees[i]) {
          this.rig.spiderLegKnees[i].rotation.z = THREE.MathUtils.damp(this.rig.spiderLegKnees[i].rotation.z, side * 1.15 * fall, 8, dt);
        }
      }
    } else if (cat === 'worm') {
      this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, 0.08, 7, dt);
      for (let i = 0; i < this.rig.wormSegments.length; i++) {
        this.rig.wormSegments[i].rotation.x = THREE.MathUtils.damp(this.rig.wormSegments[i].rotation.x, 0.28 * fall, 6, dt);
        this.rig.wormSegments[i].rotation.z = THREE.MathUtils.damp(this.rig.wormSegments[i].rotation.z, (i % 2 === 0 ? 0.22 : -0.18) * fall, 6, dt);
      }
    } else {
      const dropY = cat === 'flyer' ? 0.28 : 0.22;
      this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, dropY, 9, dt);
      this.rig.pelvis.rotation.x = THREE.MathUtils.damp(this.rig.pelvis.rotation.x, (cat === 'quadruped' ? 0.15 : 1.35) * fall, 9, dt);
      this.rig.pelvis.rotation.z = THREE.MathUtils.damp(this.rig.pelvis.rotation.z, (cat === 'quadruped' ? 1.32 : 0.24) * fall, 9, dt);
      this.rig.waist.rotation.x = THREE.MathUtils.damp(this.rig.waist.rotation.x, 0.28 * fall, 9, dt);
      this.rig.chest.rotation.x = THREE.MathUtils.damp(this.rig.chest.rotation.x, 0.22 * fall, 9, dt);
      this.rig.head.rotation.x = THREE.MathUtils.damp(this.rig.head.rotation.x, 0.35 * fall, 9, dt);
      this.rig.leftHip.rotation.x = THREE.MathUtils.damp(this.rig.leftHip.rotation.x, -0.55 * fall, 9, dt);
      this.rig.rightHip.rotation.x = THREE.MathUtils.damp(this.rig.rightHip.rotation.x, -0.25 * fall, 9, dt);
      this.rig.leftKnee.rotation.x = THREE.MathUtils.damp(this.rig.leftKnee.rotation.x, 1.05 * fall, 9, dt);
      this.rig.rightKnee.rotation.x = THREE.MathUtils.damp(this.rig.rightKnee.rotation.x, 0.85 * fall, 9, dt);
      this.rig.leftShoulder.rotation.z = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.z, -0.65 * fall, 8, dt);
      this.rig.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.z, 0.55 * fall, 8, dt);
      this.rig.leftElbow.rotation.x = THREE.MathUtils.damp(this.rig.leftElbow.rotation.x, -0.6 * fall, 8, dt);
      this.rig.rightElbow.rotation.x = THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, -0.45 * fall, 8, dt);
      this.rig.leftWing.rotation.y = THREE.MathUtils.damp(this.rig.leftWing.rotation.y, 0.6 * fall, 8, dt);
      this.rig.rightWing.rotation.y = THREE.MathUtils.damp(this.rig.rightWing.rotation.y, -0.6 * fall, 8, dt);
    }

    const fadeStart = this.isBoss ? 3.5 : 2.4;
    const shrink = t > fadeStart ? Math.max(0, 1 - (t - fadeStart) * 1.3) : 1;
    this.group.scale.setScalar(shrink);
    this.group.visible = shrink > 0.01;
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

    if (this.rig.bossCoreMat) {
      this.rig.bossCoreMat.emissiveIntensity = 1.85 + Math.sin(this.animTime * 4.5) * 0.55;
    }

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
      this.rig.skinMat.emissive.setRGB(this.hitFlash * 0.85, this.hitFlash * 0.25, 0.05 * this.hitFlash);
    }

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
      if (this.stateTimer < 0.24 && distToPlayer > this.stats.bodyRadius + 0.85) {
        moveSpeed = this.isBoss ? 4.4 : 3.0;
      }
      if (this.stateTimer >= 0.2 && !this.attackHitFired) {
        this.attackHitFired = true;
        const reach = this.bossSlamMode ? this.stats.hitReach + 1.3 : this.stats.hitReach;
        if (!playerProtected && distToPlayer < reach) {
          onMonsterAttackHit({
            origin: this.position.clone(),
            atk: this.atk,
            level: this.level,
            attackMult: this.bossSlamMode ? 1.45 : 1.0,
            isBossSlam: this.bossSlamMode,
          });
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
      if (distToPlayer <= this.stats.attackRange && this.attackCooldown <= 0) {
        this.state = 'windup';
        this.stateTimer = 0;
        this.bossSlamMode = this.isBoss && this.attackCount % 3 === 2;
      } else if (distToPlayer > (this.isBoss ? 3.2 : 1.75)) {
        moveSpeed = this.stats.moveSpeed;
      }
    } else {
      this.state = 'patrol';
      this.patrolTimer -= dt;
      if (this.patrolTimer <= 0) {
        this.patrolTimer = 2.4 + Math.random() * 2.5;
        this.patrolAngle += (Math.random() - 0.5) * 2.2;
      }
      if (distFromHome > (this.isBoss ? 9.5 : 4.5)) {
        _toHome.copy(this.homePos).sub(this.position);
        desiredYaw = Math.atan2(_toHome.x, _toHome.z);
      } else {
        desiredYaw = this.patrolAngle;
      }
      moveSpeed = this.isBoss ? 1.9 : 1.65;
    }

    this.yaw += shortestAngleDiff(this.yaw, desiredYaw) * Math.min(1, dt * 8);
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
    const minPlayerDist = mRadius + 0.72;
    if (pDist < minPlayerDist && pDist > 0.001) {
      const push = minPlayerDist - pDist;
      this.position.x += (pdx / pDist) * push * 0.6;
      this.position.z += (pdz / pDist) * push * 0.6;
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
    this.position.y = THREE.MathUtils.damp(this.position.y, targetGroundY, targetGroundY > this.position.y ? 22 : 16, dt);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    this.applyProceduralPose(dt, moveSpeed, windupDur, attackDur);
  }

  private applyProceduralPose(dt: number, moveSpeed: number, windupDur: number, attackDur: number): void {
    // Realistic Smooth Multi-Joint Procedural Animation
    const isMoving = moveSpeed > 0.1;
    const isChasing = this.state === 'chase';
    const isWindup = this.state === 'windup';
    const isAttack = this.state === 'attack';
    const isHitstun = this.state === 'hitstun';

    if (isMoving) {
      this.gaitPhase += dt * (isChasing ? (this.isBoss ? 7.2 : 10.2) : 4.8);
    }

    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);
    const idleBreath = Math.sin(this.animTime * 2.4);
    const cat = this.rig.category;
    const arch = this.stats.archetype;

    let swipeOpacity = 0;
    let swipeProgress = 0;
    let targetAttackLight = 0;
    let leftGlowAlpha = 0;
    let rightGlowAlpha = 0;

    let targetPelvisY = this.basePelvisY;
    let pelvisPitch = 0;
    let pelvisYaw = 0;
    let pelvisRoll = 0;
    let waistPitch = isChasing ? 0.10 : 0.03;
    let waistYaw = 0;
    let chestPitch = isChasing ? 0.16 : 0.04 + idleBreath * 0.025;
    let chestYaw = 0;
    let neckPitch = isChasing ? -0.10 : 0.0;
    let headPitch = 0;
    let headYaw = isMoving ? s * 0.06 : Math.sin(this.animTime * 1.1) * 0.08;

    let lShoulderX = 0;
    let lShoulderZ = 0;
    let lElbowX = 0;
    let rShoulderX = 0;
    let rShoulderZ = 0;
    let rElbowX = 0;
    let lHipX = 0;
    let lKneeX = 0;
    let rHipX = 0;
    let rKneeX = 0;

    if (cat === 'quadruped') {
      // Diagonal walk trot at patrol speed, bounding gallop when chasing
      const stride = isMoving ? (isChasing ? 0.72 : 0.42) : 0;
      const gallopPhase = this.gaitPhase - 0.55;
      const fLeft = isChasing ? Math.sin(this.gaitPhase) : s;
      const fRight = isChasing ? Math.sin(this.gaitPhase + 0.65) : -s;
      const rLeft = isChasing ? Math.sin(gallopPhase + Math.PI) : -s;
      const rRight = isChasing ? Math.sin(gallopPhase + Math.PI + 0.65) : s;

      lShoulderX = fLeft * stride;
      rShoulderX = fRight * stride;
      lHipX = rLeft * stride;
      rHipX = rRight * stride;

      // Knee/elbow joint articulation: bend rear/forearm smoothly during forward swing
      lElbowX = isMoving ? Math.max(0, Math.cos(this.gaitPhase)) * (isChasing ? 0.92 : 0.52) + 0.08 : 0.10;
      rElbowX = isMoving ? Math.max(0, isChasing ? Math.cos(this.gaitPhase + 0.65) : -c) * (isChasing ? 0.92 : 0.52) + 0.08 : 0.10;
      lKneeX = isMoving ? -Math.max(0, isChasing ? -Math.cos(gallopPhase) : c) * (isChasing ? 0.85 : 0.48) - 0.08 : -0.10;
      rKneeX = isMoving ? -Math.max(0, isChasing ? -Math.cos(gallopPhase + 0.65) : -c) * (isChasing ? 0.85 : 0.48) - 0.08 : -0.10;

      targetPelvisY += isMoving ? Math.abs(c) * (isChasing ? 0.09 : 0.04) : idleBreath * 0.015;
      pelvisPitch = isChasing ? Math.sin(this.gaitPhase) * 0.14 : 0;
      waistPitch = isChasing ? -Math.sin(this.gaitPhase) * 0.16 : 0.02;
      waistYaw = isMoving ? -s * 0.12 : 0;
      chestYaw = isMoving ? s * 0.10 : 0;

      // Travelling tail wave across 3 segments
      const tailRate = isChasing ? 6.5 : 3.2;
      const tailAmp = arch === 'leopard' ? 0.38 : 0.18;
      this.rig.tail1.rotation.y = THREE.MathUtils.damp(this.rig.tail1.rotation.y, Math.sin(this.animTime * tailRate) * tailAmp, 10, dt);
      this.rig.tail2.rotation.y = THREE.MathUtils.damp(this.rig.tail2.rotation.y, Math.sin(this.animTime * tailRate - 0.7) * tailAmp * 1.15, 10, dt);
      this.rig.tail3.rotation.y = THREE.MathUtils.damp(this.rig.tail3.rotation.y, Math.sin(this.animTime * tailRate - 1.4) * tailAmp * 1.25, 10, dt);
      this.rig.tail1.rotation.x = THREE.MathUtils.damp(this.rig.tail1.rotation.x, isChasing ? 0.18 : -0.05 + idleBreath * 0.06, 8, dt);

      if (isWindup) {
        const k = THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1);
        targetPelvisY -= 0.16 * k;
        pelvisPitch = -0.22 * k;
        waistPitch = 0.24 * k;
        chestPitch = -0.26 * k;
        neckPitch = 0.22 * k;
        lHipX = -0.52 * k;
        rHipX = -0.52 * k;
        lKneeX = -0.78 * k;
        rKneeX = -0.78 * k;
        rShoulderX = -0.88 * k;
        rElbowX = 0.95 * k;
        lShoulderX = 0.35 * k;
        targetAttackLight = 2.2 * k;
        rightGlowAlpha = 0.7 * k;
        leftGlowAlpha = 0.45 * k;
      } else if (isAttack) {
        const p = THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1);
        const strike = Math.sin(Math.min(p * 1.4, 1) * Math.PI);
        const isRight = this.attackSwingHand === 'right';
        targetPelvisY += 0.12 * strike;
        pelvisPitch = 0.28 * strike;
        waistPitch = 0.16 * strike;
        chestPitch = 0.32 * strike;
        chestYaw = (isRight ? 0.42 : -0.42) * strike;
        if (isRight) {
          rShoulderX = -1.25 + 2.0 * p;
          rElbowX = 0.25 * (1 - p);
        } else {
          lShoulderX = -1.25 + 2.0 * p;
          lElbowX = 0.25 * (1 - p);
        }
        if (p < 0.78) {
          const localT = p / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.92;
          swipeProgress = localT;
          targetAttackLight = arc * 4.8;
          leftGlowAlpha = arc * 0.7;
          rightGlowAlpha = arc * 0.7;
          this.swipeArcMesh.scale.set(isRight ? 1 : -1, 1, 1);
          this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
          this.swipeArcMesh.rotation.set(Math.PI * 0.48, isRight ? -0.36 : 0.36, isRight ? -0.14 : 0.14);
        }
      }
    } else if (cat === 'spider') {
      targetPelvisY += isMoving ? Math.abs(s) * 0.055 : idleBreath * 0.022;
      pelvisRoll = isMoving ? s * 0.06 : 0;
      chestPitch = isMoving ? 0.08 : idleBreath * 0.03;

      const kWind = isWindup ? THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1) : 0;
      const pAtk = isAttack ? THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1) : 0;
      const strikeAtk = isAttack ? Math.sin(Math.min(pAtk * 1.4, 1) * Math.PI) : 0;

      if (isWindup) {
        targetPelvisY -= 0.06 * kWind;
        chestPitch = -0.34 * kWind;
        pelvisPitch = -0.22 * kWind;
        targetAttackLight = 2.4 * kWind;
        leftGlowAlpha = 0.65 * kWind;
        rightGlowAlpha = 0.65 * kWind;
      } else if (isAttack) {
        targetPelvisY += 0.07 * strikeAtk;
        chestPitch = 0.36 * strikeAtk;
        pelvisPitch = 0.18 * strikeAtk;
        if (pAtk < 0.78) {
          const localT = pAtk / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.92;
          swipeProgress = localT;
          targetAttackLight = arc * 4.8;
          leftGlowAlpha = arc * 0.7;
          rightGlowAlpha = arc * 0.7;
          const isRight = this.attackSwingHand === 'right';
          this.swipeArcMesh.scale.set(isRight ? 1 : -1, 1, 1);
          this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
          this.swipeArcMesh.rotation.set(Math.PI * 0.48, isRight ? -0.36 : 0.36, isRight ? -0.14 : 0.14);
        }
      }

      for (let i = 0; i < this.rig.spiderLegs.length; i++) {
        const leg = this.rig.spiderLegs[i];
        const knee = this.rig.spiderLegKnees[i];
        const side = i < 4 ? -1 : 1;
        const idx = i % 4;
        const baseYaw = side * (0.68 - idx * 0.42);
        // Alternating tetrapod wave
        const tetrapodOffset = ((idx + (side > 0 ? 1 : 0)) % 2) * Math.PI;
        const cycle = this.gaitPhase * 1.45 + tetrapodOffset + idx * 0.32;
        const lift = isMoving ? Math.max(0, Math.sin(cycle)) : 0;
        const sweep = isMoving ? Math.cos(cycle) * (isChasing ? 0.28 : 0.18) : Math.sin(this.animTime * 2.2 + i) * 0.03;

        let targetZ = side * -(lift * (isChasing ? 0.34 : 0.22) + (isMoving ? 0 : Math.sin(this.animTime * 2 + i) * 0.04));
        let targetY = baseYaw + sweep * side;
        let kneeZ = side * (lift * 0.42 - (isMoving ? 0.08 : 0));

        // Front leg pair rears up high during windup and slashes down on attack
        if (idx === 0) {
          if (isWindup) {
            targetZ = side * -0.88 * kWind;
            targetY = baseYaw - side * 0.28 * kWind;
            kneeZ = side * 0.65 * kWind;
          } else if (isAttack) {
            targetZ = side * (-0.75 + 1.25 * pAtk);
            targetY = baseYaw + side * 0.32 * strikeAtk;
            kneeZ = side * (0.45 - 0.85 * pAtk);
          }
        }

        leg.rotation.z = THREE.MathUtils.damp(leg.rotation.z, targetZ, 15, dt);
        leg.rotation.y = THREE.MathUtils.damp(leg.rotation.y, targetY, 15, dt);
        if (knee) {
          knee.rotation.z = THREE.MathUtils.damp(knee.rotation.z, kneeZ, 15, dt);
        }
      }
    } else if (cat === 'worm') {
      const rate = isChasing ? 5.2 : 3.1;
      const kWind = isWindup ? THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1) : 0;
      const pAtk = isAttack ? THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1) : 0;
      const strikeAtk = isAttack ? Math.sin(Math.min(pAtk * 1.4, 1) * Math.PI) : 0;

      for (let i = 0; i < this.rig.wormSegments.length; i++) {
        const seg = this.rig.wormSegments[i];
        const waveZ = Math.sin(this.animTime * rate - i * 0.62) * (isChasing ? 0.16 : 0.11);
        let waveX = 0.06 + Math.cos(this.animTime * (rate * 0.85) - i * 0.5) * 0.08;
        if (isWindup) {
          waveX -= 0.13 * kWind;
        } else if (isAttack) {
          waveX += 0.16 * strikeAtk;
        }
        seg.rotation.z = THREE.MathUtils.damp(seg.rotation.z, waveZ, 10, dt);
        seg.rotation.x = THREE.MathUtils.damp(seg.rotation.x, waveX, 12, dt);
      }

      // Snap mandibles smoothly via leftShoulder / rightShoulder
      const mandibleOpen = isWindup ? 0.58 * kWind : isAttack ? -0.35 * strikeAtk : Math.sin(this.animTime * 4) * 0.12 + 0.12;
      this.rig.leftShoulder.rotation.y = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.y, -mandibleOpen, 16, dt);
      this.rig.rightShoulder.rotation.y = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.y, mandibleOpen, 16, dt);

      if (isWindup) {
        chestPitch = -0.32 * kWind;
        targetAttackLight = 2.4 * kWind;
        leftGlowAlpha = 0.65 * kWind;
        rightGlowAlpha = 0.65 * kWind;
      } else if (isAttack) {
        chestPitch = 0.45 * strikeAtk;
        if (pAtk < 0.78) {
          const localT = pAtk / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.92;
          swipeProgress = localT;
          targetAttackLight = arc * 4.8;
          leftGlowAlpha = arc * 0.7;
          rightGlowAlpha = arc * 0.7;
          const isRight = this.attackSwingHand === 'right';
          this.swipeArcMesh.scale.set(isRight ? 1 : -1, 1, 1);
          this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
          this.swipeArcMesh.rotation.set(Math.PI * 0.48, isRight ? -0.36 : 0.36, isRight ? -0.14 : 0.14);
        }
      }
    } else if (cat === 'flyer') {
      const hover = Math.sin(this.animTime * 3.8) * 0.14;
      targetPelvisY += hover;
      pelvisRoll = Math.sin(this.animTime * 2.1) * 0.06;

      if (arch === 'bat') {
        const wingRate = isChasing || isWindup ? 11.5 : 6.6;
        const primary = Math.sin(this.animTime * wingRate);
        const outerLag = Math.sin(this.animTime * wingRate - 0.85);
        const wingSweep = isWindup ? -0.45 : isAttack ? 0.52 : 0.25;

        this.rig.leftWing.rotation.y = THREE.MathUtils.damp(this.rig.leftWing.rotation.y, wingSweep + primary * 0.58, 16, dt);
        this.rig.leftWing.rotation.z = THREE.MathUtils.damp(this.rig.leftWing.rotation.z, -primary * 0.32, 16, dt);
        this.rig.leftWingTip.rotation.y = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.y, outerLag * 0.52, 14, dt);

        this.rig.rightWing.rotation.y = THREE.MathUtils.damp(this.rig.rightWing.rotation.y, -wingSweep - primary * 0.58, 16, dt);
        this.rig.rightWing.rotation.z = THREE.MathUtils.damp(this.rig.rightWing.rotation.z, primary * 0.32, 16, dt);
        this.rig.rightWingTip.rotation.y = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.y, -outerLag * 0.52, 14, dt);

        // Trailing talons
        lHipX = 0.22 + Math.sin(this.animTime * 3.8 - 0.6) * 0.14;
        rHipX = 0.22 + Math.sin(this.animTime * 3.8 - 0.6) * 0.14;
        lKneeX = 0.45;
        rKneeX = 0.45;
      } else {
        // 'spirit' hovering wraith with flowing shroud tails, spectral shoulder wisps & articulated arms
        const glideTilt = isMoving ? 0.24 : 0.06;
        pelvisPitch = glideTilt;
        waistPitch = glideTilt * 0.5;
        this.rig.tail1.rotation.x = THREE.MathUtils.damp(this.rig.tail1.rotation.x, 0.25 + glideTilt + Math.sin(this.animTime * 4.0) * 0.12, 10, dt);
        this.rig.tail2.rotation.x = THREE.MathUtils.damp(this.rig.tail2.rotation.x, Math.sin(this.animTime * 4.0 - 0.8) * 0.22, 10, dt);
        this.rig.tail3.rotation.x = THREE.MathUtils.damp(this.rig.tail3.rotation.x, Math.sin(this.animTime * 4.0 - 1.6) * 0.28, 10, dt);
        this.rig.tail2.rotation.z = THREE.MathUtils.damp(this.rig.tail2.rotation.z, Math.cos(this.animTime * 3.1) * 0.15, 10, dt);
        this.rig.tail3.rotation.z = THREE.MathUtils.damp(this.rig.tail3.rotation.z, Math.cos(this.animTime * 3.1 - 0.9) * 0.22, 10, dt);

        const drape = Math.sin(this.animTime * 3.6) * 0.18;
        this.rig.leftWing.rotation.z = THREE.MathUtils.damp(this.rig.leftWing.rotation.z, -0.14 + drape, 10, dt);
        this.rig.rightWing.rotation.z = THREE.MathUtils.damp(this.rig.rightWing.rotation.z, 0.14 - drape, 10, dt);

        lShoulderX = -0.35 + Math.sin(this.animTime * 2.5) * 0.14;
        rShoulderX = -0.35 - Math.sin(this.animTime * 2.5) * 0.14;
        lElbowX = -0.65;
        rElbowX = -0.65;
      }

      if (isWindup) {
        const k = THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1);
        chestPitch = -0.32 * k;
        targetPelvisY += 0.16 * k;
        rShoulderX = -1.65 * k;
        lShoulderX = -1.45 * k;
        rElbowX = -0.65 * k;
        lElbowX = -0.65 * k;
        targetAttackLight = 2.4 * k;
        leftGlowAlpha = 0.65 * k;
        rightGlowAlpha = 0.65 * k;
      } else if (isAttack) {
        const p = THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1);
        const strike = Math.sin(Math.min(p * 1.4, 1) * Math.PI);
        const isRight = this.attackSwingHand === 'right';
        chestPitch = 0.45 * strike;
        chestYaw = (isRight ? 0.55 : -0.55) * strike;
        rShoulderX = -1.4 + 1.9 * p;
        lShoulderX = -1.1 + 1.5 * p;
        rElbowX = -0.15;
        lElbowX = -0.15;
        if (p < 0.78) {
          const localT = p / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.92;
          swipeProgress = localT;
          targetAttackLight = arc * 4.8;
          leftGlowAlpha = arc * 0.7;
          rightGlowAlpha = arc * 0.7;
          this.swipeArcMesh.scale.set(isRight ? 1 : -1, 1, 1);
          this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
          this.swipeArcMesh.rotation.set(Math.PI * 0.48, isRight ? -0.36 : 0.36, isRight ? -0.14 : 0.14);
        }
      }
    } else {
      // Articulated Biped (treant, bone_fiend, skeleton, shaman, giant)
      const legAmp = isMoving ? (isChasing ? 0.66 : 0.38) : 0;
      const kneeAmp = isMoving ? (isChasing ? 1.02 : 0.56) : 0.08;
      const armAmp = isMoving ? (isChasing ? 0.56 : 0.32) : 0.04;

      lHipX = -s * legAmp;
      rHipX = s * legAmp;
      lKneeX = Math.max(0, c) * kneeAmp + 0.08;
      rKneeX = Math.max(0, -c) * kneeAmp + 0.08;

      const bob = isMoving ? Math.abs(s) * (isChasing ? 0.068 : 0.026) : idleBreath * 0.012;
      targetPelvisY += bob;
      pelvisRoll = isMoving ? s * (isChasing ? 0.055 : 0.025) : 0;
      pelvisYaw = isMoving ? s * (isChasing ? 0.14 : 0.07) : 0;
      waistYaw = isMoving ? -s * (isChasing ? 0.14 : 0.07) : 0;
      chestYaw = isMoving ? -s * (isChasing ? 0.12 : 0.06) : 0;

      // Natural flexed arm carry + opposite arm swing
      lShoulderX = isMoving ? s * armAmp : -0.14 + idleBreath * 0.03;
      rShoulderX = isMoving ? -s * armAmp : -0.18 - idleBreath * 0.03;
      lShoulderZ = -0.08;
      rShoulderZ = 0.08;
      lElbowX = isMoving ? -0.45 - Math.max(0, s) * 0.35 : -0.38;
      rElbowX = isMoving ? -0.45 - Math.max(0, -s) * 0.35 : -0.42;

      if (isWindup) {
        const k = THREE.MathUtils.clamp(this.stateTimer / windupDur, 0, 1);
        const slam = this.bossSlamMode;
        targetPelvisY -= (slam ? 0.10 : 0.05) * k;
        waistPitch = -0.14 * k;
        waistYaw = (slam ? 0 : -0.32) * k;
        chestPitch = -0.26 * k;
        chestYaw = (slam ? 0 : -0.28) * k;
        lKneeX += 0.26 * k;
        rKneeX += 0.26 * k;
        rShoulderX = (slam ? -2.25 : -1.85) * k;
        rShoulderZ = (slam ? 0.15 : 0.42) * k;
        rElbowX = -0.82 * k;
        lShoulderX = (slam ? -2.15 : -0.65) * k;
        lShoulderZ = -0.22 * k;
        lElbowX = -0.75 * k;
        targetAttackLight = (this.isBoss ? 4.5 : 2.2) * k;
        leftGlowAlpha = 0.65 * k;
        rightGlowAlpha = 0.65 * k;
      } else if (isAttack) {
        const p = THREE.MathUtils.clamp(this.stateTimer / attackDur, 0, 1);
        const strike = Math.sin(Math.min(p * 1.4, 1) * Math.PI);
        const isRight = this.attackSwingHand === 'right';
        const slam = this.bossSlamMode;
        waistPitch = 0.22 * strike;
        waistYaw = (slam ? 0 : isRight ? 0.38 : -0.38) * strike;
        chestPitch = (slam ? 0.54 : 0.38) * strike;
        chestYaw = (slam ? 0 : isRight ? 0.46 : -0.46) * strike;

        if (slam) {
          rShoulderX = -2.1 + 2.55 * p;
          lShoulderX = -2.0 + 2.45 * p;
          rElbowX = -0.25;
          lElbowX = -0.25;
        } else if (isRight) {
          rShoulderX = -1.75 + 2.35 * p;
          rShoulderZ = 0.38 - 0.72 * p;
          rElbowX = -0.20;
          lShoulderX = 0.28 * strike;
          lElbowX = -0.65;
        } else {
          lShoulderX = -1.75 + 2.35 * p;
          lShoulderZ = -0.38 + 0.72 * p;
          lElbowX = -0.20;
          rShoulderX = 0.28 * strike;
          rElbowX = -0.65;
        }

        if (p < 0.78) {
          const localT = p / 0.78;
          const arc = Math.sin(localT * Math.PI);
          swipeOpacity = arc * 0.92;
          swipeProgress = localT;
          targetAttackLight = arc * (this.isBoss ? 8.2 : 4.8);
          leftGlowAlpha = arc * 0.7;
          rightGlowAlpha = arc * 0.7;
          this.swipeArcMesh.scale.set(isRight ? 1 : -1, 1, 1);
          this.swipeArcMesh.position.set(0, this.stats.hpBarHeight * 0.48, 0.48 * this.stats.scale);
          this.swipeArcMesh.rotation.set(Math.PI * 0.48, isRight ? -0.36 : 0.36, isRight ? -0.14 : 0.14);
        }
      }
    }

    if (isHitstun) {
      waistPitch = -0.16;
      chestPitch = -0.30;
      neckPitch = -0.20;
      headPitch = -0.15;
      lShoulderX -= 0.25;
      rShoulderX -= 0.25;
    }

    // Apply smooth damped joint rotations across the entire hierarchy
    this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, targetPelvisY, 14, dt);
    this.rig.pelvis.rotation.x = THREE.MathUtils.damp(this.rig.pelvis.rotation.x, pelvisPitch, 14, dt);
    this.rig.pelvis.rotation.y = THREE.MathUtils.damp(this.rig.pelvis.rotation.y, pelvisYaw, 14, dt);
    this.rig.pelvis.rotation.z = THREE.MathUtils.damp(this.rig.pelvis.rotation.z, pelvisRoll, 14, dt);

    this.rig.waist.rotation.x = THREE.MathUtils.damp(this.rig.waist.rotation.x, waistPitch, 14, dt);
    this.rig.waist.rotation.y = THREE.MathUtils.damp(this.rig.waist.rotation.y, waistYaw, 14, dt);

    this.rig.chest.rotation.x = THREE.MathUtils.damp(this.rig.chest.rotation.x, chestPitch, 15, dt);
    this.rig.chest.rotation.y = THREE.MathUtils.damp(this.rig.chest.rotation.y, chestYaw, 15, dt);

    this.rig.neck.rotation.x = THREE.MathUtils.damp(this.rig.neck.rotation.x, neckPitch, 13, dt);
    this.rig.head.rotation.x = THREE.MathUtils.damp(this.rig.head.rotation.x, -chestPitch * 0.55 + headPitch, 13, dt);
    this.rig.head.rotation.y = THREE.MathUtils.damp(this.rig.head.rotation.y, headYaw, 11, dt);

    if (cat !== 'worm') {
      this.rig.leftShoulder.rotation.x = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.x, lShoulderX, 16, dt);
      this.rig.leftShoulder.rotation.z = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.z, lShoulderZ, 14, dt);
      this.rig.leftElbow.rotation.x = THREE.MathUtils.damp(this.rig.leftElbow.rotation.x, lElbowX, 16, dt);

      this.rig.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.x, rShoulderX, 16, dt);
      this.rig.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.z, rShoulderZ, 14, dt);
      this.rig.rightElbow.rotation.x = THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, rElbowX, 16, dt);
    }

    this.rig.leftHip.rotation.x = THREE.MathUtils.damp(this.rig.leftHip.rotation.x, lHipX, 14, dt);
    this.rig.leftKnee.rotation.x = THREE.MathUtils.damp(this.rig.leftKnee.rotation.x, lKneeX, 14, dt);
    this.rig.rightHip.rotation.x = THREE.MathUtils.damp(this.rig.rightHip.rotation.x, rHipX, 14, dt);
    this.rig.rightKnee.rotation.x = THREE.MathUtils.damp(this.rig.rightKnee.rotation.x, rKneeX, 14, dt);

    this.swipeMat.uniforms.uOpacity.value = swipeOpacity;
    this.swipeMat.uniforms.uProgress.value = swipeProgress;
    this.swipeMat.uniforms.uTime.value = this.animTime;
    this.swipeArcMesh.visible = swipeOpacity > 0.005;

    this.attackLightIntensity = THREE.MathUtils.damp(
      this.attackLightIntensity,
      targetAttackLight,
      targetAttackLight > this.attackLightIntensity ? 22 : 12,
      dt,
    );
    this.attackLight.intensity = this.attackLightIntensity;

    const lGlowMat = this.rig.leftClawGlow.material as THREE.SpriteMaterial;
    const rGlowMat = this.rig.rightClawGlow.material as THREE.SpriteMaterial;
    lGlowMat.opacity = THREE.MathUtils.damp(lGlowMat.opacity, leftGlowAlpha, 16, dt);
    rGlowMat.opacity = THREE.MathUtils.damp(rGlowMat.opacity, rightGlowAlpha, 16, dt);
  }

  public dispose(): void {
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
