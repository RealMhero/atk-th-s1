import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { GameHUD, type PortalTransitionState } from './components/GameHUD';
import { BlacksmithModal } from './components/hud/BlacksmithModal';
import { type CloudSaveStatus, HomeScreen, type PatchTelemetry } from './components/HomeScreen';
import {
  auth,
  checkFirebaseAuthDomain,
  type FirebaseAuthDomainStatus,
  formatFirebaseAuthError,
  formatFirestoreSaveError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
  testConnection,
  USE_REALTIME_DATABASE,
} from './firebase/client';
import {
  ensureInitialPlayerSave,
  getLocalOrInitialPlayerSave,
  loadWorldMapForPortal,
  type MapLoadSource,
  preloadAllWorldMaps,
  preloadUiAndMediaAssets,
  publishAllWorldMapsToFirebase,
  savePlayerProgress,
  subscribeToPlayerSave,
  subscribeToRtdbConnection,
  subscribeToWorldMap,
  writeLocalPlayerSave,
} from './firebase/mapService';
import {
  ALL_PRELOAD_MODEL_URLS,
  type AssetFetchMeta,
  bytesToMb,
  hasPatchFirstDownloadCompleted,
  inspectPatchCacheSummary,
  markPatchFirstDownloadCompleted,
  ModelByteProgressTracker,
  preparePatchCacheForVersion,
  TOTAL_KNOWN_MODEL_BYTES,
} from './game/assetDownloader';
import { preloadBlacksmithNpcModel } from './game/blacksmithNpc';
import { preloadCharacterGlbModels } from './game/character/glbModels';
import { preloadVillageGuardModel } from './game/villageGuard';
import { preloadVillageNpcModels } from './game/villageNpcs';
import { preloadAllMonsterGlbModels } from './game/monsterGlbModels';
import { preloadTreeGlbModel } from './game/world/treeModel';
import type { WeaponMode } from './game/character';
import { type BagItemId, DEFAULT_INVENTORY } from './game/inventory';
import {
  type AtmosphereMode,
  type CameraPreset,
  type ExtractStonesResult,
  FantasyGameEngine,
  type HudSnapshot,
  type UpgradeGearResult,
} from './game/GameEngine';
import {
  ACTIVE_MAP_ID,
  getFallbackWorldMap,
  type PlayerSaveData,
  type PortalDef,
  VILLAGE_MAP_ID,
  type WorldMapData,
} from './game/mapData';
import {
  type GameSettings,
  loadGameSettings,
  type PlayerPreferences,
  sanitizePlayerPreferences,
  saveGameSettings,
  savePlayerPreferences,
} from './game/settings';
import { RotateCw, Smartphone } from 'lucide-react';
import type { ChatChannel, ChatMessage } from './shared/multiplayer';
import {
  type ArmorSetTier,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  DEFAULT_EQUIPPED_GEAR,
  type GearPieceSlot,
  type GearSlotTier,
  type UpgradeStoneType,
} from './game/progression';
import type { SkillSlot } from './game/skills';

const INITIAL_HUD: HudSnapshot = {
  locomotion: 'idle',
  speedMps: 0,
  manaHits: 0,
  monstersSlain: 0,
  bossesSlain: 0,
  highestDamage: 0,
  playerHp: 100,
  playerMaxHp: 100,
  playerLevel: 1,
  playerExp: 0,
  playerExpToNext: 95,
  playerAtk: 10,
  playerDef: 4,
  levelUpFlash: false,
  zoomMultiplier: 1.0,
  boss: {
    alive: false,
    name: 'ไม่มีบอสในเขตปลอดภัย',
    level: 0,
    hp: 0,
    maxHp: 1,
    nextSpawnSec: 0,
    distanceM: 0,
  },
  lockedTarget: {
    active: false,
    name: '',
    level: 0,
    hp: 0,
    maxHp: 1,
    distanceM: 0,
    isBoss: false,
    kind: 'lv3_deer',
  },
  hasLockedTarget: false,
  autoAttackActive: false,
  damagePopups: [],
  hurtFlash: 0,
  comboStep: 0,
  weaponMode: 'sword',
  armorEquipped: true,
  equippedSet: 'lv1',
  equippedGear: { ...DEFAULT_EQUIPPED_GEAR },
  weaponUpgradeTier: 0,
  armorButterflyTier: 0,
  recentLootPopup: null,
  isAirborne: false,
  isSliding: false,
  isPlunging: false,
  isTransformed: false,
  isTransforming: false,
  isDead: false,
  canRespawn: false,
  coords: { x: 0, z: 12 },
  skillKit: 'normal_sword',
  skillCooldowns: [0, 0, 0, 0],
  skillMaxCooldowns: [2.5, 4.5, 6.0, 10.0],
  activeSkillActive: false,
  currentMapId: ACTIVE_MAP_ID,
  currentMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  nearbyPortal: null,
  nearbyBlacksmith: false,
  nearbyShopNpc: false,
  mining: {
    nearbyOreId: null,
    nearbyOreName: null,
    active: false,
    autoMode: false,
    progress: 0,
    durationSec: 5,
    hasActiveGlove: false,
    gloveDurability: 0,
    toast: null,
  },
  inventory: {
    ...DEFAULT_INVENTORY,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    pieceCounts: createInitialPieceCounts(1),
    gearUpgradeLevels: createInitialUpgradeLevels(),
  },
  onlineCount: 1,
  wsConnected: false,
  perf: {
    fps: 60,
    frameMs: 16.7,
    renderPassMs: 2.0,
    gpuMs: null,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    shadowMapRes: 1024,
    shadowsEnabled: true,
    lightsCount: 3,
    dpr: 1,
    grass: {
      enabled: true,
      totalTufts: 0,
      visibleTufts: 0,
      nearTufts: 0,
      farTufts: 0,
      culledTufts: 0,
      visibleChunks: 0,
      totalChunks: 0,
      grassDrawCalls: 0,
      grassTriangles: 0,
      cullDistanceM: 48,
      lodDistanceM: 22,
    },
  },
};

