import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import {
  get as rtdbGet,
  onValue as rtdbOnValue,
  ref as rtdbRef,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import type { User } from 'firebase/auth';
import {
  ACTIVE_MAP_ID,
  ALL_DEFAULT_MAPS,
  getFallbackWorldMap,
  isAdminEmail,
  MAP_ID_PATTERN,
  MAP_LIMITS,
  MAP_SCENE_IMAGES,
  type PlayerSaveData,
  sanitizeWorldMapData,
  type WorldMapData,
} from '../game/mapData';
import { sanitizePlayerPreferences } from '../game/settings';
import { DEFAULT_INVENTORY } from '../game/inventory';
import {
  ARMOR_SET_DEFS,
  type ArmorSetTier,
  createInitialPieceCounts,
  DEFAULT_EQUIPPED_GEAR,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  getDominantArmorTier,
  isValidArmorSetTier,
  isValidGearSlotTier,
  MAX_PLAYER_LEVEL,
} from '../game/progression';
import {
  auth,
  db,
  getPendingRegistrationName,
  handleFirestoreError,
  OperationType,
  rtdb,
  testConnection,
  USE_REALTIME_DATABASE,
} from './client';

export type MapLoadSource = 'firebase' | 'cache' | 'local';

export interface MapPreloadResult {
  mapData: WorldMapData;
  source: MapLoadSource;
  fromServer: boolean;
}

const MAP_CACHE_PREFIX = 'aetherknight_world_map_v3_';

function readCachedMap(mapId: string): WorldMapData | null {
  try {
    const raw = window.localStorage.getItem(`${MAP_CACHE_PREFIX}${mapId}`);
    if (!raw) return null;
    const parsed = sanitizeWorldMapData(JSON.parse(raw));
    if (!parsed || parsed.version < getFallbackWorldMap(mapId).version) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedMap(mapData: WorldMapData): void {
  try {
    window.localStorage.setItem(`${MAP_CACHE_PREFIX}${mapData.mapId}`, JSON.stringify(mapData));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export async function preloadWorldMap(
  mapId: string = ACTIVE_MAP_ID,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const cached = readCachedMap(validId);
  const fallbackMap = cached ?? getFallbackWorldMap(validId);

  onProgress?.(12, `กำลังเชื่อมต่อฐานข้อมูลแผนที่ ${fallbackMap.name} บน Firebase...`);
  const reachable = await testConnection();

  if (!reachable) {
    onProgress?.(36, `กำลังดึงข้อมูลแผนที่ "${fallbackMap.name}" จากแคช...`);
    return {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
  }

  const mapPath = `worldMaps/${validId}`;
  try {
    onProgress?.(24, `กำลังดึงไฟล์แผนที่ "${fallbackMap.name}" จาก Firebase...`);
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, mapPath));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          onProgress?.(44, `ดึงข้อมูลแผนที่ "${parsed.name}" จาก Firebase สำเร็จ`);
          return { mapData: parsed, source: 'firebase', fromServer: true };
        }
      }
    } else {
      const snap = await getDoc(doc(db, 'worldMaps', validId));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.data());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          onProgress?.(44, `ดึงข้อมูลแผนที่ "${parsed.name}" จาก Firebase สำเร็จ`);
          return { mapData: parsed, source: 'firebase', fromServer: true };
        }
      }
    }
    onProgress?.(44, `เตรียมไฟล์แผนที่ "${fallbackMap.name}" เรียบร้อย`);
    return {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('network') ||
      msg.includes('permission') ||
      msg.includes('not-found')
    ) {
      onProgress?.(44, `โหลดแผนที่ "${fallbackMap.name}" จากแคชเรียบร้อย`);
      return {
        mapData: fallbackMap,
        source: cached ? 'cache' : 'local',
        fromServer: false,
      };
    }
    handleFirestoreError(error, OperationType.GET, mapPath);
  }
}

export async function loadWorldMapForPortal(
  mapId: string,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  return preloadWorldMap(mapId, onProgress);
}

