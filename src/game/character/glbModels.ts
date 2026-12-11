import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  type AssetFetchMeta,
  fetchArrayBufferWithProgress,
  getKnownModelBytes,
  parseGlbArrayBuffer,
} from '../assetDownloader';
import {
  ARMOR_BODY_SLOTS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  type EquippedGearMap,
} from '../progression';
import type { CharacterRig } from './types';

export type ArmorBodySlot = 'helm' | 'armor' | 'arms' | 'boots';

interface CachedSubMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

interface CachedCharacterAssetSet {
  hero: CachedSubMesh | null;
  sets: Record<ArmorSetTier, CachedSubMesh | null>;
  auraBody: CachedSubMesh | null;
  wings: {
    left: CachedSubMesh | null;
    right: CachedSubMesh | null;
  };
  swordAura: CachedSubMesh | null;
  bowAura: CachedSubMesh | null;
}

// 26-bone hierarchy mirroring CharacterRig exactly (rigid lengths, unit scale at rest)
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

const ARMOR_SET_TIER_RANK: Record<ArmorSetTier, number> = {
  lv1: 1,
  lv10: 2,
  lv20: 3,
  lv30: 4,
  lv40: 5,
  lv50: 6,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface WeldedGraph {
  canon: Int32Array;
  canonList: number[];
  rowStart: Int32Array;
  neighbors: Int32Array;
}

/**
 * Builds a welded topological vertex adjacency graph (CSR format, zero per-vertex allocations)
 * so UV seams stay seamlessly connected during BFS isolation and harmonic Laplacian weight relaxation.
 */
function buildWeldedGraph(posAttr: THREE.BufferAttribute, indexAttr: THREE.BufferAttribute): WeldedGraph {
  const n = posAttr.count;
  const keyMap = new Map<number, number>();
  const canon = new Int32Array(n);
  const canonList: number[] = [];

  for (let i = 0; i < n; i++) {
    const qx = Math.round(posAttr.getX(i) * 1e4) + 32768;
    const qy = Math.round(posAttr.getY(i) * 1e4) + 32768;
    const qz = Math.round(posAttr.getZ(i) * 1e4) + 32768;
    const key = (qx * 65536 + qy) * 65536 + qz;
    let c = keyMap.get(key);
    if (c === undefined) {
      c = i;
      keyMap.set(key, i);
      canonList.push(i);
    }
    canon[i] = c;
  }

  const triCount = Math.floor(indexAttr.count / 3);
  const idxArr = indexAttr.array;
  const deg = new Int32Array(n);

  for (let t = 0; t < triCount; t++) {
    const a = canon[idxArr[t * 3]];
    const b = canon[idxArr[t * 3 + 1]];
    const c = canon[idxArr[t * 3 + 2]];
    if (a !== b) {
      deg[a]++;
      deg[b]++;
    }
    if (b !== c) {
      deg[b]++;
      deg[c]++;
    }
    if (c !== a) {
      deg[c]++;
      deg[a]++;
    }
  }

  const rowStart = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    rowStart[i + 1] = rowStart[i] + deg[i];
  }
  const rawNbrs = new Int32Array(rowStart[n]);
  const writePtr = new Int32Array(rowStart);

  for (let t = 0; t < triCount; t++) {
    const a = canon[idxArr[t * 3]];
    const b = canon[idxArr[t * 3 + 1]];
    const c = canon[idxArr[t * 3 + 2]];
    if (a !== b) {
      rawNbrs[writePtr[a]++] = b;
      rawNbrs[writePtr[b]++] = a;
    }
    if (b !== c) {
      rawNbrs[writePtr[b]++] = c;
      rawNbrs[writePtr[c]++] = b;
    }
    if (c !== a) {
      rawNbrs[writePtr[c]++] = a;
      rawNbrs[writePtr[a]++] = c;
    }
  }

  // Deduplicate 1-ring neighbor lists cleanly in-place
  const seenStamp = new Int32Array(n);
  let stamp = 0;
  const cleanRowStart = new Int32Array(n + 1);
  const cleanNbrs = new Int32Array(rawNbrs.length);
  let outCursor = 0;

  for (let i = 0; i < n; i++) {
    cleanRowStart[i] = outCursor;
    const s = rowStart[i];
    const e = rowStart[i + 1];
    if (e > s) {
      stamp++;
      for (let p = s; p < e; p++) {
        const nb = rawNbrs[p];
        if (nb !== i && seenStamp[nb] !== stamp) {
          seenStamp[nb] = stamp;
          cleanNbrs[outCursor++] = nb;
        }
      }
    }
  }
  cleanRowStart[n] = outCursor;

  return {
    canon,
    canonList,
    rowStart: cleanRowStart,
    neighbors: cleanNbrs.subarray(0, outCursor),
  };
}

function relaxScalarField(
  graph: WeldedGraph,
  field: Float32Array,
  pinned: Uint8Array,
  passes: number,
): void {
  const { canonList, rowStart, neighbors } = graph;
  const next = new Float32Array(field);
  for (let p = 0; p < passes; p++) {
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      if (pinned[u]) continue;
      const s = rowStart[u];
      const e = rowStart[u + 1];
      if (e <= s) continue;
      let sum = 0;
      for (let k = s; k < e; k++) {
        sum += field[neighbors[k]];
      }
      next[u] = sum / (e - s);
    }
    field.set(next);
  }
}

interface PreparedHeroMasks {
  armWeights: Float32Array;
  legWeights: Float32Array;
  graph: WeldedGraph;
}

/**
 * Computes exact topological arm separation below y = 1.24 for `hero-v2.glb`
 * plus harmonic shoulder & tunic-leg transitions so limbs never drag torso/hips.
 */
function computeHeroHarmonicMasks(geometry: THREE.BufferGeometry): PreparedHeroMasks | null {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const indexAttr = geometry.getIndex();
  if (!indexAttr) return null;

  const count = posAttr.count;
  const graph = buildWeldedGraph(posAttr, indexAttr);
  const { canon, canonList, rowStart, neighbors } = graph;

  const armMask = new Float32Array(count);
  const pinArm = new Uint8Array(count);
  const vis = new Uint8Array(count);
  const queue = new Int32Array(canonList.length);
  let qHead = 0;
  let qTail = 0;

  for (let i = 0; i < count; i++) {
    const ax = Math.abs(posAttr.getX(i));
    const y = posAttr.getY(i);
    if (ax > 0.27 && y >= 0.78 && y <= 0.92) {
      const c = canon[i];
      if (!vis[c]) {
        vis[c] = 1;
        queue[qTail++] = c;
      }
    }
  }

  while (qHead < qTail) {
    const u = queue[qHead++];
    armMask[u] = 1.0;
    const s = rowStart[u];
    const e = rowStart[u + 1];
    for (let k = s; k < e; k++) {
      const v = neighbors[k];
      if (!vis[v] && posAttr.getY(v) < 1.24) {
        vis[v] = 1;
        queue[qTail++] = v;
      }
    }
  }

  const legMask = new Float32Array(count);
  const pinLeg = new Uint8Array(count);

  for (let ci = 0; ci < canonList.length; ci++) {
    const u = canonList[ci];
    const y = posAttr.getY(u);
    const ax = Math.abs(posAttr.getX(u));

    if (y < 1.18) {
      pinArm[u] = 1;
    } else if (y < 1.24 && armMask[u] < 0.5) {
      armMask[u] = 0;
      pinArm[u] = 1;
    } else if (ax <= 0.165 || y >= 1.56) {
      armMask[u] = 0;
      pinArm[u] = 1;
    } else if (ax >= 0.245 && y < 1.44) {
      armMask[u] = 1;
      pinArm[u] = 1;
    } else if (y >= 1.24) {
      armMask[u] = smoothstep(0.175, 0.235, ax) * (1 - smoothstep(1.42, 1.56, y));
    }

    if (y >= 0.92 || ax <= 0.025) {
      legMask[u] = 0;
      pinLeg[u] = 1;
    } else if (y <= 0.34) {
      legMask[u] = 1;
      pinLeg[u] = 1;
    } else {
      const wCenter = (1 - smoothstep(0.04, 0.12, ax)) * smoothstep(0.35, 0.52, y);
      const wPel = Math.max(wCenter, smoothstep(0.72, 0.88, y));
      legMask[u] = Math.max(0, 1 - wPel);
    }
  }

  relaxScalarField(graph, armMask, pinArm, 22);
  relaxScalarField(graph, legMask, pinLeg, 22);

  const armWeights = new Float32Array(count);
  const legWeights = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const c = canon[i];
    armWeights[i] = armMask[c];
    legWeights[i] = legMask[c];
  }

  return { armWeights, legWeights, graph };
}