const IDLE_PORTAL_TRANSITION: PortalTransitionState = {
  active: false,
  targetMapId: ACTIVE_MAP_ID,
  targetMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  targetBiome: getFallbackWorldMap(ACTIVE_MAP_ID).biome,
  progressPct: 0,
  statusLabel: '',
};

const yieldToBrowserFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FantasyGameEngine | null>(null);
  const mapWarpBusyRef = useRef(false);
  const appliedSaveUidRef = useRef<string | null>(null);
  const forceRepatchRef = useRef(false);
  const lastSavedDigestRef = useRef('');
  const lastSaveWriteMsRef = useRef(0);
  const autoFsAttemptedRef = useRef(false);
  const lastSavedCountersRef = useRef<{
    level: number;
    bossesSlain: number;
    monstersSlain: number;
    mapId: string;
    posX: number;
    posZ: number;
  }>({
    level: 1,
    bossesSlain: 0,
    monstersSlain: 0,
    mapId: ACTIVE_MAP_ID,
    posX: 0,
    posZ: 14,
  });

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authDomainStatus, setAuthDomainStatus] = useState<FirebaseAuthDomainStatus | null>(null);
  const [saveStatus, setSaveStatus] = useState<CloudSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [publishingMap, setPublishingMap] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [screen, setScreen] = useState<'home' | 'playing'>('home');
  const [mapData, setMapData] = useState<WorldMapData | null>(null);
  const [mapSource, setMapSource] = useState<MapLoadSource | null>(null);
  const [preloadPct, setPreloadPct] = useState(0);
  const [preloadLabel, setPreloadLabel] = useState('กำลังตรวจสอบบัญชี Firebase...');
  const [preloadLoadedMb, setPreloadLoadedMb] = useState(0);
  const [preloadTotalMb, setPreloadTotalMb] = useState(() => bytesToMb(TOTAL_KNOWN_MODEL_BYTES));
  const [patchTelemetry, setPatchTelemetry] = useState<PatchTelemetry>(() => ({
    activeFileLabel: null,
    completedFiles: 0,
    totalFiles: ALL_PRELOAD_MODEL_URLS.length,
    speedMbps: 0,
    isCachedMode: hasPatchFirstDownloadCompleted(),
    isOverwriteMode: false,
    cacheHits: 0,
    networkFiles: 0,
  }));
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootRetryKey, setBootRetryKey] = useState(0);
  const [engineReady, setEngineReady] = useState(false);

  const [playerSave, setPlayerSave] = useState<PlayerSaveData | null>(null);
  const playerSaveRef = useRef<PlayerSaveData | null>(null);
  useEffect(() => {
    playerSaveRef.current = playerSave;
  }, [playerSave]);

  const [portalTransition, setPortalTransition] = useState<PortalTransitionState>(
    IDLE_PORTAL_TRANSITION,
  );

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('standard');
  const [atmosphere, setAtmosphere] = useState<AtmosphereMode>('day');
  const armorEquippedRef = useRef(true);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [entryPromptOpen, setEntryPromptOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());
  const prefsRef = useRef<PlayerPreferences>({
    cameraPreset: 'standard',
    atmosphere: 'day',
    muted: false,
    quality: settings.quality,
    targetFps: settings.targetFps,
    hdrEnabled: settings.hdrEnabled,
    freezeScenery: settings.freezeScenery,
    showProfiler: settings.showProfiler,
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [portraitBlocked, setPortraitBlocked] = useState(false);
  const [mapPreparing, setMapPreparing] = useState(false);
  const [blacksmithOpen, setBlacksmithOpen] = useState(false);
  const [shopOpenCounter, setShopOpenCounter] = useState(0);

  useEffect(() => {
    armorEquippedRef.current = hud.armorEquipped;
  }, [hud.armorEquipped]);

  // Verify Firebase connection & authorized domain status once at startup
  useEffect(() => {
    void testConnection();
    void checkFirebaseAuthDomain().then(setAuthDomainStatus);
  }, []);

  // Optional RTDB connection monitor if configured
  useEffect(() => {
    if (!USE_REALTIME_DATABASE) return;
    return subscribeToRtdbConnection((connected) => {
      if (!connected) {
        setSaveStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }
    });
  }, []);

  // Persist UI/camera/audio/graphics preferences locally and keep prefsRef fresh
  useEffect(() => {
    const nextPrefs: PlayerPreferences = {
      cameraPreset,
      atmosphere,
      muted,
      quality: settings.quality,
      targetFps: settings.targetFps,
      hdrEnabled: settings.hdrEnabled,
      freezeScenery: settings.freezeScenery,
      showProfiler: settings.showProfiler,
    };
    prefsRef.current = nextPrefs;
    if (user?.uid) {
      savePlayerPreferences(user.uid, nextPrefs);
    }
  }, [cameraPreset, atmosphere, muted, settings, user?.uid]);

  // Firebase Auth listener & Cloud playerSaves/{uid} hydration
  useEffect(() => {
    let unsubSave: (() => void) | null = null;
    let activeUid: string | null = null;

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      unsubSave?.();
      unsubSave = null;

      setUser(nextUser);
      setAuthLoading(false);
      setAuthError(null);

      if (!nextUser) {
        activeUid = null;
        appliedSaveUidRef.current = null;
        lastSavedDigestRef.current = '';
        setPlayerSave(null);
        setSaveStatus('idle');
        setSaveErrorMessage(null);
        setScreen('home');
        setEngineReady(false);
        setPreloadPct(0);
        setPreloadLabel('กรุณาเข้าสู่ระบบ Firebase ก่อนโหลดแพทช์');
        engineRef.current?.dispose();
        engineRef.current = null;
        return;
      }

      activeUid = nextUser.uid;
      const localDraft = getLocalOrInitialPlayerSave(nextUser);
      setPlayerSave(localDraft);

      void ensureInitialPlayerSave(nextUser)
        .then((cloudSave) => {
          if (activeUid !== nextUser.uid) return;
          setPlayerSave(cloudSave);
          setSaveStatus('saved');
          setLastSavedAt(Date.now());
          setSaveErrorMessage(null);
        })
        .catch((err) => {
          if (activeUid !== nextUser.uid) return;
          setSaveStatus('error');
          setSaveErrorMessage(formatFirestoreSaveError(err, 'ไม่สามารถโหลดเซฟจาก Firebase'));
        });

      unsubSave = subscribeToPlayerSave(nextUser, (remoteSave) => {
        if (activeUid !== nextUser.uid) return;
        setPlayerSave(remoteSave);
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
      });
    });

    return () => {
      unsubSave?.();
      unsubAuth();
    };
  }, []);

  const flushPlayerProgress = useCallback(
    async (force = false): Promise<boolean> => {
      const activeUser = auth.currentUser;
      const engine = engineRef.current;
      if (!activeUser || !engine) return false;

      const fallbackName =
        playerSaveRef.current?.displayName || activeUser.displayName || 'อัศวินแห่งเอเธอร์';
      const snap = engine.getPlayerSaveSnapshot(
        activeUser.uid,
        fallbackName,
        prefsRef.current,
      );

      const gearDigest = JSON.stringify(snap.equippedGear ?? {});
      const setsDigest = JSON.stringify(snap.setCounts ?? {});
      const piecesDigest = JSON.stringify(snap.pieceCounts ?? {});
      const upgradesDigest = JSON.stringify(snap.gearUpgradeLevels ?? {});
      const prefsDigest = JSON.stringify(snap.preferences ?? {});
      const digest = `${snap.displayName}|${snap.level}|${snap.exp}|${snap.monstersSlain}|${snap.bossesSlain}|${snap.manaHits}|${snap.highestDamage}|${snap.gold}|${snap.hpPotions}|${snap.expPotions}|${snap.divineElixirs}|${snap.warpScrolls}|${snap.manaShards}|${snap.ancientKeys}|${snap.magicScrolls}|${snap.beastTrophies}|${snap.bossCores}|${snap.crystalSeals}|${snap.upgradeStonesNormal}|${snap.upgradeStonesHigh}|${snap.upgradeStonesSuper}|${snap.miningGloves}|${snap.miningGloveDurability}|${setsDigest}|${snap.equippedSet}|${snap.armorEquipped}|${snap.weaponMode}|${snap.isTransformed ? 1 : 0}|${prefsDigest}|${gearDigest}|${piecesDigest}|${upgradesDigest}|${snap.lastMapId}|${snap.lastPosX}|${snap.lastPosZ}|${snap.lastYaw}|${snap.playerHp}`;
      if (!force && digest === lastSavedDigestRef.current) return true;

      const now = Date.now();
      const prev = lastSavedCountersRef.current;
      const movedDist = Math.hypot(snap.lastPosX - prev.posX, snap.lastPosZ - prev.posZ);
      const majorMilestone =
        force ||
        snap.level > prev.level ||
        snap.bossesSlain > prev.bossesSlain ||
        snap.lastMapId !== prev.mapId ||
        snap.playerHp <= 0;

      if (!majorMilestone && now - lastSaveWriteMsRef.current < (movedDist >= 4 ? 3000 : 6000)) {
        return false;
      }

      lastSaveWriteMsRef.current = now;
      writeLocalPlayerSave(snap);
      setPlayerSave(snap);
      lastSavedDigestRef.current = digest;
      lastSavedCountersRef.current = {
        level: snap.level,
        bossesSlain: snap.bossesSlain,
        monstersSlain: snap.monstersSlain,
        mapId: snap.lastMapId,
        posX: snap.lastPosX,
        posZ: snap.lastPosZ,
      };

      setSaveStatus('saving');
      try {
        await savePlayerProgress(snap);
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
        return true;
      } catch (err) {
        setSaveStatus('error');
        setSaveErrorMessage(formatFirestoreSaveError(err, 'ซิงค์เซฟขึ้น Firebase ไม่สำเร็จ'));
        return false;
      }
    },
    [],
  );

  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignInEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleRegisterEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await registerWithEmail(email, password, displayName);
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [],
  );

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await flushPlayerProgress(true);
      await signOutAccount();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [flushPlayerProgress]);

  const handleSyncSaveNow = useCallback(async () => {
    if (engineRef.current) {
      await flushPlayerProgress(true);
    } else if (user) {
      setSaveStatus('saving');
      try {
        const refreshed = await ensureInitialPlayerSave(user);
        setPlayerSave(refreshed);
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
      } catch (err) {
        setSaveStatus('error');
        setSaveErrorMessage(formatFirestoreSaveError(err, 'ไม่สามารถซิงค์เซฟได้'));
      }
    }
  }, [flushPlayerProgress, user]);

  const handlePublishMap = useCallback(async () => {
    setPublishingMap(true);
    setPublishResult(null);
    try {
      const published = await publishAllWorldMapsToFirebase();
      setPublishResult(`อัปโหลดครบ ${published.length} แมพแล้ว`);
    } catch (err) {
      setPublishResult(formatFirestoreSaveError(err, 'อัปโหลดแมพไม่สำเร็จ'));
    } finally {
      setPublishingMap(false);
    }
  }, []);

  const handleRetryBoot = useCallback(() => {
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังเริ่มต้นโหลดแพทช์ใหม่อีกครั้ง...');
    setBootRetryKey((k) => k + 1);
  }, []);

  const handleForceRepatch = useCallback(() => {
    forceRepatchRef.current = true;
    appliedSaveUidRef.current = null;
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังล้างแคชเก่าและอัพเดทแพทช์ทับไฟล์เดิม 100%...');
    setBootRetryKey((k) => k + 1);
  }, []);

  // Post-Login Patch Download & 100% Overwrite -> Build 3D World Ready on HomeScreen
  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const boot = async () => {
      try {
        setBootError(null);
        setEngineReady(false);
        setPreloadPct(2);
        setPreloadLabel('กำลังตรวจสอบเวอร์ชันแพทช์และแคชไฟล์เกม...');

        const forceRepatch = forceRepatchRef.current;
        forceRepatchRef.current = false;
        const { isOverwriteUpdate: isOverwrite } = await preparePatchCacheForVersion(forceRepatch);
        if (cancelled) return;

        const saveSnapshot = playerSaveRef.current;
        const startMapId =
          saveSnapshot && saveSnapshot.playerHp <= 0
            ? VILLAGE_MAP_ID
            : saveSnapshot?.lastMapId || VILLAGE_MAP_ID;

        const cacheSummary = await inspectPatchCacheSummary();
        if (cancelled) return;

        const tracker = new ModelByteProgressTracker(ALL_PRELOAD_MODEL_URLS);
        let highestPct = 2;
        let activeStageLabel = isOverwrite
          ? 'พบแพทช์ใหม่ · กำลังดาวน์โหลดทับไฟล์เดิม 100%...'
          : cacheSummary.allCached
            ? 'ตรวจพบแคชแพทช์ล่าสุดในเครื่อง กำลังโหลดจากแคช...'
            : 'กำลังดาวน์โหลดไฟล์แพทช์และโมเดล 3D เข้าเครื่อง...';
        let lastUiFlushAt = 0;

        const flushProgress = (force = false) => {
          if (cancelled) return;
          const now = performance.now();
          if (!force && now - lastUiFlushAt < 50) return;
          lastUiFlushAt = now;
          const snap = tracker.getSnapshot();
          highestPct = Math.max(highestPct, Math.min(84, Math.round(3 + snap.fraction * 81)));
          const cachedMode =
            !isOverwrite && snap.networkFiles === 0 && (cacheSummary.allCached || snap.cacheHits > 0);
          setPreloadLoadedMb(snap.loadedMb);
          setPreloadTotalMb(snap.totalMb);
          setPreloadPct(highestPct);
          setPreloadLabel(activeStageLabel);
          setPatchTelemetry({
            activeFileLabel: snap.activeFileLabel,
            completedFiles: snap.completedFiles,
            totalFiles: snap.totalFiles,
            speedMbps: snap.speedMbps,
            isCachedMode: cachedMode,
            isOverwriteMode: isOverwrite,
            cacheHits: snap.cacheHits,
            networkFiles: snap.networkFiles,
          });
        };

        const onModelBytes = (
          url: string,
          loaded: number,
          total: number,
          meta?: AssetFetchMeta,
        ) => {
          tracker.update(url, loaded, total, meta);
          flushProgress(false);
        };

        flushProgress(true);

        const [preloaded] = await Promise.all([
          preloadAllWorldMaps(startMapId, (done, total, mapName) => {
            if (!cancelled) {
              activeStageLabel = `โหลดข้อมูลแมพ "${mapName}" (${done}/${total})...`;
              flushProgress(true);
            }
          }),
          preloadUiAndMediaAssets((_pct, label) => {
            if (!cancelled && tracker.getSnapshot().activeFileLabel === null) {
              activeStageLabel = label;
              flushProgress(false);
            }
          }, isOverwrite),
          preloadCharacterGlbModels((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes),
          preloadBlacksmithNpcModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes),
          preloadVillageGuardModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes),
          preloadVillageNpcModels((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes),
          preloadTreeGlbModel((loaded, total, meta) =>
            onModelBytes('/models/tonmai1-v1.glb', loaded, total, meta),
          ),
          preloadAllMonsterGlbModels(
            onModelBytes,
            (done, total, file) => {
              if (!cancelled) {
                activeStageLabel = `โหลดโมเดลมอนสเตอร์และบอส (${done}/${total}) · ${file}`;
                flushProgress(true);
              }
            },
            yieldToBrowserFrame,
          ),
        ]);

        if (cancelled) return;
        markPatchFirstDownloadCompleted();
        setMapData(preloaded.mapData);
        setMapSource(preloaded.source);
        const fullSnap = tracker.getSnapshot();
        setPreloadLoadedMb(fullSnap.loadedMb);
        setPreloadTotalMb(fullSnap.totalMb);
        highestPct = Math.max(highestPct, 85);
        setPreloadPct(highestPct);
        setPreloadLabel(`กำลังประกอบโลก 3D "${preloaded.mapData.name}"...`);
        setPatchTelemetry({
          activeFileLabel: null,
          completedFiles: fullSnap.completedFiles,
          totalFiles: fullSnap.totalFiles,
          speedMbps: 0,
          isCachedMode:
            !isOverwrite &&
            fullSnap.networkFiles === 0 &&
            (cacheSummary.allCached || fullSnap.cacheHits > 0),
          isOverwriteMode: isOverwrite,
          cacheHits: fullSnap.cacheHits,
          networkFiles: fullSnap.networkFiles,
        });

        const host = canvasHostRef.current;
        if (!host) return;

        const engine = await FantasyGameEngine.createAsync(host, setHud, {
          mapData: preloaded.mapData,
          initialPaused: true,
          yieldFrame: yieldToBrowserFrame,
          onProgress: (rawEnginePct, label) => {
            if (!cancelled) {
              const t = Math.min(1, Math.max(0, (rawEnginePct - 46) / 48));
              highestPct = Math.max(highestPct, Math.min(99, Math.round(85 + t * 14)));
              setPreloadPct(highestPct);
              setPreloadLabel(label);
            }
          },
          isCancelled: () => cancelled,
        });

        if (cancelled) {
          engine.dispose();
          return;
        }

        engine.applySettings(settings);
        engine.setOnChatUpdate(setChatMessages);
        engineRef.current = engine;
        setPreloadPct(100);
        setPreloadLabel(`อัพเดทแพทช์เสร็จสมบูรณ์ 100% · พร้อมเข้าสู่โลก ${preloaded.mapData.name}`);
        setEngineReady(true);
      } catch (err) {
        console.error('Engine bootstrap error:', err);
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'ไม่สามารถโหลดแพทช์เกมได้');
          setPreloadLabel('โหลดแพทช์ไม่สำเร็จ กรุณากดลองใหม่อีกครั้ง');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [user?.uid, bootRetryKey]);

  // Sync engine settings when user updates preferences
  useEffect(() => {
    saveGameSettings(settings);
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Real-Time Subscription to Active World Map
  const activeMapId = mapData?.mapId ?? ACTIVE_MAP_ID;
  useEffect(() => {
    const unsubMap = subscribeToWorldMap(activeMapId, (remoteMap, source) => {
      setMapData(remoteMap);
      setMapSource(source);
    });
    return () => {
      unsubMap();
    };
  }, [activeMapId]);

  // Hydrate cloud save preferences & prepare target map on HomeScreen (stays on HomeScreen until user clicks "เข้าสู่เกม")
  useEffect(() => {
    const engine = engineRef.current;
    if (!engineReady || !engine || !user || !playerSave) return;
    if (appliedSaveUidRef.current === user.uid || mapWarpBusyRef.current) return;

    appliedSaveUidRef.current = user.uid;

    const diedBeforeClose = playerSave.playerHp <= 0;
    const targetMapId = diedBeforeClose ? VILLAGE_MAP_ID : (playerSave.lastMapId || VILLAGE_MAP_ID);
    const currentEngineMap = engine.getCurrentMapId();

    lastSavedCountersRef.current = {
      level: playerSave.level,
      bossesSlain: playerSave.bossesSlain,
      monstersSlain: playerSave.monstersSlain,
      mapId: targetMapId,
      posX: playerSave.lastPosX,
      posZ: playerSave.lastPosZ,
    };

    const prefs = sanitizePlayerPreferences(playerSave.preferences, user.uid);
    prefsRef.current = prefs;
    const restoredSettings: GameSettings = {
      quality: prefs.quality,
      targetFps: prefs.targetFps,
      hdrEnabled: prefs.hdrEnabled,
      freezeScenery: prefs.freezeScenery,
      showProfiler: prefs.showProfiler,
    };
    setSettings(restoredSettings);
    engine.applySettings(restoredSettings);

    setCameraPreset(prefs.cameraPreset);
    engine.setCameraPreset(prefs.cameraPreset);

    setAtmosphere(prefs.atmosphere);
    engine.setAtmosphere(prefs.atmosphere);

    setMuted(prefs.muted);
    engine.sound.muted = prefs.muted;

    if (targetMapId !== currentEngineMap) {
      mapWarpBusyRef.current = true;
      setMapPreparing(true);
      void (async () => {
        try {
          const loaded = await loadWorldMapForPortal(targetMapId, (pct, label) => {
            setPreloadPct(pct);
            setPreloadLabel(label);
          });
          setMapData(loaded.mapData);
          setMapSource(loaded.source);
          const spawnTarget = diedBeforeClose
            ? loaded.mapData.playerSpawn
            : { x: playerSave.lastPosX, z: playerSave.lastPosZ, yaw: playerSave.lastYaw };
          await engine.transitionToMap(loaded.mapData, spawnTarget, yieldToBrowserFrame, (pct, label) => {
            setPreloadPct(pct);
            setPreloadLabel(label);
          });
          engine.applyPlayerSave(playerSave, !diedBeforeClose);
          if (diedBeforeClose) {
            engine.completeVillageRespawn();
            void flushPlayerProgress(true);
          }
          engine.setPaused(true);
          setPreloadPct(100);
          setPreloadLabel(`แพทช์และการเชื่อมต่อ Firebase พร้อมแล้ว · กด "เข้าสู่เกม"`);
        } finally {
          mapWarpBusyRef.current = false;
          setMapPreparing(false);
        }
      })();
    } else {
      engine.applyPlayerSave(playerSave, !diedBeforeClose);
      if (diedBeforeClose) {
        engine.respawnPlayer();
        void flushPlayerProgress(true);
      }
      engine.setPaused(true);
    }
  }, [engineReady, user, playerSave, flushPlayerProgress]);

  // Real-time autosave when gameplay stats, equipment, or position change + save on tab hide/leave
  useEffect(() => {
    if (screen !== 'playing') return;
    void flushPlayerProgress(false);
  }, [
    screen,
    hud.playerLevel,
    hud.playerExp,
    hud.playerHp,
    hud.monstersSlain,
    hud.bossesSlain,
    hud.manaHits,
    hud.highestDamage,
    hud.currentMapId,
    hud.coords.x,
    hud.coords.z,
    hud.inventory.gold,
    hud.inventory.hpPotions,
    hud.inventory.expPotions,
    hud.inventory.divineElixirs,
    hud.inventory.warpScrolls,
    hud.inventory.manaShards,
    hud.inventory.ancientKeys,
    hud.inventory.magicScrolls,
    hud.inventory.beastTrophies,
    hud.inventory.bossCores,
    hud.inventory.crystalSeals,
    hud.inventory.upgradeStonesNormal,
    hud.inventory.upgradeStonesHigh,
    hud.inventory.upgradeStonesSuper,
    hud.inventory.miningGloves,
    hud.inventory.miningGloveDurability,
    hud.inventory.setCounts,
    hud.inventory.pieceCounts,
    hud.inventory.gearUpgradeLevels,
    hud.equippedSet,
    hud.equippedGear,
    hud.armorEquipped,
    hud.weaponMode,
    hud.isTransformed,
    cameraPreset,
    atmosphere,
    muted,
    settings,
    flushPlayerProgress,
  ]);

  useEffect(() => {
    const handleBeforeLeave = () => {
      void flushPlayerProgress(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void flushPlayerProgress(true);
      }
    };
    window.addEventListener('pagehide', handleBeforeLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleBeforeLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPlayerProgress]);

  // Handle Portal Warp with Map Scene Loading Overlay & Steady Bottom Progress Bar
  const handlePortalWarp = useCallback(
    async (portal: PortalDef) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) return;
      mapWarpBusyRef.current = true;

      const targetMeta = getFallbackWorldMap(portal.targetMapId);
      setPortalTransition({
        active: true,
        targetMapId: portal.targetMapId,
        targetMapName: portal.label || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 8,
        statusLabel: `กำลังเตรียมเปิดประตูวาปสู่ "${portal.label || targetMeta.name}"...`,
      });

      try {
        const res = await loadWorldMapForPortal(portal.targetMapId, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          { x: portal.spawnX, z: portal.spawnZ, yaw: portal.spawnYaw },
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Portal transition failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    },
    [flushPlayerProgress],
  );

  // On Death Respawn -> Always Return to Starter Safe Village (หมู่บ้านสเตมิน่า)
  const handleRespawn = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.respawnPlayer();
      void flushPlayerProgress(true);
      return;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 12,
      statusLabel: `กำลังนำอัศวินกลับไปฟื้นคืนพลังที่ "${villageMeta.name}"...`,
    });

    try {
      const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
        setPortalTransition((prev) => ({
          ...prev,
          progressPct: pct,
          statusLabel,
        }));
      });
      setMapData(res.mapData);
      setMapSource(res.source);

      await engine.transitionToMap(
        res.mapData,
        res.mapData.playerSpawn,
        yieldToBrowserFrame,
        (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            targetMapId: res.mapData.mapId,
            targetMapName: res.mapData.name,
            targetBiome: res.mapData.biome,
            progressPct: pct,
            statusLabel,
          }));
        },
      );
      engine.completeVillageRespawn();
      void flushPlayerProgress(true);
    } catch (err) {
      console.error('Village respawn warp failed:', err);
      engine.respawnPlayer();
    } finally {
      setTimeout(() => {
        setPortalTransition(IDLE_PORTAL_TRANSITION);
        mapWarpBusyRef.current = false;
      }, 280);
    }
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnPortalEnter((portal) => {
      void handlePortalWarp(portal);
    });
  }, [handlePortalWarp, engineReady]);

  const handleOpenBlacksmith = useCallback(() => {
    engineRef.current?.setPaused(true);
    setBlacksmithOpen(true);
  }, []);

  const handleCloseBlacksmith = useCallback(() => {
    setBlacksmithOpen(false);
    engineRef.current?.setPaused(false);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnBlacksmithInteract(() => {
      handleOpenBlacksmith();
    });
    return () => {
      engineRef.current?.setOnBlacksmithInteract(undefined);
    };
  }, [handleOpenBlacksmith, engineReady]);

  const handleOpenShop = useCallback(() => {
    setBlacksmithOpen(false);
    setShopOpenCounter((n) => n + 1);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnShopInteract(() => {
      handleOpenShop();
    });
    return () => {
      engineRef.current?.setOnShopInteract(undefined);
    };
  }, [handleOpenShop, engineReady]);

  const handleWarpToVillage = useCallback((): boolean => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return false;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.resetCharacterPosition();
      void flushPlayerProgress(true);
      return true;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 14,
      statusLabel: `กำลังใช้ใบวาร์ปกลับสู่ "${villageMeta.name}"...`,
    });

    void (async () => {
      try {
        const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          res.mapData.playerSpawn,
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Warp scroll failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    })();

    return true;
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnWarpToVillage(handleWarpToVillage);
    return () => {
      engineRef.current?.setOnWarpToVillage(undefined);
    };
  }, [handleWarpToVillage, engineReady]);

  // Fullscreen status sync
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const requestLandscapeFullscreenAuto = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe/browser policies
    }
    try {
      const orientation = window.screen?.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock requires fullscreen + mobile browser support
    }
  }, []);

  const enterLandscapeFullscreen = useCallback(async () => {
    await requestLandscapeFullscreenAuto();
    setEntryPromptOpen(false);
  }, [requestLandscapeFullscreenAuto]);

  // Enforce landscape orientation ONLY during active gameplay (Login/Patch screen displays in portrait)
  useEffect(() => {
    const checkOrientation = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      const shouldRequireRotate = screen === 'playing' && h > w && (isTouch || w < 760);
      setPortraitBlocked(shouldRequireRotate);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, [screen]);

  // Fallback first-pointer auto landscape fullscreen during gameplay only
  useEffect(() => {
    if (screen !== 'playing' || isFullscreen || autoFsAttemptedRef.current) return;
    const onFirstPointer = () => {
      autoFsAttemptedRef.current = true;
      void requestLandscapeFullscreenAuto();
    };
    window.addEventListener('pointerdown', onFirstPointer, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstPointer);
  }, [screen, isFullscreen, requestLandscapeFullscreenAuto]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await requestLandscapeFullscreenAuto();
      }
    } catch {
      // Ignore fullscreen denial in embedded iframes
    }
  }, [requestLandscapeFullscreenAuto]);

  const handleStartGame = useCallback(() => {
    const activeSave = playerSaveRef.current;
    if (!engineReady || !engineRef.current || !user || !activeSave || mapWarpBusyRef.current) return;
    appliedSaveUidRef.current = user.uid;
    engineRef.current.applyPlayerSave(activeSave, activeSave.playerHp > 0);
    engineRef.current.connectOnline(activeSave.displayName || user.displayName || 'Knight');
    engineRef.current.startGameplay();
    setScreen('playing');
    setEntryPromptOpen(false);
    autoFsAttemptedRef.current = false;
    void requestLandscapeFullscreenAuto();
  }, [engineReady, user, requestLandscapeFullscreenAuto]);

  // HUD Callbacks
  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickInput(x, y);
  }, []);
  const handlePunch = useCallback(() => engineRef.current?.triggerAttack(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleSlide = useCallback(() => engineRef.current?.triggerSlide(), []);
  const handleToggleTransform = useCallback(() => {
    engineRef.current?.triggerTransform();
  }, []);
  const handleSkillTrigger = useCallback((slot: SkillSlot) => engineRef.current?.triggerSkill(slot), []);
  const handleUseQuickPotion = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const ok = engine.useInventoryItem('hp_potion') || engine.useInventoryItem('divine_elixir');
    if (ok) void flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleSendChat = useCallback((channel: ChatChannel, text: string) => {
    engineRef.current?.sendChat(channel, text);
  }, []);
  const handleCameraPresetChange = useCallback(
    (preset: CameraPreset) => {
      setCameraPreset(preset);
      engineRef.current?.setCameraPreset(preset);
      prefsRef.current = { ...prefsRef.current, cameraPreset: preset };
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleZoomStep = useCallback((delta: number) => engineRef.current?.adjustZoomMultiplier(delta), []);
  const handleSetZoom = useCallback((mult: number) => engineRef.current?.setZoomMultiplier(mult), []);
  const handleAtmosphereChange = useCallback(
    (mode: AtmosphereMode) => {
      setAtmosphere(mode);
      engineRef.current?.setAtmosphere(mode);
      prefsRef.current = { ...prefsRef.current, atmosphere: mode };
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleToggleArmor = useCallback(() => {
    const next = !armorEquippedRef.current;
    engineRef.current?.setArmorEquipped(next);
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleEquipArmorSet = useCallback(
    (tier: ArmorSetTier): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipArmorSet(tier) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleEquipGearPiece = useCallback(
    (piece: GearPieceSlot, tier: GearSlotTier): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipGearPiece(piece, tier) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleWeaponModeChange = useCallback(
    (mode: WeaponMode) => {
      engineRef.current?.setWeaponMode(mode);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleUseItem = useCallback(
    (itemId: BagItemId) => {
      const ok = engineRef.current?.useInventoryItem(itemId) ?? false;
      if (ok) {
        void flushPlayerProgress(true);
      }
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopItem = useCallback(
    (itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves') => {
      const ok = engineRef.current?.buyShopItem(itemId, 1) ?? false;
      if (ok) void flushPlayerProgress(true);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopGear = useCallback(
    (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => {
      const res = engineRef.current?.buyShopGear(tier, target) ?? {
        ok: false,
        message: 'ยังไม่พร้อมซื้อสินค้า',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleExtractStones = useCallback(
    (kind: UpgradeStoneType, batchCount = 1): ExtractStonesResult => {
      const res = engineRef.current?.extractUpgradeStones(kind, batchCount) ?? {
        ok: false,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        message: 'ไม่พบโรงตีเหล็ก',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUpgradeGear = useCallback(
    (tier: ArmorSetTier, piece: GearPieceSlot, stoneType: UpgradeStoneType): UpgradeGearResult => {
      const res = engineRef.current?.upgradeGearItem(tier, piece, stoneType) ?? {
        ok: false,
        message: 'ไม่พบแท่นอัพเกรด',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleStartMining = useCallback(() => {
    engineRef.current?.startMining(false);
  }, []);
  const handleToggleAutoMining = useCallback(() => {
    engineRef.current?.toggleAutoMining();
  }, []);
  const handleSellInventoryItem = useCallback(
    (itemId: BagItemId, sellAll = false) => {
      const ok = engineRef.current?.sellInventoryItem(itemId, sellAll) ?? false;
      if (ok) void flushPlayerProgress(true);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (engineRef.current) {
        engineRef.current.sound.muted = next;
      }
      prefsRef.current = { ...prefsRef.current, muted: next };
      void flushPlayerProgress(true);
      return next;
    });
  }, [flushPlayerProgress]);
  const handleSettingsChange = useCallback(
    (updater: React.SetStateAction<GameSettings>) => {
      setSettings((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        prefsRef.current = {
          ...prefsRef.current,
          quality: next.quality,
          targetFps: next.targetFps,
          hdrEnabled: next.hdrEnabled,
          freezeScenery: next.freezeScenery,
          showProfiler: next.showProfiler,
        };
        void flushPlayerProgress(true);
        return next;
      });
    },
    [flushPlayerProgress],
  );
  const handleDismissEntryPrompt = useCallback(() => setEntryPromptOpen(false), []);
  const handleSetGrassCullDistance = useCallback(
    (m: number) => engineRef.current?.setGrassCullDistance(m),
    [],
  );
  const handleSetGrassLodDistance = useCallback(
    (m: number) => engineRef.current?.setGrassLodDistance(m),
    [],
  );
  const handleSetGrassEnabled = useCallback(
    (on: boolean) => engineRef.current?.setGrassEnabled(on),
    [],
  );

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#07090e]">
      {/* Live 3D Three.js Viewport */}
      <div
        ref={canvasHostRef}
        className="h-full w-full"
        aria-label="พื้นที่เล่นเกม 3D Aetherknight"
      />

      {/* Firebase Auth Gate & Post-Login Patch Download / Entry Screen */}
      {screen === 'home' && (
        <HomeScreen
          user={user}
          authLoading={authLoading}
          authBusy={authBusy}
          authError={authError}
          authDomainStatus={authDomainStatus}
          saveStatus={saveStatus}
          lastSavedAt={lastSavedAt}
          saveErrorMessage={saveErrorMessage}
          mapData={mapData}
          mapSource={mapSource}
          preloadPct={preloadPct}
          preloadLabel={preloadLabel}
          preloadLoadedMb={preloadLoadedMb}
          preloadTotalMb={preloadTotalMb}
          patchTelemetry={patchTelemetry}
          bootError={bootError}
          onRetryBoot={handleRetryBoot}
          onForceRepatch={handleForceRepatch}
          isReady={Boolean(user) && engineReady && !mapPreparing}
          mapPreparing={mapPreparing}
          playerSave={playerSave}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignInEmail={(email, pw) => void handleSignInEmail(email, pw)}
          onRegisterEmail={(email, pw, name) => void handleRegisterEmail(email, pw, name)}
          onSignOut={() => void handleSignOut()}
          onSyncSaveNow={() => void handleSyncSaveNow()}
          onPublishMap={() => void handlePublishMap()}
          publishingMap={publishingMap}
          publishResult={publishResult}
          onStartGame={handleStartGame}
        />
      )}

      {/* Active In-Game HUD + Map Loading Overlay */}
      {screen === 'playing' && (
        <GameHUD
          hud={hud}
          playerName={playerSave?.displayName || user?.displayName || 'อัศวินแห่งเอเธอร์'}
          chatMessages={chatMessages}
          cameraPreset={cameraPreset}
          atmosphere={atmosphere}
          armorEquipped={hud.armorEquipped}
          muted={muted}
          isFullscreen={isFullscreen}
          entryPromptOpen={entryPromptOpen}
          portalTransition={portalTransition}
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onEnterLandscapeFullscreen={enterLandscapeFullscreen}
          onDismissEntryPrompt={handleDismissEntryPrompt}
          onUsePortal={(portal) => {
            void handlePortalWarp(portal);
          }}
          onJoystickMove={handleJoystickMove}
          onPunch={handlePunch}
          onJump={handleJump}
          onSlide={handleSlide}
          onToggleTransform={handleToggleTransform}
          onSkillTrigger={handleSkillTrigger}
          onUseQuickPotion={handleUseQuickPotion}
          onSendChat={handleSendChat}
          onCameraPresetChange={handleCameraPresetChange}
          onZoomStep={handleZoomStep}
          onSetZoom={handleSetZoom}
          onToggleFullscreen={toggleFullscreen}
          onAtmosphereChange={handleAtmosphereChange}
          onToggleArmor={handleToggleArmor}
          onWeaponModeChange={handleWeaponModeChange}
          onUseItem={handleUseItem}
          onEquipArmorSet={handleEquipArmorSet}
          onEquipGearPiece={handleEquipGearPiece}
          onBuyShopItem={handleBuyShopItem}
          onBuyShopGear={handleBuyShopGear}
          onSellInventoryItem={handleSellInventoryItem}
          onOpenBlacksmith={handleOpenBlacksmith}
          openShopCounter={shopOpenCounter}
          onOpenShop={handleOpenShop}
          onStartMining={handleStartMining}
          onToggleAutoMining={handleToggleAutoMining}
          onToggleMute={handleToggleMute}
          onRespawn={handleRespawn}
          onSetGrassCullDistance={handleSetGrassCullDistance}
          onSetGrassLodDistance={handleSetGrassLodDistance}
          onSetGrassEnabled={handleSetGrassEnabled}
        />
      )}

      {/* Blacksmith NPC Dialog: Stone Extraction & Side-by-Side Bag + +15 Upgrade UI */}
      {screen === 'playing' && blacksmithOpen && (
        <BlacksmithModal
          inventory={hud.inventory}
          equippedGear={hud.equippedGear}
          onClose={handleCloseBlacksmith}
          onExtractStones={handleExtractStones}
          onUpgradeGear={handleUpgradeGear}
        />
      )}

      {/* Mobile Portrait Blocker: Forces Landscape Orientation during Gameplay */}
      {screen === 'playing' && portraitBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="บังคับหมุนหน้าจอเป็นแนวนอน"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06080e]/95 px-6 text-center text-amber-50"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="knight-panel flex max-w-sm flex-col items-center rounded-2xl p-6">
            <div className="mb-3 flex items-center gap-2 text-amber-300">
              <Smartphone className="h-8 w-8 rotate-90" aria-hidden="true" />
              <RotateCw className="h-6 w-6 animate-spin" style={{ animationDuration: '4s' }} aria-hidden="true" />
            </div>
            <h2 className="font-display text-lg font-black tracking-wide text-amber-200">
              กรุณาหมุนหน้าจอเป็นแนวนอน
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-amber-100/80">
              เกม Aetherknight รองรับการแสดงผลแบบแนวนอนเต็มจอเพื่อความสมจริงของระบบต่อสู้และห้องแชทออนไลน์
            </p>
            <button
              type="button"
              onClick={() => void requestLandscapeFullscreenAuto()}
              className="knight-btn mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-200/80 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-5 py-2.5 text-xs font-extrabold text-stone-950 shadow-lg"
            >
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              <span>เข้าสู่โหมดแนวนอนเต็มจอ</span>
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