export function subscribeToWorldMap(
  mapId: string,
  onMapUpdate: (mapData: WorldMapData, source: MapLoadSource) => void,
): Unsubscribe {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const mapPath = `worldMaps/${validId}`;
  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, mapPath),
      (snap) => {
        if (!snap.exists()) return;
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
          writeCachedMap(parsed);
          onMapUpdate(parsed, 'firebase');
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, mapPath);
      },
    );
  }
  return onSnapshot(
    doc(db, 'worldMaps', validId),
    (snap) => {
      if (!snap.exists()) return;
      const parsed = sanitizeWorldMapData(snap.data());
      if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
        writeCachedMap(parsed);
        onMapUpdate(parsed, 'firebase');
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, mapPath);
    },
  );
}

export function isVerifiedAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(user && user.emailVerified && isAdminEmail(user.email));
}

function buildStrictMapPayload(sanitized: WorldMapData, uid: string) {
  return {
    mapId: sanitized.mapId.slice(0, MAP_LIMITS.maxIdLength),
    name: sanitized.name.slice(0, MAP_LIMITS.maxNameLength),
    biome: sanitized.biome,
    version: sanitized.version,
    playableRadius: sanitized.playableRadius,
    terrainSize: sanitized.terrainSize,
    playerSpawn: {
      x: sanitized.playerSpawn.x,
      z: sanitized.playerSpawn.z,
      yaw: sanitized.playerSpawn.yaw,
    },
    bossSpawn: {
      x: sanitized.bossSpawn.x,
      z: sanitized.bossSpawn.z,
      name: sanitized.bossSpawn.name.slice(0, 64),
      level: sanitized.bossSpawn.level,
    },
    shrineCenter: {
      x: sanitized.shrineCenter.x,
      z: sanitized.shrineCenter.z,
    },
    castlePos: {
      x: sanitized.castlePos.x,
      y: sanitized.castlePos.y,
      z: sanitized.castlePos.z,
    },
    portals: JSON.parse(JSON.stringify(sanitized.portals.slice(0, MAP_LIMITS.maxPortals))),
    guardSpawns: JSON.parse(JSON.stringify(sanitized.guardSpawns.slice(0, MAP_LIMITS.maxGuards))),
    landmarks: JSON.parse(JSON.stringify(sanitized.landmarks.slice(0, MAP_LIMITS.maxLandmarks))),
    monsterSpawns: JSON.parse(JSON.stringify(sanitized.monsterSpawns.slice(0, MAP_LIMITS.maxMonsterSpawns))),
    crystalCoords: JSON.parse(JSON.stringify(sanitized.crystalCoords.slice(0, MAP_LIMITS.maxCrystals))),
    treeCoords: JSON.parse(JSON.stringify(sanitized.treeCoords.slice(0, MAP_LIMITS.maxTrees))),
    rockCoords: JSON.parse(JSON.stringify(sanitized.rockCoords.slice(0, MAP_LIMITS.maxRocks))),
    updatedBy: uid,
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };
}

export async function publishWorldMapToFirebase(mapData: WorldMapData): Promise<WorldMapData> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถอัปเดตแผนที่บน Firebase ได้');
  }

  const sanitized = sanitizeWorldMapData(mapData) ?? getFallbackWorldMap(ACTIVE_MAP_ID);
  const mapPath = `worldMaps/${sanitized.mapId}`;
  const payload = buildStrictMapPayload(sanitized, user.uid);

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, mapPath), payload);
    } else {
      await setDoc(doc(db, 'worldMaps', sanitized.mapId), payload);
    }
    writeCachedMap(sanitized);
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, mapPath);
  }
}

export async function publishAllWorldMapsToFirebase(): Promise<WorldMapData[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถซิงค์แผนที่ทั้ง 4 แมพขึ้น Firebase ได้');
  }

  const results: WorldMapData[] = [];
  for (const mapDef of ALL_DEFAULT_MAPS) {
    const published = await publishWorldMapToFirebase(mapDef);
    results.push(published);
  }
  return results;
}

