import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ACTIVE_MAP_ID,
  type MapBiome,
  WORLD_MAPS_REGISTRY,
  type WorldMapData,
} from './src/game/mapData.ts';
import {
  ARMOR_SET_DEFS,
  DEFAULT_EQUIPPED_GEAR,
  MONSTER_TIER_STATS,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  rollGearPieceDropForMonsterLevel,
  rollUpgradeStoneDrops,
  type ArmorSetTier,
  type EquippedGearMap,
  type MonsterKind,
  type MonsterTierStats,
} from './src/game/progression.ts';
import { groundHeightAt } from './src/game/terrain.ts';
import {
  VALID_CHAT_CHANNELS,
  type ChatChannel,
  type ChatMessage,
  type ClientToServerMessage,
  type NetworkMonsterAIState,
  type NetworkMonsterState,
  type NetworkPlayerState,
  type NetworkWorldDrop,
  type ServerToClientMessage,
} from './src/shared/multiplayer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SIM_DT_MS = 50; // 20Hz authoritative simulation & world sync
const BOSS_RESPAWN_SEC = 300;
const DROP_TTL_MS = 90000;
const MAX_CHAT_HISTORY = 80;

interface ServerMonster {
  id: string;
  kind: MonsterKind;
  stats: MonsterTierStats;
  biome: MapBiome;
  playableRadius: number;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: NetworkMonsterAIState;
  targetPlayerId: string | null;
  bossSlamMode: boolean;
  stateTimer: number;
  attackCooldown: number;
  attackCount: number;
  attackHitFired: boolean;
  patrolAngle: number;
  patrolTimer: number;
  holdingRange: boolean;
  knockX: number;
  knockZ: number;
}

interface ServerMapInstance {
  mapData: WorldMapData;
  monsters: ServerMonster[];
  bossMonster: ServerMonster | null;
  bossRespawnTimer: number;
  drops: Map<string, NetworkWorldDrop>;
}

interface ClientConn {
  id: string;
  ws: WebSocket;
  player: NetworkPlayerState | null;
  lastChatAt: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeGearMap(raw: unknown): EquippedGearMap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    helm: normalizeGearSlotTier(src.helm, DEFAULT_EQUIPPED_GEAR.helm),
    armor: normalizeGearSlotTier(src.armor, DEFAULT_EQUIPPED_GEAR.armor),
    arms: normalizeGearSlotTier(src.arms, DEFAULT_EQUIPPED_GEAR.arms),
    boots: normalizeGearSlotTier(src.boots, DEFAULT_EQUIPPED_GEAR.boots),
    ring: normalizeGearSlotTier(src.ring, DEFAULT_EQUIPPED_GEAR.ring),
    neck: normalizeGearSlotTier(src.neck, DEFAULT_EQUIPPED_GEAR.neck),
    sword: normalizeGearSlotTier(src.sword, DEFAULT_EQUIPPED_GEAR.sword),
    bow: normalizeGearSlotTier(src.bow, DEFAULT_EQUIPPED_GEAR.bow),
  };
}

function sanitizePlayerState(id: string, raw: Partial<NetworkPlayerState>, prevMapId?: string): NetworkPlayerState {
  const mapId = typeof raw.mapId === 'string' && WORLD_MAPS_REGISTRY[raw.mapId] ? raw.mapId : prevMapId ?? ACTIVE_MAP_ID;
  const maxHp = Math.max(100, Math.min(500000, Math.round(clampFinite(raw.maxHp, 160, 100, 500000))));
  const hp = Math.max(0, Math.min(maxHp, Math.round(clampFinite(raw.hp, maxHp, 0, maxHp))));
  const equippedSet: ArmorSetTier = normalizeArmorSetTier(raw.equippedSet, 'lv1');
  return {
    id,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 32)
        : `Knight-${id.slice(-4)}`,
    level: Math.max(1, Math.min(50, Math.round(clampFinite(raw.level, 1, 1, 50)))),
    mapId,
    x: clampFinite(raw.x, 0, -400, 400),
    y: clampFinite(raw.y, 0, -40, 200),
    z: clampFinite(raw.z, 12, -400, 400),
    yaw: clampFinite(raw.yaw, Math.PI, -Math.PI * 4, Math.PI * 4),
    vx: clampFinite(raw.vx, 0, -40, 40),
    vy: clampFinite(raw.vy, 0, -45, 45),
    vz: clampFinite(raw.vz, 0, -40, 40),
    hp,
    maxHp,
    weaponMode: raw.weaponMode === 'bow' ? 'bow' : 'sword',
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    equippedSet,
    equippedGear: sanitizeGearMap(raw.equippedGear),
    weaponUpgradeTier:
      raw.weaponUpgradeTier === 6 ||
      raw.weaponUpgradeTier === 8 ||
      raw.weaponUpgradeTier === 13 ||
      raw.weaponUpgradeTier === 15
        ? raw.weaponUpgradeTier
        : 0,
    armorButterflyTier:
      raw.armorButterflyTier === 6 ||
      raw.armorButterflyTier === 8 ||
      raw.armorButterflyTier === 13 ||
      raw.armorButterflyTier === 15
        ? raw.armorButterflyTier
        : 0,
    isTransformed: Boolean(raw.isTransformed),
    isSliding: Boolean(raw.isSliding),
    isDead: Boolean(raw.isDead),
    actionName: typeof raw.actionName === 'string' ? raw.actionName.slice(0, 24) : undefined,
    actionSeq: typeof raw.actionSeq === 'number' && Number.isFinite(raw.actionSeq) ? raw.actionSeq : undefined,
  };
}

