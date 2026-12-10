import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ArmorSetTier, EquippedGearMap } from '../progression';
import type { CharacterRig } from './types';

export type ArmorBodySlot = 'helm' | 'armor' | 'arms' | 'boots';

interface CachedSubMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface CachedCharacterAssetSet {
  hero: Record<ArmorBodySlot, CachedSubMesh | null>;
  lv1: Record<ArmorBodySlot, CachedSubMesh | null>;
  lv20: Record<ArmorBodySlot, CachedSubMesh | null>;
  auraBody: CachedSubMesh | null;
  wings: {
    left: CachedSubMesh | null;
    right: CachedSubMesh | null;
  };
}

// 23-bone hierarchy mirroring CharacterRig exactly (rigid lengths, unit scale at rest)
const BONE_PELVIS = 0;
const BONE_WAIST = 1;
const BONE_CHEST = 2;
const BONE_NECK = 3;
const BONE_HEAD = 4;
const BONE_L_SHOULDER = 5;
const BONE_L_ELBOW = 6;
const BONE_L_WRIST = 7;
const BONE_R_SHOULDER = 8;
const BONE_R_ELBOW = 9;
const BONE_R_WRIST = 10;
const BONE_L_HIP = 11;
const BONE_L_KNEE = 12;
const BONE_L_ANKLE = 13;
const BONE_R_HIP = 14;
const BONE_R_KNEE = 15;
const BONE_R_ANKLE = 16;
const BONE_L_WING_ROOT = 17;
const BONE_L_WING_MID = 18;
const BONE_L_WING_TIP = 19;
const BONE_R_WING_ROOT = 20;
const BONE_R_WING_MID = 21;
const BONE_R_WING_TIP = 22;
const BONE_CAPE_UPPER = 23;
const BONE_CAPE_MID = 24;
const BONE_CAPE_LOWER = 25;

const WING_MOUNT_X = 0.042;
const WING_MOUNT_Y_CHEST = 0.035; // 1.29 + 0.035 = 1.325m world height (flush on upper-mid back)
const WING_MOUNT_Z = -0.105;
const WING_MID_DX = 0.34;
const WING_MID_DY = 0.16;
const WING_MID_DZ = -0.01;
const WING_TIP_DX = 0.35;
const WING_TIP_DY = 0.06;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes clean anatomical skinIndices & skinWeights in canonical rest pose
 * (`y: 0..1.92m`, facing `+Z`). Guarantees:
 *  - Arm vertices only bind to torso chest + matching Left/Right arm chain.
 *  - Leg vertices only bind to pelvis + matching Left/Right leg chain (no cross-leg webs).
 *  - Smooth joint blending across shoulder/elbow/wrist/hip/knee/ankle/waist/neck so
 *    attacking, jumping, flipping, and transforming never tear or stretch.
 */
