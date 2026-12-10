import * as THREE from 'three';
import type { DemonMonster } from './monster';
import type { QualityLevel } from './settings';
import type { ProceduralTexturePack } from './textures';
import type { InteractiveCrystal } from './world';

export type SkillSlot = 1 | 2 | 3 | 4;
export type SkillKitId = 'normal_sword' | 'normal_bow' | 'seraph_sword' | 'seraph_bow';

export interface SkillCallbacks {
  getSurfaceHeight: (x: number, z: number, curY?: number) => number;
  getLeftHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  spawnSparks: (origin: THREE.Vector3, dir: THREE.Vector3, count?: number, tintHex?: number) => void;
  spawnShockwave: (origin: THREE.Vector3, tintHex?: number) => void;
  onMonsterHit: (monster: DemonMonster, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCrystalHit: (crystal: InteractiveCrystal, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCameraShake: (amount: number) => void;
  onShieldReturned?: () => void;
  onPlaySound?: (kind: 'lightning' | 'catch' | 'magic' | 'divine' | 'compress' | 'slash') => void;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp1 = new THREE.Vector3();
const _vPerp2 = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _lookQuat = new THREE.Quaternion();

// Static fixed capacity for dynamic bolt geometries (zero per-frame heap/VBO allocations)
const MAX_BOLT_SEGS = 14;
const MAX_BOLT_BRANCHES = 3;
const BRANCH_SEGS = 4;
const MAX_BOLT_VERTS = (MAX_BOLT_SEGS + 1) * 4 + MAX_BOLT_BRANCHES * (BRANCH_SEGS + 1) * 4; // 120
const MAX_BOLT_INDICES = MAX_BOLT_SEGS * 12 + MAX_BOLT_BRANCHES * BRANCH_SEGS * 12; // 312

const _mainX = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainY = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainZ = new Float32Array(MAX_BOLT_SEGS + 1);
const _brX = new Float32Array(BRANCH_SEGS + 1);
const _brY = new Float32Array(BRANCH_SEGS + 1);
const _brZ = new Float32Array(BRANCH_SEGS + 1);

function createDynamicBoltGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 2), 2);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const idxAttr = new THREE.BufferAttribute(new Uint16Array(MAX_BOLT_INDICES), 1);
  idxAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(idxAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 64);
  geo.setDrawRange(0, 0);
  return geo;
}

/**
 * Zero-allocation cross-ribbon 3D lightning geometry updater writing in-place to pre-allocated VBO/IBO.
 */
function populateBoltGeometry(
  geo: THREE.BufferGeometry,
  start: THREE.Vector3,
  end: THREE.Vector3,
  segmentsInput: number,
  jagAmount: number,
  width: number,
  branchCountInput: number,
  seedOffset: number,
): void {
  const segments = Math.max(2, Math.min(MAX_BOLT_SEGS, segmentsInput));
  const branchCount = Math.max(0, Math.min(MAX_BOLT_BRANCHES, branchCountInput));

  _vDir.subVectors(end, start);
  const totalLen = Math.max(0.05, _vDir.length());
  _vDir.divideScalar(totalLen);

  if (Math.abs(_vDir.y) < 0.92) {
    _vPerp1.crossVectors(_vDir, _up).normalize();
  } else {
    _vPerp1.set(1, 0, 0).cross(_vDir).normalize();
  }
  _vPerp2.crossVectors(_vDir, _vPerp1).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let px = start.x + (end.x - start.x) * t;
    let py = start.y + (end.y - start.y) * t;
    let pz = start.z + (end.z - start.z) * t;
    if (i > 0 && i < segments) {
      const env = Math.sin(t * Math.PI);
      const n1 = Math.sin(t * 17.3 + seedOffset * 1.7) * 0.6 + (Math.random() - 0.5) * 0.85;
      const n2 = Math.cos(t * 23.1 + seedOffset * 2.3) * 0.6 + (Math.random() - 0.5) * 0.85;
      const s1 = n1 * jagAmount * env;
      const s2 = n2 * jagAmount * env;
      px += _vPerp1.x * s1 + _vPerp2.x * s2;
      py += _vPerp1.y * s1 + _vPerp2.y * s2;
      pz += _vPerp1.z * s1 + _vPerp2.z * s2;
    }
    _mainX[i] = px;
    _mainY[i] = py;
    _mainZ[i] = pz;
  }

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const idxAttr = geo.index!;
  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr.array as Float32Array;
  const idxArr = idxAttr.array as Uint16Array;

  let vCursor = 0;
  let iCursor = 0;

  const appendPolyline = (
    xs: Float32Array,
    ys: Float32Array,
    zs: Float32Array,
    count: number,
    wScale: number,
  ) => {
    for (let p = 0; p < 2; p++) {
      const axis = p === 0 ? _vPerp1 : _vPerp2;
      const baseV = vCursor;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const taper = (0.38 + 0.62 * Math.sin(t * Math.PI * 0.85 + 0.15)) * width * wScale;
        const px = xs[i];
        const py = ys[i];
        const pz = zs[i];
        const ox = axis.x * taper;
        const oy = axis.y * taper;
        const oz = axis.z * taper;

        const v0 = vCursor * 3;
        posArr[v0] = px - ox;
        posArr[v0 + 1] = py - oy;
        posArr[v0 + 2] = pz - oz;
        posArr[v0 + 3] = px + ox;
        posArr[v0 + 4] = py + oy;
        posArr[v0 + 5] = pz + oz;

        const u0 = vCursor * 2;
        uvArr[u0] = t;
        uvArr[u0 + 1] = 0;
        uvArr[u0 + 2] = t;
        uvArr[u0 + 3] = 1;
        vCursor += 2;
      }

      for (let i = 0; i < count - 1; i++) {
        const a = baseV + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr[iCursor++] = a;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = c;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = d;
        idxArr[iCursor++] = c;
      }
    }
  };

  appendPolyline(_mainX, _mainY, _mainZ, segments + 1, 1.0);

  for (let b = 0; b < branchCount; b++) {
    const pickIdx = Math.max(
      1,
      Math.min(segments - 2, Math.floor((0.2 + (b / Math.max(1, branchCount)) * 0.62) * segments)),
    );
    const sx = _mainX[pickIdx];
    const sy = _mainY[pickIdx];
    const sz = _mainZ[pickIdx];
    const bAngle = seedOffset * 2.1 + b * 2.35 + (Math.random() - 0.5) * 0.9;
    const bLen = totalLen * (0.24 + Math.random() * 0.22);
    const branchDir = _vMid
      .copy(_vDir)
      .multiplyScalar(0.68)
      .addScaledVector(_vPerp1, Math.cos(bAngle) * 0.72)
      .addScaledVector(_vPerp2, Math.sin(bAngle) * 0.72)
      .normalize();

    _brX[0] = sx;
    _brY[0] = sy;
    _brZ[0] = sz;
    for (let s = 1; s <= BRANCH_SEGS; s++) {
      const bt = s / BRANCH_SEGS;
      const j1 = (Math.random() - 0.5) * jagAmount * 0.65;
      const j2 = (Math.random() - 0.5) * jagAmount * 0.65;
      _brX[s] = sx + branchDir.x * bLen * bt + _vPerp1.x * j1 + _vPerp2.x * j2;
      _brY[s] = sy + branchDir.y * bLen * bt + _vPerp1.y * j1 + _vPerp2.y * j2;
      _brZ[s] = sz + branchDir.z * bLen * bt + _vPerp1.z * j1 + _vPerp2.z * j2;
    }
    appendPolyline(_brX, _brY, _brZ, BRANCH_SEGS + 1, 0.52);
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  idxAttr.needsUpdate = true;
  geo.setDrawRange(0, iCursor);
}