function getBossKindForMap(mapData: WorldMapData): MonsterKind | null {
  if (mapData.bossSpawn.level <= 0) return null;
  if (mapData.biome === 'demon_cave' || mapData.bossSpawn.level === 31) return 'lv31_worm_boss';
  if (mapData.biome === 'ghost_wasteland' || mapData.bossSpawn.level === 50) return 'lv50_red_giant_boss';
  return 'lv18_panther_boss';
}

function createServerMonster(
  id: string,
  kind: MonsterKind,
  x: number,
  z: number,
  mapData: WorldMapData,
): ServerMonster {
  const stats = MONSTER_TIER_STATS[kind];
  const gy = groundHeightAt(x, z, mapData.biome);
  return {
    id,
    kind,
    stats,
    biome: mapData.biome,
    playableRadius: mapData.playableRadius,
    homeX: x,
    homeZ: z,
    x,
    y: gy,
    z,
    yaw: stats.isBoss ? 0 : Math.random() * Math.PI * 2,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    state: 'patrol',
    targetPlayerId: null,
    bossSlamMode: false,
    stateTimer: 0,
    attackCooldown: 0.4,
    attackCount: 0,
    attackHitFired: false,
    patrolAngle: Math.random() * Math.PI * 2,
    patrolTimer: 2.2 + Math.random() * 2.5,
    holdingRange: false,
    knockX: 0,
    knockZ: 0,
  };
}

function toNetworkMonster(m: ServerMonster): NetworkMonsterState {
  return {
    id: m.id,
    kind: m.kind,
    name: m.stats.name,
    level: m.stats.level,
    isBoss: m.stats.isBoss,
    x: Math.round(m.x * 1000) / 1000,
    y: Math.round(m.y * 1000) / 1000,
    z: Math.round(m.z * 1000) / 1000,
    yaw: Math.round(m.yaw * 10000) / 10000,
    hp: Math.max(0, Math.round(m.hp)),
    maxHp: m.maxHp,
    state: m.state,
    targetPlayerId: m.targetPlayerId,
    bossSlamMode: m.bossSlamMode,
  };
}

const mapInstances = new Map<string, ServerMapInstance>();
const PORTAL_SAFE_ZONE_RADIUS = 11.0;
const MONSTER_PORTAL_KEEP_OUT_RADIUS = 12.0;
const CLUSTER_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-2.6, 1.8],
  [2.6, 1.8],
  [0, -2.6],
  [2.8, -2.2],
];