function bakeCharacterSkinAttributes(geometry: THREE.BufferGeometry, partHint: string): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const bones = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  const pushWeight = (slotCount: { n: number }, boneIdx: number, w: number) => {
    if (w <= 0.0005 || slotCount.n >= 4) return;
    bones[slotCount.n] = boneIdx;
    weights[slotCount.n] = w;
    slotCount.n += 1;
  };

  const isArmMesh = partHint === 'arms';
  const isLegMesh = partHint === 'boots';
  const isHelmMesh = partHint === 'helm';
  const isArmorMesh = partHint === 'armor';
  const isUnifiedBody = partHint === 'body';

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const absX = Math.abs(x);

    bones.fill(0);
    weights.fill(0);
    const s = { n: 0 };

    // 1. Head / Helmet region
    // Keep wide lower shoulder-mantle flaps on lv20 helm (|x| > 0.132, y < 1.66) anchored to CHEST/NECK
    // so turning/nodding the head never clips shoulder armor.
    if (isHelmMesh || y >= 1.66) {
      if (y >= 1.66) {
        pushWeight(s, BONE_HEAD, 1.0);
      } else {
        const wMantleChest = isHelmMesh ? smoothstep(0.118, 0.158, absX) : 0;
        const wHeadRaw = smoothstep(1.585, 1.65, y);
        const wHead = wHeadRaw * (1 - wMantleChest);
        const wNeck = (1 - wHeadRaw) * smoothstep(1.52, 1.59, y) * (1 - wMantleChest * 0.65);
        const wChest = Math.max(0, 1 - wHead - wNeck);
        pushWeight(s, BONE_HEAD, wHead);
        pushWeight(s, BONE_NECK, wNeck);
        pushWeight(s, BONE_CHEST, wChest);
      }
    }
    // 2. Arms region (C1-continuous wrist/forearm -> upper arm -> tucked chest socket;
    // excludes aura-v1 rear waist coat at y < 1.15 && z <= -0.085)
    else if (
      isArmMesh ||
      (isUnifiedBody &&
        y >= 0.87 &&
        y <= 1.61 &&
        ((y < 1.15 && absX >= 0.19 && z > -0.085) || (y >= 1.15 && absX >= 0.175 && z > -0.15)))
    ) {
      const isLeft = x < 0;
      const bSh = isLeft ? BONE_L_SHOULDER : BONE_R_SHOULDER;
      const bEl = isLeft ? BONE_L_ELBOW : BONE_R_ELBOW;
      const bWr = isLeft ? BONE_L_WRIST : BONE_R_WRIST;

      const wUpperChestBlend = smoothstep(0.155, 0.215, absX);
      const wForearmMask = 1 - smoothstep(1.06, 1.30, y);
      const wArmSocket = isArmMesh
        ? wUpperChestBlend + (1 - wUpperChestBlend) * wForearmMask
        : smoothstep(0.168, 0.228, absX) * smoothstep(0.86, 0.93, y);
      const wChest = Math.max(0, 1 - wArmSocket);

      const wWrist = 1 - smoothstep(0.88, 0.97, y);
      const wBelowElbow = 1 - smoothstep(1.19, 1.32, y);
      const wElbow = Math.max(0, wBelowElbow - wWrist);
      const wShoulder = Math.max(0, 1 - wBelowElbow);

      pushWeight(s, BONE_CHEST, wChest);
      pushWeight(s, bSh, wArmSocket * wShoulder);
      pushWeight(s, bEl, wArmSocket * wElbow);
      pushWeight(s, bWr, wArmSocket * wWrist);
    }
    // 3. Rear cape & flared coat skirt (aura-v1 coat only outside actual legs: z <= -0.105 or absX >= 0.335)
    else if (
      (isArmorMesh && y < 0.875) ||
      (isUnifiedBody && y < 0.875 && (z <= -0.105 || absX >= 0.335))
    ) {
      if (z <= -0.10) {
        const wRear = smoothstep(-0.08, -0.22, z);
        const wCapeDepth = smoothstep(0.875, 0.54, y) * wRear * 0.80;
        const wPelvis = 1 - wCapeDepth;
        const wToMid = 1 - smoothstep(0.46, 0.74, y);
        const wToLow = 1 - smoothstep(0.22, 0.46, y);
        const wUpper = wCapeDepth * (1 - wToMid);
        const wMid = wCapeDepth * Math.max(0, wToMid - wToLow);
        const wLower = wCapeDepth * wToLow;
        pushWeight(s, BONE_PELVIS, wPelvis);
        pushWeight(s, BONE_CAPE_UPPER, wUpper);
        pushWeight(s, BONE_CAPE_MID, wMid);
        pushWeight(s, BONE_CAPE_LOWER, wLower);
      } else {
        const wHipFollow = smoothstep(0.18, 0.38, absX) * smoothstep(0.875, 0.55, y) * 0.24;
        const bHip = x < 0 ? BONE_L_HIP : BONE_R_HIP;
        pushWeight(s, BONE_PELVIS, 1 - wHipFollow);
        pushWeight(s, bHip, wHipFollow);
      }
    }
    // 4. Legs & boots center tabard / loincloth / rear skirt
    else if (isLegMesh || y < 0.93) {
      // Prevent front loincloth (z > 0.058, |x| < 0.115) & rear skirt (z < -0.055, |x| < 0.115)
      // baked into `boots` from splitting at x=0 between L_HIP and R_HIP!
      const isCenterFrontApron =
        isLegMesh && y >= 0.32 && absX < 0.115 && z > 0.058
          ? (1 - smoothstep(0.055, 0.115, absX)) * smoothstep(0.32, 0.44, y)
          : 0;
      const isCenterBackSkirt =
        isLegMesh && y >= 0.18 && absX < 0.115 && z < -0.055
          ? (1 - smoothstep(0.055, 0.115, absX)) * smoothstep(0.18, 0.30, y)
          : 0;
      const wCenterCloth = Math.max(isCenterFrontApron, isCenterBackSkirt);

      const wCenterPelvis = 1 - smoothstep(0.022, 0.076, absX);
      const wPelvisY = smoothstep(0.72, 0.875, y);
      const wPelvisRaw = Math.max(
        wCenterPelvis * smoothstep(0.54, 0.76, y),
        wPelvisY,
        wCenterCloth * 0.92,
      );
      const wPelvis = THREE.MathUtils.clamp(wPelvisRaw, 0, 1);
      const wLeg = Math.max(0, 1 - wPelvis);

      const isLeft = x < 0;
      const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
      const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
      const bAnkle = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;

      const wAnkle = 1 - smoothstep(0.06, 0.14, y);
      const wBelowKnee = 1 - smoothstep(0.43, 0.55, y);
      const wKnee = Math.max(0, wBelowKnee - wAnkle);
      const wHip = Math.max(0, 1 - wBelowKnee);

      pushWeight(s, BONE_PELVIS, wPelvis);
      pushWeight(s, bHip, wLeg * wHip);
      pushWeight(s, bKnee, wLeg * wKnee);
      pushWeight(s, bAnkle, wLeg * wAnkle);
    }
    // 5. Spine / Torso (pelvis -> waist -> chest -> neck -> head, matching neck/shoulder collar seams)
    else {
      if (y < 1.12) {
        const wWaist = smoothstep(0.92, 1.12, y);
        pushWeight(s, BONE_PELVIS, 1 - wWaist);
        pushWeight(s, BONE_WAIST, wWaist);
      } else if (y < 1.32) {
        const wChest = smoothstep(1.12, 1.32, y);
        pushWeight(s, BONE_WAIST, 1 - wChest);
        pushWeight(s, BONE_CHEST, wChest);
      } else if (y < 1.54) {
        if (isArmorMesh && absX > 0.172 && y > 1.32) {
          const wCollarFlex = smoothstep(0.172, 0.255, absX) * smoothstep(1.32, 1.46, y) * 0.44;
          const bSh = x < 0 ? BONE_L_SHOULDER : BONE_R_SHOULDER;
          pushWeight(s, BONE_CHEST, 1 - wCollarFlex);
          pushWeight(s, bSh, wCollarFlex);
        } else {
          pushWeight(s, BONE_CHEST, 1.0);
        }
      } else {
        const wHead = absX < 0.115 ? smoothstep(1.58, 1.65, y) : 0;
        const wNeck = (1 - wHead) * (absX < 0.14 ? smoothstep(1.52, 1.59, y) : 0);
        const wChest = Math.max(0, 1 - wHead - wNeck);
        if (isArmorMesh && absX > 0.172) {
          const wCollarFlex = smoothstep(0.172, 0.255, absX) * 0.44;
          const bSh = x < 0 ? BONE_L_SHOULDER : BONE_R_SHOULDER;
          pushWeight(s, BONE_CHEST, wChest * (1 - wCollarFlex));
          pushWeight(s, bSh, wChest * wCollarFlex);
          pushWeight(s, BONE_NECK, wNeck);
          pushWeight(s, BONE_HEAD, wHead);
        } else {
          pushWeight(s, BONE_CHEST, wChest);
          pushWeight(s, BONE_NECK, wNeck);
          pushWeight(s, BONE_HEAD, wHead);
        }
      }
    }

    const sum = weights[0] + weights[1] + weights[2] + weights[3];
    if (sum <= 0.0001) {
      skinIndices[i * 4] = BONE_PELVIS;
      skinWeights[i * 4] = 1.0;
    } else {
      const inv = 1 / sum;
      for (let k = 0; k < 4; k++) {
        skinIndices[i * 4 + k] = bones[k];
        skinWeights[i * 4 + k] = weights[k] * inv;
      }
    }
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