/**
 * Curls the open T-pose fingers of `setlv1..50-v1.glb` forward (`+Z`) around the Y knuckle axis
 * into a natural weapon grip (with smooth X-root entry fade so thumbs never shear), then smoothly
 * pronates forearm/wrist (`+84°` around X) so palms face inward (`∓X`) with thumbs forward (`+Z`).
 */
function curlTPoseArmorFists(geometry: THREE.BufferGeometry): {
  wristY: number;
  wristZ: number;
} {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;

  let globalWristYSum = 0;
  let globalWristZSum = 0;
  let globalWristCnt = 0;

  for (const sign of [-1, 1] as const) {
    let absXMax = 0;
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      if (x * sign <= 0.72) continue;
      const ax = Math.abs(x);
      if (ax > absXMax) absXMax = ax;
    }
    if (absXMax < 0.84) continue;

    let wristYSum = 0;
    let wristZSum = 0;
    let wristCnt = 0;
    for (let i = 0; i < count; i++) {
      const ax = posAttr.getX(i) * sign;
      if (ax >= absXMax - 0.24 && ax <= absXMax - 0.145) {
        wristYSum += posAttr.getY(i);
        wristZSum += posAttr.getZ(i);
        wristCnt++;
      }
    }
    if (wristCnt === 0) continue;

    const wristY = wristYSum / wristCnt;
    const wristZ = wristZSum / wristCnt;
    globalWristYSum += wristY;
    globalWristZSum += wristZ;
    globalWristCnt++;

    const knuckleX = absXMax - 0.095;
    let palmYSum = 0;
    let palmZSum = 0;
    let palmCnt = 0;
    for (let i = 0; i < count; i++) {
      const ax = posAttr.getX(i) * sign;
      if (ax >= knuckleX - 0.05 && ax <= knuckleX + 0.005) {
        palmYSum += posAttr.getY(i);
        palmZSum += posAttr.getZ(i);
        palmCnt++;
      }
    }
    const palmY = palmCnt > 0 ? palmYSum / palmCnt : wristY;
    const palmZ = palmCnt > 0 ? palmZSum / palmCnt : wristZ;

    // Step 1: Smooth blended thumb tuck & finger Y-curl toward +Z palm side (zero hard seam cliffs)
    const pivotX = sign * knuckleX;
    const pivotZ = palmZ + 0.018;
    for (let i = 0; i < count; i++) {
      const x0 = posAttr.getX(i);
      const ax = x0 * sign;
      if (ax <= knuckleX - 0.048) continue;

      let x = x0;
      let y = posAttr.getY(i);
      let z = posAttr.getZ(i);
      let nx = normAttr ? normAttr.getX(i) : 0;
      let ny = normAttr ? normAttr.getY(i) : 0;
      let nz = normAttr ? normAttr.getZ(i) : 1;

      const xEntryFade = smoothstep(knuckleX - 0.048, knuckleX - 0.012, ax);
      const tMask =
        smoothstep(palmY + 0.012, palmY + 0.042, y) *
        (1 - smoothstep(knuckleX + 0.004, knuckleX + 0.040, ax));
      const fMask = 1 - tMask;

      const thCurl = tMask * xEntryFade * smoothstep(palmY + 0.016, palmY + 0.056, y);
      if (thCurl > 0.0005) {
        y -= 0.014 * thCurl;
        z += 0.012 * thCurl;
        x -= sign * 0.005 * thCurl;
      }

      const curlU = fMask * smoothstep(knuckleX - 0.032, absXMax, ax);
      if (curlU > 0.0005) {
        const angleY = -sign * curlU * 1.48;
        const cosB = Math.cos(angleY);
        const sinB = Math.sin(angleY);
        const dx = x - pivotX;
        const dz = z - pivotZ;
        x = pivotX + dx * cosB + dz * sinB;
        z = pivotZ - dx * sinB + dz * cosB;
        y += (palmY - y) * 0.08 * curlU;

        if (normAttr) {
          const rnx = nx * cosB + nz * sinB;
          const rnz = -nx * sinB + nz * cosB;
          const nLen = Math.hypot(rnx, ny, rnz) || 1;
          nx = rnx / nLen;
          ny = ny / nLen;
          nz = rnz / nLen;
        }
      }

      posAttr.setXYZ(i, x, y, z);
      if (normAttr) normAttr.setXYZ(i, nx, ny, nz);
    }

    // Step 2: Pronate forearm/wrist by +84 deg around X-axis so palms face inward (∓X) after arm lowering
    const pronAngle = (84 * Math.PI) / 180;
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const ax = x * sign;
      if (ax <= 0.48) continue;

      const pronT = smoothstep(0.48, 0.72, ax);
      if (pronT <= 0.0005) continue;

      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const thetaX = pronAngle * pronT;
      const cosX = Math.cos(thetaX);
      const sinX = Math.sin(thetaX);
      const dy = y - wristY;
      const dz = z - wristZ;
      posAttr.setXYZ(i, x, wristY + dy * cosX - dz * sinX, wristZ + dy * sinX + dz * cosX);

      if (normAttr) {
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rny = ny * cosX - nz * sinX;
        const rnz = ny * sinX + nz * cosX;
        const nLen = Math.hypot(nx, rny, rnz) || 1;
        normAttr.setXYZ(i, nx / nLen, rny / nLen, rnz / nLen);
      }
    }
  }

  return {
    wristY: globalWristCnt > 0 ? globalWristYSum / globalWristCnt : 1.46,
    wristZ: globalWristCnt > 0 ? globalWristZSum / globalWristCnt : 0.0,
  };
}

/**
 * Normalizes `hero-v2.glb` hanging arms & open forward-facing palms using the exact
 * topological arm weights so zero tunic/hip vertices are ever stretched or twisted.
 */