function sanitizeDisplayName(name: string | null | undefined, email?: string | null): string {
  const raw = (name || email?.split('@')[0] || 'อัศวินนิรนาม').trim();
  return raw.slice(0, 48) || 'อัศวินนิรนาม';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeYaw(yaw: number): number {
  if (!Number.isFinite(yaw)) return Math.PI;
  let wrapped = (yaw + Math.PI) % (Math.PI * 2);
  if (wrapped < 0) wrapped += Math.PI * 2;
  return round2(wrapped - Math.PI);
}

function clampCoord(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return round2(Math.min(max, Math.max(min, n)));
}

function sanitizePieceCounts(
  raw: unknown,
  legacyCounts: Record<ArmorSetTier, number>,
): GearPieceCounts {
  const out = createInitialPieceCounts(1);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const tiers: ArmorSetTier[] = ['starter', 'kings1', 'kings2'];
  for (const tier of tiers) {
    const tierRaw = src[tier] && typeof src[tier] === 'object' ? (src[tier] as Record<string, unknown>) : null;
    for (const piece of GEAR_PIECE_ORDER) {
      const val = tierRaw?.[piece];
      const minWeapon = tier === 'starter' && (piece === 'sword' || piece === 'bow') ? 1 : 0;
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[tier][piece] = Math.min(999, Math.max(minWeapon, Math.round(val)));
      } else {
        out[tier][piece] = Math.min(999, Math.max(minWeapon, legacyCounts[tier]));
      }
    }
  }
  return out;
}

function sanitizeEquippedGear(
  raw: unknown,
  pieceCounts: GearPieceCounts,
  level: number,
  legacySet: ArmorSetTier,
): EquippedGearMap {
  const out: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
  if (raw && typeof raw === 'object') {
    const src = raw as Record<string, unknown>;
    for (const piece of GEAR_PIECE_ORDER) {
      const candidate = src[piece];
      if (!isValidGearSlotTier(candidate)) continue;
      if (candidate === 'none') {
        out[piece] = piece === 'sword' || piece === 'bow' ? 'starter' : 'none';
      } else if (
        (pieceCounts[candidate]?.[piece] ?? 0) > 0 &&
        level >= ARMOR_SET_DEFS[candidate].requiredLevel
      ) {
        out[piece] = candidate;
      }
    }
    return out;
  }

  if (legacySet !== 'starter' && level >= ARMOR_SET_DEFS[legacySet].requiredLevel) {
    for (const piece of GEAR_PIECE_ORDER) {
      if ((pieceCounts[legacySet]?.[piece] ?? 0) > 0) {
        out[piece] = legacySet;
      }
    }
  }
  return out;
}

