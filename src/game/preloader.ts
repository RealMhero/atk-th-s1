import type { ComponentType } from 'react';
import type { GameHUDProps } from '../components/GameHUD';
import {
  type MapLoadSource,
  preloadAllWorldMaps,
  preloadUiAndMediaAssets,
} from '../firebase/mapService';
import {
  ALL_PRELOAD_MODEL_URLS,
  type AssetFetchMeta,
  markPatchFirstDownloadCompleted,
  ModelByteProgressTracker,
} from './assetDownloader';
import { preloadBlacksmithNpcModel } from './blacksmithNpc';
import { preloadCharacterGlbModels } from './character/glbModels';
import type { FantasyGameEngine, HudSnapshot } from './GameEngine';
import { ACTIVE_MAP_ID, type PlayerSaveData, type WorldMapData } from './mapData';
import { preloadAllMonsterGlbModels } from './monsterGlbModels';
import type { GameSettings } from './settings';
import { preloadVillageGuardModel } from './villageGuard';
import { preloadVillageNpcModels } from './villageNpcs';
import { preloadTreeGlbModel } from './world/treeModel';

export interface UnifiedPreloadResult {
  engine: FantasyGameEngine;
  GameHUDComponent: ComponentType<GameHUDProps>;
  mapData: WorldMapData;
  mapSource: MapLoadSource;
}

export interface UnifiedPreloadOptions {
  mountEl: HTMLElement;
  settings: GameSettings;
  getLatestSave: () => PlayerSaveData | null;
  onHudUpdate: (snap: HudSnapshot) => void;
  onMapLoaded?: (mapData: WorldMapData, source: MapLoadSource) => void;
  onProgress: (pct: number, label: string, loadedMb?: number, totalMb?: number) => void;
  isCancelled: () => boolean;
}

function yieldNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export async function preloadAllGameResources(
  options: UnifiedPreloadOptions,
): Promise<UnifiedPreloadResult | null> {
  const {
    mountEl,
    settings,
    getLatestSave,
    onHudUpdate,
    onMapLoaded,
    onProgress,
    isCancelled,
  } = options;

  const tracker = new ModelByteProgressTracker(ALL_PRELOAD_MODEL_URLS);
  let highestPct = 2;
  let latestLabel = 'กำลังโหลดข้อมูลแผนที่และโมเดลมอนสเตอร์ 3D ทั้งหมด...';

  const emitProgress = (label?: string) => {
    if (isCancelled()) return;
    if (label) latestLabel = label;
    const snap = tracker.getSnapshot();
    highestPct = Math.max(highestPct, Math.min(84, Math.round(3 + snap.fraction * 81)));
    onProgress(highestPct, latestLabel, snap.loadedMb, snap.totalMb);
  };

  emitProgress();

  const onBytes = (url: string, loaded: number, total: number, meta?: AssetFetchMeta) => {
    tracker.update(url, loaded, total, meta);
    emitProgress();
  };

  // Stage 1: Fetch all 4 maps, all 12 monster GLBs, hero/armor/wing/weapon GLBs, blacksmith NPC GLB, tree GLB & UI media upfront
  const [mapResult, engineMod, hudMod] = await Promise.all([
    preloadAllWorldMaps(ACTIVE_MAP_ID, (done, total, mapName) => {
      emitProgress(`โหลดข้อมูลแมพ "${mapName}" (${done}/${total}) และแพทช์ 3D...`);
    }),
    import('./GameEngine'),
    import('../components/GameHUD'),
    preloadUiAndMediaAssets(),
    preloadCharacterGlbModels((_frac, label) => {
      emitProgress(label);
    }, onBytes),
    preloadBlacksmithNpcModel((_frac, label) => {
      emitProgress(label);
    }, onBytes),
    preloadVillageNpcModels((_frac, label) => {
      emitProgress(label);
    }, onBytes),
    preloadVillageGuardModel((_frac, label) => {
      emitProgress(label);
    }, onBytes),
    preloadTreeGlbModel((loaded, total, meta) => onBytes('/models/tonmai1-v1.glb', loaded, total, meta)),
    preloadAllMonsterGlbModels(
      onBytes,
      (done, total) => {
        emitProgress(`กำลังโหลดโมเดลมอนสเตอร์และบอสทั้งหมด (${done}/${total})...`);
      },
      yieldNextFrame,
    ),
  ]);

  if (isCancelled()) return null;

  markPatchFirstDownloadCompleted();
  onMapLoaded?.(mapResult.mapData, mapResult.source);
  const fullSnap = tracker.getSnapshot();
  highestPct = Math.max(highestPct, 85);
  onProgress(highestPct, 'กำลังประกอบโลก 3D...', fullSnap.loadedMb, fullSnap.totalMb);

  // Stage 2: Frame-yielded 3D Engine construction
  const engine = await engineMod.FantasyGameEngine.createAsync(mountEl, onHudUpdate, {
    mapData: mapResult.mapData,
    initialPaused: true,
    yieldFrame: yieldNextFrame,
    isCancelled,
    onProgress: (enginePct, label) => {
      if (isCancelled()) return;
      const t = Math.min(1, Math.max(0, (enginePct - 46) / 48));
      highestPct = Math.max(highestPct, Math.min(99, Math.round(85 + t * 14)));
      onProgress(highestPct, label, fullSnap.loadedMb, fullSnap.totalMb);
    },
  });

  if (isCancelled()) {
    engine.dispose();
    return null;
  }

  engine.applySettings(settings);
  const saved = getLatestSave();
  if (saved) {
    engine.applyPlayerSave(saved);
  }

  await yieldNextFrame();
  if (isCancelled()) {
    engine.dispose();
    return null;
  }

  onProgress(100, 'โหลดข้อมูลทั้งหมดเสร็จสมบูรณ์ พร้อมเข้าสู่โลก 3D แล้ว', fullSnap.totalMb, fullSnap.totalMb);

  return {
    engine,
    GameHUDComponent: hudMod.GameHUD,
    mapData: mapResult.mapData,
    mapSource: mapResult.source,
  };
}