function curlStandingHeroFists(geometry: THREE.BufferGeometry, armWeights: Float32Array): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const count = posAttr.count;

  const shPivotX = 0.24;
  const shPivotY = 1.46;
  const adductRad = (4.6 * Math.PI) / 180;

  // Pass 1: Tuck slightly splayed hanging arms inward around shoulder pivots without pulling torso/tunic
  for (let i = 0; i < count; i++) {
    const armBlend = armWeights[i];
    if (armBlend <= 0.0005) continue;

    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const sign = x >= 0 ? 1 : -1;
    const upperFade = y > 1.24 ? smoothstep(1.50, 1.24, y) : 1.0;
    const thetaZ = sign * adductRad * armBlend * upperFade;
    const cosZ = Math.cos(thetaZ);
    const sinZ = Math.sin(thetaZ);
    const px = sign * shPivotX;
    const dx = x - px;
    const dy = y - shPivotY;
    posAttr.setXYZ(i, px + dx * cosZ - dy * sinZ, shPivotY + dx * sinZ + dy * cosZ, z);

    if (normAttr) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const rnx = nx * cosZ - ny * sinZ;
      const rny = nx * sinZ + ny * cosZ;
      const nLen = Math.hypot(rnx, rny, nz) || 1;
      normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
    }
  }

  // Pass 2: Pronate forearms & smoothly curl fingers inward per side
  for (const sign of [-1, 1] as const) {
    let wristXSum = 0;
    let wristZSum = 0;
    let wristCnt = 0;
    for (let i = 0; i < count; i++) {
      if (armWeights[i] < 0.85) continue;
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x * sign > 0 && y >= 0.87 && y <= 0.94) {
        wristXSum += x;
        wristZSum += z;
        wristCnt++;
      }
    }
    const cx = wristCnt > 0 ? wristXSum / wristCnt : sign * 0.244;
    const cz = wristCnt > 0 ? wristZSum / wristCnt : 0.025;

    // 2A: Forearm pronation (`thetaY = -sign * 78°`) turning palm from +Z forward to ∓X inward
    for (let i = 0; i < count; i++) {
      const armBlend = armWeights[i];
      if (armBlend <= 0.0005) continue;
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x * sign <= 0 || y < 0.78 || y > 1.18) continue;

      const pronT = smoothstep(1.16, 0.90, y) * armBlend;
      if (pronT <= 0.0005) continue;

      const thetaY = -sign * ((78 * Math.PI) / 180) * pronT;
      const cosY = Math.cos(thetaY);
      const sinY = Math.sin(thetaY);
      const dx = x - cx;
      const dz = z - cz;
      posAttr.setXYZ(i, cx + dx * cosY + dz * sinY, y, cz - dx * sinY + dz * cosY);

      if (normAttr) {
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rnx = nx * cosY + nz * sinY;
        const rnz = -nx * sinY + nz * cosY;
        const nLen = Math.hypot(rnx, ny, rnz) || 1;
        normAttr.setXYZ(i, rnx / nLen, ny / nLen, rnz / nLen);
      }
    }

    // 2B: Smooth blended finger curl around `(sign * 0.242, 0.838, cz)` with smooth thumb transition
    const gripX = sign * 0.242;
    const gripY = 0.838;
    const knuckleY = 0.858;
    const pivotX = cx + sign * 0.012;

    for (let i = 0; i < count; i++) {
      const armBlend = armWeights[i];
      if (armBlend <= 0.005) continue;

      let x = posAttr.getX(i);
      let y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x * sign <= 0 || y < 0.775 || y > 0.865) continue;

      const tMask = smoothstep(cz + 0.016, cz + 0.038, z);
      const fMask = 1 - tMask;

      const thCurl = tMask * smoothstep(0.865, 0.822, y) * armBlend;
      if (thCurl > 0.0005) {
        y -= 0.010 * thCurl;
        x -= sign * 0.008 * thCurl;
      }

      const curlU = fMask * smoothstep(knuckleY, 0.798, y) * armBlend;
      if (curlU > 0.0005) {
        const angle = -sign * curlU * 1.18;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const dx = x - pivotX;
        const dy = y - knuckleY;
        x = THREE.MathUtils.lerp(pivotX + dx * cosA - dy * sinA, gripX - sign * 0.006, 0.20 * curlU);
        y = THREE.MathUtils.lerp(knuckleY + dx * sinA + dy * cosA, gripY - 0.006, 0.14 * curlU);

        if (normAttr) {
          const nx = normAttr.getX(i);
          const ny = normAttr.getY(i);
          const nz = normAttr.getZ(i);
          const rnx = nx * cosA - ny * sinA;
          const rny = nx * sinA + ny * cosA;
          const nLen = Math.hypot(rnx, rny, nz) || 1;
          normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
        }
      }

      posAttr.setXYZ(i, x, y, z);
    }
  }
}

/**
 * Separates the ~100 geodesic min-cut contact triangles where `aura-v1.glb`'s sculpted hands graze
 * the hip/coat hem below y = 1.22 (so arms/wrists can flex freely without pulling belt/coat 15+ cm),
 * and gently curls fingertips into closed weapon-gripping fists.
 */
function prepareAuraBodyGeometry(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, rowStart, neighbors } = graph;
    const label = new Int8Array(count); // 1 = arm core, 2 = torso/coat core
    const queue = new Int32Array(count);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const c = canon[i];
      if (label[c] !== 0) continue;
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      const ax = Math.abs(x);
      if (y >= 0.82 && y <= 1.38 && ax >= 0.265 && z >= (y < 0.94 ? 0.04 : -0.05)) {
        label[c] = 1;
        queue[qTail++] = c;
      } else if (y < 1.22 && (ax <= 0.185 || y <= 0.76 || (y < 0.94 && z <= 0.01))) {
        label[c] = 2;
        queue[qTail++] = c;
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const lu = label[u];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (label[v] === 0 && posAttr.getY(v) < 1.22) {
          label[v] = lu;
          queue[qTail++] = v;
        }
      }
    }

    const triCount = Math.floor(indexAttr.count / 3);
    const srcIdx = indexAttr.array;
    const kept: number[] = [];
    for (let t = 0; t < triCount; t++) {
      const a = srcIdx[t * 3];
      const b = srcIdx[t * 3 + 1];
      const c = srcIdx[t * 3 + 2];
      const maxY = Math.max(posAttr.getY(a), posAttr.getY(b), posAttr.getY(c));
      if (maxY < 1.22) {
        const la = label[canon[a]];
        const lb = label[canon[b]];
        const lc = label[canon[c]];
        const hasArm = la === 1 || lb === 1 || lc === 1;
        const hasTorso = la === 2 || lb === 2 || lc === 2;
        if (hasArm && hasTorso) {
          continue;
        }
      }
      kept.push(a, b, c);
    }

    if (kept.length !== srcIdx.length) {
      geometry.setIndex(kept);
    }
  }

  for (const sign of [-1, 1] as const) {
    let handXSum = 0;
    let handZSum = 0;
    let handCnt = 0;
    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x * sign >= 0.195 && y >= 0.835 && y <= 0.885 && z >= 0.045) {
        handXSum += x;
        handZSum += z;
        handCnt++;
      }
    }
    if (handCnt === 0) continue;

    const pivotX = handXSum / handCnt + sign * 0.008;
    const pivotY = 0.848;
    const meanZ = handZSum / handCnt;

    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (x * sign < 0.192 || y < 0.780 || y >= 0.848 || z < 0.042) continue;
      if (z > meanZ + 0.036) continue;

      const xMask = smoothstep(0.192, 0.210, x * sign);
      const zMask = smoothstep(0.040, 0.056, z);
      const curlU = smoothstep(0.848, 0.790, y) * xMask * zMask;
      if (curlU <= 0.001) continue;

      const angle = -sign * curlU * 1.12;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const dx = x - pivotX;
      const dy = y - pivotY;
      let cx = pivotX + dx * cosA - dy * sinA;
      const cy = pivotY + dx * sinA + dy * cosA;
      if (cx * sign < 0.196) cx = sign * 0.196;
      posAttr.setXYZ(i, cx, cy, z);

      if (normAttr) {
        const nx = normAttr.getX(i);
        const ny = normAttr.getY(i);
        const nz = normAttr.getZ(i);
        const rnx = nx * cosA - ny * sinA;
        const rny = nx * sinA + ny * cosA;
        const nLen = Math.hypot(rnx, rny, nz) || 1;
        normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
      }
    }
  }

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

interface PreparedArmorData {
  armMask: Uint8Array;
  armWeights: Float32Array;
}

