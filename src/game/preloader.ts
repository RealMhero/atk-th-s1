import type { ComponentType } from 'react';
import type { GameHUDProps } from '../components/GameHUD';
import {
  type MapLoadSource,
  preloadUiAndMediaAssets,
  preloadWorldMap,
} from '../firebase/mapService';
import { preloadCharacterGlbModels } from './character/glbModels';
import type { FantasyGameEngine, HudSnapshot } from './GameEngine';
import { ACTIVE_MAP_ID, type PlayerSaveData, type WorldMapData } from './mapData';
import type { GameSettings } from './settings';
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
  onProgress: (pct: number, label: string) => void;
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

  let highestPct = 4;
  let mapPct = 0; // 0..1
  let mediaPct = 0; // 0..1
  let chunksPct = 0; // 0..1
  let modelsPct = 0; // 0..1
  let latestLabel = 'กำลังโหลดข้อมูลแผนที่ Firebase, โมเดลตัวละคร 3D และ UI พร้อมกัน...';

  const emitParallelProgress = (label?: string) => {
    if (isCancelled()) return;
    if (label) latestLabel = label;
    const combined = Math.round(4 + mapPct * 15 + mediaPct * 10 + chunksPct * 8 + modelsPct * 8);
    highestPct = Math.max(highestPct, Math.min(45, combined));
    onProgress(highestPct, latestLabel);
  };

  emitParallelProgress();

  // Stage 1: Fetch Firebase Map, GLB 3D models, UI images, and split JS chunks in parallel
  const [mapResult, engineMod, hudMod] = await Promise.all([
    preloadWorldMap(ACTIVE_MAP_ID, (rawPct, label) => {
      mapPct = Math.min(1, Math.max(0, (rawPct - 12) / 32));
      emitParallelProgress(label);
    }),
    import('./GameEngine').then((mod) => {
      chunksPct += 0.5;
      emitParallelProgress();
      return mod;
    }),
    import('../components/GameHUD').then((mod) => {
      chunksPct += 0.5;
      emitParallelProgress();
      return mod;
    }),
    preloadUiAndMediaAssets((rawPct, label) => {
      mediaPct = Math.min(1, Math.max(0, (rawPct - 46) / 26));
      emitParallelProgress(label);
    }),
    Promise.all([
      preloadCharacterGlbModels((frac, label) => {
        modelsPct = frac * 0.85;
        emitParallelProgress(label);
      }),
      preloadTreeGlbModel().then(() => {
        modelsPct = Math.max(modelsPct, 1);
        emitParallelProgress();
      }),
    ]),
  ]);

  if (isCancelled()) return null;

  onMapLoaded?.(mapResult.mapData, mapResult.source);
  highestPct = Math.max(highestPct, 45);
  onProgress(highestPct, 'กำลังประกอบโลก 3D แบบแยกเฟรมเพื่อกันเกมค้าง...');

  // Stage 2: Frame-yielded 3D Engine construction (textures -> terrain -> world -> hero -> monsters -> shader warm)
  const engine = await engineMod.FantasyGameEngine.createAsync(mountEl, onHudUpdate, {
    mapData: mapResult.mapData,
    initialPaused: true,
    yieldFrame: yieldNextFrame,
    isCancelled,
    onProgress: (enginePct, label) => {
      if (isCancelled()) return;
      highestPct = Math.max(highestPct, Math.min(94, enginePct));
      onProgress(highestPct, label);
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

  // Stage 3: Pre-warm 2 paused render passes so entering play has 0 frame hitch
  onProgress(96, 'กำลังอุ่นเฟรมเรนเดอร์และระบบสกิลล่วงหน้า...');
  await yieldNextFrame();
  await yieldNextFrame();

  if (isCancelled()) {
    engine.dispose();
    return null;
  }

  onProgress(100, 'โหลดข้อมูลทั้งหมดเสร็จสมบูรณ์ พร้อมเข้าสู่โลก 3D แล้ว');

  return {
    engine,
    GameHUDComponent: hudMod.GameHUD,
    mapData: mapResult.mapData,
    mapSource: mapResult.source,
  };
}