/**
 * Computes C1-continuous 3-bone span weights (wingRoot -> wingMid -> wingTip)
 * across `flyaura-v1.glb` wing vertices (`|x|: 0.02..1.06m`) so multi-joint
 * flapping flows smoothly without seams, tearing, or polygon stretching.
 */
function bakeWingSkinAttributes(geometry: THREE.BufferGeometry, isLeft: boolean): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const bRoot = isLeft ? BONE_L_WING_ROOT : BONE_R_WING_ROOT;
  const bMid = isLeft ? BONE_L_WING_MID : BONE_R_WING_MID;
  const bTip = isLeft ? BONE_L_WING_TIP : BONE_R_WING_TIP;

  for (let i = 0; i < count; i++) {
    const absX = Math.abs(posAttr.getX(i));
    const u = THREE.MathUtils.clamp((absX - 0.02) / 1.04, 0, 1);

    const wMidBlend = smoothstep(0.16, 0.50, u);
    const wTipBlend = smoothstep(0.52, 0.86, u);

    const wRoot = 1 - wMidBlend;
    const wTip = Math.min(wMidBlend, wTipBlend);
    const wMid = Math.max(0, wMidBlend - wTip);

    const idx = i * 4;
    skinIndices[idx] = bRoot;
    skinIndices[idx + 1] = bMid;
    skinIndices[idx + 2] = bTip;
    skinIndices[idx + 3] = 0;

    const sum = wRoot + wMid + wTip || 1;
    skinWeights[idx] = wRoot / sum;
    skinWeights[idx + 1] = wMid / sum;
    skinWeights[idx + 2] = wTip / sum;
    skinWeights[idx + 3] = 0;
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

type MaterialProfileTier = 'hero' | 'lv1' | 'lv20' | 'aura' | 'wing';

function resolvePbrProfile(
  tier: MaterialProfileTier,
  slotKey: string,
): { metalness: number; roughness: number; envMapIntensity: number } {
  if (tier === 'hero') {
    return slotKey === 'armor' || slotKey === 'boots'
      ? { metalness: 0.12, roughness: 0.66, envMapIntensity: 0.82 }
      : { metalness: 0.06, roughness: 0.72, envMapIntensity: 0.76 };
  }
  if (tier === 'lv1') {
    return slotKey === 'boots'
      ? { metalness: 0.34, roughness: 0.50, envMapIntensity: 0.98 }
      : { metalness: 0.42, roughness: 0.44, envMapIntensity: 1.05 };
  }
  if (tier === 'lv20') {
    return slotKey === 'boots'
      ? { metalness: 0.48, roughness: 0.42, envMapIntensity: 1.10 }
      : { metalness: 0.58, roughness: 0.34, envMapIntensity: 1.20 };
  }
  if (tier === 'wing') {
    return { metalness: 0.16, roughness: 0.50, envMapIntensity: 0.95 };
  }
  return { metalness: 0.22, roughness: 0.48, envMapIntensity: 0.95 };
}

function extractSubMeshes(
  sceneRoot: THREE.Object3D,
  mode: 'character' | 'wing',
  tier: MaterialProfileTier,
): Record<string, CachedSubMesh> {
  const out: Record<string, CachedSubMesh> = {};
  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const key = (mesh.name || 'body').replace(/\s+/g, '');
    const srcMat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const pbr = resolvePbrProfile(tier, key);
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      metalness: pbr.metalness,
      roughness: pbr.roughness,
      envMapIntensity: pbr.envMapIntensity,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    const geo = mesh.geometry;
    if (!geo.getAttribute('skinIndex')) {
      if (mode === 'wing') {
        bakeWingSkinAttributes(geo, key === 'leftWing');
      } else {
        bakeCharacterSkinAttributes(geo, key);
      }
    }
    geo.computeBoundingSphere();
    out[key] = { geometry: geo, material: mat };
  });
  return out;
}