/**
 * Normalizes hero-v2 & T-pose setlv*-v1 full-body GLBs into canonical standing pose:
 *  - Shifts Y by +0.952m so soles sit flush at y = 0 (height ~1.904m)
 *  - Pronates & curls extended open hands into closed weapon-gripping fists
 *  - Uses topological BFS + harmonic Laplacian shoulder diffusion on T-pose armor sets so
 *    pauldrons, capes, and wide sleeves lower smoothly `-88.5°` with zero shoulder tearing.
 */
function prepareFullBodyGeometry(
  geometry: THREE.BufferGeometry,
  rotateTPoseArms: boolean,
): { heroMasks?: PreparedHeroMasks; armorData?: PreparedArmorData } {
  geometry.translate(0, 0.952, 0);

  if (!rotateTPoseArms) {
    const heroMasks = computeHeroHarmonicMasks(geometry) ?? undefined;
    if (heroMasks) {
      curlStandingHeroFists(geometry, heroMasks.armWeights);
    }
    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    posAttr.needsUpdate = true;
    if (normAttr) normAttr.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return { heroMasks };
  }

  const { wristY, wristZ } = curlTPoseArmorFists(geometry);

  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;
  const armMask = new Uint8Array(count);
  const armWeights = new Float32Array(count);

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, canonList, rowStart, neighbors } = graph;

    const isTopoArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      if (Math.abs(posAttr.getX(i)) > 0.65) {
        const c = canon[i];
        if (!isTopoArm[c]) {
          isTopoArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (!isTopoArm[v] && Math.abs(posAttr.getX(v)) >= 0.305 && posAttr.getY(v) >= 1.12) {
          isTopoArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const field = new Float32Array(count);
    const pinned = new Uint8Array(count);
    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const ax = Math.abs(posAttr.getX(u));
      const y = posAttr.getY(u);
      if (ax <= 0.175 || y <= 1.10) {
        field[u] = 0;
        pinned[u] = 1;
      } else if (isTopoArm[u] && ax >= 0.355 && y <= 1.54) {
        field[u] = 1;
        pinned[u] = 1;
      } else if (isTopoArm[u]) {
        field[u] = smoothstep(0.18, 0.35, ax);
      } else {
        field[u] = smoothstep(0.18, 0.35, ax) * smoothstep(1.16, 1.36, y);
      }
    }

    relaxScalarField(graph, field, pinned, 36);
    for (let i = 0; i < count; i++) {
      const w = field[canon[i]];
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const ax = Math.abs(posAttr.getX(i));
      const y = posAttr.getY(i);
      const w = smoothstep(0.18, 0.34, ax) * smoothstep(1.18, 1.32, y);
      armWeights[i] = w;
      if (w >= 0.45) armMask[i] = 1;
    }
  }

  const maxAngleRad = (88.5 * Math.PI) / 180;
  const pivotX = 0.240;
  const pivotY = 1.460;
  const shiftY = pivotY - wristY;
  const shiftZ = -wristZ;

  for (let i = 0; i < count; i++) {
    const blend = armWeights[i];
    if (blend <= 0.0005) continue;

    const x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    const absX = Math.abs(x);

    const alignT = smoothstep(0.24, 0.62, absX) * blend;
    y += shiftY * alignT;
    z += shiftZ * alignT;

    const sign = x >= 0 ? 1 : -1;
    const angle = -sign * blend * maxAngleRad;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const px = sign * pivotX;
    const dx = x - px;
    const dy = y - pivotY;
    const dz = 0.025 * smoothstep(0.24, 0.56, Math.abs(dx)) * blend;
    posAttr.setXYZ(i, px + dx * cosA - dy * sinA, pivotY + dx * sinA + dy * cosA, z + dz);

    if (normAttr) {
      const nx = normAttr.getX(i);
      const ny = normAttr.getY(i);
      const nz = normAttr.getZ(i);
      const rnx = nx * cosA - ny * sinA;
      const rny = nx * sinA + ny * cosA;
      const nLen = Math.hypot(rnx, rny, nz) || 1;
      normAttr.setXYZ(i, rnx / nLen, rny / nLen, nz / nLen);
    }
  }

  posAttr.needsUpdate = true;
  if (normAttr) normAttr.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { armorData: { armMask, armWeights } };
}

/**
 * Computes clean anatomical skinIndices & skinWeights in canonical rest pose
 * (`y: 0..1.92m`, facing `+Z`). Uses topological BFS + harmonic Laplacian weights
 * across hero-v2, setlv1..50-v1, and aura-v1 so arms, tunic, coat, and legs bend smoothly.
 */