interface TransientBolt {
  meshCore: THREE.Mesh;
  meshGlow: THREE.Mesh;
  matCore: THREE.MeshBasicMaterial;
  matGlow: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  jag: number;
  width: number;
  branches: number;
  segments: number;
  reseedTimer: number;
}

export interface SkillSpawnContextOpts {
  visualOnly?: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface BoomerangShield {
  group: THREE.Group;
  tetherA: TransientBolt;
  tetherB: TransientBolt;
  pos: THREE.Vector3;
  startPos: THREE.Vector3;
  apexPos: THREE.Vector3;
  age: number;
  outboundDur: number;
  returnDur: number;
  outboundHitSet: Set<DemonMonster>;
  returnHitSet: Set<DemonMonster>;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface SwordEnergyWave {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitSet: Set<DemonMonster>;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
}

interface SkyArrowRain {
  runeMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  targetMonster: DemonMonster | null;
  center: THREE.Vector3;
  age: number;
  maxAge: number;
  shotsFired: number;
  fallingArrows: Array<{
    mesh: THREE.Group;
    pos: THREE.Vector3;
    velY: number;
    done: boolean;
  }>;
  visualOnly: boolean;
}

interface GroundEruptionSpear {
  mesh: THREE.Group;
  basePos: THREE.Vector3;
  maxHeight: number;
  delay: number;
  age: number;
  maxAge: number;
  erupted: boolean;
}

interface GodSwordDrop {
  group: THREE.Group;
  runeMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  targetPos: THREE.Vector3;
  startY: number;
  age: number;
  impactAge: number;
  maxAge: number;
  impacted: boolean;
  isArrow: boolean;
  visualOnly: boolean;
}

interface WingBurstEffect {
  group: THREE.Group;
  matSky: THREE.MeshBasicMaterial;
  matGold: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface LightningCageEffect {
  groundRune: THREE.Mesh;
  skyRune: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  pillars: TransientBolt[];
  center: THREE.Vector3;
  groundY: number;
  age: number;
  compressStart: number;
  detonateAge: number;
  maxAge: number;
  tickCount: number;
  compressSoundPlayed: boolean;
  detonated: boolean;
  visualOnly: boolean;
}

interface HandAuraEffect {
  group: THREE.Group;
  orbMat: THREE.SpriteMaterial;
  bolt: TransientBolt;
  useBothHands: boolean;
  age: number;
  maxAge: number;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
}

export class SkillVFXManager {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;
  private quality: QualityLevel = 'high';

  private bolts: TransientBolt[] = [];
  private boltPool: TransientBolt[] = [];

  private boomerangs: BoomerangShield[] = [];
  private swordWaves: SwordEnergyWave[] = [];
  private arrowRains: SkyArrowRain[] = [];
  private groundSpears: GroundEruptionSpear[] = [];
  private godDrops: GodSwordDrop[] = [];
  private wingBursts: WingBurstEffect[] = [];
  private cages: LightningCageEffect[] = [];
  private handAuras: HandAuraEffect[] = [];

  // Static pre-allocated PointLights (prevents ALL Three.js shader recompilation freezes!)
  private skillLights: THREE.PointLight[] = [];
  private skillLightDecay: number[] = [0, 0];
  private lightCursor = 0;

  // Shared cached geometries (created ONCE at startup — zero mid-combat geometry building!)
  private unitRunePlaneGeo: THREE.PlaneGeometry;
  private unitQuadGeo: THREE.PlaneGeometry;
  private spearShaftGeo: THREE.CylinderGeometry;
  private spearHeadGeo: THREE.ConeGeometry;
  private skyArrowShaftGeo: THREE.CylinderGeometry;
  private skyArrowHeadGeo: THREE.ConeGeometry;
  private shieldBackGeo: THREE.ExtrudeGeometry;
  private shieldFaceGeo: THREE.BoxGeometry;
  private shieldCrossVGeo: THREE.BoxGeometry;
  private shieldCrossHGeo: THREE.BoxGeometry;
  private waveOuterGeo: THREE.RingGeometry;
  private waveCoreGeo: THREE.RingGeometry;
  private godBladeGeo: THREE.ConeGeometry;
  private godRidgeGeo: THREE.BoxGeometry;
  private godGuardGeo: THREE.BoxGeometry;
  private godHiltGeo: THREE.CylinderGeometry;
  private godPommelGeo: THREE.OctahedronGeometry;
  private godArrowHeadGeo: THREE.ConeGeometry;
  private godArrowCollarGeo: THREE.CylinderGeometry;
  private godArrowShaftGeo: THREE.CylinderGeometry;
  private godArrowFletchGeo: THREE.BoxGeometry;

  // Shared reusable materials
  private waveMat: THREE.MeshBasicMaterial;
  private waveOuterMat: THREE.MeshBasicMaterial;
  private spearShaftMat: THREE.MeshStandardMaterial;
  private spearHeadMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private silverMat: THREE.MeshStandardMaterial;
  private divineBladeMat: THREE.MeshStandardMaterial;
  private shieldWoodMat: THREE.MeshStandardMaterial;
  private shieldSteelMat: THREE.MeshStandardMaterial;
  private shieldBronzeMat: THREE.MeshStandardMaterial;
  private prewarmGroup: THREE.Group;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.textures = textures;

    // 2 permanent zero-shadow PointLights for all skill VFX flashes (never added/removed mid-game)
    for (let i = 0; i < 2; i++) {
      const pt = new THREE.PointLight(0x38bdf8, 0, 15, 2);
      pt.castShadow = false;
      this.scene.add(pt);
      this.skillLights.push(pt);
    }

    // Shared geometries
    this.unitRunePlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.unitRunePlaneGeo.rotateX(-Math.PI * 0.5);

    this.unitQuadGeo = new THREE.PlaneGeometry(1, 1);

    this.spearShaftGeo = new THREE.CylinderGeometry(0.032, 0.045, 2.2, 8);
    this.spearHeadGeo = new THREE.ConeGeometry(0.11, 0.42, 4);

    this.skyArrowShaftGeo = new THREE.CylinderGeometry(0.032, 0.038, 1.45, 8);
    this.skyArrowHeadGeo = new THREE.ConeGeometry(0.11, 0.36, 4);

    const shieldShape = new THREE.Shape();
    const hw = 0.26;
    const hh = 0.38;
    shieldShape.moveTo(-hw, hh * 0.85);
    shieldShape.quadraticCurveTo(0, hh * 1.05, hw, hh * 0.85);
    shieldShape.lineTo(hw * 0.96, hh * 0.1);
    shieldShape.quadraticCurveTo(hw * 0.82, -hh * 0.55, 0, -hh);
    shieldShape.quadraticCurveTo(-hw * 0.82, -hh * 0.55, -hw * 0.96, hh * 0.1);
    shieldShape.closePath();
    this.shieldBackGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
    });
    this.shieldFaceGeo = new THREE.BoxGeometry(0.4, 0.56, 0.032);
    this.shieldCrossVGeo = new THREE.BoxGeometry(0.065, 0.52, 0.045);
    this.shieldCrossHGeo = new THREE.BoxGeometry(0.34, 0.065, 0.045);

    this.waveOuterGeo = new THREE.RingGeometry(0.95, 1.95, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.waveCoreGeo = new THREE.RingGeometry(1.18, 1.72, 24, 1, -Math.PI * 0.36, Math.PI * 0.72);

    this.godBladeGeo = new THREE.ConeGeometry(0.56, 6.2, 4);
    this.godBladeGeo.scale(1.4, 1, 0.28);
    this.godBladeGeo.rotateX(Math.PI);
    this.godRidgeGeo = new THREE.BoxGeometry(0.22, 5.2, 0.14);
    this.godGuardGeo = new THREE.BoxGeometry(2.6, 0.34, 0.48);
    this.godHiltGeo = new THREE.CylinderGeometry(0.14, 0.17, 1.55, 10);
    this.godPommelGeo = new THREE.OctahedronGeometry(0.32, 0);

    this.godArrowHeadGeo = new THREE.ConeGeometry(0.62, 1.65, 4);
    this.godArrowHeadGeo.scale(1.25, 1, 0.55);
    this.godArrowHeadGeo.rotateX(Math.PI);
    this.godArrowCollarGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.35, 8);
    this.godArrowShaftGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.6, 10);
    this.godArrowFletchGeo = new THREE.BoxGeometry(0.06, 1.35, 0.52);