let cachedAssets: CachedCharacterAssetSet | null = null;
let loadPromise: Promise<CachedCharacterAssetSet> | null = null;
const readyListeners = new Set<() => void>();

export function areCharacterGlbModelsLoaded(): boolean {
  return cachedAssets !== null;
}

export function onCharacterGlbModelsReady(listener: () => void): () => void {
  if (cachedAssets) {
    listener();
    return () => {};
  }
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export async function preloadCharacterGlbModels(
  onProgress?: (pctFraction: number, label: string) => void,
): Promise<CachedCharacterAssetSet> {
  if (cachedAssets) return cachedAssets;
  if (loadPromise) return loadPromise;

  const loader = new GLTFLoader();
  const loadOne = (url: string) =>
    new Promise<THREE.Group>((resolve, reject) => {
      loader.load(
        url,
        (gltf) => resolve(gltf.scene),
        undefined,
        (err) => reject(err),
      );
    });

  let completed = 0;
  const total = 5;
  const track = async (url: string, label: string) => {
    const res = await loadOne(url);
    completed += 1;
    onProgress?.(completed / total, label);
    return res;
  };

  loadPromise = (async () => {
    const [heroScene, lv1Scene, lv20Scene, auraScene, wingScene] = await Promise.all([
      track('/models/hero-v1.glb', 'กำลังโหลดโมเดลตัวละครหลัก (hero-v1)...'),
      track('/models/ammorlv1-v1.glb', 'กำลังโหลดชุดเกราะเลเวล 1...'),
      track('/models/armorrlv20-v2.glb', 'กำลังโหลดชุดเกราะเลเวล 20...'),
      track('/models/aura-v1.glb', 'กำลังโหลดร่างแปลงพลังออร่า...'),
      track('/models/flyaura-v1.glb', 'กำลังโหลดปีกออร่าแปลงร่าง...'),
    ]);

    const heroParts = extractSubMeshes(heroScene, 'character', 'hero');
    const lv1Parts = extractSubMeshes(lv1Scene, 'character', 'lv1');
    const lv20Parts = extractSubMeshes(lv20Scene, 'character', 'lv20');
    const auraParts = extractSubMeshes(auraScene, 'character', 'aura');
    const wingParts = extractSubMeshes(wingScene, 'wing', 'wing');

    const mapArmorSlots = (parts: Record<string, CachedSubMesh>): Record<ArmorBodySlot, CachedSubMesh | null> => ({
      helm: parts.helm ?? null,
      armor: parts.armor ?? null,
      arms: parts.arms ?? null,
      boots: parts.boots ?? null,
    });

    cachedAssets = {
      hero: mapArmorSlots(heroParts),
      lv1: mapArmorSlots(lv1Parts),
      lv20: mapArmorSlots(lv20Parts),
      auraBody: auraParts.body ?? Object.values(auraParts)[0] ?? null,
      wings: {
        left: wingParts.leftWing ?? null,
        right: wingParts.rightWing ?? null,
      },
    };

    for (const cb of [...readyListeners]) {
      readyListeners.delete(cb);
      cb();
    }
    return cachedAssets;
  })().catch((err) => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

export interface GlbCharacterVisualsHandle {
  skinnedGroup: THREE.Group;
  syncFromRig: (rig: CharacterRig, showWings: boolean) => void;
  applyVisibility: (armorEquipped: boolean, equippedGear: EquippedGearMap, transformed: boolean) => void;
  dispose: () => void;
}

export function createGlbCharacterVisuals(
  characterRoot: THREE.Group,
  rig: CharacterRig,
  featherWindUniforms: { uTime: { value: number }; uWingFlow: { value: number } },
): GlbCharacterVisualsHandle | null {
  if (!cachedAssets) return null;

  const skinnedGroup = new THREE.Group();
  skinnedGroup.name = 'GlbSkinnedCharacterRoot';
  characterRoot.add(skinnedGroup);

  // Build local 26-bone hierarchy matching CharacterRig rest coordinates (body + articulated wings + cape cloth)
  const bones: THREE.Bone[] = Array.from({ length: 26 }, () => new THREE.Bone());
  const rigNodes: THREE.Object3D[] = [
    rig.pelvis,
    rig.waist,
    rig.chest,
    rig.neck,
    rig.head,
    rig.leftShoulder,
    rig.leftElbow,
    rig.leftWrist,
    rig.rightShoulder,
    rig.rightElbow,
    rig.rightWrist,
    rig.leftHip,
    rig.leftKnee,
    rig.leftAnkle,
    rig.rightHip,
    rig.rightKnee,
    rig.rightAnkle,
    rig.leftWingRoot,
    rig.leftWingMid,
    rig.leftWingTip,
    rig.rightWingRoot,
    rig.rightWingMid,
    rig.rightWingTip,
    rig.capeUpper,
    rig.capeMid,
    rig.capeLower,
  ];

  bones[BONE_PELVIS].position.set(0, 0.95, 0);
  bones[BONE_WAIST].position.set(0, 0.14, 0);
  bones[BONE_CHEST].position.set(0, 0.20, 0);
  bones[BONE_NECK].position.set(0, 0.305, 0.005);
  bones[BONE_HEAD].position.set(0, 0.092, 0.01);

  bones[BONE_L_SHOULDER].position.set(-0.232, 0.238, 0);
  bones[BONE_L_ELBOW].position.set(0, -0.275, 0);
  bones[BONE_L_WRIST].position.set(0, -0.255, 0);

  bones[BONE_R_SHOULDER].position.set(0.232, 0.238, 0);
  bones[BONE_R_ELBOW].position.set(0, -0.275, 0);
  bones[BONE_R_WRIST].position.set(0, -0.255, 0);

  bones[BONE_L_HIP].position.set(-0.104, -0.04, 0);
  bones[BONE_L_KNEE].position.set(0, -0.42, 0);
  bones[BONE_L_ANKLE].position.set(0, -0.405, 0);

  bones[BONE_R_HIP].position.set(0.104, -0.04, 0);
  bones[BONE_R_KNEE].position.set(0, -0.42, 0);
  bones[BONE_R_ANKLE].position.set(0, -0.405, 0);

  bones[BONE_L_WING_ROOT].position.set(-WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_L_WING_MID].position.set(-WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_L_WING_TIP].position.set(-WING_TIP_DX, WING_TIP_DY, 0);

  bones[BONE_R_WING_ROOT].position.set(WING_MOUNT_X, WING_MOUNT_Y_CHEST, WING_MOUNT_Z);
  bones[BONE_R_WING_MID].position.set(WING_MID_DX, WING_MID_DY, WING_MID_DZ);
  bones[BONE_R_WING_TIP].position.set(WING_TIP_DX, WING_TIP_DY, 0);

  bones[BONE_CAPE_UPPER].position.set(0, 0.272, -0.184);
  bones[BONE_CAPE_MID].position.set(0, -0.34, -0.01);
  bones[BONE_CAPE_LOWER].position.set(0, -0.36, 0);

  skinnedGroup.add(bones[BONE_PELVIS]);
  bones[BONE_PELVIS].add(bones[BONE_WAIST]);
  bones[BONE_WAIST].add(bones[BONE_CHEST]);
  bones[BONE_CHEST].add(bones[BONE_NECK]);
  bones[BONE_NECK].add(bones[BONE_HEAD]);

  bones[BONE_CHEST].add(bones[BONE_L_SHOULDER]);
  bones[BONE_L_SHOULDER].add(bones[BONE_L_ELBOW]);
  bones[BONE_L_ELBOW].add(bones[BONE_L_WRIST]);

  bones[BONE_CHEST].add(bones[BONE_R_SHOULDER]);
  bones[BONE_R_SHOULDER].add(bones[BONE_R_ELBOW]);
  bones[BONE_R_ELBOW].add(bones[BONE_R_WRIST]);

  bones[BONE_PELVIS].add(bones[BONE_L_HIP]);
  bones[BONE_L_HIP].add(bones[BONE_L_KNEE]);
  bones[BONE_L_KNEE].add(bones[BONE_L_ANKLE]);

  bones[BONE_PELVIS].add(bones[BONE_R_HIP]);
  bones[BONE_R_HIP].add(bones[BONE_R_KNEE]);
  bones[BONE_R_KNEE].add(bones[BONE_R_ANKLE]);

  bones[BONE_CHEST].add(bones[BONE_L_WING_ROOT]);
  bones[BONE_L_WING_ROOT].add(bones[BONE_L_WING_MID]);
  bones[BONE_L_WING_MID].add(bones[BONE_L_WING_TIP]);

  bones[BONE_CHEST].add(bones[BONE_R_WING_ROOT]);
  bones[BONE_R_WING_ROOT].add(bones[BONE_R_WING_MID]);
  bones[BONE_R_WING_MID].add(bones[BONE_R_WING_TIP]);

  bones[BONE_CHEST].add(bones[BONE_CAPE_UPPER]);
  bones[BONE_CAPE_UPPER].add(bones[BONE_CAPE_MID]);
  bones[BONE_CAPE_MID].add(bones[BONE_CAPE_LOWER]);

  skinnedGroup.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skeleton.calculateInverses();

  const perInstanceMaterials: THREE.Material[] = [];
  const identityBind = new THREE.Matrix4();

  const makeSkinnedSlot = (
    sub: CachedSubMesh | null,
    matOverride?: THREE.MeshStandardMaterial,
    bindMatrix: THREE.Matrix4 = identityBind,
    receiveShadow = true,
  ): THREE.SkinnedMesh | null => {
    if (!sub) return null;
    const mat = matOverride ?? sub.material;
    const sm = new THREE.SkinnedMesh(sub.geometry, mat);
    sm.castShadow = true;
    sm.receiveShadow = receiveShadow;
    sm.frustumCulled = false;
    sm.bind(skeleton, bindMatrix);
    skinnedGroup.add(sm);
    return sm;
  };

  // Radiant silver-platinum variant for Kings II (Lv.35) reusing Lv.20 armor mesh
  const makeKings2Mat = (sub: CachedSubMesh | null): THREE.MeshStandardMaterial | undefined => {
    if (!sub) return undefined;
    const m = sub.material.clone();
    m.color.setHex(0xf4f8ff);
    m.emissive.setHex(0x1e3a5f);
    m.emissiveIntensity = 0.08;
    m.metalness = 0.64;
    m.roughness = 0.28;
    m.envMapIntensity = 1.25;
    perInstanceMaterials.push(m);
    return m;
  };

  const heroMeshes: Record<ArmorBodySlot, THREE.SkinnedMesh | null> = {
    helm: makeSkinnedSlot(cachedAssets.hero.helm),
    armor: makeSkinnedSlot(cachedAssets.hero.armor),
    arms: makeSkinnedSlot(cachedAssets.hero.arms),
    boots: makeSkinnedSlot(cachedAssets.hero.boots),
  };
  const lv1Meshes: Record<ArmorBodySlot, THREE.SkinnedMesh | null> = {
    helm: makeSkinnedSlot(cachedAssets.lv1.helm),
    armor: makeSkinnedSlot(cachedAssets.lv1.armor),
    arms: makeSkinnedSlot(cachedAssets.lv1.arms),
    boots: makeSkinnedSlot(cachedAssets.lv1.boots),
  };
  const lv20Meshes: Record<ArmorBodySlot, THREE.SkinnedMesh | null> = {
    helm: makeSkinnedSlot(cachedAssets.lv20.helm),
    armor: makeSkinnedSlot(cachedAssets.lv20.armor),
    arms: makeSkinnedSlot(cachedAssets.lv20.arms),
    boots: makeSkinnedSlot(cachedAssets.lv20.boots),
  };
  const kings2Meshes: Record<ArmorBodySlot, THREE.SkinnedMesh | null> = {
    helm: makeSkinnedSlot(cachedAssets.lv20.helm, makeKings2Mat(cachedAssets.lv20.helm)),
    armor: makeSkinnedSlot(cachedAssets.lv20.armor, makeKings2Mat(cachedAssets.lv20.armor)),
    arms: makeSkinnedSlot(cachedAssets.lv20.arms, makeKings2Mat(cachedAssets.lv20.arms)),
    boots: makeSkinnedSlot(cachedAssets.lv20.boots, makeKings2Mat(cachedAssets.lv20.boots)),
  };

  // Preserve authentic original GLB colors for aura-v1.glb (zero artificial blue/cyan emissive wash)
  let auraMat: THREE.MeshStandardMaterial | undefined;
  if (cachedAssets.auraBody) {
    auraMat = cachedAssets.auraBody.material.clone();
    auraMat.color.setHex(0xffffff);
    auraMat.emissive.setHex(0x000000);
    auraMat.emissiveIntensity = 0;
    perInstanceMaterials.push(auraMat);
  }
  const auraMesh = makeSkinnedSlot(cachedAssets.auraBody, auraMat);

  // Articulated 3-bone Skinned Wings (flyaura-v1.glb) with authentic original GLB colors + wind ripple
  const makeWingMaterial = (sub: CachedSubMesh): THREE.MeshStandardMaterial => {
    const m = sub.material.clone();
    m.color.setHex(0xffffff);
    m.emissive.setHex(0x000000);
    m.emissiveIntensity = 0;
    m.customProgramCacheKey = () => 'flyaura-wing-wind-v2';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = featherWindUniforms.uTime;
      shader.uniforms.uWingFlow = featherWindUniforms.uWingFlow;
      shader.vertexShader =
        `uniform float uTime;\nuniform float uWingFlow;\n` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float wSpan = smoothstep(0.26, 1.02, abs(position.x));
           float wVert = 0.55 + 0.45 * smoothstep(0.12, 0.82, abs(position.y));
           float wPhase = uTime * 3.8 + position.x * 4.4 + position.y * 3.5;
           transformed.z += sin(wPhase) * 0.018 * wSpan * wVert * uWingFlow;`,
        );
    };
    perInstanceMaterials.push(m);
    return m;
  };

  const wingWorldY = 0.95 + 0.14 + 0.20 + WING_MOUNT_Y_CHEST; // 1.325m
  const leftWingBindMatrix = new THREE.Matrix4().makeTranslation(-WING_MOUNT_X, wingWorldY, WING_MOUNT_Z);
  const rightWingBindMatrix = new THREE.Matrix4().makeTranslation(WING_MOUNT_X, wingWorldY, WING_MOUNT_Z);

  const leftWingMesh = cachedAssets.wings.left
    ? makeSkinnedSlot(
        cachedAssets.wings.left,
        makeWingMaterial(cachedAssets.wings.left),
        leftWingBindMatrix,
        false,
      )
    : null;
  const rightWingMesh = cachedAssets.wings.right
    ? makeSkinnedSlot(
        cachedAssets.wings.right,
        makeWingMaterial(cachedAssets.wings.right),
        rightWingBindMatrix,
        false,
      )
    : null;

  const identityQuat = new THREE.Quaternion();
  const syncFromRig = (activeRig: CharacterRig, showWings: boolean) => {
    bones[BONE_PELVIS].position.copy(activeRig.pelvis.position);
    for (let i = 0; i < 23; i++) {
      bones[i].quaternion.copy(rigNodes[i].quaternion);
      bones[i].scale.set(1, 1, 1);
    }
    // Restrained cape sway so the rear cloak billows naturally without stretching away from the waist
    bones[BONE_CAPE_UPPER].quaternion.slerpQuaternions(identityQuat, activeRig.capeUpper.quaternion, 0.36);
    bones[BONE_CAPE_MID].quaternion.slerpQuaternions(identityQuat, activeRig.capeMid.quaternion, 0.32);
    bones[BONE_CAPE_LOWER].quaternion.slerpQuaternions(identityQuat, activeRig.capeLower.quaternion, 0.28);
    bones[BONE_CAPE_UPPER].scale.set(1, 1, 1);
    bones[BONE_CAPE_MID].scale.set(1, 1, 1);
    bones[BONE_CAPE_LOWER].scale.set(1, 1, 1);

    // Apply uniform wing emergence/retraction scale strictly at the root bones
    const lwScale = THREE.MathUtils.clamp(activeRig.leftWingRoot.scale.x, 0.01, 1.05);
    const rwScale = THREE.MathUtils.clamp(activeRig.rightWingRoot.scale.x, 0.01, 1.05);
    bones[BONE_L_WING_ROOT].scale.setScalar(lwScale);
    bones[BONE_R_WING_ROOT].scale.setScalar(rwScale);

    if (leftWingMesh) leftWingMesh.visible = showWings;
    if (rightWingMesh) rightWingMesh.visible = showWings;

    skinnedGroup.updateMatrixWorld(true);
  };

  const applyVisibility = (
    armorEquipped: boolean,
    equippedGear: EquippedGearMap,
    transformed: boolean,
  ) => {
    if (auraMesh) auraMesh.visible = transformed;
    if (leftWingMesh) leftWingMesh.visible = transformed;
    if (rightWingMesh) rightWingMesh.visible = transformed;

    const slots: ArmorBodySlot[] = ['helm', 'armor', 'arms', 'boots'];
    for (const s of slots) {
      const tier: ArmorSetTier | 'none' =
        transformed || !armorEquipped ? 'none' : equippedGear[s];
      const hm = heroMeshes[s];
      const m1 = lv1Meshes[s];
      const m20 = lv20Meshes[s];
      const mk2 = kings2Meshes[s];

      if (hm) hm.visible = !transformed && tier === 'none';
      if (m1) m1.visible = !transformed && tier === 'starter';
      if (m20) m20.visible = !transformed && tier === 'kings1';
      if (mk2) mk2.visible = !transformed && tier === 'kings2';
    }
  };

  const dispose = () => {
    skeleton.dispose();
    for (const m of perInstanceMaterials) m.dispose();
    if (skinnedGroup.parent) skinnedGroup.parent.remove(skinnedGroup);
  };

  return {
    skinnedGroup,
    syncFromRig,
    applyVisibility,
    dispose,
  };
}
