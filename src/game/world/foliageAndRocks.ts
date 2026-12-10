import * as THREE from 'three';
import type { WorldMapData } from '../mapData';
import type { QualityLevel } from '../settings';
import { groundHeightAt } from '../terrain';
import type { ProceduralTexturePack } from '../textures';
import {
  getCachedTreeGlbAsset,
  onTreeGlbModelReady,
  preloadTreeGlbModel,
} from './treeModel';
import type { TrackDisposableFn, WorldCollider } from './types';

export interface FoliageAndRocksController {
  update: (sceneryClock: number) => void;
  setQuality: (quality: QualityLevel, shadowsEnabled: boolean, isMobile: boolean) => void;
}

export function buildFoliageAndRocks(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  mapData: WorldMapData,
  colliders: WorldCollider[],
  rand: () => number,
  track: TrackDisposableFn,
): FoliageAndRocksController {
  const biome = mapData.biome;
  const treeCoords = mapData.treeCoords;
  const playableRadius = mapData.playableRadius;
  const treeCount = treeCoords.length;

  const isHeavenForest = biome === 'heaven_forest';
  const isDeadForest = biome === 'ghost_wasteland';
  const isCave = biome === 'demon_cave';

  const uLeafWindTime = { value: 0 };

  const buildLeafClusterGeo = (): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const planes = 3;
    let vOff = 0;

    for (let p = 0; p < planes; p++) {
      const yaw = (p / planes) * Math.PI;
      const tilt = p === 0 ? 0.3 : p === 1 ? -0.34 : 0.08;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      const grid = 2;
      const size = 2.52;
      for (let iy = 0; iy <= grid; iy++) {
        for (let ix = 0; ix <= grid; ix++) {
          const u = ix / grid;
          const v = iy / grid;
          const lx = (u - 0.5) * size;
          const ly = (v - 0.5) * size;
          const domeZ = (1 - ((u - 0.5) * (u - 0.5) + (v - 0.5) * (v - 0.5)) * 2.2) * 0.34;

          const ty = ly * cosT - domeZ * sinT;
          const tz = ly * sinT + domeZ * cosT;
          const wx = lx * cosY + tz * sinY;
          const wz = -lx * sinY + tz * cosY;

          positions.push(wx, ty, wz);
          const nx = sinY * 0.35;
          const ny = 0.85;
          const nz = cosY * 0.35;
          const nLen = Math.hypot(nx, ny, nz);
          normals.push(nx / nLen, ny / nLen, nz / nLen);
          uvs.push(u, v);
        }
      }

      for (let iy = 0; iy < grid; iy++) {
        for (let ix = 0; ix < grid; ix++) {
          const a = vOff + iy * (grid + 1) + ix;
          const b = a + 1;
          const c = a + (grid + 1);
          const d = c + 1;
          indices.push(a, b, c, b, d, c);
        }
      }
      vOff += (grid + 1) * (grid + 1);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  };

  const leafClusterGeo = track(buildLeafClusterGeo());
  const leafMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.treeLeafColor,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafWindTime = uLeafWindTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uLeafWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 instWorld = instanceMatrix[3].xyz;
        float rustle = sin(uLeafWindTime * 2.1 + instWorld.x * 0.35 + instWorld.z * 0.28 + position.x * 1.4) * 0.095;
        float rustleY = cos(uLeafWindTime * 2.7 + instWorld.z * 0.4 + position.y * 1.2) * 0.055;
        transformed.x += rustle;
        transformed.y += rustleY;`,
      );
  };

  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();

  // Procedural trees are used only for non-heaven_forest biomes;
  // heaven_forest ("ป่าใต้ภูเขาสวรรค์") replaces every tree with Tonmai1-v1.glb.
  let trunkInst: THREE.InstancedMesh | null = null;
  let boughInst: THREE.InstancedMesh | null = null;
  let leafInst: THREE.InstancedMesh | null = null;
  let bloomInst: THREE.InstancedMesh | null = null;
  let glbTreeInst: THREE.InstancedMesh | null = null;
  let disposed = false;
  let lastQuality: { quality: QualityLevel; shadowsEnabled: boolean; isMobile: boolean } = {
    quality: 'high',
    shadowsEnabled: true,
    isMobile: false,
  };
  let unsubTreeReady: (() => void) | null = null;

  track({
    dispose: () => {
      disposed = true;
      unsubTreeReady?.();
      unsubTreeReady = null;
      if (glbTreeInst) {
        if (glbTreeInst.parent) glbTreeInst.parent.remove(glbTreeInst);
        glbTreeInst.dispose();
        glbTreeInst = null;
      }
    },
  });

  if (isHeavenForest) {
    // Register tree colliders immediately so physics stay consistent even before async mount completes
    for (let idx = 0; idx < treeCoords.length; idx++) {
      const t = treeCoords[idx];
      if (Math.hypot(t.x, t.z) < playableRadius + 4) {
        colliders.push({ x: t.x, z: t.z, radius: 0.85 * t.scale });
      }
    }

    const mountGlbTrees = () => {
      if (disposed || glbTreeInst || treeCount === 0) return;
      const asset = getCachedTreeGlbAsset();
      if (!asset) return;

      const mat = track(asset.material.clone());
      mat.customProgramCacheKey = () => 'tonmai1-wind-v1';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLeafWindTime = uLeafWindTime;
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform float uLeafWindTime;`,
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            vec3 instWorld = instanceMatrix[3].xyz;
            float canopyMask = smoothstep(2.2, 6.8, position.y);
            float swayX = sin(uLeafWindTime * 1.45 + instWorld.x * 0.24 + instWorld.z * 0.19 + position.y * 0.45) * 0.085 * canopyMask;
            float swayZ = cos(uLeafWindTime * 1.15 + instWorld.z * 0.28 + position.x * 0.55) * 0.065 * canopyMask;
            transformed.x += swayX;
            transformed.z += swayZ;`,
          );
      };

      const inst = new THREE.InstancedMesh(asset.geometry, mat, treeCount);
      for (let idx = 0; idx < treeCoords.length; idx++) {
        const t = treeCoords[idx];
        const gy = groundHeightAt(t.x, t.z, biome);
        dummy.position.set(t.x, gy - 0.14 * t.scale, t.z);
        dummy.rotation.set((rand() - 0.5) * 0.04, t.rotY, (rand() - 0.5) * 0.04);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      inst.castShadow = lastQuality.quality === 'low' ? false : lastQuality.shadowsEnabled;
      inst.receiveShadow = true;
      glbTreeInst = inst;
      scene.add(inst);
    };

    if (treeCount > 0) {
      if (getCachedTreeGlbAsset()) {
        mountGlbTrees();
      } else {
        void preloadTreeGlbModel();
        unsubTreeReady = onTreeGlbModelReady(() => {
          mountGlbTrees();
        });
      }
    }
  } else {
    const trunkPts = [
      new THREE.Vector2(0.95, 0.0),
      new THREE.Vector2(0.72, 0.55),
      new THREE.Vector2(0.54, 1.6),
      new THREE.Vector2(0.44, 3.4),
      new THREE.Vector2(0.34, 5.2),
      new THREE.Vector2(0.22, 6.4),
    ];
    const trunkGeo = track(new THREE.LatheGeometry(trunkPts, 10));
    trunkGeo.computeVertexNormals();
    const trunkMat = track(
      new THREE.MeshStandardMaterial({
        map: textures.barkColor,
        bumpMap: textures.barkBump,
        bumpScale: 0.36,
        color: isDeadForest ? 0x3f3649 : 0xffffff,
        roughness: 0.92,
        metalness: 0.02,
      }),
    );

    const boughGeo = track(new THREE.CylinderGeometry(0.09, 0.25, 3.85, 7));
    boughGeo.translate(0, 1.9, 0);
    boughGeo.rotateZ(0.76);

    const magicBloomGeo = track(new THREE.OctahedronGeometry(0.32, 0));
    const magicBloomMat = track(
      new THREE.MeshStandardMaterial({
        color: isDeadForest ? 0xc084fc : 0x7ef9ff,
        emissive: isDeadForest ? 0x9333ea : 0x38bdf8,
        emissiveIntensity: 1.4,
        roughness: 0.25,
      }),
    );

    const clustersPerTree = isDeadForest ? 6 : 30;
    trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeCount));
    boughInst = new THREE.InstancedMesh(boughGeo, trunkMat, Math.max(1, treeCount * 4));
    leafInst = new THREE.InstancedMesh(leafClusterGeo, leafMat, Math.max(1, treeCount * clustersPerTree));
    bloomInst = new THREE.InstancedMesh(magicBloomGeo, magicBloomMat, Math.max(1, treeCount * 2));

    trunkInst.visible = treeCount > 0;
    boughInst.visible = treeCount > 0;
    leafInst.visible = treeCount > 0;
    bloomInst.visible = treeCount > 0;

    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    boughInst.castShadow = true;
    leafInst.castShadow = true;
    leafInst.receiveShadow = true;

    const bColor = new THREE.Color();

    treeCoords.forEach((t, idx) => {
      const gy = groundHeightAt(t.x, t.z, biome);
      if (Math.hypot(t.x, t.z) < playableRadius + 4) {
        colliders.push({ x: t.x, z: t.z, radius: 0.88 * t.scale });
      }

      dummy.position.set(t.x, gy - 0.18, t.z);
      dummy.rotation.set((rand() - 0.5) * 0.08, t.rotY, (rand() - 0.5) * 0.08);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkInst!.setMatrixAt(idx, dummy.matrix);

      for (let b = 0; b < 4; b++) {
        dummy.position.set(t.x, gy + (3.4 + b * 0.45) * t.scale, t.z);
        dummy.rotation.set(0, t.rotY + b * (Math.PI * 0.5) + 0.35, 0);
        dummy.scale.setScalar(t.scale * (0.78 + (b % 2) * 0.2));
        dummy.updateMatrix();
        boughInst!.setMatrixAt(idx * 4 + b, dummy.matrix);
      }

      const baseHue = isDeadForest
        ? 0.74 + (rand() - 0.5) * 0.08
        : t.isMagic
          ? 0.41 + (rand() - 0.5) * 0.12
          : 0.28 + (rand() - 0.5) * 0.06;
      const baseSat = isDeadForest ? 0.22 : t.isMagic ? 0.58 : 0.54;
      const baseLight = isDeadForest ? 0.24 : t.isMagic ? 0.48 : 0.42;

      for (let lIdx = 0; lIdx < clustersPerTree; lIdx++) {
        let tierAng: number;
        let horizR: number;
        let heightY: number;
        let lScale: number;
        let lightShift: number;

        if (lIdx < 10) {
          tierAng = t.rotY + (lIdx / Math.max(1, Math.min(10, clustersPerTree))) * Math.PI * 2 + (rand() - 0.5) * 0.35;
          horizR = (1.65 + rand() * 1.45) * t.scale;
          heightY = (3.65 + rand() * 1.35) * t.scale;
          lScale = t.scale * (isDeadForest ? 0.58 : 0.94 + rand() * 0.42);
          lightShift = -0.07 + (rand() - 0.5) * 0.06;
        } else if (lIdx < 21) {
          tierAng = t.rotY + ((lIdx - 10) / 11) * Math.PI * 2 + 0.28 + (rand() - 0.5) * 0.35;
          horizR = (1.0 + rand() * 1.35) * t.scale;
          heightY = (4.8 + rand() * 1.4) * t.scale;
          lScale = t.scale * (0.98 + rand() * 0.42);
          lightShift = 0.0 + (rand() - 0.5) * 0.07;
        } else if (lIdx < 28) {
          tierAng = t.rotY + ((lIdx - 21) / 7) * Math.PI * 2 + 0.6 + (rand() - 0.5) * 0.4;
          horizR = (0.4 + rand() * 0.95) * t.scale;
          heightY = (6.05 + rand() * 1.15) * t.scale;
          lScale = t.scale * (0.92 + rand() * 0.38);
          lightShift = 0.08 + (rand() - 0.5) * 0.06;
        } else {
          tierAng = rand() * Math.PI * 2;
          horizR = rand() * 0.52 * t.scale;
          heightY = (5.4 + rand() * 1.9) * t.scale;
          lScale = t.scale * (1.04 + rand() * 0.3);
          lightShift = -0.03 + (lIdx - 28) * 0.08;
        }

        dummy.position.set(
          t.x + Math.cos(tierAng) * horizR,
          gy + heightY,
          t.z + Math.sin(tierAng) * horizR,
        );
        dummy.rotation.set((rand() - 0.5) * 0.55, rand() * Math.PI * 2, (rand() - 0.5) * 0.55);
        dummy.scale.set(lScale * 1.12, lScale * 0.94, lScale * 1.12);
        dummy.updateMatrix();
        const instId = idx * clustersPerTree + lIdx;
        leafInst!.setMatrixAt(instId, dummy.matrix);

        cColor.setHSL(baseHue + (rand() - 0.5) * 0.04, baseSat, THREE.MathUtils.clamp(baseLight + lightShift, 0.16, 0.72));
        leafInst!.setColorAt(instId, cColor);
      }

      for (let m = 0; m < 2; m++) {
        const ang = t.rotY + m * 3.1 + 1.2;
        const dist = (1.8 + m * 0.5) * t.scale;
        dummy.position.set(
          t.x + Math.cos(ang) * dist,
          gy + (3.9 + m * 0.6) * t.scale,
          t.z + Math.sin(ang) * dist,
        );
        dummy.rotation.set(0, ang, 0);
        dummy.scale.setScalar(t.isMagic ? t.scale : 0.001);
        dummy.updateMatrix();
        bloomInst!.setMatrixAt(idx * 2 + m, dummy.matrix);
        bColor.set(isDeadForest ? (m === 0 ? 0xc084fc : 0x5eead4) : m === 0 ? 0x5eead4 : 0xc4b5fd);
        bloomInst!.setColorAt(idx * 2 + m, bColor);
      }
    });

    if (treeCount > 0) {
      [trunkInst, boughInst, leafInst, bloomInst].forEach((inst) => {
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        scene.add(inst);
      });
    }
  }

  const bushCount = isCave ? 0 : isDeadForest ? 90 : biome === 'village' ? 120 : 210;
  const bushInst = new THREE.InstancedMesh(leafClusterGeo, leafMat, Math.max(1, bushCount));
  bushInst.visible = bushCount > 0;
  bushInst.castShadow = true;
  bushInst.receiveShadow = true;

  for (let i = 0; i < bushCount; i++) {
    let bx = 0;
    let bz = 0;
    if (i < Math.floor(bushCount * 0.55) && treeCount > 0) {
      const host = treeCoords[i % treeCount];
      const ang = rand() * Math.PI * 2;
      const dist = (1.6 + rand() * 2.6) * host.scale;
      bx = host.x + Math.cos(ang) * dist;
      bz = host.z + Math.sin(ang) * dist;
    } else {
      const r = (biome === 'village' ? 20 : 13) + rand() * (playableRadius - 14);
      const ang = rand() * Math.PI * 2;
      bx = Math.cos(ang) * r;
      bz = Math.sin(ang) * r;
    }
    const gy = groundHeightAt(bx, bz, biome);
    const bScale = 0.42 + rand() * 0.42;
    dummy.position.set(bx, gy + 0.3 * bScale, bz);
    dummy.rotation.set((rand() - 0.5) * 0.24, rand() * Math.PI * 2, (rand() - 0.5) * 0.24);
    dummy.scale.set(bScale * 1.24, bScale * 0.74, bScale * 1.24);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    if (isDeadForest) {
      cColor.setHSL(0.74 + (rand() - 0.5) * 0.06, 0.18, 0.22 + rand() * 0.1);
    } else {
      cColor.setHSL(0.28 + (rand() - 0.5) * 0.07, 0.52 + rand() * 0.14, 0.34 + rand() * 0.14);
    }
    bushInst.setColorAt(i, cColor);
  }
  if (bushCount > 0) {
    bushInst.instanceMatrix.needsUpdate = true;
    if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
    bushInst.computeBoundingSphere();
    scene.add(bushInst);
  }

  // Sculpted Craggy Granite & Cavern Boulders
  const rockGeo = track(new THREE.IcosahedronGeometry(1.18, 2));
  const rPos = rockGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const ridge1 = Math.abs(Math.sin(vx * 2.1 + vz * 1.7 + 0.6));
    const ridge2 = Math.cos(vy * 3.2 - vx * 1.9) * 0.14;
    const strata = Math.sin(vy * 5.2 + vx * 0.8) * 0.07;
    const disp = 0.84 + ridge1 * 0.24 + ridge2 + strata;
    const flatY = vy < -0.25 ? vy * 0.72 : vy;
    rPos.setXYZ(i, vx * disp * 1.18, flatY * disp * 0.82, vz * disp * 1.02);
  }
  rockGeo.computeVertexNormals();

  const rockMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.stoneRockColor,
      bumpMap: textures.stoneRockBump,
      bumpScale: 0.48,
      roughnessMap: textures.stoneRockRoughness,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const rockData = mapData.rockCoords;
  const rockCount = rockData.length;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockCount));
  rockInst.visible = rockCount > 0;
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;

  const rockTint = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const rc = rockData[i];
    const gy = groundHeightAt(rc.x, rc.z, biome);
    dummy.position.set(rc.x, gy + 0.22 * rc.sy, rc.z);
    dummy.rotation.set(rc.rx, rc.ry, rc.rz);
    dummy.scale.set(rc.sx, rc.sy, rc.sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    rockTint.setHSL(rc.hue, rc.sat, rc.light);
    rockInst.setColorAt(i, rockTint);
    if (Math.hypot(rc.x, rc.z) < playableRadius) {
      colliders.push({ x: rc.x, z: rc.z, radius: 1.04 * Math.max(rc.sx, rc.sz) });
    }
  }
  if (rockCount > 0) {
    rockInst.instanceMatrix.needsUpdate = true;
    if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
    rockInst.computeBoundingSphere();
    scene.add(rockInst);
  }

  return {
    update: (sceneryClock: number) => {
      uLeafWindTime.value = sceneryClock;
    },
    setQuality: (quality: QualityLevel, shadowsEnabled: boolean, isMobile: boolean) => {
      lastQuality = { quality, shadowsEnabled, isMobile };
      if (quality === 'low') {
        if (trunkInst) trunkInst.castShadow = false;
        if (boughInst) boughInst.castShadow = false;
        if (leafInst) leafInst.castShadow = false;
        if (glbTreeInst) glbTreeInst.castShadow = false;
        bushInst.castShadow = false;
        rockInst.castShadow = false;
      } else if (quality === 'medium') {
        if (trunkInst) trunkInst.castShadow = shadowsEnabled;
        if (boughInst) boughInst.castShadow = shadowsEnabled;
        if (leafInst) leafInst.castShadow = false;
        if (glbTreeInst) glbTreeInst.castShadow = shadowsEnabled;
        bushInst.castShadow = false;
        rockInst.castShadow = shadowsEnabled;
      } else {
        if (trunkInst) trunkInst.castShadow = shadowsEnabled;
        if (boughInst) boughInst.castShadow = shadowsEnabled;
        if (leafInst) leafInst.castShadow = !isMobile && shadowsEnabled;
        if (glbTreeInst) glbTreeInst.castShadow = shadowsEnabled;
        bushInst.castShadow = !isMobile && shadowsEnabled;
        rockInst.castShadow = shadowsEnabled;
      }
    },
  };
}