function parsePlayerSaveDoc(userId: string, raw: Record<string, unknown>, fallbackName: string): PlayerSaveData {
  const rawMapId =
    typeof raw.lastMapId === 'string' && MAP_ID_PATTERN.test(raw.lastMapId)
      ? raw.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
      : ACTIVE_MAP_ID;
  const fallbackMap = getFallbackWorldMap(rawMapId);
  const maxCoord = Math.max(20, fallbackMap.playableRadius - 3);
  const rawHp = typeof raw.playerHp === 'number' ? raw.playerHp : Number(raw.playerHp);
  const parsedHp = Number.isFinite(rawHp) ? Math.min(500000, Math.max(0, Math.round(rawHp))) : 120;

  const level = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(Number(raw.level) || 1)));
  const starterSets = Math.min(
    999,
    Math.max(1, Math.round(typeof raw.starterSets === 'number' ? raw.starterSets : DEFAULT_INVENTORY.starterSets)),
  );
  const kings1Sets = Math.min(
    999,
    Math.max(0, Math.round(typeof raw.kings1Sets === 'number' ? raw.kings1Sets : 0)),
  );
  const kings2Sets = Math.min(
    999,
    Math.max(0, Math.round(typeof raw.kings2Sets === 'number' ? raw.kings2Sets : 0)),
  );
  const pieceCounts = sanitizePieceCounts(raw.pieceCounts, {
    starter: starterSets,
    kings1: kings1Sets,
    kings2: kings2Sets,
  });
  const candidateSet = isValidArmorSetTier(raw.equippedSet) ? raw.equippedSet : 'starter';
  const ownsCandidate =
    candidateSet === 'kings2'
      ? kings2Sets > 0 && level >= ARMOR_SET_DEFS.kings2.requiredLevel
      : candidateSet === 'kings1'
        ? kings1Sets > 0 && level >= ARMOR_SET_DEFS.kings1.requiredLevel
        : true;
  const legacyEquippedSet = ownsCandidate ? candidateSet : 'starter';
  const equippedGear = sanitizeEquippedGear(raw.equippedGear, pieceCounts, level, legacyEquippedSet);
  const equippedSet = getDominantArmorTier(equippedGear);

  return {
    userId,
    displayName:
      typeof raw.displayName === 'string' && raw.displayName.trim()
        ? raw.displayName.trim().slice(0, 48)
        : fallbackName,
    level,
    exp: Math.min(10000000, Math.max(0, Math.round(Number(raw.exp) || 0))),
    monstersSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.monstersSlain) || 0))),
    bossesSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.bossesSlain) || 0))),
    manaHits: Math.min(10000000, Math.max(0, Math.round(Number(raw.manaHits) || 0))),
    highestDamage: Math.min(10000000, Math.max(0, Math.round(Number(raw.highestDamage) || 0))),
    gold: Math.min(10000000, Math.max(0, Math.round(typeof raw.gold === 'number' ? raw.gold : DEFAULT_INVENTORY.gold))),
    hpPotions: Math.min(999, Math.max(0, Math.round(typeof raw.hpPotions === 'number' ? raw.hpPotions : DEFAULT_INVENTORY.hpPotions))),
    expPotions: Math.min(999, Math.max(0, Math.round(typeof raw.expPotions === 'number' ? raw.expPotions : 0))),
    divineElixirs: Math.min(999, Math.max(0, Math.round(typeof raw.divineElixirs === 'number' ? raw.divineElixirs : DEFAULT_INVENTORY.divineElixirs))),
    manaShards: Math.min(9999, Math.max(0, Math.round(typeof raw.manaShards === 'number' ? raw.manaShards : 0))),
    ancientKeys: Math.min(9999, Math.max(0, Math.round(typeof raw.ancientKeys === 'number' ? raw.ancientKeys : 0))),
    magicScrolls: Math.min(9999, Math.max(0, Math.round(typeof raw.magicScrolls === 'number' ? raw.magicScrolls : 0))),
    beastTrophies: Math.min(9999, Math.max(0, Math.round(typeof raw.beastTrophies === 'number' ? raw.beastTrophies : 0))),
    bossCores: Math.min(999, Math.max(0, Math.round(typeof raw.bossCores === 'number' ? raw.bossCores : 0))),
    starterSets,
    kings1Sets,
    kings2Sets,
    pieceCounts,
    equippedSet,
    equippedGear,
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    weaponMode: raw.weaponMode === 'bow' ? 'bow' : 'sword',
    isTransformed: typeof raw.isTransformed === 'boolean' ? raw.isTransformed : false,
    preferences: sanitizePlayerPreferences(raw.preferences, userId),
    lastMapId: fallbackMap.mapId,
    lastPosX: clampCoord(raw.lastPosX, fallbackMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosZ: clampCoord(raw.lastPosZ, fallbackMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: Number.isFinite(Number(raw.lastYaw))
      ? normalizeYaw(Number(raw.lastYaw))
      : round2(fallbackMap.playerSpawn.yaw),
    playerHp: parsedHp,
  };
}

const LOCAL_SAVE_PREFIX = 'aetherknight_player_save_v1_';

export function buildInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email);
  const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);
  return {
    userId: uid,
    displayName: fallbackName,
    level: 1,
    exp: 0,
    monstersSlain: 0,
    bossesSlain: 0,
    manaHits: 0,
    highestDamage: 0,
    gold: DEFAULT_INVENTORY.gold,
    hpPotions: DEFAULT_INVENTORY.hpPotions,
    expPotions: 0,
    divineElixirs: DEFAULT_INVENTORY.divineElixirs,
    manaShards: 0,
    ancientKeys: 0,
    magicScrolls: 0,
    beastTrophies: 0,
    bossCores: 0,
    starterSets: DEFAULT_INVENTORY.starterSets,
    kings1Sets: 0,
    kings2Sets: 0,
    pieceCounts: createInitialPieceCounts(1),
    equippedSet: 'starter',
    equippedGear: { ...DEFAULT_EQUIPPED_GEAR },
    armorEquipped: true,
    weaponMode: 'sword',
    isTransformed: false,
    preferences: sanitizePlayerPreferences(null, uid),
    lastMapId: starterMap.mapId,
    lastPosX: starterMap.playerSpawn.x,
    lastPosZ: starterMap.playerSpawn.z,
    lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
    playerHp: 120,
  };
}

