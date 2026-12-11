import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const PATCH_VERSION = '2111ktA-v3';
export const PATCH_CACHE_NAME = 'aetherknight-patch-cache-v3';
const PATCH_MARKER_KEY = 'aetherknight_patch_v3_ready';
const LEGACY_PATCH_MARKER_KEYS = [
  'aetherknight_patch_v1_ready',
  'aetherknight_patch_v2_ready',
];

let forceReloadNextPass = false;

export const KNOWN_MODEL_BYTES: Record<string, number> = {
  '/models/hero-v2.glb': 13427472,
  '/models/setlv1-v1.glb': 13016756,
  '/models/setlv10-v1.glb': 16506852,
  '/models/setlv20-v1.glb': 16679692,
  '/models/setlv30-v1.glb': 15785916,
  '/models/setlv40-v1.glb': 20668852,
  '/models/setlv50-v1.glb': 18924984,
  '/models/aura-v1.glb': 3672184,
  '/models/flyaura-v1.glb': 3134428,
  '/models/swordaura.glb': 15322404,
  '/models/bowaura.glb': 21838412,
  '/models/npc1-v1.glb': 15165852,
  '/models/npc2-v1.glb': 20545812,
  '/models/npc3-v1.glb': 18438940,
  '/models/npc4-v1.glb': 17455508,
  '/models/npcyam-v1.glb': 13892124,
  '/models/tonmai1-v1.glb': 1975948,
  '/models/mon3.glb': 23672476,
  '/models/mon6-v1.glb': 7291416,
  '/models/mon11-v1.glb': 7883880,
  '/models/boss15.glb': 22156860,
  '/models/mon20-v1.glb': 18389588,
  '/models/mon24-v1.glb': 12628756,
  '/models/mon27-v1.glb': 14362116,
  '/models/boss31-v1.glb': 18518188,
  '/models/mon33-v1.glb': 18002972,
  '/models/mon44-v1.glb': 19823940,
  '/models/boss50-v1.glb': 20817364,
};

export const KNOWN_MODEL_LABELS: Record<string, string> = {
  '/models/hero-v2.glb': 'ตัวละครหลัก (hero-v2.glb)',
  '/models/setlv1-v1.glb': 'ชุดเกราะ Lv.1 (setlv1-v1.glb)',
  '/models/setlv10-v1.glb': 'ชุดเกราะ Lv.10 (setlv10-v1.glb)',
  '/models/setlv20-v1.glb': 'ชุดเกราะ Lv.20 (setlv20-v1.glb)',
  '/models/setlv30-v1.glb': 'ชุดเกราะ Lv.30 (setlv30-v1.glb)',
  '/models/setlv40-v1.glb': 'ชุดเกราะ Lv.40 (setlv40-v1.glb)',
  '/models/setlv50-v1.glb': 'ชุดเกราะ Lv.50 (setlv50-v1.glb)',
  '/models/aura-v1.glb': 'ร่างแปลงเทพเซราฟิม (aura-v1.glb)',
  '/models/flyaura-v1.glb': 'ปีกเทพเซราฟิม (flyaura-v1.glb)',
  '/models/swordaura.glb': 'ดาบออร่าแปลงร่าง (swordaura.glb)',
  '/models/bowaura.glb': 'ธนูออร่าแปลงร่าง (bowaura.glb)',
  '/models/npc1-v1.glb': 'NPC ช่างตีเหล็ก (npc1-v1.glb)',
  '/models/npc2-v1.glb': 'NPC ร้านขายของ (npc2-v1.glb)',
  '/models/npc3-v1.glb': 'NPC มาสเตอร์สกิล (npc3-v1.glb)',
  '/models/npc4-v1.glb': 'NPC หัวหน้าหมู่บ้าน (npc4-v1.glb)',
  '/models/npcyam-v1.glb': 'ทหารยามประจำหมู่บ้าน (npcyam-v1.glb)',
  '/models/tonmai1-v1.glb': 'ต้นไม้ 3 มิติ (tonmai1-v1.glb)',
  '/models/mon3.glb': 'กวางป่า Lv.3 (mon3.glb)',
  '/models/mon6-v1.glb': 'หมาป่าทมิฬ Lv.6 (mon6-v1.glb)',
  '/models/mon11-v1.glb': 'หมีเกราะเหล็ก Lv.11 (mon11-v1.glb)',
  '/models/boss15.glb': 'บอสเสือดำปีศาจ Lv.18 (boss15.glb)',
  '/models/mon20-v1.glb': 'ค้างคาวปีศาจ Lv.20 (mon20-v1.glb)',
  '/models/mon24-v1.glb': 'แมงมุมยักษ์ Lv.24 (mon24-v1.glb)',
  '/models/mon27-v1.glb': 'อสรพิษปีศาจ Lv.27 (mon27-v1.glb)',
  '/models/boss31-v1.glb': 'บอสหนอนยักษ์ปีศาจ Lv.31 (boss31-v1.glb)',
  '/models/mon33-v1.glb': 'นักรบโครงกระดูก Lv.33 (mon33-v1.glb)',
  '/models/mon44-v1.glb': 'ภูตวิญญาณแค้น Lv.44 (mon44-v1.glb)',
  '/models/boss50-v1.glb': 'บอสปีศาจยักษ์แดง Lv.50 (boss50-v1.glb)',
};