function isPlayerInsidePortalZone(
  x: number,
  z: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
): boolean {
  const rSq = PORTAL_SAFE_ZONE_RADIUS * PORTAL_SAFE_ZONE_RADIUS;
  for (let i = 0; i < portals.length; i++) {
    const dx = x - portals[i].x;
    const dz = z - portals[i].z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

for (const mapData of Object.values(WORLD_MAPS_REGISTRY)) {
  const monsters: ServerMonster[] = [];
  let monIdx = 0;
  for (const sp of mapData.monsterSpawns) {
    const count = Math.max(1, Math.min(4, sp.count ?? 3));
    for (let i = 0; i < count; i++) {
      const [ox, oz] = CLUSTER_OFFSETS[i % CLUSTER_OFFSETS.length];
      const mx = count === 1 ? sp.x : sp.x + ox;
      const mz = count === 1 ? sp.z : sp.z + oz;
      monsters.push(createServerMonster(`mon_${monIdx++}`, sp.kind, mx, mz, mapData));
    }
  }

  let bossMonster: ServerMonster | null = null;
  const bossKind = getBossKindForMap(mapData);
  if (bossKind) {
    bossMonster = createServerMonster(
      'boss_main',
      bossKind,
      mapData.bossSpawn.x,
      mapData.bossSpawn.z,
      mapData,
    );
    monsters.push(bossMonster);
  }

  mapInstances.set(mapData.mapId, {
    mapData,
    monsters,
    bossMonster,
    bossRespawnTimer: BOSS_RESPAWN_SEC,
    drops: new Map(),
  });
}

const clients = new Map<string, ClientConn>();
const chatHistory: ChatMessage[] = [];
let nextPlayerSeq = 1;
let nextDropSeq = 1;
let nextChatSeq = 1;

function sendToClient(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastToMap(mapId: string, msg: ServerToClientMessage, exceptId?: string): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.player && c.player.mapId === mapId && c.id !== exceptId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastToAll(msg: ServerToClientMessage): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function pushChatMessage(msg: ChatMessage, scopedMapId?: string): void {
  chatHistory.push(msg);
  if (chatHistory.length > MAX_CHAT_HISTORY) {
    chatHistory.shift();
  }
  if ((msg.channel === 'party' || msg.channel === 'guild') && scopedMapId) {
    // Party & Guild broadcast to all online players in world/all view as well as team members
    broadcastToAll({ type: 'chat_message', message: msg });
    return;
  }
  broadcastToAll({ type: 'chat_message', message: msg });
}

function emitSystemChat(text: string, mapId?: string): void {
  pushChatMessage({
    id: `chat_${Date.now()}_${nextChatSeq++}`,
    channel: 'system',
    senderId: 'system',
    senderName: 'ระบบ',
    senderLevel: 0,
    mapId,
    text,
    createdAt: Date.now(),
  });
}

function spawnDropOnMap(
  inst: ServerMapInstance,
  kind: NetworkWorldDrop['kind'],
  amount: number,
  x: number,
  z: number,
  opts?: {
    gearTier?: ArmorSetTier;
    gearPiece?: NetworkWorldDrop['gearPiece'];
    upgradePlus?: number;
    ownerHintId?: string;
  },
): void {
  const angle = Math.random() * Math.PI * 2;
  const jitter = kind === 'gold' ? 0.55 : 0.95;
  const dx = x + Math.cos(angle) * jitter;
  const dz = z + Math.sin(angle) * jitter;
  const drop: NetworkWorldDrop = {
    id: `drop_${Date.now()}_${nextDropSeq++}`,
    mapId: inst.mapData.mapId,
    kind,
    amount,
    gearTier: opts?.gearTier,
    gearPiece: opts?.gearPiece,
    upgradePlus: opts?.upgradePlus,
    x: Math.round(dx * 100) / 100,
    y: Math.round((groundHeightAt(dx, dz, inst.mapData.biome) + 0.15) * 100) / 100,
    z: Math.round(dz * 100) / 100,
    createdAt: Date.now(),
    ownerHintId: opts?.ownerHintId,
  };
  inst.drops.set(drop.id, drop);
  broadcastToMap(inst.mapData.mapId, {
    type: 'drop_spawn',
    mapId: inst.mapData.mapId,
    drop,
  });
}

function sendWorldInit(conn: ClientConn, mapId: string): void {
  const inst = mapInstances.get(mapId) ?? mapInstances.get(ACTIVE_MAP_ID)!;
  const playersInMap: NetworkPlayerState[] = [];
  let onlineTotal = 0;
  for (const c of clients.values()) {
    if (!c.player) continue;
    onlineTotal++;
    if (c.player.mapId === inst.mapData.mapId && c.id !== conn.id) {
      playersInMap.push(c.player);
    }
  }
  sendToClient(conn.ws, {
    type: 'world_init',
    selfId: conn.id,
    mapId: inst.mapData.mapId,
    serverTime: Date.now(),
    onlineTotal: Math.max(1, onlineTotal),
    players: playersInMap,
    monsters: inst.monsters.map(toNetworkMonster),
    drops: Array.from(inst.drops.values()),
    bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
    chatHistory: chatHistory.slice(-40),
  });
}

function stepServerWorld(): void {
  const dt = SIM_DT_MS / 1000;
  const now = Date.now();
  const onlineTotal = Array.from(clients.values()).filter((c) => Boolean(c.player)).length;

  for (const inst of mapInstances.values()) {
    const playersInMap: NetworkPlayerState[] = [];
    for (const c of clients.values()) {
      if (c.player && c.player.mapId === inst.mapData.mapId) {
        playersInMap.push(c.player);
      }
    }

    // Expire old world drops
    for (const [dropId, drop] of inst.drops.entries()) {
      if (now - drop.createdAt > DROP_TTL_MS) {
        inst.drops.delete(dropId);
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'drop_removed',
            mapId: inst.mapData.mapId,
            dropId,
          });
        }
      }
    }

    // Boss respawn timer
    if (inst.bossMonster && inst.bossMonster.state === 'dead') {
      inst.bossRespawnTimer -= dt;
      if (inst.bossRespawnTimer <= 0) {
        inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
        const b = inst.bossMonster;
        b.x = b.homeX;
        b.z = b.homeZ;
        b.y = groundHeightAt(b.x, b.z, b.biome);
        b.hp = b.maxHp;
        b.state = 'patrol';
        b.stateTimer = 0;
        b.targetPlayerId = null;
        b.attackCooldown = 0.6;
        b.knockX = 0;
        b.knockZ = 0;
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'monster_respawn',
            mapId: inst.mapData.mapId,
            monster: toNetworkMonster(b),
          });
        }
        emitSystemChat(`บอส ${b.stats.name} (Lv.${b.stats.level}) ปรากฏตัวใน "${inst.mapData.name}" แล้ว!`, inst.mapData.mapId);
      }
    } else if (inst.bossMonster) {
      inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
    }

    // Only run active monster AI if at least one player is in this map (still track dead respawn timers)
    for (const m of inst.monsters) {
      if (m.attackCooldown > 0) {
        m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      }

      if (Math.abs(m.knockX) > 0.05 || Math.abs(m.knockZ) > 0.05) {
        m.x += m.knockX * dt;
        m.z += m.knockZ * dt;
        const damp = Math.max(0, 1 - dt * 9);
        m.knockX *= damp;
        m.knockZ *= damp;
      }

      if (m.state === 'dead') {
        m.stateTimer += dt;
        if (!m.stats.isBoss && m.stateTimer >= 12.0) {
          m.x = m.homeX;
          m.z = m.homeZ;
          m.y = groundHeightAt(m.x, m.z, m.biome);
          m.hp = m.maxHp;
          m.state = 'patrol';
          m.stateTimer = 0;
          m.targetPlayerId = null;
          m.attackCooldown = 0.5;
          m.knockX = 0;
          m.knockZ = 0;
          if (playersInMap.length > 0) {
            broadcastToMap(inst.mapData.mapId, {
              type: 'monster_respawn',
              mapId: inst.mapData.mapId,
              monster: toNetworkMonster(m),
            });
          }
        }
        continue;
      }

      if (playersInMap.length === 0) continue;

      // Locate nearest living player in map outside warp portal safe zones
      let nearestPlayer: NetworkPlayerState | null = null;
      let nearestDist = Infinity;
      for (const p of playersInMap) {
        if (p.isDead) continue;
        if (isPlayerInsidePortalZone(p.x, p.z, inst.mapData.portals)) continue;
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPlayer = p;
        }
      }

      const distFromHome = Math.hypot(m.x - m.homeX, m.z - m.homeZ);
      const windupDur = m.stats.isBoss ? (m.bossSlamMode ? 0.72 : 0.55) : 0.45;
      const attackDur = m.stats.isBoss ? 0.62 : 0.5;

      if (!nearestPlayer && (m.state === 'chase' || m.state === 'windup' || m.state === 'attack')) {
        m.state = 'patrol';
        m.stateTimer = 0;
        m.targetPlayerId = null;
        m.attackHitFired = true;
      }

      let moveSpeed = 0;
      let desiredYaw = m.yaw;

      if (m.state === 'hitstun') {
        m.stateTimer -= dt;
        if (m.stateTimer <= 0) {
          m.state =
            nearestPlayer && nearestDist < m.stats.aggroRange + 2 && distFromHome < m.stats.leashRange
              ? 'chase'
              : 'patrol';
        }
      } else if (m.state === 'windup') {
        m.stateTimer += dt;
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
        }
        if (m.stateTimer >= windupDur) {
          m.state = 'attack';
          m.stateTimer = 0;
          m.attackHitFired = false;
          m.attackCount++;
        }
      } else if (m.state === 'attack') {
        m.stateTimer += dt;
        const isRanged = m.stats.combatStyle === 'ranged';
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
          if (!isRanged && m.stateTimer < 0.24 && nearestDist > m.stats.bodyRadius + 0.85) {
            moveSpeed = m.stats.isBoss ? 4.4 : 3.0;
          }
          if (m.stateTimer >= 0.2 && !m.attackHitFired) {
            m.attackHitFired = true;
            const reach = m.bossSlamMode ? m.stats.hitReach + 1.3 : m.stats.hitReach;
            if (nearestDist <= reach) {
              broadcastToMap(inst.mapData.mapId, {
                type: 'monster_attack',
                mapId: inst.mapData.mapId,
                monsterId: m.id,
                targetPlayerId: nearestPlayer.id,
                x: m.x,
                y: m.y,
                z: m.z,
                atk: m.stats.atk,
                level: m.stats.level,
                attackMult: m.bossSlamMode ? 1.45 : 1.0,
                isBossSlam: m.bossSlamMode,
                isRanged,
                vfxColorHex: m.stats.attackLightHex,
              });
            }
          }
        }
        if (m.stateTimer >= attackDur) {
          m.state = nearestPlayer && distFromHome < m.stats.leashRange ? 'chase' : 'patrol';
          m.stateTimer = 0;
          m.attackCooldown = m.stats.isBoss ? 1.25 : 1.05;
        }
      } else if (nearestPlayer && nearestDist < m.stats.aggroRange && distFromHome < m.stats.leashRange) {
        m.state = 'chase';
        m.targetPlayerId = nearestPlayer.id;
        desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
        const isRanged = m.stats.combatStyle === 'ranged';
        const stopChaseDist = isRanged
          ? m.stats.attackRange * 0.85
          : m.stats.isBoss
            ? 3.1
            : 1.75;
        if (m.holdingRange && nearestDist > stopChaseDist + 0.45) {
          m.holdingRange = false;
        } else if (!m.holdingRange && nearestDist <= stopChaseDist) {
          m.holdingRange = true;
        }
        if (nearestDist <= m.stats.attackRange && m.attackCooldown <= 0) {
          m.state = 'windup';
          m.stateTimer = 0;
          m.holdingRange = true;
          m.bossSlamMode = m.stats.isBoss && m.attackCount % 3 === 2;
        } else if (!m.holdingRange) {
          moveSpeed = m.stats.moveSpeed;
        }
      } else {
        m.state = 'patrol';
        m.holdingRange = false;
        m.targetPlayerId = null;
        m.patrolTimer -= dt;
        if (m.patrolTimer <= 0) {
          m.patrolTimer = 3.0 + Math.random() * 2.8;
          m.patrolAngle += (Math.random() - 0.5) * 1.15;
        }
        if (distFromHome > (m.stats.isBoss ? 9.5 : 4.5)) {
          desiredYaw = Math.atan2(m.homeX - m.x, m.homeZ - m.z);
        } else {
          desiredYaw = m.patrolAngle;
        }
        moveSpeed = m.stats.isBoss ? 1.8 : 1.55;
      }

      const yawRate = m.state === 'patrol' ? 4.8 : 8.5;
      m.yaw += shortestAngleDiff(m.yaw, desiredYaw) * Math.min(1, dt * yawRate);
      if (moveSpeed > 0.05) {
        m.x += Math.sin(m.yaw) * moveSpeed * dt;
        m.z += Math.cos(m.yaw) * moveSpeed * dt;
      }

      // Soft separation with living players (kept inside stopChaseDist to prevent back-and-forth bouncing)
      for (const p of playersInMap) {
        if (p.isDead) continue;
        const pdx = m.x - p.x;
        const pdz = m.z - p.z;
        const pDist = Math.hypot(pdx, pdz);
        const minDist = m.stats.bodyRadius + 0.52;
        if (pDist < minDist && pDist > 0.001) {
          const push = minDist - pDist;
          m.x += (pdx / pDist) * push * 0.3;
          m.z += (pdz / pDist) * push * 0.3;
        }
      }

      // Keep monsters safely outside every warp portal perimeter
      for (const portal of inst.mapData.portals) {
        const kx = m.x - portal.x;
        const kz = m.z - portal.z;
        const kDist = Math.hypot(kx, kz);
        const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + m.stats.bodyRadius;
        if (kDist < minPortalDist) {
          if (kDist > 0.001) {
            m.x = portal.x + (kx / kDist) * minPortalDist;
            m.z = portal.z + (kz / kDist) * minPortalDist;
          } else {
            m.x = m.homeX;
            m.z = m.homeZ;
          }
          m.patrolAngle = Math.atan2(m.homeX - m.x, m.homeZ - m.z);
        }
      }

      const rDist = Math.hypot(m.x, m.z);
      const maxR = Math.max(18, m.playableRadius - 3.5);
      if (rDist > maxR) {
        const s = maxR / rDist;
        m.x *= s;
        m.z *= s;
      }
      m.y = groundHeightAt(m.x, m.z, m.biome);
    }

    if (playersInMap.length > 0) {
      broadcastToMap(inst.mapData.mapId, {
        type: 'world_tick',
        mapId: inst.mapData.mapId,
        serverTime: now,
        onlineTotal,
        players: playersInMap,
        monsters: inst.monsters.map(toNetworkMonster),
        bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
      });
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    const onlinePlayers = Array.from(clients.values()).filter((c) => Boolean(c.player)).length;
    res.json({ ok: true, onlinePlayers, maps: mapInstances.size });
  });

  app.use('/models', (req, res, next) => {
    if (req.path.endsWith('.glb')) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
  });

  const publicDir = path.resolve(__dirname, 'public');
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.glb') || filePath.endsWith('.webp') || filePath.endsWith('.jpg')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (fs.existsSync(publicDir)) {
      app.use(
        express.static(publicDir, {
          maxAge: '7d',
          fallthrough: true,
          setHeaders(res, filePath) {
            if (filePath.endsWith('.glb')) {
              res.setHeader('Content-Type', 'model/gltf-binary');
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('.webp') || filePath.endsWith('.jpg')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        }),
      );
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  // Keep HTTP sockets open past upstream Cloud Run/GCP LB idle timeouts to avoid mid-stream resets
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 300_000;
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const connId = `p_${Date.now().toString(36)}_${nextPlayerSeq++}`;
    const conn: ClientConn = {
      id: connId,
      ws,
      player: null,
      lastChatAt: 0,
    };
    clients.set(connId, conn);

    ws.on('message', (rawBuf) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(rawBuf.toString()) as ClientToServerMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ping') {
        sendToClient(ws, { type: 'pong', t: msg.t, serverTime: Date.now() });
        return;
      }

      if (msg.type === 'join_world') {
        const cleanPlayer = sanitizePlayerState(connId, msg.player ?? {});
        const firstJoin = !conn.player;
        conn.player = cleanPlayer;
        sendWorldInit(conn, cleanPlayer.mapId);
        if (firstJoin) {
          emitSystemChat(
            `อัศวิน ${cleanPlayer.name} (Lv.${cleanPlayer.level}) เข้าสู่โลกแห่งเอเธอร์แล้ว`,
            cleanPlayer.mapId,
          );
        }
        return;
      }

      if (!conn.player) return;

      if (msg.type === 'switch_map') {
        const prevMapId = conn.player.mapId;
        const nextMapId = WORLD_MAPS_REGISTRY[msg.mapId] ? msg.mapId : ACTIVE_MAP_ID;
        if (prevMapId !== nextMapId) {
          broadcastToMap(prevMapId, { type: 'player_left', playerId: conn.id }, conn.id);
        }
        conn.player.mapId = nextMapId;
        conn.player.x = clampFinite(msg.x, 0, -400, 400);
        conn.player.y = clampFinite(msg.y, 0, -40, 200);
        conn.player.z = clampFinite(msg.z, 12, -400, 400);
        conn.player.yaw = clampFinite(msg.yaw, Math.PI, -Math.PI * 4, Math.PI * 4);
        sendWorldInit(conn, nextMapId);
        return;
      }

      if (msg.type === 'player_state') {
        conn.player = sanitizePlayerState(conn.id, msg.player ?? {}, conn.player.mapId);
        return;
      }

      if (msg.type === 'player_action') {
        const action = typeof msg.action === 'string' ? msg.action.slice(0, 24) : '';
        if (!action) return;
        broadcastToMap(
          conn.player.mapId,
          {
            type: 'player_event',
            playerId: conn.id,
            action,
            comboStep: typeof msg.comboStep === 'number' && Number.isFinite(msg.comboStep) ? msg.comboStep : undefined,
            skillSlot: typeof msg.skillSlot === 'number' && Number.isFinite(msg.skillSlot) ? msg.skillSlot : undefined,
            aimYaw:
              typeof msg.aimYaw === 'number' && Number.isFinite(msg.aimYaw)
                ? clampFinite(msg.aimYaw, conn.player.yaw, -Math.PI * 4, Math.PI * 4)
                : undefined,
            targetX:
              typeof msg.targetX === 'number' && Number.isFinite(msg.targetX)
                ? clampFinite(msg.targetX, conn.player.x, -400, 400)
                : undefined,
            targetY:
              typeof msg.targetY === 'number' && Number.isFinite(msg.targetY)
                ? clampFinite(msg.targetY, conn.player.y, -40, 200)
                : undefined,
            targetZ:
              typeof msg.targetZ === 'number' && Number.isFinite(msg.targetZ)
                ? clampFinite(msg.targetZ, conn.player.z, -400, 400)
                : undefined,
            isSlideCombo: typeof msg.isSlideCombo === 'boolean' ? msg.isSlideCombo : undefined,
            toSeraphic: typeof msg.toSeraphic === 'boolean' ? msg.toSeraphic : undefined,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'crystal_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const idx = typeof msg.crystalIdx === 'number' ? Math.floor(msg.crystalIdx) : -1;
        if (idx < 0 || idx >= Math.max(24, inst.mapData.crystalCoords.length)) return;
        const dirX = clampFinite(msg.dirX, 0, -1, 1);
        const dirZ = clampFinite(msg.dirZ, 1, -1, 1);
        const tintHex =
          typeof msg.tintHex === 'number' && Number.isFinite(msg.tintHex)
            ? Math.max(0, Math.min(0xffffff, Math.floor(msg.tintHex)))
            : 0x7ef9ff;
        broadcastToMap(
          inst.mapData.mapId,
          {
            type: 'crystal_hit',
            mapId: inst.mapData.mapId,
            playerId: conn.id,
            crystalIdx: idx,
            dirX,
            dirZ,
            tintHex,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'monster_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const m = inst.monsters.find((mob) => mob.id === msg.monsterId);
        if (!m || m.state === 'dead') return;

        const dmg = Math.max(1, Math.min(250000, Math.round(clampFinite(msg.damage, 1, 1, 250000))));
        m.hp = Math.max(0, m.hp - dmg);
        const knockMag = m.stats.isBoss ? 2.2 : 6.5;
        const kx = clampFinite(msg.knockX, 0, -1, 1);
        const kz = clampFinite(msg.knockZ, 0, -1, 1);
        m.knockX = kx * knockMag;
        m.knockZ = kz * knockMag;
        m.targetPlayerId = conn.id;

        const killed = m.hp <= 0;
        if (killed) {
          m.state = 'dead';
          m.stateTimer = 0;
          m.targetPlayerId = null;

          // Spawn authoritative shared world drops on kill!
          const goldAmount = m.stats.isBoss ? 110 + m.stats.level * 5 : 14 + m.stats.level * 2;
          spawnDropOnMap(inst, 'gold', goldAmount, m.x, m.z, { ownerHintId: conn.id });

          if (m.stats.isBoss) {
            spawnDropOnMap(inst, 'boss_core', 1, m.x, m.z, { ownerHintId: conn.id });
            spawnDropOnMap(inst, 'exp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            const bossQuestRoll = Math.random();
            const questKind =
              bossQuestRoll < 0.38 ? 'ancient_key' : bossQuestRoll < 0.72 ? 'magic_scroll' : 'mana_shard';
            spawnDropOnMap(inst, questKind, 1, m.x, m.z, { ownerHintId: conn.id });
          } else {
            spawnDropOnMap(inst, 'beast_trophy', 1, m.x, m.z, { ownerHintId: conn.id });
            if (Math.random() < 0.36) {
              spawnDropOnMap(inst, 'hp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            }
            if (Math.random() < 0.24) {
              spawnDropOnMap(inst, 'exp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            }
            const questRoll = Math.random();
            if (questRoll < 0.36) {
              const questKind =
                questRoll < 0.12 ? 'ancient_key' : questRoll < 0.24 ? 'magic_scroll' : 'mana_shard';
              spawnDropOnMap(inst, questKind, 1, m.x, m.z, { ownerHintId: conn.id });
            }
          }

          const stoneDrops = rollUpgradeStoneDrops(m.stats.isBoss);
          for (const stoneKind of stoneDrops) {
            spawnDropOnMap(inst, stoneKind, 1, m.x, m.z, { ownerHintId: conn.id });
            if (stoneKind === 'upgrade_stone_super') {
              emitSystemChat(
                `[ดรอปตำนาน!] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอป หินซุปเปอร์!`,
                inst.mapData.mapId,
              );
            } else if (stoneKind === 'upgrade_stone_high') {
              emitSystemChat(
                `[แรร์ดรอป] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอป หินสกัดระดับสูง!`,
                inst.mapData.mapId,
              );
            }
          }

          const pieceDrop = rollGearPieceDropForMonsterLevel(m.stats.level, m.stats.isBoss);
          if (pieceDrop) {
            spawnDropOnMap(inst, 'gear_piece', 1, m.x, m.z, {
              gearTier: pieceDrop.tier,
              gearPiece: pieceDrop.piece,
              upgradePlus: pieceDrop.upgradePlus,
              ownerHintId: conn.id,
            });
            const def = ARMOR_SET_DEFS[pieceDrop.tier];
            emitSystemChat(
              `[แรร์ดรอป] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอปชิ้นส่วน ${def.shortName} +${pieceDrop.upgradePlus} (Lv.${def.requiredLevel}+) ลงบนพื้น!`,
              inst.mapData.mapId,
            );
          } else if (m.stats.isBoss) {
            emitSystemChat(
              `[ปราบบอส] ${conn.player.name} และสหายพิชิตบอส ${m.stats.name} Lv.${m.stats.level} สำเร็จ!`,
              inst.mapData.mapId,
            );
          }
        } else if (m.state !== 'attack' && (!m.stats.isBoss || Math.random() < 0.32)) {
          m.state = 'hitstun';
          m.stateTimer = m.stats.isBoss ? 0.14 : 0.24;
        }

        broadcastToMap(inst.mapData.mapId, {
          type: 'monster_hit_ack',
          mapId: inst.mapData.mapId,
          monsterId: m.id,
          attackerId: conn.id,
          damage: dmg,
          isCrit: Boolean(msg.isCrit),
          hp: m.hp,
          maxHp: m.maxHp,
          killed,
          xpReward: killed ? m.stats.xpReward : undefined,
        });
        return;
      }

      if (msg.type === 'pickup_drop') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const drop = inst.drops.get(msg.dropId);
        if (!drop) return;
        const dist = Math.hypot(drop.x - conn.player.x, drop.z - conn.player.z);
        if (dist > 6.5) return;
        inst.drops.delete(msg.dropId);
        broadcastToMap(inst.mapData.mapId, {
          type: 'drop_removed',
          mapId: inst.mapData.mapId,
          dropId: drop.id,
          claimedById: conn.id,
        });
        return;
      }

      if (msg.type === 'chat_send') {
        const now = Date.now();
        if (now - conn.lastChatAt < 350) return;
        const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 160) : '';
        if (!text) return;
        const channel: ChatChannel =
          VALID_CHAT_CHANNELS.has(msg.channel) && msg.channel !== 'system'
            ? msg.channel
            : 'world';
        conn.lastChatAt = now;
        pushChatMessage(
          {
            id: `chat_${now}_${nextChatSeq++}`,
            channel,
            senderId: conn.id,
            senderName: conn.player.name,
            senderLevel: conn.player.level,
            mapId: conn.player.mapId,
            text,
            createdAt: now,
          },
          conn.player.mapId,
        );
      }
    });

    ws.on('close', () => {
      const prevPlayer = conn.player;
      clients.delete(connId);
      if (prevPlayer) {
        broadcastToMap(prevPlayer.mapId, { type: 'player_left', playerId: connId });
      }
    });
  });

  setInterval(stepServerWorld, SIM_DT_MS);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Aetherknight Server] Running on http://0.0.0.0:${PORT} (ws path /ws)`);
  });
}

startServer().catch((err) => {
  console.error('[Aetherknight Server] Fatal startup error:', err);
  process.exit(1);
});