export function writeLocalPlayerSave(save: PlayerSaveData): void {
  try {
    window.localStorage.setItem(`${LOCAL_SAVE_PREFIX}${save.userId}`, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalOrInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email);
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SAVE_PREFIX}${uid}`);
    if (raw) {
      return parsePlayerSaveDoc(uid, JSON.parse(raw) as Record<string, unknown>, fallbackName);
    }
  } catch {
    // Ignore malformed local save
  }
  return buildInitialPlayerSave(user, preferredDisplayName);
}

const inFlightInitialSaves = new Map<string, Promise<PlayerSaveData>>();

export async function ensureInitialPlayerSave(user: User, preferredDisplayName?: string): Promise<PlayerSaveData> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const existingPromise = inFlightInitialSaves.get(uid);
  if (existingPromise && !preferredDisplayName) {
    return existingPromise;
  }

  const run = (async (): Promise<PlayerSaveData> => {
    const savePath = `playerSaves/${uid}`;
    const pendingName = preferredDisplayName?.trim() || getPendingRegistrationName(true);
    const fallbackName = sanitizeDisplayName(pendingName || user.displayName, user.email);
    const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);

    try {
      const useRtdb = USE_REALTIME_DATABASE && Boolean(rtdb);
      const docExists = useRtdb
        ? await rtdbGet(rtdbRef(rtdb!, savePath))
        : await getDoc(doc(db, 'playerSaves', uid));

      if (docExists.exists()) {
        const rawData = (useRtdb
          ? (docExists as { val: () => unknown }).val()
          : (docExists as { data: () => unknown }).data()) as Record<string, unknown>;
        const parsed = parsePlayerSaveDoc(uid, rawData, fallbackName);
        // Upgrade legacy documents missing exact position/HP/inventory/equipment fields or new registration name
        const missingFields =
          typeof rawData.lastPosX !== 'number' ||
          typeof rawData.lastPosZ !== 'number' ||
          typeof rawData.playerHp !== 'number' ||
          typeof rawData.gold !== 'number' ||
          typeof rawData.hpPotions !== 'number' ||
          typeof rawData.expPotions !== 'number' ||
          typeof rawData.ancientKeys !== 'number' ||
          typeof rawData.magicScrolls !== 'number' ||
          typeof rawData.bossCores !== 'number' ||
          typeof rawData.starterSets !== 'number' ||
          typeof rawData.kings1Sets !== 'number' ||
          typeof rawData.kings2Sets !== 'number' ||
          typeof rawData.pieceCounts !== 'object' ||
          rawData.pieceCounts === null ||
          typeof rawData.equippedSet !== 'string' ||
          typeof rawData.equippedGear !== 'object' ||
          rawData.equippedGear === null ||
          typeof rawData.armorEquipped !== 'boolean' ||
          typeof rawData.weaponMode !== 'string' ||
          typeof rawData.isTransformed !== 'boolean' ||
          typeof rawData.preferences !== 'object' ||
          rawData.preferences === null;
        if (missingFields || (pendingName && parsed.displayName !== fallbackName)) {
          const upgraded: PlayerSaveData = {
            ...parsed,
            displayName: pendingName ? fallbackName : parsed.displayName,
            isTransformed: Boolean(parsed.isTransformed),
            preferences: sanitizePlayerPreferences(parsed.preferences, uid),
          };
          if (useRtdb) {
            await rtdbSet(rtdbRef(rtdb!, savePath), {
              ...upgraded,
              updatedAt: rtdbServerTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'playerSaves', uid), {
              ...upgraded,
              updatedAt: serverTimestamp(),
            });
          }
          writeLocalPlayerSave(upgraded);
          return upgraded;
        }
        writeLocalPlayerSave(parsed);
        return parsed;
      }
      const initial: PlayerSaveData = {
        userId: uid,
        displayName: fallbackName,
        level: 1,
        exp: 0,
        monstersSlain: 0,
        bossesSlain: 0,
        manaHits: 0,
        highestDamage: 0,
        gold: DEFAULT_INVENTORY.gold,
        hpPotions: DEFAULT_INVENTORY.hpPotions,
        expPotions: 0,
        divineElixirs: DEFAULT_INVENTORY.divineElixirs,
        manaShards: 0,
        ancientKeys: 0,
        magicScrolls: 0,
        beastTrophies: 0,
        bossCores: 0,
        starterSets: DEFAULT_INVENTORY.starterSets,
        kings1Sets: 0,
        kings2Sets: 0,
        pieceCounts: createInitialPieceCounts(1),
        equippedSet: 'starter',
        equippedGear: { ...DEFAULT_EQUIPPED_GEAR },
        armorEquipped: true,
        weaponMode: 'sword',
        isTransformed: false,
        preferences: sanitizePlayerPreferences(null, uid),
        lastMapId: starterMap.mapId,
        lastPosX: starterMap.playerSpawn.x,
        lastPosZ: starterMap.playerSpawn.z,
        lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
        playerHp: 120,
      };
      if (useRtdb) {
        await rtdbSet(rtdbRef(rtdb!, savePath), {
          ...initial,
          updatedAt: rtdbServerTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'playerSaves', uid), {
          ...initial,
          updatedAt: serverTimestamp(),
        });
      }
      writeLocalPlayerSave(initial);
      return initial;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, savePath);
    }
  })();

  inFlightInitialSaves.set(uid, run);
  try {
    return await run;
  } finally {
    if (inFlightInitialSaves.get(uid) === run) {
      inFlightInitialSaves.delete(uid);
    }
  }
}

export function subscribeToRtdbConnection(
  onStatusChange: (connected: boolean) => void,
): Unsubscribe {
  if (!USE_REALTIME_DATABASE || !rtdb) {
    onStatusChange(false);
    return () => {};
  }
  return rtdbOnValue(
    rtdbRef(rtdb, '.info/connected'),
    (snap) => {
      onStatusChange(Boolean(snap.val()));
    },
    () => {
      onStatusChange(false);
    },
  );
}

export function subscribeToPlayerSave(
  user: User,
  onSaveUpdate: (save: PlayerSaveData) => void,
): Unsubscribe {
  const uid = user.uid;
  const savePath = `playerSaves/${uid}`;
  const fallbackName = sanitizeDisplayName(user.displayName, user.email);

  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, savePath),
      (snap) => {
        if (snap.exists()) {
          const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email);
          const parsed = parsePlayerSaveDoc(uid, snap.val() as Record<string, unknown>, latestName);
          writeLocalPlayerSave(parsed);
          onSaveUpdate(parsed);
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, savePath);
      },
    );
  }

  return onSnapshot(
    doc(db, 'playerSaves', uid),
    (snap) => {
      if (snap.exists()) {
        const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email);
        const parsed = parsePlayerSaveDoc(uid, snap.data() as Record<string, unknown>, latestName);
        writeLocalPlayerSave(parsed);
        onSaveUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, savePath);
    },
  );
}

export async function loadPlayerSave(userId: string): Promise<PlayerSaveData | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== userId || !MAP_ID_PATTERN.test(userId)) {
    return null;
  }

  const savePath = `playerSaves/${userId}`;
  const fallbackName = sanitizeDisplayName(user.displayName, user.email);
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, savePath));
      if (!snap.exists()) return null;
      return parsePlayerSaveDoc(userId, snap.val() as Record<string, unknown>, fallbackName);
    }
    const snap = await getDoc(doc(db, 'playerSaves', userId));
    if (!snap.exists()) return null;
    return parsePlayerSaveDoc(userId, snap.data() as Record<string, unknown>, fallbackName);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, savePath);
  }
}

export async function savePlayerProgress(save: PlayerSaveData): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== save.userId || !MAP_ID_PATTERN.test(save.userId)) {
    return;
  }

  const savePath = `playerSaves/${save.userId}`;
  const cleanLastMapId = MAP_ID_PATTERN.test(save.lastMapId)
    ? save.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
    : ACTIVE_MAP_ID;
  const targetMap = getFallbackWorldMap(cleanLastMapId);
  const maxCoord = Math.max(20, targetMap.playableRadius - 2);
  const cleanName = sanitizeDisplayName(save.displayName || user.displayName, user.email);

  const level = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(save.level)));
  const starterSets = Math.min(999, Math.max(1, Math.round(save.starterSets ?? 1)));
  const kings1Sets = Math.min(999, Math.max(0, Math.round(save.kings1Sets ?? 0)));
  const kings2Sets = Math.min(999, Math.max(0, Math.round(save.kings2Sets ?? 0)));
  const pieceCounts = sanitizePieceCounts(save.pieceCounts, {
    starter: starterSets,
    kings1: kings1Sets,
    kings2: kings2Sets,
  });
  const candidateSet = isValidArmorSetTier(save.equippedSet) ? save.equippedSet : 'starter';
  const legacySet =
    candidateSet === 'kings2' && kings2Sets > 0 && level >= ARMOR_SET_DEFS.kings2.requiredLevel
      ? 'kings2'
      : candidateSet === 'kings1' && kings1Sets > 0 && level >= ARMOR_SET_DEFS.kings1.requiredLevel
        ? 'kings1'
        : 'starter';
  const equippedGear = sanitizeEquippedGear(save.equippedGear, pieceCounts, level, legacySet);
  const equippedSet = getDominantArmorTier(equippedGear);
  const preferences = sanitizePlayerPreferences(save.preferences, user.uid);

  const payload = {
    userId: user.uid,
    displayName: cleanName,
    level,
    exp: Math.min(10000000, Math.max(0, Math.round(save.exp))),
    monstersSlain: Math.min(10000000, Math.max(0, Math.round(save.monstersSlain))),
    bossesSlain: Math.min(10000000, Math.max(0, Math.round(save.bossesSlain))),
    manaHits: Math.min(10000000, Math.max(0, Math.round(save.manaHits))),
    highestDamage: Math.min(10000000, Math.max(0, Math.round(save.highestDamage))),
    gold: Math.min(10000000, Math.max(0, Math.round(save.gold ?? 0))),
    hpPotions: Math.min(999, Math.max(0, Math.round(save.hpPotions ?? 0))),
    expPotions: Math.min(999, Math.max(0, Math.round(save.expPotions ?? 0))),
    divineElixirs: Math.min(999, Math.max(0, Math.round(save.divineElixirs ?? 0))),
    manaShards: Math.min(9999, Math.max(0, Math.round(save.manaShards ?? 0))),
    ancientKeys: Math.min(9999, Math.max(0, Math.round(save.ancientKeys ?? 0))),
    magicScrolls: Math.min(9999, Math.max(0, Math.round(save.magicScrolls ?? 0))),
    beastTrophies: Math.min(9999, Math.max(0, Math.round(save.beastTrophies ?? 0))),
    bossCores: Math.min(999, Math.max(0, Math.round(save.bossCores ?? 0))),
    starterSets,
    kings1Sets,
    kings2Sets,
    pieceCounts,
    equippedSet,
    equippedGear,
    armorEquipped: Boolean(save.armorEquipped ?? true),
    weaponMode: save.weaponMode === 'bow' ? 'bow' : 'sword',
    isTransformed: Boolean(save.isTransformed ?? false),
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: clampCoord(save.lastPosX, targetMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosZ: clampCoord(save.lastPosZ, targetMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: normalizeYaw(save.lastYaw),
    playerHp: Math.min(500000, Math.max(0, Math.round(save.playerHp))),
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };

  writeLocalPlayerSave({
    ...save,
    userId: user.uid,
    displayName: cleanName,
    level,
    starterSets,
    kings1Sets,
    kings2Sets,
    pieceCounts,
    equippedGear,
    equippedSet,
    isTransformed: payload.isTransformed,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: payload.lastPosX,
    lastPosZ: payload.lastPosZ,
    lastYaw: payload.lastYaw,
    playerHp: payload.playerHp,
  });

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, savePath), payload);
    } else {
      await setDoc(doc(db, 'playerSaves', user.uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, savePath);
  }
}

const PRELOAD_IMAGE_URLS = [
  '/src/assets/images/aetherknight_hero_bg_1796748597484.jpg',
  '/src/assets/images/aetherknight_logo_1796748595418.jpg',
  MAP_SCENE_IMAGES.village,
  MAP_SCENE_IMAGES.heaven_forest,
  MAP_SCENE_IMAGES.demon_cave,
  MAP_SCENE_IMAGES.ghost_wasteland,
  '/ui/player-frame.webp',
  '/ui/boss-frame.webp',
  '/ui/btn-attack.webp',
  '/ui/btn-bow-attack.webp',
  '/ui/btn-jump.webp',
  '/ui/btn-slide.webp',
  '/ui/btn-transform.webp',
  '/ui/btn-dual-sword.webp',
  '/ui/btn-bow.webp',
  '/ui/btn-sword-shield.webp',
  '/ui/btn-potion.webp',
  '/ui/drops/chest-open.webp',
  '/ui/drops/chest-closed.webp',
  '/ui/drops/gold-pile-large.webp',
  '/ui/drops/gold-stack.webp',
  '/ui/drops/gold-pile-small.webp',
  '/ui/drops/gold-coin.webp',
  '/ui/drops/hp-potion.webp',
  '/ui/drops/exp-potion.webp',
  '/ui/drops/ancient-key.webp',
  '/ui/drops/magic-gem.webp',
  '/ui/drops/magic-scroll.webp',
  '/ui/gear-btn.webp',
  '/ui/menu-bag.webp',
  '/ui/menu-knight.webp',
  '/ui/menu-skills.webp',
  '/ui/menu-quests.webp',
  '/ui/menu-shop.webp',
  '/ui/menu-rank.webp',
  '/ui/bag-window.webp',
  '/ui/joystick-base.webp',
  '/ui/joystick-knob.webp',
  '/ui/skills-rack.webp',
  '/ui/scroll-tab.webp',
  '/ui/modal-top.webp',
  '/ui/modal-mid.webp',
  '/ui/modal-bot.webp',
  '/ui/skills/normal_sword_1.webp',
  '/ui/skills/normal_sword_2.webp',
  '/ui/skills/normal_sword_3.webp',
  '/ui/skills/normal_sword_4.webp',
  '/ui/skills/normal_bow_1.webp',
  '/ui/skills/normal_bow_2.webp',
  '/ui/skills/normal_bow_3.webp',
  '/ui/skills/normal_bow_4.webp',
  '/ui/skills/seraph_sword_1.webp',
  '/ui/skills/seraph_sword_2.webp',
  '/ui/skills/seraph_sword_3.webp',
  '/ui/skills/seraph_sword_4.webp',
  '/ui/skills/seraph_bow_1.webp',
  '/ui/skills/seraph_bow_2.webp',
  '/ui/skills/seraph_bow_3.webp',
  '/ui/skills/seraph_bow_4.webp',
  '/ui/sets/starter_helm.webp',
  '/ui/sets/starter_armor.webp',
  '/ui/sets/starter_arms.webp',
  '/ui/sets/starter_boots.webp',
  '/ui/sets/starter_ring.webp',
  '/ui/sets/starter_neck.webp',
  '/ui/sets/starter_sword.webp',
  '/ui/sets/starter_bow.webp',
  '/ui/sets/kings1_helm.webp',
  '/ui/sets/kings1_armor.webp',
  '/ui/sets/kings1_arms.webp',
  '/ui/sets/kings1_boots.webp',
  '/ui/sets/kings1_ring.webp',
  '/ui/sets/kings1_neck.webp',
  '/ui/sets/kings1_sword.webp',
  '/ui/sets/kings1_bow.webp',
  '/ui/sets/kings2_helm.webp',
  '/ui/sets/kings2_armor.webp',
  '/ui/sets/kings2_arms.webp',
  '/ui/sets/kings2_boots.webp',
  '/ui/sets/kings2_ring.webp',
  '/ui/sets/kings2_neck.webp',
  '/ui/sets/kings2_sword.webp',
  '/ui/sets/kings2_bow.webp',
];

function decodeImageUrl(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = () => resolve();
    img.src = src;
  });
}

export async function preloadUiAndMediaAssets(
  onProgress?: (pct: number, label: string) => void,
): Promise<void> {
  let done = 0;
  const total = PRELOAD_IMAGE_URLS.length;
  onProgress?.(46, 'กำลังดึงไฟล์กราฟิกฉากแผนที่และไอคอนสกิล...');
  await Promise.all(
    PRELOAD_IMAGE_URLS.map(async (url) => {
      await decodeImageUrl(url);
      done++;
      const pct = 46 + Math.round((done / total) * 26);
      onProgress?.(pct, 'กำลังดึงไฟล์กราฟิกฉากแผนที่และไอคอนสกิล...');
    }),
  );
}