    // Shared materials
    this.waveMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.waveOuterMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.spearShaftMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.8,
    });
    this.spearHeadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x7dd3fc,
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.9,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf0c96a,
      emissive: 0xb45309,
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.9,
    });
    this.silverMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.92,
    });
    this.divineBladeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.75,
      roughness: 0.12,
      metalness: 0.88,
    });
    this.shieldWoodMat = new THREE.MeshStandardMaterial({
      map: textures.shieldWood,
      color: 0x9e714c,
      roughness: 0.75,
    });
    this.shieldSteelMat = new THREE.MeshStandardMaterial({
      map: textures.shieldFiligree,
      color: 0xaab4c0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.8,
    });
    this.shieldBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a654,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.85,
    });

    // Pre-populate lightning bolt pool so first cast uses ready VBOs/materials!
    for (let i = 0; i < 16; i++) {
      this.boltPool.push(this.createBoltInstance());
    }

    // Tiny hidden warmup cluster so renderer.compile compiles all skill shader variants at startup
    this.prewarmGroup = new THREE.Group();
    this.prewarmGroup.scale.setScalar(0.0001);
    this.prewarmGroup.position.set(0, -50, 0);
    const dummyMatRune = new THREE.MeshBasicMaterial({
      map: textures.magicRuneRing,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummyMatFeather = new THREE.MeshBasicMaterial({
      map: textures.featherVane,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummySpriteMat = new THREE.SpriteMaterial({
      map: textures.sparkSprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.prewarmGroup.add(
      new THREE.Mesh(this.unitQuadGeo, this.waveMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearShaftMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearHeadMat),
      new THREE.Mesh(this.unitQuadGeo, this.goldMat),
      new THREE.Mesh(this.unitQuadGeo, this.silverMat),
      new THREE.Mesh(this.unitQuadGeo, this.divineBladeMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldWoodMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldSteelMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldBronzeMat),
      new THREE.Mesh(this.unitRunePlaneGeo, dummyMatRune),
      new THREE.Mesh(this.unitQuadGeo, dummyMatFeather),
      new THREE.Sprite(dummySpriteMat),
    );
    this.scene.add(this.prewarmGroup);
  }

  public finishPrewarm(): void {
    if (this.prewarmGroup.parent) {
      this.scene.remove(this.prewarmGroup);
      this.prewarmGroup.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Sprite) && o.material instanceof THREE.Material) {
          if (
            o.material !== this.waveMat &&
            o.material !== this.spearShaftMat &&
            o.material !== this.spearHeadMat &&
            o.material !== this.goldMat &&
            o.material !== this.silverMat &&
            o.material !== this.divineBladeMat &&
            o.material !== this.shieldWoodMat &&
            o.material !== this.shieldSteelMat &&
            o.material !== this.shieldBronzeMat
          ) {
            o.material.dispose();
          }
        }
      });
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private flashSkillLight(pos: THREE.Vector3, colorHex: number, intensity: number, distance = 15): void {
    if (this.quality === 'low') return;
    const idx = this.lightCursor;
    this.lightCursor = (this.lightCursor + 1) % this.skillLights.length;
    const pt = this.skillLights[idx];
    pt.position.copy(pos);
    pt.color.setHex(colorHex);
    pt.distance = distance;
    pt.intensity = intensity;
    this.skillLightDecay[idx] = intensity * 3.4;
  }

  private createBoltInstance(): TransientBolt {
    const geoCore = createDynamicBoltGeometry();
    const geoGlow = createDynamicBoltGeometry();
    const matCore = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGlow = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const meshCore = new THREE.Mesh(geoCore, matCore);
    const meshGlow = new THREE.Mesh(geoGlow, matGlow);
    meshCore.frustumCulled = false;
    meshGlow.frustumCulled = false;

    return {
      meshCore,
      meshGlow,
      matCore,
      matGlow,
      age: 0,
      maxAge: 0.26,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      jag: 0.34,
      width: 0.045,
      branches: 2,
      segments: 10,
      reseedTimer: 0.05,
    };
  }

  private acquireBoltInstance(): TransientBolt {
    return this.boltPool.pop() ?? this.createBoltInstance();
  }

  private recycleBolt(b: TransientBolt): void {
    this.scene.remove(b.meshCore, b.meshGlow);
    b.meshCore.visible = true;
    b.meshGlow.visible = true;
    if (this.boltPool.length < 60) {
      this.boltPool.push(b);
    } else {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
  }

  public spawnLightningBolt(
    start: THREE.Vector3,
    end: THREE.Vector3,
    opts?: {
      maxAge?: number;
      jag?: number;
      width?: number;
      branches?: number;
      glowHex?: number;
      withLight?: boolean;
      segments?: number;
    },
  ): void {
    const maxBolts = this.quality === 'low' ? 12 : this.quality === 'medium' ? 22 : 36;
    if (this.bolts.length >= maxBolts) {
      const oldest = this.bolts.shift();
      if (oldest) this.recycleBolt(oldest);
    }

    const b = this.boltPool.pop() ?? this.createBoltInstance();
    const maxAge = opts?.maxAge ?? 0.26;
    const jag = opts?.jag ?? 0.34;
    const width = opts?.width ?? 0.045;
    const rawBranches = opts?.branches ?? 2;
    const branches =
      this.quality === 'low' ? 0 : this.quality === 'medium' ? Math.min(1, rawBranches) : rawBranches;
    const glowHex = opts?.glowHex ?? 0x38bdf8;
    const rawSegs = opts?.segments ?? 12;
    const segments =
      this.quality === 'low'
        ? Math.max(5, Math.round(rawSegs * 0.5))
        : this.quality === 'medium'
          ? Math.max(7, Math.round(rawSegs * 0.75))
          : rawSegs;

    b.age = 0;
    b.maxAge = maxAge;
    b.start.copy(start);
    b.end.copy(end);
    b.jag = jag;
    b.width = width;
    b.branches = branches;
    b.segments = segments;
    b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
    b.matCore.opacity = 1.0;
    b.matGlow.color.setHex(glowHex);
    b.matGlow.opacity = 0.82;

    const seed = Math.random() * 100;
    populateBoltGeometry(b.meshCore.geometry, start, end, segments, jag, width * 0.52, branches, seed);
    populateBoltGeometry(b.meshGlow.geometry, start, end, segments, jag, width * 1.65, branches, seed);

    this.scene.add(b.meshGlow, b.meshCore);

    if (opts?.withLight) {
      _vMid.lerpVectors(start, end, 0.72);
      this.flashSkillLight(_vMid, glowHex, 8.5, 13);
    }

    this.bolts.push(b);
  }

  public spawnRadialLightningBurst(
    center: THREE.Vector3,
    radius: number,
    boltCount = 10,
    glowHex = 0x38bdf8,
  ): void {
    const scaledBolts =
      this.quality === 'low'
        ? Math.max(3, Math.round(boltCount * 0.45))
        : this.quality === 'medium'
          ? Math.max(5, Math.round(boltCount * 0.7))
          : boltCount;
    for (let i = 0; i < scaledBolts; i++) {
      const ang = (i / scaledBolts) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const elev = (Math.random() - 0.25) * 0.55;
      const r = radius * (0.72 + Math.random() * 0.38);
      _vEnd.set(
        center.x + Math.cos(ang) * r,
        Math.max(center.y - 0.5, center.y + elev * radius * 0.45),
        center.z + Math.sin(ang) * r,
      );
      this.spawnLightningBolt(center, _vEnd, {
        maxAge: 0.34,
        jag: 0.38,
        width: 0.052,
        branches: 2,
        glowHex,
        withLight: i === 0,
      });
    }
  }

  /** Normal Sword Skill 2: Throw Shield + Live Natural Lightning Tether Pull */
  public launchShieldBoomerang(
    startPos: THREE.Vector3,
    apexPos: THREE.Vector3,
    opts?: SkillSpawnContextOpts,
  ): void {
    const group = new THREE.Group();
    const back = new THREE.Mesh(this.shieldBackGeo, this.shieldWoodMat);
    const face = new THREE.Mesh(this.shieldFaceGeo, this.shieldSteelMat);
    face.position.z = 0.015;
    const cv = new THREE.Mesh(this.shieldCrossVGeo, this.shieldBronzeMat);
    cv.position.z = 0.022;
    const ch = new THREE.Mesh(this.shieldCrossHGeo, this.shieldBronzeMat);
    ch.position.set(0, 0.1, 0.022);
    group.add(back, face, cv, ch);
    group.rotation.x = Math.PI * 0.5;
    group.position.copy(startPos);
    this.scene.add(group);

    const tetherA = this.acquireBoltInstance();
    tetherA.matCore.opacity = 0.95;
    tetherA.matGlow.color.setHex(0x38bdf8);
    tetherA.matGlow.opacity = 0.78;
    tetherA.meshCore.geometry.setDrawRange(0, 0);
    tetherA.meshGlow.geometry.setDrawRange(0, 0);

    const tetherB = this.acquireBoltInstance();
    tetherB.matCore.opacity = 0.85;
    tetherB.matGlow.color.setHex(0xbae6fd);
    tetherB.matGlow.opacity = 0.52;
    tetherB.meshCore.geometry.setDrawRange(0, 0);
    tetherB.meshGlow.geometry.setDrawRange(0, 0);

    this.scene.add(tetherA.meshGlow, tetherA.meshCore, tetherB.meshCore);

    this.flashSkillLight(startPos, 0x7dd3fc, 6.5, 11);

    this.boomerangs.push({
      group,
      tetherA,
      tetherB,
      pos: startPos.clone(),
      startPos: startPos.clone(),
      apexPos: apexPos.clone(),
      age: 0,
      outboundDur: 0.38,
      returnDur: 0.46,
      outboundHitSet: new Set(),
      returnHitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
      getLeftHandPos: opts?.getLeftHandPos,
      onReturned: opts?.onReturned,
    });
  }

  /** Normal Sword Skill 4: Giant Flying Sword Energy Wave */
  public launchSwordWave(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    opts?: { visualOnly?: boolean },
  ): void {
    const group = new THREE.Group();
    const crescentOuter = new THREE.Mesh(this.waveOuterGeo, this.waveOuterMat);
    crescentOuter.rotation.x = Math.PI * 0.5;
    crescentOuter.rotation.z = -Math.PI * 0.5;
    group.add(crescentOuter);

    const crescentCore = new THREE.Mesh(this.waveCoreGeo, this.waveMat);
    crescentCore.rotation.x = Math.PI * 0.5;
    crescentCore.rotation.z = -Math.PI * 0.5;
    group.add(crescentCore);

    const fin = new THREE.Mesh(this.waveCoreGeo, this.waveOuterMat);
    fin.rotation.set(Math.PI * 0.32, 0, -Math.PI * 0.5);
    fin.scale.setScalar(0.82);
    group.add(fin);

    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    group.position.copy(origin);
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);

    this.scene.add(group);
    this.flashSkillLight(origin, 0x38bdf8, 6.5, 11);

    this.swordWaves.push({
      group,
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(23.5),
      age: 0,
      maxAge: 0.92,
      hitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Normal Bow Skill 2: Overhead Spinning Rune Circle + 3 Sky Lightning Arrows */
  public spawnSkyArrowRain(
    center: THREE.Vector3,
    targetMonster: DemonMonster | null,
    opts?: { visualOnly?: boolean },
  ): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(4.4, 1, 4.4);
    runeMesh.position.set(center.x, center.y + 6.6, center.z);
    runeMesh.frustumCulled = false;
    this.scene.add(runeMesh);

    this.arrowRains.push({
      runeMesh,
      runeMat,
      targetMonster,
      center: center.clone(),
      age: 0,
      maxAge: 1.55,
      shotsFired: 0,
      fallingArrows: [],
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Normal Bow Skill 3: Ground-Erupting Lightning Arrows */
  public spawnGroundArrowEruption(center: THREE.Vector3, getSurfaceHeight: (x: number, z: number) => number): void {
    const count = this.quality === 'low' ? 6 : this.quality === 'medium' ? 9 : 12;
    const innerRingCount = Math.max(2, Math.floor(count * 0.42));
    for (let i = 0; i < count; i++) {
      const ring = i < innerRingCount ? 0 : 1;
      const idxInRing = ring === 0 ? i : i - innerRingCount;
      const ringCount = ring === 0 ? innerRingCount : count - innerRingCount;
      const ang = (idxInRing / ringCount) * Math.PI * 2 + ring * 0.45;
      const rad = ring === 0 ? 1.75 : 3.75;
      const sx = center.x + Math.cos(ang) * rad;
      const sz = center.z + Math.sin(ang) * rad;
      const sy = getSurfaceHeight(sx, sz);

      const spear = new THREE.Group();
      const shaft = new THREE.Mesh(this.spearShaftGeo, this.spearShaftMat);
      shaft.position.y = 1.1;
      const head = new THREE.Mesh(this.spearHeadGeo, this.spearHeadMat);
      head.position.y = 2.32;
      spear.add(shaft, head);
      spear.position.set(sx, sy - 2.3, sz);
      spear.rotation.z = -Math.cos(ang) * 0.16;
      spear.rotation.x = Math.sin(ang) * 0.16;
      this.scene.add(spear);

      this.groundSpears.push({
        mesh: spear,
        basePos: new THREE.Vector3(sx, sy, sz),
        maxHeight: 2.1 + (i % 3) * 0.25,
        delay: ring * 0.08 + (idxInRing % 3) * 0.03,
        age: 0,
        maxAge: 0.95,
        erupted: false,
      });
    }
  }

  /** Seraph Sword Skill 4 (Beat 5) & Seraph Bow Skill 2: Colossal Sky God-Sword or Giant Magic Arrow Drop */
  public spawnGodDrop(targetPos: THREE.Vector3, isArrow: boolean, opts?: { visualOnly?: boolean }): void {
    const group = new THREE.Group();
    const skyY = targetPos.y + 16.5;

    if (!isArrow) {
      const blade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
      blade.position.y = 3.1;
      const coreRidge = new THREE.Mesh(this.godRidgeGeo, this.silverMat);
      coreRidge.position.y = 3.5;
      const guard = new THREE.Mesh(this.godGuardGeo, this.goldMat);
      guard.position.y = 6.25;
      const hilt = new THREE.Mesh(this.godHiltGeo, this.goldMat);
      hilt.position.y = 7.1;
      const pommel = new THREE.Mesh(this.godPommelGeo, this.spearHeadMat);
      pommel.position.y = 7.95;
      group.add(blade, coreRidge, guard, hilt, pommel);
    } else {
      const head = new THREE.Mesh(this.godArrowHeadGeo, this.spearHeadMat);
      head.position.y = 0.85;
      const collar = new THREE.Mesh(this.godArrowCollarGeo, this.goldMat);
      collar.position.y = 1.7;
      const shaft = new THREE.Mesh(this.godArrowShaftGeo, this.divineBladeMat);
      shaft.position.y = 4.05;
      for (let f = 0; f < 3; f++) {
        const a = (f / 3) * Math.PI * 2;
        const fletch = new THREE.Mesh(this.godArrowFletchGeo, this.goldMat);
        fletch.rotation.y = a;
        fletch.position.set(Math.sin(a) * 0.24, 5.85, Math.cos(a) * 0.24);
        group.add(fletch);
      }
      group.add(head, collar, shaft);
    }

    group.position.set(targetPos.x, skyY, targetPos.z);
    this.scene.add(group);

    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: isArrow ? 0x7dd3fc : 0xfef08a,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeSize = isArrow ? 5.6 : 6.8;
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(runeSize, 1, runeSize);
    runeMesh.position.set(targetPos.x, targetPos.y + 13.5, targetPos.z);
    runeMesh.frustumCulled = false;
    this.scene.add(runeMesh);

    this.flashSkillLight(group.position, isArrow ? 0x38bdf8 : 0xbae6fd, 8.5, 18);

    this.godDrops.push({
      group,
      runeMesh,
      runeMat,
      targetPos: targetPos.clone(),
      startY: skyY,
      age: 0,
      impactAge: 0.28,
      maxAge: 1.45,
      impacted: false,
      isArrow,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Seraph Bow Skill 1: Giant Radiant Avian Wing Projection behind giant forward shot */
  public spawnWingBurst(origin: THREE.Vector3, forwardDir: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);

    const matSky = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGold = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: 0xfef08a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    for (const side of [-1, 1]) {
      for (let f = 0; f < 6; f++) {
        const feather = new THREE.Mesh(this.unitQuadGeo, f % 2 === 0 ? matSky : matGold);
        feather.scale.set(0.95 - f * 0.08, 2.9 - f * 0.22, 1);
        feather.position.set(side * (1.25 + f * 0.42), 0.35 + f * 0.14, -0.35 - f * 0.12);
        feather.rotation.z = side * (-0.52 - f * 0.16);
        feather.rotation.y = side * -0.22;
        feather.frustumCulled = false;
        group.add(feather);
      }
    }

    this.scene.add(group);
    this.wingBursts.push({
      group,
      matSky,
      matGold,
      age: 0,
      maxAge: 0.72,
    });
  }

  /** Seraph Bow Skill 4: Ground + Sky Rune Circles & Compressing Lightning Prison Cage */
  public spawnLightningCage(center: THREE.Vector3, groundY: number, opts?: { visualOnly?: boolean }): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const groundRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    groundRune.scale.set(11.2, 1, 11.2);
    groundRune.position.set(center.x, groundY + 0.12, center.z);
    groundRune.frustumCulled = false;

    const skyRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    skyRune.scale.set(11.2, 1, 11.2);
    skyRune.position.set(center.x, groundY + 7.4, center.z);
    skyRune.frustumCulled = false;

    this.scene.add(groundRune, skyRune);

    const pillarCount = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
    const pillars: TransientBolt[] = [];
    for (let i = 0; i < pillarCount; i++) {
      const pl = this.acquireBoltInstance();
      pl.matCore.opacity = 0.95;
      pl.matGlow.color.setHex(0x38bdf8);
      pl.matGlow.opacity = 0.78;
      pl.meshCore.geometry.setDrawRange(0, 0);
      pl.meshGlow.geometry.setDrawRange(0, 0);
      this.scene.add(pl.meshGlow, pl.meshCore);
      pillars.push(pl);
    }

    _vMid.set(center.x, groundY + 3.5, center.z);
    this.flashSkillLight(_vMid, 0x38bdf8, 8.5, 18);

    this.cages.push({
      groundRune,
      skyRune,
      runeMat,
      pillars,
      center: center.clone(),
      groundY,
      age: 0,
      compressStart: 1.02,
      detonateAge: 1.62,
      maxAge: 2.1,
      tickCount: 0,
      compressSoundPlayed: false,
      detonated: false,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Glowing Lightning Hand Aura while character raises weapons skyward */
  public spawnHandChargeAura(
    duration: number,
    useBothHands: boolean,
    opts?: Pick<SkillSpawnContextOpts, 'getLeftHandPos' | 'getRightHandPos'>,
  ): void {
    const group = new THREE.Group();
    const orbMat = new THREE.SpriteMaterial({
      map: this.textures.sparkSprite,
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const orb = new THREE.Sprite(orbMat);
    orb.scale.setScalar(1.25);
    group.add(orb);

    const bolt = this.acquireBoltInstance();
    bolt.matCore.opacity = 0.95;
    bolt.matGlow.color.setHex(0x38bdf8);
    bolt.matGlow.opacity = 0.8;
    bolt.meshCore.geometry.setDrawRange(0, 0);
    bolt.meshGlow.geometry.setDrawRange(0, 0);
    this.scene.add(group, bolt.meshGlow, bolt.meshCore);

    this.handAuras.push({
      group,
      orbMat,
      bolt,
      useBothHands,
      age: 0,
      maxAge: duration,
      getLeftHandPos: opts?.getLeftHandPos,
      getRightHandPos: opts?.getRightHandPos,
    });
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    monsters: DemonMonster[],
    crystals: InteractiveCrystal[],
    cb: SkillCallbacks,
  ): void {
    // Decay static skill point lights
    for (let i = 0; i < this.skillLights.length; i++) {
      const pt = this.skillLights[i];
      if (pt.intensity > 0) {
        pt.intensity = Math.max(0, pt.intensity - this.skillLightDecay[i] * dt);
      }
    }

    // 1. Transient Jagged Lightning Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const p = b.age / b.maxAge;
      if (p >= 1) {
        this.recycleBolt(b);
        this.bolts.splice(i, 1);
        continue;
      }

      b.reseedTimer -= dt;
      if (b.reseedTimer <= 0) {
        b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
        const seed = Math.random() * 100;
        populateBoltGeometry(b.meshCore.geometry, b.start, b.end, b.segments, b.jag, b.width * 0.52, b.branches, seed);
        populateBoltGeometry(b.meshGlow.geometry, b.start, b.end, b.segments, b.jag, b.width * 1.65, b.branches, seed);
      }

      const fade = Math.pow(1 - p, 1.35);
      b.matCore.opacity = fade;
      b.matGlow.opacity = fade * 0.85;
    }

    // 2. Throwing Boomerang Shield + Live Hand Lightning Tether
    for (let i = this.boomerangs.length - 1; i >= 0; i--) {
      const bm = this.boomerangs[i];
      bm.age += dt;
      if (bm.getLeftHandPos) {
        bm.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }

      let finished = false;
      if (bm.age <= bm.outboundDur) {
        const t = bm.age / bm.outboundDur;
        const ease = 1 - Math.pow(1 - t, 2);
        bm.pos.lerpVectors(bm.startPos, bm.apexPos, ease);
        bm.pos.y += Math.sin(t * Math.PI) * 0.35;
      } else {
        const rt = (bm.age - bm.outboundDur) / bm.returnDur;
        if (rt >= 1) {
          finished = true;
        } else {
          const ease = rt * rt * (3 - 2 * rt);
          bm.pos.lerpVectors(bm.apexPos, _vA, ease);
          bm.pos.y += Math.sin(rt * Math.PI) * 0.28;
        }
      }

      bm.group.position.copy(bm.pos);
      bm.group.rotation.y += dt * 26;
      if (this.quality !== 'low') {
        this.skillLights[0].position.copy(bm.pos);
        this.skillLights[0].intensity = 5.5;
      }

      // Live natural lightning tether pulling between hand & spinning shield
      const seed = bm.age * 35;
      const tetherSegs = this.quality === 'low' ? 6 : 10;
      const tetherBranches = this.quality === 'low' ? 0 : 1;
      populateBoltGeometry(bm.tetherA.meshCore.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.028, tetherBranches, seed);
      populateBoltGeometry(bm.tetherA.meshGlow.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.078, tetherBranches, seed);
      populateBoltGeometry(bm.tetherB.meshCore.geometry, _vA, bm.pos, Math.max(5, tetherSegs - 2), 0.34, 0.022, 0, seed + 19.4);

      bm.sparkTimer -= dt;
      if (bm.sparkTimer <= 0) {
        bm.sparkTimer = this.quality === 'low' ? 0.08 : 0.045;
        cb.spawnSparks(bm.pos, _up, 4, 0x7dd3fc);
      }

      const isReturning = bm.age > bm.outboundDur;
      const hitSet = isReturning ? bm.returnHitSet : bm.outboundHitSet;
      for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
        const m = monsters[mIdx];
        if (m.state === 'dead' || hitSet.has(m)) continue;
        const mY = m.position.y + m.stats.hpBarHeight * 0.48;
        const d = Math.hypot(m.position.x - bm.pos.x, (mY - bm.pos.y) * 0.75, m.position.z - bm.pos.z);
        if (d < 1.65 + m.stats.bodyRadius * 0.7) {
          hitSet.add(m);
          if (!bm.visualOnly) {
            _vDir.subVectors(m.position, playerPos).normalize();
            cb.onMonsterHit(m, isReturning ? 44 : 50, bm.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(bm.pos, _up, 20, 0x7dd3fc);
          this.spawnLightningBolt(_vA, bm.pos, { maxAge: 0.22, jag: 0.28, width: 0.04, branches: 2 });
        }
      }
      if (!bm.visualOnly) {
        for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
          const cr = crystals[cIdx];
          if (bm.crystalHitSet.has(cr)) continue;
          if (bm.pos.distanceTo(cr.position) < 1.5) {
            bm.crystalHitSet.add(cr);
            cb.onCrystalHit(cr, bm.pos, _up);
          }
        }
      }

      if (finished) {
        this.scene.remove(bm.group);
        this.recycleBolt(bm.tetherA);
        this.recycleBolt(bm.tetherB);
        this.boomerangs.splice(i, 1);
        if (bm.onReturned) {
          bm.onReturned();
        } else {
          cb.onShieldReturned?.();
        }
        if (!bm.visualOnly) {
          cb.onPlaySound?.('catch');
        }
      }
    }

    // 3. Giant Sword Energy Waves
    for (let i = this.swordWaves.length - 1; i >= 0; i--) {
      const w = this.swordWaves[i];
      w.age += dt;
      w.pos.addScaledVector(w.vel, dt);
      const gy = cb.getSurfaceHeight(w.pos.x, w.pos.z, w.pos.y);
      w.pos.y = Math.max(gy + 1.15, w.pos.y);
      w.group.position.copy(w.pos);

      const scaleBoost = 1 + (w.age / w.maxAge) * 0.45;
      w.group.scale.setScalar(scaleBoost);

      w.sparkTimer -= dt;
      if (w.sparkTimer <= 0) {
        w.sparkTimer = this.quality === 'low' ? 0.075 : 0.04;
        cb.spawnSparks(w.pos, _up, 4, 0x7dd3fc);
      }

      for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
        const m = monsters[mIdx];
        if (m.state === 'dead' || w.hitSet.has(m)) continue;
        const d = Math.hypot(m.position.x - w.pos.x, m.position.z - w.pos.z);
        if (d < 2.25 + m.stats.bodyRadius * 0.75) {
          w.hitSet.add(m);
          if (!w.visualOnly) {
            _vDir.copy(w.vel).normalize();
            cb.onMonsterHit(m, 76, w.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(w.pos, _up, 24, 0xfde047);
          _vA.set(m.position.x, m.position.y + 3.2, m.position.z);
          _vB.set(m.position.x, m.position.y + 0.3, m.position.z);
          this.spawnLightningBolt(_vA, _vB, { maxAge: 0.25, jag: 0.28, width: 0.048, branches: 2 });
        }
      }
      if (!w.visualOnly) {
        for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
          const cr = crystals[cIdx];
          if (w.crystalHitSet.has(cr)) continue;
          if (Math.hypot(cr.position.x - w.pos.x, cr.position.z - w.pos.z) < 2.0) {
            w.crystalHitSet.add(cr);
            cb.onCrystalHit(cr, w.pos, _up);
          }
        }
      }

      if (w.age >= w.maxAge) {
        this.scene.remove(w.group);
        this.swordWaves.splice(i, 1);
      }
    }

    // 4. Overhead Magic Rune + 3 Blue-Lightning Sky Arrows
    for (let i = this.arrowRains.length - 1; i >= 0; i--) {
      const ar = this.arrowRains[i];
      ar.age += dt;
      if (ar.targetMonster && ar.targetMonster.state !== 'dead') {
        ar.center.lerp(ar.targetMonster.position, Math.min(1, dt * 6));
      }
      ar.runeMesh.position.set(ar.center.x, ar.center.y + 6.8, ar.center.z);
      ar.runeMesh.rotation.y += dt * 2.8;

      const fadeIn = Math.min(1, ar.age / 0.2);
      const fadeOut = ar.age > ar.maxAge - 0.35 ? Math.max(0, (ar.maxAge - ar.age) / 0.35) : 1;
      ar.runeMat.opacity = fadeIn * fadeOut * 0.92;
      const runeScale = 4.4 * (0.85 + Math.sin(ar.age * 6) * 0.06);
      ar.runeMesh.scale.set(runeScale, 1, runeScale);

      const dropTimes = [0.28, 0.5, 0.72];
      while (ar.shotsFired < dropTimes.length && ar.age >= dropTimes[ar.shotsFired]) {
        const idx = ar.shotsFired;
        ar.shotsFired++;
        const offsetX = (idx - 1) * 0.72;
        const offsetZ = idx === 1 ? -0.45 : 0.38;
        const dropStart = new THREE.Vector3(ar.center.x + offsetX, ar.center.y + 6.7, ar.center.z + offsetZ);

        const arrowGrp = new THREE.Group();
        const shaft = new THREE.Mesh(this.skyArrowShaftGeo, this.spearShaftMat);
        const head = new THREE.Mesh(this.skyArrowHeadGeo, this.spearHeadMat);
        head.rotation.x = Math.PI;
        head.position.y = -0.82;
        arrowGrp.add(shaft, head);
        arrowGrp.position.copy(dropStart);
        this.scene.add(arrowGrp);

        ar.fallingArrows.push({
          mesh: arrowGrp,
          pos: dropStart,
          velY: -29,
          done: false,
        });
        cb.onPlaySound?.('lightning');
      }

      for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
        const fa = ar.fallingArrows[fIdx];
        if (fa.done) continue;
        fa.pos.y += fa.velY * dt;
        fa.mesh.position.copy(fa.pos);
        const gy = cb.getSurfaceHeight(fa.pos.x, fa.pos.z, fa.pos.y);
        if (fa.pos.y <= gy + 0.35) {
          fa.done = true;
          fa.pos.y = gy;
          this.scene.remove(fa.mesh);

          _vA.set(fa.pos.x, gy + 6.7, fa.pos.z);
          this.spawnLightningBolt(_vA, fa.pos, { maxAge: 0.28, jag: 0.32, width: 0.055, branches: 2, withLight: true });
          cb.spawnShockwave(fa.pos, 0x38bdf8);
          cb.spawnSparks(fa.pos, _up, 20, 0x7dd3fc);
          if (!ar.visualOnly) {
            cb.onCameraShake(0.12);
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.hypot(m.position.x - fa.pos.x, m.position.z - fa.pos.z) < 3.2 + m.stats.bodyRadius * 0.7) {
                cb.onMonsterHit(m, 54, fa.pos, _up);
              }
            }
            for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
              const cr = crystals[cIdx];
              if (Math.hypot(cr.position.x - fa.pos.x, cr.position.z - fa.pos.z) < 2.8) {
                cb.onCrystalHit(cr, fa.pos, _up);
              }
            }
          }
        }
      }

      if (ar.age >= ar.maxAge) {
        this.scene.remove(ar.runeMesh);
        ar.runeMat.dispose();
        for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
          const fa = ar.fallingArrows[fIdx];
          if (!fa.done) this.scene.remove(fa.mesh);
        }
        this.arrowRains.splice(i, 1);
      }
    }

    // 5. Ground-Erupting Lightning Spears (Normal Bow 3)
    for (let i = this.groundSpears.length - 1; i >= 0; i--) {
      const gs = this.groundSpears[i];
      gs.age += dt;
      if (gs.age < gs.delay) continue;
      const t = (gs.age - gs.delay) / (gs.maxAge - gs.delay);
      if (t >= 1) {
        this.scene.remove(gs.mesh);
        this.groundSpears.splice(i, 1);
        continue;
      }
      if (!gs.erupted) {
        gs.erupted = true;
        _vA.set(gs.basePos.x, gs.basePos.y + gs.maxHeight + 0.5, gs.basePos.z);
        this.spawnLightningBolt(gs.basePos, _vA, { maxAge: 0.28, jag: 0.24, width: 0.036, branches: 1 });
        cb.spawnSparks(gs.basePos, _up, 7, 0x7dd3fc);
      }
      const rise = t < 0.16 ? t / 0.16 : t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      gs.mesh.position.y = gs.basePos.y - 2.3 + rise * (gs.maxHeight + 0.1);
    }

    // 6. Colossal God Sword / Giant Celestial Sky-Arrow Drops
    for (let i = this.godDrops.length - 1; i >= 0; i--) {
      const gd = this.godDrops[i];
      gd.age += dt;
      gd.runeMesh.rotation.y += dt * 2.2;

      if (!gd.impacted) {
        const dropT = Math.min(1, gd.age / gd.impactAge);
        const ease = dropT * dropT * dropT;
        gd.group.position.y = THREE.MathUtils.lerp(gd.startY, gd.targetPos.y - 0.45, ease);

        if (dropT >= 1) {
          gd.impacted = true;
          if (!gd.visualOnly) {
            cb.onPlaySound?.('divine');
            cb.onCameraShake(gd.isArrow ? 0.32 : 0.42);
          }
          cb.spawnShockwave(gd.targetPos, gd.isArrow ? 0x38bdf8 : 0xfef08a);
          cb.spawnShockwave(gd.targetPos, 0xbae6fd);
          cb.spawnSparks(gd.targetPos, _up, 42, gd.isArrow ? 0x7dd3fc : 0xfef08a);
          this.flashSkillLight(gd.targetPos, gd.isArrow ? 0x38bdf8 : 0xfef08a, 10, 18);

          const dropBoltCount = this.quality === 'low' ? 3 : this.quality === 'medium' ? 4 : 6;
          for (let b = 0; b < dropBoltCount; b++) {
            const ang = (b / dropBoltCount) * Math.PI * 2 + Math.random() * 0.35;
            const r = 1.6 + Math.random() * 2.6;
            _vA.set(gd.targetPos.x + Math.cos(ang) * r * 0.55, gd.targetPos.y + 13.5, gd.targetPos.z + Math.sin(ang) * r * 0.55);
            _vB.set(gd.targetPos.x + Math.cos(ang) * r, gd.targetPos.y, gd.targetPos.z + Math.sin(ang) * r);
            this.spawnLightningBolt(_vA, _vB, {
              maxAge: 0.42,
              jag: 0.48,
              width: 0.068,
              branches: 3,
              glowHex: gd.isArrow ? 0x38bdf8 : 0x7dd3fc,
              withLight: false,
            });
          }

          if (!gd.visualOnly) {
            const radius = gd.isArrow ? 6.5 : 7.2;
            const dmg = gd.isArrow ? 125 : 140;
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.hypot(m.position.x - gd.targetPos.x, m.position.z - gd.targetPos.z) < radius + m.stats.bodyRadius * 0.7) {
                _vDir.subVectors(m.position, gd.targetPos).normalize();
                cb.onMonsterHit(m, dmg, gd.targetPos, _vDir);
              }
            }
            for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
              const cr = crystals[cIdx];
              if (Math.hypot(cr.position.x - gd.targetPos.x, cr.position.z - gd.targetPos.z) < radius) {
                cb.onCrystalHit(cr, gd.targetPos, _up);
              }
            }
          }
        }
      } else {
        const postT = (gd.age - gd.impactAge) / (gd.maxAge - gd.impactAge);
        const fade = Math.max(0, 1 - Math.max(0, postT - 0.45) / 0.55);
        gd.runeMat.opacity = fade * 0.85;
        gd.group.scale.y = Math.max(0.01, fade);
        if (gd.age >= gd.maxAge) {
          this.scene.remove(gd.group, gd.runeMesh);
          gd.runeMat.dispose();
          this.godDrops.splice(i, 1);
        }
      }
    }

    // 7. Giant Radiant Avian Wing Burst (Seraph Bow 1)
    for (let i = this.wingBursts.length - 1; i >= 0; i--) {
      const wb = this.wingBursts[i];
      wb.age += dt;
      const p = wb.age / wb.maxAge;
      if (p >= 1) {
        this.scene.remove(wb.group);
        wb.matSky.dispose();
        wb.matGold.dispose();
        this.wingBursts.splice(i, 1);
        continue;
      }
      const expand = 0.72 + p * 1.18;
      wb.group.scale.set(expand, expand, 1);
      const alpha = Math.sin(p * Math.PI) * 0.92;
      wb.matSky.opacity = alpha;
      wb.matGold.opacity = alpha;
    }

    // 8. Dual Magic Rune + Compressing Lightning Prison Cage (Seraph Bow 4)
    for (let i = this.cages.length - 1; i >= 0; i--) {
      const cg = this.cages[i];
      cg.age += dt;
      const p = cg.age / cg.maxAge;

      if (p >= 1) {
        this.scene.remove(cg.groundRune, cg.skyRune);
        cg.runeMat.dispose();
        for (let k = 0; k < cg.pillars.length; k++) {
          this.recycleBolt(cg.pillars[k]);
        }
        this.cages.splice(i, 1);
        continue;
      }

      cg.groundRune.rotation.y += dt * 1.8;
      cg.skyRune.rotation.y -= dt * 2.2;

      let cageRadius = 5.2;
      if (cg.age >= cg.compressStart && cg.age < cg.detonateAge) {
        if (!cg.compressSoundPlayed) {
          cg.compressSoundPlayed = true;
          cb.onPlaySound?.('compress');
        }
        const ct = (cg.age - cg.compressStart) / (cg.detonateAge - cg.compressStart);
        const ease = ct * ct;
        cageRadius = THREE.MathUtils.lerp(5.2, 0.42, ease);
        cg.skyRune.position.y = THREE.MathUtils.lerp(cg.groundY + 7.4, cg.groundY + 2.2, ease);
      } else if (cg.age >= cg.detonateAge) {
        cageRadius = 0.42;
      }

      const ringWorldSize = Math.max(0.06, cageRadius / 5.2) * 11.2;
      cg.groundRune.scale.set(ringWorldSize, 1, ringWorldSize);
      cg.skyRune.scale.set(ringWorldSize, 1, ringWorldSize);

      const runeAlpha =
        cg.age < 0.25
          ? (cg.age / 0.25) * 0.92
          : cg.age >= cg.detonateAge
            ? Math.max(0, 1 - (cg.age - cg.detonateAge) / (cg.maxAge - cg.detonateAge)) * 0.85
            : 0.92;
      cg.runeMat.opacity = runeAlpha;

      const pillarVisible = cg.age < cg.detonateAge + 0.12;
      const pillarSegs = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
      const pillarBranches = this.quality === 'low' ? 0 : 1;
      for (let k = 0; k < cg.pillars.length; k++) {
        const pl = cg.pillars[k];
        pl.meshCore.visible = pillarVisible;
        pl.meshGlow.visible = pillarVisible;
        if (!pillarVisible) continue;
        const ang = (k / cg.pillars.length) * Math.PI * 2 + cg.age * 0.85;
        const px = cg.center.x + Math.cos(ang) * cageRadius;
        const pz = cg.center.z + Math.sin(ang) * cageRadius;
        _vA.set(px, cg.groundY + 0.1, pz);
        _vB.set(px, cg.skyRune.position.y, pz);
        const seed = cg.age * 42 + k * 7.3;
        populateBoltGeometry(pl.meshCore.geometry, _vA, _vB, pillarSegs, 0.26, 0.036, pillarBranches, seed);
        populateBoltGeometry(pl.meshGlow.geometry, _vA, _vB, pillarSegs, 0.26, 0.11, pillarBranches, seed);
      }

      const tickInterval = 0.36;
      if (cg.age < cg.detonateAge && cg.age >= (cg.tickCount + 1) * tickInterval) {
        cg.tickCount++;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('lightning');
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            const dist = Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z);
            if (dist < cageRadius + 0.8 + m.stats.bodyRadius * 0.7) {
              const pull = m.isBoss ? 0.14 : 0.35;
              m.position.x = THREE.MathUtils.lerp(m.position.x, cg.center.x, pull);
              m.position.z = THREE.MathUtils.lerp(m.position.z, cg.center.z, pull);
              cb.onMonsterHit(m, 20, m.position, _up);
            }
          }
        }
      }

      if (!cg.detonated && cg.age >= cg.detonateAge) {
        cg.detonated = true;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('divine');
          cb.onCameraShake(0.45);
        }
        _vMid.set(cg.center.x, cg.groundY + 0.15, cg.center.z);
        cb.spawnShockwave(_vMid, 0x38bdf8);
        cb.spawnShockwave(_vMid, 0xfef08a);
        cb.spawnSparks(_vMid, _up, 48, 0xbae6fd);
        this.flashSkillLight(_vMid, 0x38bdf8, 12, 18);
        _vA.set(cg.center.x, cg.groundY + 1.4, cg.center.z);
        this.spawnRadialLightningBurst(_vA, 7.8, 12, 0x38bdf8);

        if (!cg.visualOnly) {
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z) < 6.8 + m.stats.bodyRadius * 0.7) {
              _vDir.subVectors(m.position, _vMid).normalize();
              cb.onMonsterHit(m, 155, _vMid, _vDir);
            }
          }
          for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
            const cr = crystals[cIdx];
            if (Math.hypot(cr.position.x - cg.center.x, cr.position.z - cg.center.z) < 6.5) {
              cb.onCrystalHit(cr, _vMid, _up);
            }
          }
        }
      }
    }

    // 9. Hand Lightning Charge Aura
    for (let i = this.handAuras.length - 1; i >= 0; i--) {
      const ha = this.handAuras[i];
      ha.age += dt;
      if (ha.age >= ha.maxAge) {
        this.scene.remove(ha.group);
        ha.orbMat.dispose();
        this.recycleBolt(ha.bolt);
        this.handAuras.splice(i, 1);
        continue;
      }

      if (ha.getLeftHandPos) {
        ha.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }
      if (ha.useBothHands) {
        if (ha.getRightHandPos) {
          ha.getRightHandPos(_vB);
        } else {
          cb.getRightHandWorldPos(_vB);
        }
        ha.group.position.lerpVectors(_vA, _vB, 0.5);
      } else {
        ha.group.position.copy(_vA);
        _vC.set(0, 1.35, 0);
        _vB.copy(_vA).add(_vC);
      }
      const pulse = 0.9 + Math.sin(ha.age * 24) * 0.25;
      ha.group.scale.setScalar(pulse);
      const fade = ha.age > ha.maxAge - 0.25 ? (ha.maxAge - ha.age) / 0.25 : 1;
      ha.orbMat.opacity = fade * 0.88;

      const seed = ha.age * 45;
      const segs = this.quality === 'low' ? 5 : 8;
      populateBoltGeometry(ha.bolt.meshCore.geometry, _vA, _vB, segs, 0.22, 0.025, 1, seed);
      populateBoltGeometry(ha.bolt.meshGlow.geometry, _vA, _vB, segs, 0.22, 0.068, 1, seed);
    }
  }

  public dispose(): void {
    this.finishPrewarm();
    for (const b of this.bolts) {
      this.scene.remove(b.meshCore, b.meshGlow);
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.bolts.length = 0;

    for (const b of this.boltPool) {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.boltPool.length = 0;

    for (const pt of this.skillLights) {
      this.scene.remove(pt);
    }
    this.skillLights.length = 0;

    for (const bm of this.boomerangs) {
      this.scene.remove(bm.group);
      this.recycleBolt(bm.tetherA);
      this.recycleBolt(bm.tetherB);
    }
    this.boomerangs.length = 0;

    for (const w of this.swordWaves) {
      this.scene.remove(w.group);
    }
    this.swordWaves.length = 0;

    for (const ar of this.arrowRains) {
      this.scene.remove(ar.runeMesh);
      ar.runeMat.dispose();
      for (const fa of ar.fallingArrows) {
        if (!fa.done) this.scene.remove(fa.mesh);
      }
    }
    this.arrowRains.length = 0;

    for (const gs of this.groundSpears) {
      this.scene.remove(gs.mesh);
    }
    this.groundSpears.length = 0;

    for (const gd of this.godDrops) {
      this.scene.remove(gd.group, gd.runeMesh);
      gd.runeMat.dispose();
    }
    this.godDrops.length = 0;

    for (const wb of this.wingBursts) {
      this.scene.remove(wb.group);
      wb.matSky.dispose();
      wb.matGold.dispose();
    }
    this.wingBursts.length = 0;

    for (const cg of this.cages) {
      this.scene.remove(cg.groundRune, cg.skyRune);
      cg.runeMat.dispose();
      for (let k = 0; k < cg.pillars.length; k++) {
        this.recycleBolt(cg.pillars[k]);
      }
    }
    this.cages.length = 0;

    for (const ha of this.handAuras) {
      this.scene.remove(ha.group);
      ha.orbMat.dispose();
      this.recycleBolt(ha.bolt);
    }
    this.handAuras.length = 0;

    for (const b of this.boltPool) {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.boltPool.length = 0;

    this.unitRunePlaneGeo.dispose();
    this.unitQuadGeo.dispose();
    this.spearShaftGeo.dispose();
    this.spearHeadGeo.dispose();
    this.skyArrowShaftGeo.dispose();
    this.skyArrowHeadGeo.dispose();
    this.shieldBackGeo.dispose();
    this.shieldFaceGeo.dispose();
    this.shieldCrossVGeo.dispose();
    this.shieldCrossHGeo.dispose();
    this.waveOuterGeo.dispose();
    this.waveCoreGeo.dispose();
    this.godBladeGeo.dispose();
    this.godRidgeGeo.dispose();
    this.godGuardGeo.dispose();
    this.godHiltGeo.dispose();
    this.godPommelGeo.dispose();
    this.godArrowHeadGeo.dispose();
    this.godArrowCollarGeo.dispose();
    this.godArrowShaftGeo.dispose();
    this.godArrowFletchGeo.dispose();

    this.waveMat.dispose();
    this.waveOuterMat.dispose();
    this.spearShaftMat.dispose();
    this.spearHeadMat.dispose();
    this.goldMat.dispose();
    this.silverMat.dispose();
    this.divineBladeMat.dispose();
    this.shieldWoodMat.dispose();
    this.shieldSteelMat.dispose();
    this.shieldBronzeMat.dispose();
  }
}