export const ALL_PRELOAD_MODEL_URLS = Object.keys(KNOWN_MODEL_BYTES);

export const TOTAL_KNOWN_MODEL_BYTES = Object.values(KNOWN_MODEL_BYTES).reduce(
  (sum, bytes) => sum + bytes,
  0,
);

export const BYTES_PER_MB = 1024 * 1024;

export function bytesToMb(bytes: number): number {
  return Math.max(0, bytes) / BYTES_PER_MB;
}

export function getKnownModelBytes(url: string): number {
  return KNOWN_MODEL_BYTES[url] ?? 4 * BYTES_PER_MB;
}

export function getModelDisplayLabel(url: string): string {
  return KNOWN_MODEL_LABELS[url] ?? url.split('/').pop() ?? url;
}

export function hasPatchFirstDownloadCompleted(): boolean {
  try {
    return window.localStorage.getItem(PATCH_MARKER_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPatchFirstDownloadCompleted(): void {
  forceReloadNextPass = false;
  try {
    window.localStorage.setItem(PATCH_MARKER_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

export function clearPatchReadyMarker(): void {
  forceReloadNextPass = true;
  try {
    window.localStorage.removeItem(PATCH_MARKER_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function isPatchOverwriteActive(): boolean {
  return forceReloadNextPass || !hasPatchFirstDownloadCompleted();
}

export async function preparePatchCacheForVersion(
  forceOverwrite = false,
): Promise<{ isOverwriteUpdate: boolean }> {
  if (typeof window === 'undefined') {
    return { isOverwriteUpdate: false };
  }
  for (const oldKey of LEGACY_PATCH_MARKER_KEYS) {
    try {
      window.localStorage.removeItem(oldKey);
    } catch {
      // Ignore storage restriction
    }
  }
  const needsFreshPatch = forceOverwrite || !hasPatchFirstDownloadCompleted();
  forceReloadNextPass = needsFreshPatch;
  if (forceOverwrite) {
    clearPatchReadyMarker();
  }
  if ('caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== PATCH_CACHE_NAME && name.startsWith('aetherknight-patch-cache'))
          .map((oldName) => window.caches.delete(oldName)),
      );
      if (needsFreshPatch) {
        await window.caches.delete(PATCH_CACHE_NAME);
      }
    } catch {
      // Ignore cache API restriction
    }
  }
  return { isOverwriteUpdate: needsFreshPatch };
}

export async function inspectPatchCacheSummary(): Promise<{
  cachedCount: number;
  totalCount: number;
  allCached: boolean;
}> {
  const totalCount = ALL_PRELOAD_MODEL_URLS.length;
  if (forceReloadNextPass || !hasPatchFirstDownloadCompleted()) {
    return { cachedCount: 0, totalCount, allCached: false };
  }
  if (typeof window === 'undefined' || !('caches' in window)) {
    return {
      cachedCount: hasPatchFirstDownloadCompleted() ? totalCount : 0,
      totalCount,
      allCached: hasPatchFirstDownloadCompleted(),
    };
  }
  try {
    const cache = await window.caches.open(PATCH_CACHE_NAME);
    const keys = await cache.keys();
    const cachedPaths = new Set(
      keys.map((req) => {
        try {
          return new URL(req.url).pathname;
        } catch {
          return req.url;
        }
      }),
    );
    let cachedCount = 0;
    for (const url of ALL_PRELOAD_MODEL_URLS) {
      if (cachedPaths.has(url)) cachedCount++;
    }
    return {
      cachedCount,
      totalCount,
      allCached: cachedCount >= totalCount,
    };
  } catch {
    return {
      cachedCount: 0,
      totalCount,
      allCached: false,
    };
  }
}

export interface AssetFetchMeta {
  fromCache: boolean;
}

export interface ByteDownloadSnapshot {
  loadedBytes: number;
  totalBytes: number;
  loadedMb: number;
  totalMb: number;
  fraction: number;
  completedFiles: number;
  totalFiles: number;
  speedMbps: number;
  activeUrl: string | null;
  activeFileLabel: string | null;
  cacheHits: number;
  networkFiles: number;
}

export class ModelByteProgressTracker {
  private readonly loadedByUrl = new Map<string, number>();
  private readonly totalByUrl = new Map<string, number>();
  private readonly completedUrls = new Set<string>();
  private readonly cacheUrls = new Set<string>();
  private readonly networkUrls = new Set<string>();
  private readonly speedSamples: Array<{ timeMs: number; networkBytes: number }> = [];
  private networkLoadedBytes = 0;
  private activeUrl: string | null = null;

  constructor(urls: readonly string[] = ALL_PRELOAD_MODEL_URLS) {
    for (const url of urls) {
      this.loadedByUrl.set(url, 0);
      this.totalByUrl.set(url, getKnownModelBytes(url));
    }
  }

  public update(
    url: string,
    loaded: number,
    total?: number,
    meta?: AssetFetchMeta,
  ): ByteDownloadSnapshot {
    const prevTotal = this.totalByUrl.get(url) ?? getKnownModelBytes(url);
    const resolvedTotal = Math.max(prevTotal, total ?? 0, loaded);
    this.totalByUrl.set(url, resolvedTotal);

    const prevLoaded = this.loadedByUrl.get(url) ?? 0;
    const clampedLoaded = Math.max(prevLoaded, Math.min(resolvedTotal, loaded));
    const delta = Math.max(0, clampedLoaded - prevLoaded);
    this.loadedByUrl.set(url, clampedLoaded);

    if (meta?.fromCache) {
      this.cacheUrls.add(url);
    } else if (delta > 0 || meta?.fromCache === false) {
      this.networkUrls.add(url);
      this.networkLoadedBytes += delta;
      const now = performance.now();
      this.speedSamples.push({ timeMs: now, networkBytes: this.networkLoadedBytes });
      const cutoff = now - 1400;
      while (this.speedSamples.length > 2 && this.speedSamples[0].timeMs < cutoff) {
        this.speedSamples.shift();
      }
    }

    if (clampedLoaded >= resolvedTotal && resolvedTotal > 0) {
      this.completedUrls.add(url);
      if (this.activeUrl === url) {
        this.activeUrl = null;
      }
    } else {
      this.activeUrl = url;
    }

    return this.getSnapshot();
  }

  public complete(url: string, meta?: AssetFetchMeta): ByteDownloadSnapshot {
    const total = this.totalByUrl.get(url) ?? getKnownModelBytes(url);
    return this.update(url, total, total, meta);
  }

  private computeSpeedMbps(): number {
    if (this.speedSamples.length < 2) return 0;
    const first = this.speedSamples[0];
    const last = this.speedSamples[this.speedSamples.length - 1];
    const dtSec = (last.timeMs - first.timeMs) / 1000;
    if (dtSec < 0.08) return 0;
    const dBytes = Math.max(0, last.networkBytes - first.networkBytes);
    return bytesToMb(dBytes) / dtSec;
  }

  public getSnapshot(): ByteDownloadSnapshot {
    let loadedBytes = 0;
    let totalBytes = 0;
    for (const [url, total] of this.totalByUrl.entries()) {
      totalBytes += total;
      loadedBytes += Math.min(total, this.loadedByUrl.get(url) ?? 0);
    }
    const safeTotal = Math.max(1, totalBytes);
    return {
      loadedBytes,
      totalBytes: safeTotal,
      loadedMb: bytesToMb(loadedBytes),
      totalMb: bytesToMb(safeTotal),
      fraction: Math.min(1, Math.max(0, loadedBytes / safeTotal)),
      completedFiles: this.completedUrls.size,
      totalFiles: this.totalByUrl.size,
      speedMbps: this.computeSpeedMbps(),
      activeUrl: this.activeUrl,
      activeFileLabel: this.activeUrl ? getModelDisplayLabel(this.activeUrl) : null,
      cacheHits: this.cacheUrls.size,
      networkFiles: this.networkUrls.size,
    };
  }
}

async function openPatchCacheSafe(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    return await window.caches.open(PATCH_CACHE_NAME);
  } catch {
    return null;
  }
}

const MAX_CONCURRENT_NETWORK_DOWNLOADS = 3;
const MAX_DOWNLOAD_ATTEMPTS = 4;
const CHUNK_STALL_TIMEOUT_MS = 25_000;

let activeNetworkDownloads = 0;
const networkDownloadQueue: Array<() => void> = [];
const inFlightNetworkFetches = new Map<string, Promise<ArrayBuffer>>();

function acquireNetworkDownloadSlot(): Promise<void> {
  if (activeNetworkDownloads < MAX_CONCURRENT_NETWORK_DOWNLOADS) {
    activeNetworkDownloads += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    networkDownloadQueue.push(() => {
      activeNetworkDownloads += 1;
      resolve();
    });
  });
}

function releaseNetworkDownloadSlot(): void {
  activeNetworkDownloads = Math.max(0, activeNetworkDownloads - 1);
  const next = networkDownloadQueue.shift();
  if (next) next();
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readResponseBufferWithProgress(
  res: Response,
  expectedTotal: number,
  abortController: AbortController,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  if (!res.body) {
    const buf = await res.arrayBuffer();
    const finalTotal = Math.max(expectedTotal, buf.byteLength);
    onBytes?.(finalTotal, finalTotal, { fromCache: false });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmitAt = 0;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  const resetStallTimer = () => {
    if (stallTimer !== null) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      abortController.abort(new Error('Download stalled'));
    }, CHUNK_STALL_TIMEOUT_MS);
  };

  onBytes?.(0, expectedTotal, { fromCache: false });
  resetStallTimer();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      resetStallTimer();
      if (!value) continue;
      chunks.push(value);
      loaded += value.byteLength;

      const now = performance.now();
      if (now - lastEmitAt >= 45) {
        lastEmitAt = now;
        const reportedTotal = Math.max(expectedTotal, loaded);
        onBytes?.(loaded, reportedTotal, { fromCache: false });
      }
    }
  } finally {
    if (stallTimer !== null) clearTimeout(stallTimer);
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const finalTotal = Math.max(expectedTotal, loaded);
  onBytes?.(finalTotal, finalTotal, { fromCache: false });
  return merged.buffer;
}

async function fetchSingleAttempt(
  url: string,
  fallbackBytes: number,
  attempt: number,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  const abortController = new AbortController();
  const connectTimer = setTimeout(() => {
    abortController.abort(new Error(`Timeout fetching ${url}`));
  }, CHUNK_STALL_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(url, {
      signal: abortController.signal,
      cache: forceReloadNextPass || attempt > 0 ? 'reload' : 'default',
    });
  } finally {
    clearTimeout(connectTimer);
  }

  if (!res.ok) {
    throw new Error(`โหลดไฟล์แพทช์ไม่สำเร็จ "${url}" (${res.status} ${res.statusText})`);
  }

  const headerLen = Number(res.headers.get('content-length') ?? '0');
  const isCompressed = Boolean(res.headers.get('content-encoding'));
  // Streamed chunks reflect decompressed GLB size; avoid smaller compressed header-length underestimating total.
  const expectedTotal =
    !isCompressed && Number.isFinite(headerLen) && headerLen > 0
      ? headerLen
      : fallbackBytes;

  try {
    // On final retry attempt, fall back to direct res.arrayBuffer() to bypass ReadableStream quirks if needed.
    if (attempt >= MAX_DOWNLOAD_ATTEMPTS - 1) {
      const buf = await res.arrayBuffer();
      const finalTotal = Math.max(expectedTotal, buf.byteLength);
      onBytes?.(finalTotal, finalTotal, { fromCache: false });
      return buf;
    }
    return await readResponseBufferWithProgress(res, expectedTotal, abortController, onBytes);
  } catch (err) {
    abortController.abort();
    throw err;
  }
}

export async function fetchArrayBufferWithProgress(
  url: string,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  const fallbackBytes = getKnownModelBytes(url);
  const expectedExactBytes = KNOWN_MODEL_BYTES[url];
  const cache = await openPatchCacheSafe();

  if (cache && !forceReloadNextPass) {
    try {
      const cachedRes = await cache.match(url);
      if (cachedRes && cachedRes.ok) {
        const cachedVer = cachedRes.headers.get('X-Patch-Version');
        const cachedBuf = await cachedRes.arrayBuffer();
        const sizeMatches =
          expectedExactBytes === undefined || cachedBuf.byteLength === expectedExactBytes;
        if (cachedBuf.byteLength > 0 && cachedVer === PATCH_VERSION && sizeMatches) {
          const finalTotal = Math.max(fallbackBytes, cachedBuf.byteLength);
          onBytes?.(finalTotal, finalTotal, { fromCache: true });
          return cachedBuf;
        }
        await cache.delete(url).catch(() => {});
      }
    } catch {
      // Fall through to network fetch if Cache match fails
    }
  }

  const existingInFlight = inFlightNetworkFetches.get(url);
  if (existingInFlight) {
    const buf = await existingInFlight;
    const finalTotal = Math.max(fallbackBytes, buf.byteLength);
    onBytes?.(finalTotal, finalTotal, { fromCache: true });
    return buf;
  }

  const transferPromise = (async (): Promise<ArrayBuffer> => {
    await acquireNetworkDownloadSlot();
    try {
      let lastError: unknown = null;
      for (let attempt = 0; attempt < MAX_DOWNLOAD_ATTEMPTS; attempt++) {
        try {
          const buffer = await fetchSingleAttempt(url, fallbackBytes, attempt, onBytes);
          if (cache && buffer.byteLength > 0) {
            try {
              await cache.put(
                url,
                new Response(buffer.slice(0), {
                  status: 200,
                  headers: {
                    'Content-Type': 'model/gltf-binary',
                    'Content-Length': String(buffer.byteLength),
                    'X-Patch-Version': PATCH_VERSION,
                  },
                }),
              );
            } catch {
              // Ignore cache storage quota errors so gameplay continues
            }
          }
          return buffer;
        } catch (err) {
          lastError = err;
          if (attempt < MAX_DOWNLOAD_ATTEMPTS - 1) {
            await waitMs(350 * Math.pow(2, attempt));
          }
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new Error(`ไม่สามารถดาวน์โหลดไฟล์ "${url}" ได้`);
    } finally {
      releaseNetworkDownloadSlot();
      inFlightNetworkFetches.delete(url);
    }
  })();

  inFlightNetworkFetches.set(url, transferPromise);
  return transferPromise;
}

export function parseGlbArrayBuffer(
  loader: GLTFLoader,
  buffer: ArrayBuffer,
  resourcePath = '',
): Promise<GLTF> {
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(buffer, resourcePath, resolve, reject);
  });
}