function bakeCharacterSkinAttributes(
  geometry: THREE.BufferGeometry,
  partHint: string,
  armorData?: PreparedArmorData,
  heroMasks?: PreparedHeroMasks,
): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const isArmMesh = partHint === 'arms';
  const isLegMesh = partHint === 'boots';
  const isHelmMesh = partHint === 'helm';
  const isArmorMesh = partHint === 'armor';
  const isHeroBody = partHint === 'hero';
  const isAuraBody = partHint === 'aura';
  const isUnifiedBody = partHint === 'body' || isHeroBody;

  if (isAuraBody) {
    bakeAuraCharacterSkinAttributes(geometry);
    return;
  }

  const armMask = armorData?.armMask;
  const armorArmWeights = armorData?.armWeights;

  // Build harmonic leg weights for unified bodies so tunic/skirt hems never pull during sprinting/hovering
  let bodyLegWeights = heroMasks?.legWeights;
  const indexAttr = geometry.getIndex();
  if (!bodyLegWeights && isUnifiedBody && indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const legMask = new Float32Array(count);
    const pinLeg = new Uint8Array(count);
    for (let ci = 0; ci < graph.canonList.length; ci++) {
      const u = graph.canonList[ci];
      const y = posAttr.getY(u);
      const ax = Math.abs(posAttr.getX(u));
      if (y >= 0.92 || ax <= 0.025 || (armMask && armMask[u])) {
        legMask[u] = 0;
        pinLeg[u] = 1;
      } else if (y <= 0.34) {
        legMask[u] = 1;
        pinLeg[u] = 1;
      } else {
        const wCenter = (1 - smoothstep(0.04, 0.12, ax)) * smoothstep(0.35, 0.52, y);
        const wPel = Math.max(wCenter, smoothstep(0.72, 0.88, y));
        legMask[u] = Math.max(0, 1 - wPel);
      }
    }
    relaxScalarField(graph, legMask, pinLeg, 22);
    bodyLegWeights = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      bodyLegWeights[i] = legMask[graph.canon[i]];
    }
  }

  const centerBridgeVert = new Uint8Array(count);
  const centerBridgeRing1 = new Uint8Array(count);
  const centerBridgeRing2 = new Uint8Array(count);
  if (indexAttr && !isArmMesh && !isHelmMesh && !isUnifiedBody) {
    const triCount = Math.floor(indexAttr.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (armMask && (armMask[i0] || armMask[i1] || armMask[i2])) continue;
      const minX = Math.min(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const maxX = Math.max(posAttr.getX(i0), posAttr.getX(i1), posAttr.getX(i2));
      const minY = Math.min(posAttr.getY(i0), posAttr.getY(i1), posAttr.getY(i2));
      if (minY < 0.91 && minX <= 0.002 && maxX >= -0.002) {
        centerBridgeVert[i0] = 1;
        centerBridgeVert[i1] = 1;
        centerBridgeVert[i2] = 1;
      }
    }
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (centerBridgeVert[i0] || centerBridgeVert[i1] || centerBridgeVert[i2]) {
        centerBridgeRing1[i0] = 1;
        centerBridgeRing1[i1] = 1;
        centerBridgeRing1[i2] = 1;
      }
    }
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr.getX(t * 3);
      const i1 = indexAttr.getX(t * 3 + 1);
      const i2 = indexAttr.getX(t * 3 + 2);
      if (centerBridgeRing1[i0] || centerBridgeRing1[i1] || centerBridgeRing1[i2]) {
        centerBridgeRing2[i0] = 1;
        centerBridgeRing2[i1] = 1;
        centerBridgeRing2[i2] = 1;
      }
    }
  }

  const bones = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  const pushWeight = (slotCount: { n: number }, boneIdx: number, w: number) => {
    if (w <= 0.0005 || slotCount.n >= 4) return;
    bones[slotCount.n] = boneIdx;
    weights[slotCount.n] = w;
    slotCount.n += 1;
  };

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const absX = Math.abs(x);

    bones.fill(0);
    weights.fill(0);
    const s = { n: 0 };

    const armBlend = isHeroBody
      ? (heroMasks?.armWeights[i] ?? 0)
      : armorArmWeights
        ? armorArmWeights[i]
        : 0;
    const hasHarmonicArm = armBlend > 0.002;
    const isGenericArm =
      !armMask &&
      !heroMasks &&
      isUnifiedBody &&
      y >= 0.76 &&
      y <= 1.61 &&
      ((y < 0.90 && absX >= 0.220 && z > -0.055) ||
        (y >= 0.90 && y < 1.22 && absX >= 0.210 && z > -0.085) ||
        (y >= 1.22 && absX >= 0.175 && z > -0.13));

    // 1. Head / Helmet region
    if (!hasHarmonicArm && (isHelmMesh || y >= 1.66)) {
      const wMantleChest = isHelmMesh
        ? smoothstep(0.115, 0.165, absX) * (1 - smoothstep(1.66, 1.73, y))
        : 0;
      if (y >= 1.72 || (!isHelmMesh && y >= 1.66)) {
        pushWeight(s, BONE_HEAD, 1.0);
      } else {
        const wHeadRaw = smoothstep(1.585, 1.655, y);
        const wHead = wHeadRaw * (1 - wMantleChest);
        const wNeck = (1 - wHeadRaw) * smoothstep(1.52, 1.59, y) * (1 - wMantleChest * 0.72);
        const wChest = Math.max(0, 1 - wHead - wNeck);
        pushWeight(s, BONE_HEAD, wHead);
        pushWeight(s, BONE_NECK, wNeck);
        pushWeight(s, BONE_CHEST, wChest);
      }
    }
    // 2. Arms region (topological & harmonic chest/shoulder weights + aligned elbow/wrist joints)
    else if (isArmMesh || hasHarmonicArm || isGenericArm) {
      const isLeft = x < 0;
      const bSh = isLeft ? BONE_L_SHOULDER : BONE_R_SHOULDER;
      const bEl = isLeft ? BONE_L_ELBOW : BONE_R_ELBOW;
      const bWr = isLeft ? BONE_L_WRIST : BONE_R_WRIST;

      const wUpperChestBlend = smoothstep(0.155, 0.225, absX);
      const wForearmMask = 1 - smoothstep(1.12, 1.34, y);
      const wArmSocket = isArmMesh
        ? wUpperChestBlend + (1 - wUpperChestBlend) * wForearmMask
        : hasHarmonicArm
          ? armBlend
          : Math.max(smoothstep(0.175, 0.235, absX), 1 - smoothstep(1.10, 1.24, y)) *
            smoothstep(0.170, 0.225, absX);
      const wNonArm = Math.max(0, 1 - wArmSocket);
      const anchorBone = isUnifiedBody && y < 1.08 ? BONE_PELVIS : BONE_CHEST;

      const wWrist = 1 - smoothstep(0.80, 0.89, y);
      const wBelowElbow = 1 - smoothstep(1.13, 1.26, y);
      const wElbow = Math.max(0, wBelowElbow - wWrist);
      const wShoulder = Math.max(0, 1 - wBelowElbow);

      pushWeight(s, anchorBone, wNonArm);
      pushWeight(s, bSh, wArmSocket * wShoulder);
      pushWeight(s, bEl, wArmSocket * wElbow);
      pushWeight(s, bWr, wArmSocket * wWrist);
    }
    // 3. Dedicated Armor Belt, Coat & Cape below y = 0.92
    else if (isArmorMesh && y < 0.92) {
      const wRear = smoothstep(-0.04, -0.22, z);
      const wSideTail = smoothstep(0.24, 0.38, absX) * (1 - smoothstep(-0.02, 0.08, z));
      const wCoatFlow = Math.max(wRear, wSideTail * 0.72);
      const wCapeDepth = smoothstep(0.90, 0.48, y) * wCoatFlow * 0.74;
      const wPelvis = Math.max(0, 1 - wCapeDepth);

      const wToMid = 1 - smoothstep(0.46, 0.76, y);
      const wToLow = 1 - smoothstep(0.22, 0.46, y);
      const wUpper = wCapeDepth * (1 - wToMid);
      const wMid = wCapeDepth * Math.max(0, wToMid - wToLow);
      const wLower = wCapeDepth * wToLow;

      pushWeight(s, BONE_PELVIS, wPelvis);
      pushWeight(s, BONE_CAPE_UPPER, wUpper);
      pushWeight(s, BONE_CAPE_MID, wMid);
      pushWeight(s, BONE_CAPE_LOWER, wLower);
    }
    // 4. Legs, boots & harmonically blended tunic hems
    else if (isLegMesh || y < 0.92) {
      let wLeg: number;
      let wPelvis: number;
      if (bodyLegWeights) {
        wLeg = bodyLegWeights[i];
        wPelvis = Math.max(0, 1 - wLeg);
      } else {
        const isCenterApronBand =
          isLegMesh && y >= 0.36 && absX < 0.135
            ? (1 - smoothstep(0.055, 0.135, absX)) * smoothstep(0.35, 0.48, y)
            : 0;
        const isCenterSpineStrip =
          y >= 0.20 && absX < 0.065
            ? (1 - smoothstep(0.025, 0.065, absX)) * smoothstep(0.19, 0.32, y)
            : 0;
        const wBridge = centerBridgeVert[i]
          ? 1.0
          : centerBridgeRing1[i]
            ? 0.58
            : centerBridgeRing2[i]
              ? 0.25
              : 0;
        const wPelvisY = smoothstep(0.72, 0.88, y);
        wPelvis = THREE.MathUtils.clamp(
          Math.max(wBridge, isCenterApronBand, isCenterSpineStrip, wPelvisY),
          0,
          1,
        );
        wLeg = Math.max(0, 1 - wPelvis);
      }

      const isLeft = x < 0;
      const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
      const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
      const bAnkle = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;

      const wAnkle = 1 - smoothstep(0.06, 0.15, y);
      const wBelowKnee = 1 - smoothstep(0.42, 0.54, y);
      const wKnee = Math.max(0, wBelowKnee - wAnkle);
      const wHip = Math.max(0, 1 - wBelowKnee);

      pushWeight(s, BONE_PELVIS, wPelvis);
      pushWeight(s, bHip, wLeg * wHip);
      pushWeight(s, bKnee, wLeg * wKnee);
      pushWeight(s, bAnkle, wLeg * wAnkle);
    }
    // 5. Spine / Torso (pelvis -> waist -> chest -> neck -> head)
    else {
      if (y < 1.12) {
        const wWaist = smoothstep(0.90, 1.12, y);
        pushWeight(s, BONE_PELVIS, 1 - wWaist);
        pushWeight(s, BONE_WAIST, wWaist);
      } else if (y < 1.32) {
        const wChest = smoothstep(1.12, 1.32, y);
        pushWeight(s, BONE_WAIST, 1 - wChest);
        pushWeight(s, BONE_CHEST, wChest);
      } else if (y < 1.52) {
        pushWeight(s, BONE_CHEST, 1.0);
      } else {
        const wHeadMask = 1 - smoothstep(0.095, 0.145, absX);
        const wNeckMask = 1 - smoothstep(0.115, 0.165, absX);
        const wHead = wHeadMask * smoothstep(1.585, 1.655, y);
        const wNeck = (1 - wHead) * wNeckMask * smoothstep(1.52, 1.59, y);
        const wChest = Math.max(0, 1 - wHead - wNeck);
        pushWeight(s, BONE_CHEST, wChest);
        pushWeight(s, BONE_NECK, wNeck);
        pushWeight(s, BONE_HEAD, wHead);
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
 * Dedicated topological + Dirichlet harmonic skinning for `aura-v1.glb`.
 * Flood-fills the detached arm/hand geometry below y = 1.22 cleanly and solves harmonic
 * transitions across shoulder sockets and thigh-coat seams so zero edges tear in idle/hover/combat.
 */
function bakeAuraCharacterSkinAttributes(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
  const indexAttr = geometry.getIndex();
  const count = posAttr.count;

  const armMask = new Float32Array(count);
  const legMask = new Float32Array(count);

  if (indexAttr) {
    const graph = buildWeldedGraph(posAttr, indexAttr);
    const { canon, canonList, rowStart, neighbors } = graph;

    const bfsArm = new Uint8Array(count);
    const queue = new Int32Array(canonList.length);
    let qHead = 0;
    let qTail = 0;

    for (let i = 0; i < count; i++) {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const z = posAttr.getZ(i);
      if (y >= 0.82 && y < 1.22 && Math.abs(x) >= 0.265 && z >= (y < 0.94 ? 0.04 : -0.05)) {
        const c = canon[i];
        if (!bfsArm[c]) {
          bfsArm[c] = 1;
          queue[qTail++] = c;
        }
      }
    }

    while (qHead < qTail) {
      const u = queue[qHead++];
      const s = rowStart[u];
      const e = rowStart[u + 1];
      for (let k = s; k < e; k++) {
        const v = neighbors[k];
        if (!bfsArm[v] && posAttr.getY(v) < 1.22) {
          bfsArm[v] = 1;
          queue[qTail++] = v;
        }
      }
    }

    const pinArm = new Uint8Array(count);
    const pinLeg = new Uint8Array(count);

    for (let ci = 0; ci < canonList.length; ci++) {
      const u = canonList[ci];
      const x = posAttr.getX(u);
      const y = posAttr.getY(u);
      const z = posAttr.getZ(u);
      const ax = Math.abs(x);

      if (y < 1.18) {
        armMask[u] = bfsArm[u] ? 1 : 0;
        pinArm[u] = 1;
      } else if (y < 1.22 && !bfsArm[u]) {
        armMask[u] = 0;
        pinArm[u] = 1;
      } else if (ax <= 0.165 || y >= 1.62) {
        armMask[u] = 0;
        pinArm[u] = 1;
      } else if (ax >= 0.255 && y < 1.44 && z >= -0.08) {
        armMask[u] = 1;
        pinArm[u] = 1;
      } else {
        armMask[u] = bfsArm[u]
          ? 1
          : smoothstep(0.175, 0.245, ax) * (1 - smoothstep(1.46, 1.62, y));
      }

      if (y >= 0.88 || ax <= 0.035 || (y >= 0.24 && (ax >= 0.34 || z <= -0.155))) {
        legMask[u] = 0;
        pinLeg[u] = 1;
      } else {
        const tBoot = 1 - smoothstep(0.14, 0.34, y);
        const cx = x < 0 ? THREE.MathUtils.lerp(-0.185, -0.225, tBoot) : THREE.MathUtils.lerp(0.185, 0.275, tBoot);
        const cz = x < 0 ? THREE.MathUtils.lerp(0.015, -0.028, tBoot) : THREE.MathUtils.lerp(0.010, -0.032, tBoot);
        const rDist = Math.hypot(x - cx, z - cz);
        if (y <= 0.14 || (y <= 0.60 && rDist < 0.068 && z > -0.07 && ax < 0.26)) {
          legMask[u] = 1;
          pinLeg[u] = 1;
        } else {
          legMask[u] =
            (1 - smoothstep(0.08, 0.18, rDist)) *
            smoothstep(0.045, 0.10, ax) *
            smoothstep(-0.15, -0.08, z) *
            (1 - smoothstep(0.65, 0.84, y));
        }
      }
    }

    relaxScalarField(graph, armMask, pinArm, 36);
    relaxScalarField(graph, legMask, pinLeg, 36);

    for (let i = 0; i < count; i++) {
      const c = canon[i];
      armMask[i] = armMask[c];
      legMask[i] = legMask[c];
    }
  }

  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  const bones = [0, 0, 0, 0];
  const weights = [0, 0, 0, 0];

  const pushWeight = (slotCount: { n: number }, boneIdx: number, w: number) => {
    if (w <= 0.0008 || slotCount.n >= 4) return;
    bones[slotCount.n] = boneIdx;
    weights[slotCount.n] = w;
    slotCount.n += 1;
  };

  for (let i = 0; i < count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const absX = Math.abs(x);
    const isLeft = x < 0;
    const bSh = isLeft ? BONE_L_SHOULDER : BONE_R_SHOULDER;
    const bEl = isLeft ? BONE_L_ELBOW : BONE_R_ELBOW;
    const bWr = isLeft ? BONE_L_WRIST : BONE_R_WRIST;
    const bHip = isLeft ? BONE_L_HIP : BONE_R_HIP;
    const bKnee = isLeft ? BONE_L_KNEE : BONE_R_KNEE;
    const bAnk = isLeft ? BONE_L_ANKLE : BONE_R_ANKLE;

    bones.fill(0);
    weights.fill(0);
    const s = { n: 0 };

    if (y >= 1.66) {
      skinIndices[i * 4] = BONE_HEAD;
      skinWeights[i * 4] = 1.0;
      continue;
    }

    const wHeadMask = Math.max(1 - smoothstep(0.095, 0.15, absX), smoothstep(1.635, 1.66, y));
    const wNeckMask = 1 - smoothstep(0.11, 0.16, absX);
    const wHead = wHeadMask * smoothstep(1.59, 1.655, y);
    const wNeck = (1 - wHead) * wNeckMask * smoothstep(1.52, 1.59, y);
    const wNonHead = Math.max(0, 1 - wHead - wNeck);

    const effArm = Math.min(wNonHead, armMask[i] * wNonHead);
    const wBody = Math.max(0, wNonHead - effArm);

    pushWeight(s, BONE_HEAD, wHead);
    pushWeight(s, BONE_NECK, wNeck);

    if (effArm > 0.001) {
      const wWr = 1 - smoothstep(0.81, 0.90, y);
      const wBelowEl = 1 - smoothstep(1.13, 1.26, y);
      const wEl = Math.max(0, wBelowEl - wWr);
      const wSh = Math.max(0, 1 - wBelowEl);
      pushWeight(s, bSh, effArm * wSh);
      pushWeight(s, bEl, effArm * wEl);
      pushWeight(s, bWr, effArm * wWr);
    }

    if (wBody > 0.001) {
      if (y < 0.90) {
        const wLeg = wBody * legMask[i];
        const wPelv = wBody - wLeg;
        const wAnk = 1 - smoothstep(0.06, 0.16, y);
        const wBelowK = 1 - smoothstep(0.41, 0.53, y);
        const wK = Math.max(0, wBelowK - wAnk);
        const wH = Math.max(0, 1 - wBelowK);
        pushWeight(s, BONE_PELVIS, wPelv);
        pushWeight(s, bHip, wLeg * wH);
        pushWeight(s, bKnee, wLeg * wK);
        pushWeight(s, bAnk, wLeg * wAnk);
      } else if (y < 1.12) {
        const wWst = smoothstep(0.90, 1.12, y);
        pushWeight(s, BONE_PELVIS, wBody * (1 - wWst));
        pushWeight(s, BONE_WAIST, wBody * wWst);
      } else if (y < 1.32) {
        const wCh = smoothstep(1.12, 1.32, y);
        pushWeight(s, BONE_WAIST, wBody * (1 - wCh));
        pushWeight(s, BONE_CHEST, wBody * wCh);
      } else {
        pushWeight(s, BONE_CHEST, wBody);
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

    const wMidBlend = smoothstep(0.16, 0.5, u);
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

type MaterialProfileTier = 'hero' | ArmorSetTier | 'aura' | 'wing';

function resolvePbrProfile(
  tier: MaterialProfileTier,
): { metalness: number; roughness: number; envMapIntensity: number } {
  switch (tier) {
    case 'hero':
      return { metalness: 0.14, roughness: 0.64, envMapIntensity: 0.85 };
    case 'lv1':
      return { metalness: 0.34, roughness: 0.48, envMapIntensity: 0.98 };
    case 'lv10':
      return { metalness: 0.4, roughness: 0.44, envMapIntensity: 1.04 };
    case 'lv20':
      return { metalness: 0.48, roughness: 0.4, envMapIntensity: 1.1 };
    case 'lv30':
      return { metalness: 0.54, roughness: 0.36, envMapIntensity: 1.16 };
    case 'lv40':
      return { metalness: 0.6, roughness: 0.32, envMapIntensity: 1.22 };
    case 'lv50':
      return { metalness: 0.66, roughness: 0.28, envMapIntensity: 1.28 };
    case 'wing':
      return { metalness: 0.16, roughness: 0.5, envMapIntensity: 0.95 };
    default:
      return { metalness: 0.22, roughness: 0.48, envMapIntensity: 0.95 };
  }
}

function extractSubMeshes(
  sceneRoot: THREE.Object3D,
  mode: 'character' | 'wing',
  tier: MaterialProfileTier,
  fullBodyMode?: 'hero' | 'armor_tpose',
): Record<string, CachedSubMesh> {
  const out: Record<string, CachedSubMesh> = {};
  const pbr = resolvePbrProfile(tier);

  sceneRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const key = (mesh.name || 'body').replace(/\s+/g, '');
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;

    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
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
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }

    const geo = mesh.geometry;
    if (!geo.getAttribute('skinIndex')) {
      if (mode === 'wing') {
        bakeWingSkinAttributes(geo, key === 'leftWing');
      } else if (fullBodyMode === 'hero') {
        const { heroMasks } = prepareFullBodyGeometry(geo, false);
        bakeCharacterSkinAttributes(geo, 'hero', undefined, heroMasks);
      } else if (fullBodyMode === 'armor_tpose') {
        const { armorData } = prepareFullBodyGeometry(geo, true);
        bakeCharacterSkinAttributes(geo, 'body', armorData);
      } else {
        if (tier === 'aura') {
          prepareAuraBodyGeometry(geo);
        }
        bakeCharacterSkinAttributes(geo, tier === 'aura' ? 'aura' : key);
      }
    }
    geo.computeBoundingSphere();
    out[key] = { geometry: geo, material: mat };
  });
  return out;
}

function extractSingleBodySubMesh(
  sceneRoot: THREE.Object3D,
  tier: MaterialProfileTier,
  fullBodyMode: 'hero' | 'armor_tpose',
): CachedSubMesh | null {
  const parts = extractSubMeshes(sceneRoot, 'character', tier, fullBodyMode);
  return parts.body ?? Object.values(parts)[0] ?? null;
}

function extractWeaponSubMesh(sceneRoot: THREE.Object3D): CachedSubMesh | null {
  let result: CachedSubMesh | null = null;
  sceneRoot.traverse((obj) => {
    if (result || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const srcMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: srcMat?.map ?? null,
      normalMap: srcMat?.normalMap ?? null,
      roughnessMap: srcMat?.roughnessMap ?? null,
      metalnessMap: srcMat?.metalnessMap ?? null,
      emissiveMap: srcMat?.emissiveMap ?? null,
      color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
      emissive: srcMat?.emissive ? srcMat.emissive.clone() : new THREE.Color(0x000000),
      emissiveIntensity: srcMat?.emissiveIntensity ?? 1.0,
      metalness: srcMat?.metalness ?? 0.55,
      roughness: srcMat?.roughness ?? 0.32,
      envMapIntensity: 1.15,
      side: THREE.DoubleSide,
    });
    if (mat.map) {
      mat.map.colorSpace = THREE.SRGBColorSpace;
      mat.map.anisotropy = 8;
      mat.map.needsUpdate = true;
    }
    if (mat.emissiveMap) {
      mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
      mat.emissiveMap.needsUpdate = true;
    }
    const geo = mesh.geometry;
    geo.computeBoundingSphere();
    result = { geometry: geo, material: mat };
  });
  return result;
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
  onBytes?: (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<CachedCharacterAssetSet> {
  const charUrls = [
    '/models/hero-v2.glb',
    '/models/setlv1-v1.glb',
    '/models/setlv10-v1.glb',
    '/models/setlv20-v1.glb',
    '/models/setlv30-v1.glb',
    '/models/setlv40-v1.glb',
    '/models/setlv50-v1.glb',
    '/models/aura-v1.glb',
    '/models/flyaura-v1.glb',
    '/models/swordaura.glb',
    '/models/bowaura.glb',
  ];

  if (cachedAssets) {
    for (const u of charUrls) {
      const b = getKnownModelBytes(u);
      onBytes?.(u, b, b, { fromCache: true });
    }
    onProgress?.(1, 'โหลดโมเดลตัวละครและชุดเกราะทั้งหมดเรียบร้อย');
    return cachedAssets;
  }
  if (loadPromise) return loadPromise;

  const loader = new GLTFLoader();
  const loadOne = async (url: string) => {
    const buffer = await fetchArrayBufferWithProgress(url, (loaded, total, meta) => {
      onBytes?.(url, loaded, total, meta);
    });
    const gltf = await parseGlbArrayBuffer(loader, buffer);
    return gltf.scene;
  };

  let completed = 0;
  const total = charUrls.length;
  const track = async (url: string, label: string) => {
    const res = await loadOne(url);
    completed += 1;
    onProgress?.(completed / total, label);
    return res;
  };

  loadPromise = (async () => {
    const [
      heroScene,
      lv1Scene,
      lv10Scene,
      lv20Scene,
      lv30Scene,
      lv40Scene,
      lv50Scene,
      auraScene,
      wingScene,
      swordAuraScene,
      bowAuraScene,
    ] = await Promise.all([
      track('/models/hero-v2.glb', 'โหลดโมเดลฮีโร่เริ่มต้น (hero-v2)...'),
      track('/models/setlv1-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.1...'),
      track('/models/setlv10-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.10...'),
      track('/models/setlv20-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.20...'),
      track('/models/setlv30-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.30...'),
      track('/models/setlv40-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.40...'),
      track('/models/setlv50-v1.glb', 'โหลดโมเดลชุดเกราะ Lv.50...'),
      track('/models/aura-v1.glb', 'โหลดร่างแปลงพลังออร่า...'),
      track('/models/flyaura-v1.glb', 'โหลดปีกออร่าแปลงร่าง...'),
      track('/models/swordaura.glb', 'โหลดดาบแสงออร่าแปลงร่าง...'),
      track('/models/bowaura.glb', 'โหลดธนูแสงออร่าแปลงร่าง...'),
    ]);

    const yieldTick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

    const auraParts = extractSubMeshes(auraScene, 'character', 'aura');
    await yieldTick();
    const wingParts = extractSubMeshes(wingScene, 'wing', 'wing');
    await yieldTick();
    const heroSub = extractSingleBodySubMesh(heroScene, 'hero', 'hero');
    await yieldTick();
    const lv1Sub = extractSingleBodySubMesh(lv1Scene, 'lv1', 'armor_tpose');
    await yieldTick();
    const lv10Sub = extractSingleBodySubMesh(lv10Scene, 'lv10', 'armor_tpose');
    await yieldTick();
    const lv20Sub = extractSingleBodySubMesh(lv20Scene, 'lv20', 'armor_tpose');
    await yieldTick();
    const lv30Sub = extractSingleBodySubMesh(lv30Scene, 'lv30', 'armor_tpose');
    await yieldTick();
    const lv40Sub = extractSingleBodySubMesh(lv40Scene, 'lv40', 'armor_tpose');
    await yieldTick();
    const lv50Sub = extractSingleBodySubMesh(lv50Scene, 'lv50', 'armor_tpose');

    cachedAssets = {
      hero: heroSub,
      sets: {
        lv1: lv1Sub,
        lv10: lv10Sub,
        lv20: lv20Sub,
        lv30: lv30Sub,
        lv40: lv40Sub,
        lv50: lv50Sub,
      },
      auraBody: auraParts.body ?? Object.values(auraParts)[0] ?? null,
      wings: {
        left: wingParts.leftWing ?? null,
        right: wingParts.rightWing ?? null,
      },
      swordAura: extractWeaponSubMesh(swordAuraScene),
      bowAura: extractWeaponSubMesh(bowAuraScene),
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

export function createSwordAuraGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  if (!cachedAssets?.swordAura) return null;
  const { geometry, material } = cachedAssets.swordAura;
  const mat = material.clone();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.rotation.set(0, Math.PI * 0.5, Math.PI);
  mesh.scale.setScalar(0.68);
  mesh.position.set(0, 0.513, 0);

  const root = new THREE.Group();
  root.name = 'SeraphSwordAuraGlb';
  root.add(mesh);
  return {
    root,
    dispose: () => {
      mat.dispose();
      root.removeFromParent();
    },
  };
}

export function createBowAuraGlbInstance(): {
  root: THREE.Group;
  dispose: () => void;
} | null {
  if (!cachedAssets?.bowAura) return null;
  const { geometry, material } = cachedAssets.bowAura;
  const mat = material.clone();
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.rotation.z = 0.4242;

  const root = new THREE.Group();
  root.name = 'SeraphBowAuraGlb';
  root.rotation.y = Math.PI * 0.5;
  root.scale.setScalar(0.65);
  root.position.set(0, 0, -0.178);
  root.add(mesh);
  return {
    root,
    dispose: () => {
      mat.dispose();
      root.removeFromParent();
    },
  };
}

function getActiveBodyArmorTier(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
): ArmorSetTier | null {
  if (!armorEquipped) return null;
  let bestTier: ArmorSetTier | null = null;
  let bestRank = 0;
  // Prioritize main chest armor tier first if worn, otherwise highest equipped body armor slot
  if (equippedGear.armor !== 'none') {
    return equippedGear.armor;
  }
  for (const slot of ARMOR_BODY_SLOTS) {
    const t = equippedGear[slot];
    if (t !== 'none' && ARMOR_SET_TIER_RANK[t] > bestRank) {
      bestRank = ARMOR_SET_TIER_RANK[t];
      bestTier = t;
    }
  }
  return bestTier;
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

  bones[BONE_PELVIS].position.set(0, 0.94, 0);
  bones[BONE_WAIST].position.set(0, 0.14, 0);
  bones[BONE_CHEST].position.set(0, 0.2, 0);
  bones[BONE_NECK].position.set(0, 0.305, 0.005);
  bones[BONE_HEAD].position.set(0, 0.092, 0.01);

  bones[BONE_L_SHOULDER].position.set(-0.240, 0.180, -0.010);
  bones[BONE_L_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_L_WRIST].position.set(0, -0.350, 0.025);

  bones[BONE_R_SHOULDER].position.set(0.240, 0.180, -0.010);
  bones[BONE_R_ELBOW].position.set(0, -0.265, 0);
  bones[BONE_R_WRIST].position.set(0, -0.350, 0.025);

  bones[BONE_L_HIP].position.set(-0.104, -0.02, 0);
  bones[BONE_L_KNEE].position.set(0, -0.46, 0);
  bones[BONE_L_ANKLE].position.set(0, -0.40, 0);

  bones[BONE_R_HIP].position.set(0.104, -0.02, 0);
  bones[BONE_R_KNEE].position.set(0, -0.46, 0);
  bones[BONE_R_ANKLE].position.set(0, -0.40, 0);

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

  const heroMesh = makeSkinnedSlot(cachedAssets.hero);
  const setMeshes: Record<ArmorSetTier, THREE.SkinnedMesh | null> = {
    lv1: makeSkinnedSlot(cachedAssets.sets.lv1),
    lv10: makeSkinnedSlot(cachedAssets.sets.lv10),
    lv20: makeSkinnedSlot(cachedAssets.sets.lv20),
    lv30: makeSkinnedSlot(cachedAssets.sets.lv30),
    lv40: makeSkinnedSlot(cachedAssets.sets.lv40),
    lv50: makeSkinnedSlot(cachedAssets.sets.lv50),
  };

  let auraMat: THREE.MeshStandardMaterial | undefined;
  if (cachedAssets.auraBody) {
    auraMat = cachedAssets.auraBody.material.clone();
    auraMat.color.setHex(0xffffff);
    auraMat.emissive.setHex(0x000000);
    auraMat.emissiveIntensity = 0;
    perInstanceMaterials.push(auraMat);
  }
  const auraMesh = makeSkinnedSlot(cachedAssets.auraBody, auraMat);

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

  const wingWorldY = 0.94 + 0.14 + 0.2 + WING_MOUNT_Y_CHEST;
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
  const capeCounterQuat = new THREE.Quaternion();
  const capeAxisX = new THREE.Vector3(1, 0, 0);
  const syncFromRig = (activeRig: CharacterRig, showWings: boolean) => {
    bones[BONE_PELVIS].position.copy(activeRig.pelvis.position);
    for (let i = 0; i < 23; i++) {
      bones[i].quaternion.copy(rigNodes[i].quaternion);
      bones[i].scale.set(1, 1, 1);
    }
    const torsoForwardPitch = Math.max(0, activeRig.waist.rotation.x + activeRig.chest.rotation.x);
    bones[BONE_CAPE_UPPER].quaternion.slerpQuaternions(identityQuat, activeRig.capeUpper.quaternion, 0.34);
    if (torsoForwardPitch > 0.005) {
      capeCounterQuat.setFromAxisAngle(capeAxisX, -torsoForwardPitch * 0.72);
      bones[BONE_CAPE_UPPER].quaternion.multiply(capeCounterQuat);
    }
    bones[BONE_CAPE_MID].quaternion.slerpQuaternions(identityQuat, activeRig.capeMid.quaternion, 0.3);
    bones[BONE_CAPE_LOWER].quaternion.slerpQuaternions(identityQuat, activeRig.capeLower.quaternion, 0.24);
    bones[BONE_CAPE_UPPER].scale.set(1, 1, 1);
    bones[BONE_CAPE_MID].scale.set(1, 1, 1);
    bones[BONE_CAPE_LOWER].scale.set(1, 1, 1);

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

    const activeTier = transformed ? null : getActiveBodyArmorTier(armorEquipped, equippedGear);
    if (heroMesh) {
      heroMesh.visible = !transformed && activeTier === null;
    }
    for (const tier of ARMOR_SET_ORDER) {
      const m = setMeshes[tier];
      if (m) m.visible = !transformed && activeTier === tier;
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
