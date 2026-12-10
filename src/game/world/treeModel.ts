import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface CachedTreeGlbAsset {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
}

let cachedTreeAsset: CachedTreeGlbAsset | null = null;
let treeLoadPromise: Promise<CachedTreeGlbAsset> | null = null;
const readyListeners = new Set<() => void>();

export function getCachedTreeGlbAsset(): CachedTreeGlbAsset | null {
  return cachedTreeAsset;
}

export function onTreeGlbModelReady(listener: () => void): () => void {
  if (cachedTreeAsset) {
    listener();
    return () => {};
  }
  readyListeners.add(listener);
  return () => {
    readyListeners.delete(listener);
  };
}

export async function preloadTreeGlbModel(): Promise<CachedTreeGlbAsset> {
  if (cachedTreeAsset) return cachedTreeAsset;
  if (treeLoadPromise) return treeLoadPromise;

  const loader = new GLTFLoader();
  treeLoadPromise = new Promise<CachedTreeGlbAsset>((resolve, reject) => {
    loader.load(
      '/models/tonmai1-v1.glb',
      (gltf) => {
        const meshes: THREE.Mesh[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            meshes.push(obj as THREE.Mesh);
          }
        });

        const firstMesh = meshes[0];
        if (!firstMesh) {
          reject(new Error('tonmai1-v1.glb contains no mesh geometry'));
          return;
        }

        const geo = firstMesh.geometry.clone();
        if (!firstMesh.matrixWorld.equals(new THREE.Matrix4())) {
          geo.applyMatrix4(firstMesh.matrixWorld);
        }
        geo.computeBoundingBox();
        const box = geo.boundingBox!;
        // Ensure base rests firmly on y = 0 if not already normalized
        if (Math.abs(box.min.y) > 0.05) {
          geo.translate(0, -box.min.y, 0);
        }
        geo.computeBoundingSphere();

        const rawMat = Array.isArray(firstMesh.material)
          ? firstMesh.material[0]
          : firstMesh.material;
        const map = (rawMat as THREE.MeshStandardMaterial | undefined)?.map ?? null;
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.anisotropy = 8;
          map.needsUpdate = true;
        }

        const material = new THREE.MeshStandardMaterial({
          map,
          color: 0xffffff,
          roughness: 0.78,
          metalness: 0.02,
          envMapIntensity: 0.72,
          alphaTest: 0.35,
          side: THREE.DoubleSide,
        });

        cachedTreeAsset = { geometry: geo, material };
        for (const cb of [...readyListeners]) {
          readyListeners.delete(cb);
          cb();
        }
        resolve(cachedTreeAsset);
      },
      undefined,
      (err) => {
        treeLoadPromise = null;
        reject(err);
      },
    );
  });

  return treeLoadPromise;
}
