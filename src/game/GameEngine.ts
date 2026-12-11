import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ArrowProjectileManager } from './arrows';
import { SoundFX } from './audio';
import {
  ArticulatedCharacter,
  type CharacterLocomotionState,
  type SkillEvent,
  type WeaponMode,
} from './character';
import { preloadCharacterGlbModels } from './character/glbModels';
import { SkillVFXManager, type SkillKitId, type SkillSlot } from './skills';
import {
  createInstancedGrassField,
  createTerrainMesh,
  type GrassTelemetry,
} from './terrain';
import { createProceduralTextures, createProceduralTexturesAsync, type ProceduralTexturePack } from './textures';
import { createFantasyWorld, createFantasyWorldAsync, type FantasyWorld } from './world';
import { preloadTreeGlbModel } from './world/treeModel';
import {
  DemonMonster,
  isPointInsidePortalSafeZone,
  type MonsterAttackEvent,
  type MonsterKind,
  PORTAL_SAFE_ZONE_RADIUS,
} from './monster';
import { preloadMonsterGlbModelsForMap } from './monsterGlbModels';
import { MonsterProjectileManager } from './monsterProjectiles';
import {
  DEFAULT_WORLD_MAP,
  type PlayerSaveData,
  type PortalDef,
  type WorldMapData,
} from './mapData';
import {
  DEFAULT_GAME_SETTINGS,
  type GameSettings,
  isMobileDevice,
  type PlayerPreferences,
  type QualityLevel,
} from './settings';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  calculateMonsterDamage,
  calculatePlayerDamage,
  computePlayerStats,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  DEFAULT_EQUIPPED_GEAR,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearPieceSlot,
  type GearSlotTier,
  type GearUpgradeLevels,
  getActiveWeaponUpgradeTier,
  getArmorSetButterflyTier,
  getDominantArmorTier,
  getXpRequiredForLevel,
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_LEVEL,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  type PlayerCombatStats,
  type RolledUpgradeStoneKind,
  rollGearPieceDropForMonsterLevel,
  rollUpgradeAttempt,
  rollUpgradeStoneDrops,
  type UpgradeOutcome,
  type UpgradeStoneType,
  type UpgradeVisualTier,
} from './progression';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  DEFAULT_INVENTORY,
  type InventoryState,
  makeFullSetBagItemId,
  makeGearPieceItemId,
  parseGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SHOP_EQUIPMENT_TIERS,
} from './inventory';
import { BlacksmithNpc, preloadBlacksmithNpcModel } from './blacksmithNpc';
import { preloadVillageGuardModel, VillageGuard } from './villageGuard';
import { preloadVillageNpcModels, VillageNpc } from './villageNpcs';
import { MultiplayerClient } from '../network/multiplayerClient';
import { RemotePlayerManager } from './remotePlayers';
import { WorldDropManager } from './worldDrops';
import type {
  ChatChannel,
  ChatMessage,
  NetworkMonsterState,
  NetworkPlayerState,
  ServerToClientMessage,
} from '../shared/multiplayer';

export type CameraPreset = 'close' | 'standard' | 'scenic';
export type AtmosphereMode = 'day' | 'twilight';

export interface FloatingDamagePopup {
  id: number;
  xPct: number;
  yPct: number;
  amount: number;
  isCrit: boolean;
  isPlayerHurt?: boolean;
  createdAt: number;
}

export interface BossHudState {
  alive: boolean;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  nextSpawnSec: number;
  distanceM: number;
}

export interface TargetHudState {
  active: boolean;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  distanceM: number;
  isBoss: boolean;
  kind: MonsterKind;
}

export interface LootDropPopup {
  id: number;
  setTier: ArmorSetTier;
  pieceSlot?: GearPieceSlot;
  upgradePlus?: number;
  nameTh: string;
  requiredLevel: number;
  createdAt: number;
}

export interface PerfSnapshot {
  fps: number;
  frameMs: number;
  renderPassMs: number;
  gpuMs: number | null;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  shadowMapRes: number;
  shadowsEnabled: boolean;
  lightsCount: number;
  dpr: number;
  grass: GrassTelemetry;
}

export interface MiningHudState {
  nearbyOreId: string | null;
  nearbyOreName: string | null;
  active: boolean;
  autoMode: boolean;
  progress: number;
  durationSec: number;
  hasActiveGlove: boolean;
  gloveDurability: number;
  toast: string | null;
}

export interface ExtractStonesResult {
  ok: boolean;
  attempted: number;
  succeeded: number;
  failed: number;
  message: string;
}

export interface UpgradeGearResult {
  ok: boolean;
  outcome?: UpgradeOutcome;
  prevLevel?: number;
  nextLevel?: number;
  destroyed?: boolean;
  message: string;
}

export interface HudSnapshot {
  locomotion: CharacterLocomotionState;
  speedMps: number;
  manaHits: number;
  monstersSlain: number;
  bossesSlain: number;
  highestDamage: number;
  playerHp: number;
  playerMaxHp: number;
  playerLevel: number;
  playerExp: number;
  playerExpToNext: number;
  playerAtk: number;
  playerDef: number;
  levelUpFlash: boolean;
  zoomMultiplier: number;
  boss: BossHudState;
  lockedTarget: TargetHudState;
  hasLockedTarget: boolean;
  autoAttackActive: boolean;
  damagePopups: FloatingDamagePopup[];
  hurtFlash: number;
  comboStep: number;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  weaponUpgradeTier: UpgradeVisualTier;
  armorButterflyTier: UpgradeVisualTier;
  recentLootPopup: LootDropPopup | null;
  isAirborne: boolean;
  isSliding: boolean;
  isPlunging: boolean;
  isTransformed: boolean;
  isTransforming: boolean;
  isDead: boolean;
  canRespawn: boolean;
  coords: { x: number; z: number };
  skillKit: SkillKitId;
  skillCooldowns: [number, number, number, number];
  skillMaxCooldowns: [number, number, number, number];
  activeSkillActive: boolean;
  currentMapId: string;
  currentMapName: string;
  nearbyPortal: PortalDef | null;
  nearbyBlacksmith: boolean;
  nearbyShopNpc: boolean;
  mining: MiningHudState;
  inventory: InventoryState;
  onlineCount: number;
  wsConnected: boolean;
  perf: PerfSnapshot;
}

const _camTarget = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _skillScratch1 = new THREE.Vector3();
const _skillScratch2 = new THREE.Vector3();
const _skillScratch3 = new THREE.Vector3();
const _skillScratch4 = new THREE.Vector3();
const _skillScratch5 = new THREE.Vector3();
const _scratchOrigin = new THREE.Vector3();
const _scratchDir = new THREE.Vector3();
const _scratchUp = new THREE.Vector3(0, 1, 0);
const _targetCenter = new THREE.Vector3();
const _strikeTargetPool = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _sunOffset = new THREE.Vector3(24, 38, 22);
const _bowVolleyDir = new THREE.Vector3();
const EMPTY_POPUPS: FloatingDamagePopup[] = [];
const BASE_CAM_DIST = 6.6;
const MIN_CAM_DIST = 1.65;
const MAX_CAM_DIST = BASE_CAM_DIST * 5.0; // Up to 5x zoom!
const BOSS_SPAWN_INTERVAL_SEC = 300; // 1 Boss Lv.10 every 5 minutes

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function buildProceduralHdrEnv(
  pmrem: THREE.PMREMGenerator,
  mode: AtmosphereMode,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();

  // Gradient sky dome inside PMREM capture scene with HDR light bounces
  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const pos = skyGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const zenith = new THREE.Color(mode === 'day' ? '#4fa8e8' : '#0b1836');
  const horizon = new THREE.Color(mode === 'day' ? '#dcf4ec' : '#1e3554');
  const ground = new THREE.Color(mode === 'day' ? '#3f6b3a' : '#11221e');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 20;
    if (ny >= 0) {
      tmp.copy(horizon).lerp(zenith, Math.pow(ny, 0.65));
    } else {
      tmp.copy(horizon).lerp(ground, Math.min(1, Math.pow(-ny, 0.55) * 1.25));
    }
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));

  const skyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // HDR primary sun/moon emitter orb (>1.0 linear brightness for true steel specular glints)
  const sunOrbGeo = new THREE.SphereGeometry(2.4, 16, 12);
  const sunOrbMat = new THREE.MeshBasicMaterial({
    color: mode === 'day' ? new THREE.Color(6.2, 5.4, 4.1) : new THREE.Color(2.4, 3.0, 5.2),
  });
  const sunOrb = new THREE.Mesh(sunOrbGeo, sunOrbMat);
  sunOrb.position.set(10, 14, 9);
  envScene.add(sunOrb);

  // Cool sky-castle / aurora fill highlight
  const fillOrbGeo = new THREE.SphereGeometry(3.2, 12, 10);
  const fillOrbMat = new THREE.MeshBasicMaterial({
    color: mode === 'day' ? new THREE.Color(1.4, 2.3, 2.8) : new THREE.Color(0.8, 2.4, 2.7),
  });
  const fillOrb = new THREE.Mesh(fillOrbGeo, fillOrbMat);
  fillOrb.position.set(-11, 7, -12);
  envScene.add(fillOrb);

  const rt = pmrem.fromScene(envScene, 0.035);
  skyGeo.dispose();
  skyMat.dispose();
  sunOrbGeo.dispose();
  sunOrbMat.dispose();
  fillOrbGeo.dispose();
  fillOrbMat.dispose();
  return rt;
}

export class FantasyGameEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private isMobile: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private dayEnvRT: THREE.WebGLRenderTarget;
  private twilightEnvRT: THREE.WebGLRenderTarget;
  private hdrRT: THREE.WebGLRenderTarget | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;

  private textures!: ProceduralTexturePack;
  private grassField!: ReturnType<typeof createInstancedGrassField>;
  private terrain!: THREE.Mesh;
  private world!: FantasyWorld;
  private character!: ArticulatedCharacter;
  private arrows!: ArrowProjectileManager;
  private skills!: SkillVFXManager;
  private monsterProjectiles!: MonsterProjectileManager;
  private monsters: DemonMonster[] = [];
  private guards: VillageGuard[] = [];
  private bossMonster: DemonMonster | null = null;
  private bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;
  public readonly sound: SoundFX;

  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private gameplayPaused = false;
  private warmRenderPending = true;
  private mapData: WorldMapData;
  private onPortalEnter?: (portal: PortalDef) => void;
  private portalCooldown = 0;
  private portalDwellTimer = 0;
  private portalStayId: string | null = null;
  private nearbyPortal: PortalDef | null = null;
  private portalTransitioning = false;
  private settings: GameSettings = { ...DEFAULT_GAME_SETTINGS };
  private qualityAppliedOnce = false;
  private adaptiveDprScale = 1.0;
  private slowFrameCount = 0;
  private shadowFrameSkip = 0;
  private atmosphere: AtmosphereMode = 'day';
  private simElapsed = 0;
  private lastFrameMs = performance.now();

  // Frame Debugger / 3D Profiler Telemetry
  private perfSmoothedFps = 60;
  private perfSmoothedFrameMs = 16.7;
  private perfSmoothedRenderMs = 2.0;
  private perfLastDrawCalls = 0;
  private perfLastTriangles = 0;
  private perfGpuMs: number | null = null;
  private gpuTimerExt: {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null = null;
  private gpuPendingQuery: WebGLQuery | null = null;

  // Online Multiplayer & Shared World Sync
  private mpClient: MultiplayerClient;
  private remotePlayers!: RemotePlayerManager;
  private worldDrops!: WorldDropManager;
  private wsConnected = false;
  private selfNetId: string | null = null;
  private onlineCount = 1;
  private serverTimeOffsetMs = 0;
  private netMonsterSeq = 0;
  private netMonstersMap = new Map<string, NetworkMonsterState>();
  private monsterByNetId = new Map<string, DemonMonster>();
  private playerSyncTimer = 0;
  private prevCharPos = new THREE.Vector3();
  private chatMessages: ChatMessage[] = [];
  private onChatUpdate?: (msgs: ChatMessage[]) => void;

  // Input state
  private joystickVec = { x: 0, y: 0 };
  private keys = new Set<string>();

  // Character kinematics & RPG progression stats
  private charPos = new THREE.Vector3(0, 0, 12);
  private charYaw = Math.PI; // Faces -Z toward the shrine and floating castle on spawn!
  private currentSpeed = 0;
  private verticalVel = 0;
  private isGrounded = true;
  private readonly gravity = 24.5;
  private readonly jumpSpeed = 11.2;
  private jumpCrouchTimer = 0;
  private lastJumpPressTime = -10;
  private lastAttackPressTime = -10;
  private slideSparkTimer = 0;
  private cameraShake = 0;
  private footstepTimer = 0;
  private manaHits = 0;
  private monstersSlain = 0;
  private bossesSlain = 0;
  private highestDamage = 0;
  private playerDisplayName = 'Knight';
  private playerLevel = 1;
  private playerExp = 0;
  private playerHp = 100;
  private inventory: InventoryState = {
    ...DEFAULT_INVENTORY,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    pieceCounts: createInitialPieceCounts(1),
    gearUpgradeLevels: createInitialUpgradeLevels(),
  };
  private blacksmithNpc: BlacksmithNpc | null = null;
  private nearbyBlacksmith = false;
  private onBlacksmithInteract?: () => void;
  private villageNpcs: VillageNpc[] = [];
  private nearbyShopNpc = false;
  private onShopInteract?: () => void;
  private onWarpToVillage?: () => boolean;
  private miningOreId: string | null = null;
  private miningAuto = false;
  private miningElapsed = 0;
  private miningDuration = 5.0;
  private miningSparkAccum = 0;
  private miningToast: string | null = null;
  private miningToastTimer = 0;
  private equippedSet: ArmorSetTier = 'lv1';
  private equippedGear: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
  private recentLootPopup: LootDropPopup | null = null;
  private nextLootPopupId = 1;
  private levelUpBannerTimer = 0;
  private nextPopupId = 1;
  private damagePopups: FloatingDamagePopup[] = [];
  private timeSinceLastHurt = 10;
  private hurtFlash = 0;
  private isPlayerDead = false;
  private playerDeathTimer = 0;
  private bowLockedTarget: DemonMonster | null = null;
  private bowAimYaw = Math.PI;
  private slideLungeYaw: number | null = null;
  private lockedTarget: DemonMonster | null = null;
  private autoAttackActive = false;
  private raycaster = new THREE.Raycaster();
  private tapNdc = new THREE.Vector2();
  private tapProj = new THREE.Vector3();
  private tapHeadWorld = new THREE.Vector3();
  private rayHitsScratch: THREE.Intersection[] = [];

  // Third-person camera orbit & 5x zoom state
  private camYaw = 0; // 0 => camera sits at +Z looking toward -Z (behind character)
  private camPitch = 0.24; // slight downward look angle
  private camDist = BASE_CAM_DIST;
  private targetCamDist = BASE_CAM_DIST;
  private targetCamPitch = 0.24;
  private camLookOffsetY = 1.48;
  private smoothCamPos = new THREE.Vector3(0, 3.2, 18.6);
  private smoothCamLook = new THREE.Vector3(0, 1.48, 12);

  // Multi-pointer orbit drag + pinch-to-zoom + tap-to-lock tracking on canvas
  private activePointers = new Map<number, { x: number; y: number }>();
  private pointerMeta = new Map<number, { startX: number; startY: number; downTime: number; dragged: boolean; multiTouch: boolean }>();
  private lastPinchDist: number | null = null;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private hudThrottle = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    options: {
      mapData?: WorldMapData;
      initialPaused?: boolean;
      onReady?: () => void;
      onPortalEnter?: (portal: PortalDef) => void;
      _deferBuild?: boolean;
    } = {},
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.mapData = options.mapData ?? DEFAULT_WORLD_MAP;
    this.onPortalEnter = options.onPortalEnter;
    this.gameplayPaused = Boolean(options.initialPaused);
    this.charPos.set(this.mapData.playerSpawn.x, 0, this.mapData.playerSpawn.z);
    this.prevCharPos.copy(this.charPos);
    this.charYaw = this.mapData.playerSpawn.yaw;
    this.sound = new SoundFX();
    this.mpClient = new MultiplayerClient();
    this.mpClient.onConnectionChange((connected, selfId) => {
      this.wsConnected = connected;
      this.selfNetId = selfId;
      this.hudThrottle = 1;
    });
    this.mpClient.onMessage((msg) => {
      this.handleServerMessage(msg);
    });

    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobile = isMobileDevice();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && (!this.isMobile || window.devicePixelRatio < 2),
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    const initW = container.clientWidth || window.innerWidth;
    const initH = container.clientHeight || window.innerHeight;
    const dpr = this.computeTargetDpr(this.settings.quality);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.quality !== 'low';
    this.renderer.shadowMap.type = this.isMobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);
    const rawGl = this.renderer.getContext() as WebGL2RenderingContext;
    this.gpuTimerExt = rawGl.getExtension('EXT_disjoint_timer_query_webgl2') as {
      TIME_ELAPSED_EXT: number;
      GPU_DISJOINT_EXT: number;
    } | null;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xb7dcd0, 0.0044);

    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.15, 380);

    // Procedural HDR Sky/Sun/Meadow PMREM Environments for rich armor & castle reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.dayEnvRT = buildProceduralHdrEnv(pmremGenerator, 'day');
    this.twilightEnvRT = buildProceduralHdrEnv(pmremGenerator, 'twilight');
    this.scene.environment = this.dayEnvRT.texture;
    this.scene.environmentIntensity = 1.15;
    pmremGenerator.dispose();

    // 3-Point Warm/Cool Outdoor Fantasy HDR Lighting
    this.hemiLight = new THREE.HemisphereLight(0xbbe6ff, 0x355c32, 0.82);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.35);
    this.sunLight.position.copy(_sunOffset);
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.quality !== 'low';
    const initShadowSize = this.isMobile
      ? this.settings.quality === 'high' ? 1024 : 512
      : this.settings.quality === 'high' ? 1536 : 1024;
    this.sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 85;
    const d = this.isMobile ? 16 : 20;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x7ee8fa, 0.62);
    this.rimLight.position.set(-20, 14, -26);
    this.scene.add(this.rimLight);

    // Lazy Half-Float HDR Bloom Post-Processing Pipeline (only allocated when HDR is active)
    if (!this.isSoftwareGl && this.settings.hdrEnabled) {
      this.ensureComposer(initW, initH, dpr);
    }

    if (!options._deferBuild) {
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      this.textures = createProceduralTextures(maxAniso);
      this.terrain = createTerrainMesh(this.textures, this.mapData.biome, this.mapData.playableRadius);
      this.scene.add(this.terrain);

      this.grassField = createInstancedGrassField(this.isMobile, this.mapData.biome);
      this.scene.add(this.grassField.group, this.grassField.flowersMesh);

      this.world = createFantasyWorld(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        this.mapData,
      );
      this.arrows = new ArrowProjectileManager(this.scene);
      this.skills = new SkillVFXManager(this.scene, this.textures);
      this.monsterProjectiles = new MonsterProjectileManager(this.scene);
      this.remotePlayers = new RemotePlayerManager(
        this.scene,
        this.textures,
        this.arrows,
        this.skills,
        this.world,
        () => this.monsters,
      );
      this.worldDrops = new WorldDropManager(this.scene);
      void preloadCharacterGlbModels();
      void preloadBlacksmithNpcModel();
      void preloadVillageNpcModels();
      void preloadVillageGuardModel();
      void preloadTreeGlbModel();
      void preloadMonsterGlbModelsForMap(this.mapData, this.getBossKindForMap(this.mapData));
      this.character = new ArticulatedCharacter(this.textures);
      this.charPos.y = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z);
      this.prevCharPos.copy(this.charPos);
      this.character.group.position.copy(this.charPos);
      this.character.group.rotation.y = this.charYaw;
      this.scene.add(this.character.group);
      this.syncCharacterUpgradeVisuals();

      this.netMonsterSeq = 0;
      this.spawnGuardsForMap();
      for (const sp of this.mapData.monsterSpawns) {
        this.spawnMonsterCluster(sp);
      }
      this.spawnBossAndPrewarm();
      this.bindEvents();
      this.startLoop();
      options.onReady?.();
    }
  }

  public static async createAsync(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    options: {
      mapData?: WorldMapData;
      initialPaused?: boolean;
      onPortalEnter?: (portal: PortalDef) => void;
      yieldFrame?: () => Promise<void>;
      onProgress?: (pct: number, label: string) => void;
      isCancelled?: () => boolean;
    } = {},
  ): Promise<FantasyGameEngine> {
    const yieldFrame =
      options.yieldFrame ??
      (() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    const engine = new FantasyGameEngine(container, onHudUpdate, {
      mapData: options.mapData,
      initialPaused: options.initialPaused,
      onPortalEnter: options.onPortalEnter,
      _deferBuild: true,
    });

    try {
      options.onProgress?.(46, 'กำลังสร้างพื้นผิวและเฉดสีโลกแฟนตาซี...');
      const maxAniso = engine.renderer.capabilities.getMaxAnisotropy();
      engine.textures = await createProceduralTexturesAsync(maxAniso, yieldFrame, (label, stepIdx, total) => {
        const pct = 46 + Math.round((stepIdx / total) * 10);
        options.onProgress?.(pct, label);
      });
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      options.onProgress?.(58, 'กำลังสร้างภูมิประเทศและทุ่งหญ้า 3D...');
      await yieldFrame();
      engine.terrain = createTerrainMesh(engine.textures, engine.mapData.biome, engine.mapData.playableRadius);
      engine.scene.add(engine.terrain);
      engine.grassField = createInstancedGrassField(engine.isMobile, engine.mapData.biome);
      engine.scene.add(engine.grassField.group, engine.grassField.flowersMesh);
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      engine.world = await createFantasyWorldAsync(
        engine.scene,
        engine.textures,
        engine.isSoftwareGl,
        engine.isMobile,
        engine.mapData,
        yieldFrame,
        (label) => {
          options.onProgress?.(66, label);
        },
      );
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      options.onProgress?.(74, 'กำลังเตรียมตัวละครอัศวิน อาวุธ ช่างตีเหล็ก และโมเดลมอนสเตอร์ 3D...');
      await preloadCharacterGlbModels();
      await preloadBlacksmithNpcModel();
      await preloadVillageNpcModels();
      await preloadVillageGuardModel();
      await preloadMonsterGlbModelsForMap(
        engine.mapData,
        engine.getBossKindForMap(engine.mapData),
        (frac, label) => {
          options.onProgress?.(Math.round(75 + frac * 6), label);
        },
      );
      await yieldFrame();
      engine.arrows = new ArrowProjectileManager(engine.scene);
      engine.skills = new SkillVFXManager(engine.scene, engine.textures);
      engine.monsterProjectiles = new MonsterProjectileManager(engine.scene);
      engine.remotePlayers = new RemotePlayerManager(
        engine.scene,
        engine.textures,
        engine.arrows,
        engine.skills,
        engine.world,
        () => engine.monsters,
      );
      engine.worldDrops = new WorldDropManager(engine.scene);
      engine.character = new ArticulatedCharacter(engine.textures);
      engine.charPos.y = engine.world.surfaceHeightAt(engine.charPos.x, engine.charPos.z);
      engine.prevCharPos.copy(engine.charPos);
      engine.character.group.position.copy(engine.charPos);
      engine.character.group.rotation.y = engine.charYaw;
      engine.scene.add(engine.character.group);
      engine.syncCharacterUpgradeVisuals();
      if (options.isCancelled?.()) {
        engine.dispose();
        return engine;
      }

      engine.netMonsterSeq = 0;
      engine.spawnGuardsForMap();
      const spawns = engine.mapData.monsterSpawns;
      const batchSize = 2;
      for (let i = 0; i < spawns.length; i += batchSize) {
        for (let j = i; j < Math.min(i + batchSize, spawns.length); j++) {
          engine.spawnMonsterCluster(spawns[j]);
        }
        const spPct = 78 + Math.round((Math.min(i + batchSize, spawns.length) / Math.max(1, spawns.length)) * 12);
        options.onProgress?.(spPct, 'กำลังอัญเชิญมอนสเตอร์และบอสลงสู่สนามรบ...');
        await yieldFrame();
        if (options.isCancelled?.()) {
          engine.dispose();
          return engine;
        }
      }

      options.onProgress?.(92, 'กำลังคอมไพล์เชดเดอร์และอุ่นเอนจิน 3D...');
      await yieldFrame();
      engine.spawnBossAndPrewarm();
      engine.bindEvents();
      engine.startLoop();
      return engine;
    } catch (err) {
      engine.dispose();
      throw err;
    }
  }

  private getBossKindForMap(mapData: WorldMapData): MonsterKind | null {
    if (mapData.bossSpawn.level <= 0) return null;
    if (mapData.biome === 'demon_cave' || mapData.bossSpawn.level === 31) return 'lv31_worm_boss';
    if (mapData.biome === 'ghost_wasteland' || mapData.bossSpawn.level === 50) return 'lv50_red_giant_boss';
    return 'lv18_panther_boss';
  }

  private spawnGuardsForMap(): void {
    for (let i = 0; i < this.mapData.guardSpawns.length; i++) {
      const guard = new VillageGuard(this.mapData.guardSpawns[i], this.textures, i);
      this.guards.push(guard);
      this.scene.add(guard.group);
    }
    this.syncVillageBlacksmithNpc();
  }

  private syncVillageBlacksmithNpc(): void {
    if (this.blacksmithNpc) {
      this.blacksmithNpc.dispose();
      this.blacksmithNpc = null;
    }
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;

    if (this.mapData.biome === 'village') {
      const nx = -20.2;
      const nz = 31.2;
      const ny = this.world.surfaceHeightAt(nx, nz);
      this.blacksmithNpc = new BlacksmithNpc(this.scene, this.textures, nx, ny, nz, 0.45);
      this.world.colliders.push({ x: nx, z: nz, radius: 0.72 });

      const placements: Array<{
        kind: 'shopkeeper' | 'skill_master' | 'village_chief';
        x: number;
        z: number;
        rotY: number;
      }> = [
        { kind: 'shopkeeper', x: -14.0, z: 15.5, rotY: 0.85 },
        { kind: 'skill_master', x: 14.8, z: 13.0, rotY: -0.95 },
        { kind: 'village_chief', x: 21.5, z: 29.8, rotY: -0.45 },
      ];
      for (const p of placements) {
        const py = this.world.surfaceHeightAt(p.x, p.z);
        const npc = new VillageNpc(this.scene, this.textures, p.kind, p.x, py, p.z, p.rotY);
        this.villageNpcs.push(npc);
        this.world.colliders.push({ x: p.x, z: p.z, radius: 0.72 });
      }
    }
  }

  private spawnMonsterCluster(sp: WorldMapData['monsterSpawns'][number]): void {
    const count = Math.max(1, Math.min(4, sp.count ?? 3));
    const offsets: Array<[number, number]> = [
      [-2.6, 1.8],
      [2.6, 1.8],
      [0, -2.6],
      [2.8, -2.2],
    ];
    for (let i = 0; i < count; i++) {
      const [ox, oz] = offsets[i % offsets.length];
      const mx = count === 1 ? sp.x : sp.x + ox;
      const mz = count === 1 ? sp.z : sp.z + oz;
      const gy = this.world.surfaceHeightAt(mx, mz);
      const mob = new DemonMonster(mx, mz, this.textures, sp.kind, gy);
      mob.networkId = `mon_${this.netMonsterSeq++}`;
      this.monsters.push(mob);
      this.monsterByNetId.set(mob.networkId, mob);
      this.scene.add(mob.group);
    }
  }

  private isPlayerInPortalSafeZone(): boolean {
    return isPointInsidePortalSafeZone(
      this.charPos.x,
      this.charPos.z,
      this.mapData.portals,
      PORTAL_SAFE_ZONE_RADIUS,
    );
  }

  private spawnBossAndPrewarm(): void {
    const bossKind = this.getBossKindForMap(this.mapData);
    if (bossKind) {
      const bx = this.mapData.bossSpawn.x;
      const bz = this.mapData.bossSpawn.z;
      const by = this.world.surfaceHeightAt(bx, bz);
      this.bossMonster = new DemonMonster(bx, bz, this.textures, bossKind, by);
      this.bossMonster.networkId = 'boss_main';
      this.monsters.push(this.bossMonster);
      this.monsterByNetId.set('boss_main', this.bossMonster);
      this.scene.add(this.bossMonster.group);
    } else {
      this.bossMonster = null;
    }
    this.bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;

    this.snapCameraToCharacter();

    if (!this.isSoftwareGl) {
      for (const tex of Object.values(this.textures)) {
        if (tex instanceof THREE.Texture) {
          this.renderer.initTexture(tex);
        }
      }
      this.renderer.compile(this.scene, this.camera);
    }
    this.skills.finishPrewarm();
    this.arrows.finishPrewarm();
  }

  public setOnPortalEnter(cb: (portal: PortalDef) => void): void {
    this.onPortalEnter = cb;
  }

  public setPortalTransitionBusy(busy: boolean): void {
    this.portalTransitioning = busy;
    if (!busy) {
      this.portalCooldown = 1.6;
      this.portalDwellTimer = 0;
    }
  }

  public async transitionToMap(
    nextMapData: WorldMapData,
    spawnOverride?: { x: number; z: number; yaw: number },
    yieldFrame?: () => Promise<void>,
    onProgress?: (pct: number, label: string) => void,
  ): Promise<void> {
    this.portalTransitioning = true;
    this.stopMining();
    this.setLockedTarget(null);
    this.bowLockedTarget = null;
    this.autoAttackActive = false;
    this.keys.clear();
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;

    onProgress?.(48, `กำลังเคลียร์ข้อมูลพื้นที่เดิมและเตรียมฉาก "${nextMapData.name}"...`);

    for (let i = 0; i < this.monsters.length; i++) {
      this.scene.remove(this.monsters[i].group);
      this.monsters[i].dispose();
    }
    this.monsters.length = 0;
    this.monsterByNetId.clear();
    this.netMonstersMap.clear();
    this.netMonsterSeq = 0;
    this.bossMonster = null;
    this.monsterProjectiles?.clear();
    this.remotePlayers?.clear();
    this.worldDrops?.clear();

    for (let i = 0; i < this.guards.length; i++) {
      this.scene.remove(this.guards[i].group);
      this.guards[i].dispose();
    }
    this.guards.length = 0;
    if (this.blacksmithNpc) {
      this.blacksmithNpc.dispose();
      this.blacksmithNpc = null;
    }
    this.nearbyBlacksmith = false;
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;
    this.nearbyShopNpc = false;

    this.scene.remove(this.terrain);
    this.terrain.geometry.dispose();
    (this.terrain.material as THREE.Material).dispose();

    this.scene.remove(this.grassField.group, this.grassField.flowersMesh);
    this.grassField.dispose();

    this.world.dispose();
    this.mapData = nextMapData;

    onProgress?.(60, `กำลังสร้างภูมิประเทศ "${nextMapData.name}"...`);
    this.terrain = createTerrainMesh(this.textures, nextMapData.biome, nextMapData.playableRadius);
    this.scene.add(this.terrain);
    this.grassField = createInstancedGrassField(this.isMobile, nextMapData.biome);
    this.scene.add(this.grassField.group, this.grassField.flowersMesh);

    if (yieldFrame) {
      await yieldFrame();
      this.world = await createFantasyWorldAsync(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        nextMapData,
        yieldFrame,
        (label) => onProgress?.(74, label),
      );
    } else {
      this.world = createFantasyWorld(
        this.scene,
        this.textures,
        this.isSoftwareGl,
        this.isMobile,
        nextMapData,
      );
    }

    this.world.setQuality(this.settings.quality);
    this.grassField.setQuality(this.settings.quality);
    this.world.setAtmosphere(this.atmosphere);
    this.remotePlayers?.setVisualSystems(this.arrows, this.skills, this.world, () => this.monsters);
    this.updateLightingAndPost();

    onProgress?.(82, `กำลังโหลดโมเดลมอนสเตอร์สำหรับ "${nextMapData.name}"...`);
    await preloadMonsterGlbModelsForMap(
      nextMapData,
      this.getBossKindForMap(nextMapData),
      (frac, label) => {
        onProgress?.(Math.round(82 + frac * 6), label);
      },
    );

    onProgress?.(88, `กำลังอัญเชิญมอนสเตอร์และผู้พิทักษ์ใน "${nextMapData.name}"...`);
    if (yieldFrame) await yieldFrame();

    this.spawnGuardsForMap();
    for (const sp of nextMapData.monsterSpawns) {
      this.spawnMonsterCluster(sp);
    }
    this.spawnBossAndPrewarm();

    onProgress?.(96, `เตรียมฉาก "${nextMapData.name}" เรียบร้อยแล้ว`);
    if (yieldFrame) await yieldFrame();

    const sp = spawnOverride ?? nextMapData.playerSpawn;
    const spawnY = this.world.surfaceHeightAt(sp.x, sp.z);
    this.charPos.set(sp.x, spawnY, sp.z);
    this.prevCharPos.copy(this.charPos);
    this.charYaw = sp.yaw;
    this.verticalVel = 0;
    this.isGrounded = true;
    this.character.group.position.copy(this.charPos);
    this.character.group.rotation.y = this.charYaw;
    this.snapCameraToCharacter();

    if (this.mpClient.isConnected()) {
      this.mpClient.sendSwitchMap(nextMapData.mapId, sp.x, spawnY, sp.z, sp.yaw);
    }

    this.portalCooldown = 2.2;
    this.portalDwellTimer = 0;
    this.portalStayId = null;
    this.nearbyPortal = null;
    this.portalTransitioning = false;
    this.hudThrottle = 1;
    onProgress?.(100, `เข้าสู่ "${nextMapData.name}" สำเร็จ`);
  }

  private snapCameraToCharacter(): void {
    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;
    this.smoothCamLook.set(this.charPos.x, this.charPos.y + this.camLookOffsetY, this.charPos.z);
    this.smoothCamPos.set(
      this.charPos.x + Math.sin(this.camYaw) * horiz,
      this.charPos.y + this.camLookOffsetY + vert,
      this.charPos.z + Math.cos(this.camYaw) * horiz,
    );
    this.camera.position.copy(this.smoothCamPos);
    this.camera.lookAt(this.smoothCamLook);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleVisibilityChange = (): void => {
    this.keys.clear();
    this.activePointers.clear();
    this.lastPinchDist = null;
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.lastFrameMs = performance.now();
    this.clock.getDelta();
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      const bloomScale = this.isMobile ? 0.25 : 0.5;
      this.bloomPass.resolution.set(
        Math.max(1, Math.floor(w * bloomScale)),
        Math.max(1, Math.floor(h * bloomScale)),
      );
    }
  };

  private computeTargetDpr(quality: QualityLevel): number {
    if (this.isSoftwareGl) return 1;
    const rawDpr = window.devicePixelRatio || 1;
    const baseDpr = this.isMobile
      ? quality === 'low'
        ? 1
        : quality === 'medium'
          ? Math.min(rawDpr, 1.25)
          : Math.min(rawDpr, 1.5)
      : quality === 'low'
        ? 1
        : quality === 'medium'
          ? Math.min(rawDpr, 1.35)
          : Math.min(rawDpr, 2);
    return Math.max(0.85, baseDpr * this.adaptiveDprScale);
  }

  private ensureComposer(w: number, h: number, dpr: number): void {
    if (this.isSoftwareGl || this.composer) return;
    this.hdrRT = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: this.isMobile ? 0 : 2,
    });
    this.composer = new EffectComposer(this.renderer, this.hdrRT);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomScale = this.isMobile ? 0.25 : 0.5;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(w * bloomScale)), Math.max(1, Math.floor(h * bloomScale))),
      0.24,
      0.42,
      0.96,
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  private disposeComposer(): void {
    if (!this.composer) return;
    this.composer.dispose();
    this.composer = null;
    this.hdrRT?.dispose();
    this.hdrRT = null;
    this.bloomPass?.dispose();
    this.bloomPass = null;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.gameplayPaused) return;
    if (this.isPlayerDead) {
      if ((e.code === 'Enter' || e.code === 'Space') && this.playerDeathTimer >= 0.95 && !e.repeat) {
        e.preventDefault();
        this.respawnPlayer();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) this.triggerJump();
      return;
    }
    if (e.code === 'KeyJ' || e.code === 'KeyF') {
      e.preventDefault();
      if (!e.repeat) this.triggerAttack();
      return;
    }
    if (e.code === 'KeyE') {
      e.preventDefault();
      if (!e.repeat) {
        if (this.nearbyBlacksmith && this.onBlacksmithInteract) {
          this.onBlacksmithInteract();
          return;
        }
        if (this.nearbyShopNpc && this.onShopInteract) {
          this.onShopInteract();
          return;
        }
        if (this.getNearbyOre()) {
          this.startMining(false);
          return;
        }
        this.triggerSlide();
      }
      return;
    }
    if (e.code === 'KeyC' || e.code === 'ControlLeft') {
      e.preventDefault();
      if (!e.repeat) this.triggerSlide();
      return;
    }
    if (e.code === 'KeyQ' || e.code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.toggleWeaponMode();
      return;
    }
    if (e.code === 'KeyR' || e.code === 'KeyT') {
      e.preventDefault();
      if (!e.repeat) this.triggerTransform();
      return;
    }
    if (e.code === 'Digit1' || e.code === 'Numpad1') {
      e.preventDefault();
      if (!e.repeat) this.triggerSkill(1);
      return;
    }
    if (e.code === 'Digit2' || e.code === 'Numpad2') {
      e.preventDefault();
      if (!e.repeat) this.triggerSkill(2);
      return;
    }
    if (e.code === 'Digit3' || e.code === 'Numpad3') {
      e.preventDefault();
      if (!e.repeat) this.triggerSkill(3);
      return;
    }
    if (e.code === 'Digit4' || e.code === 'Numpad4') {
      e.preventDefault();
      if (!e.repeat) this.triggerSkill(4);
      return;
    }
    if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault();
      this.adjustZoomMultiplier(0.45);
      return;
    }
    if (e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault();
      this.adjustZoomMultiplier(-0.45);
      return;
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.gameplayPaused) return;
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const isMulti = this.activePointers.size >= 2;
    this.pointerMeta.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      downTime: performance.now(),
      dragged: false,
      multiTouch: isMulti,
    });
    if (isMulti) {
      for (const meta of this.pointerMeta.values()) {
        meta.multiTouch = true;
      }
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const prev = this.activePointers.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    prev.x = e.clientX;
    prev.y = e.clientY;

    const meta = this.pointerMeta.get(e.pointerId);
    if (meta && !meta.dragged) {
      if (Math.hypot(e.clientX - meta.startX, e.clientY - meta.startY) > 6) {
        meta.dragged = true;
      }
    }

    if (this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist !== null) {
        const delta = this.lastPinchDist - dist;
        this.targetCamDist = THREE.MathUtils.clamp(
          this.targetCamDist + delta * 0.048,
          MIN_CAM_DIST,
          MAX_CAM_DIST,
        );
      }
      this.lastPinchDist = dist;
      return;
    }

    if (meta && !meta.dragged) {
      return;
    }

    // Responsive, effortless free camera rotation
    this.camYaw -= dx * 0.0072;
    this.targetCamPitch = THREE.MathUtils.clamp(this.targetCamPitch + dy * 0.0056, -0.28, 1.18);
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const meta = this.pointerMeta.get(e.pointerId);
    this.pointerMeta.delete(e.pointerId);
    const wasSinglePointer = this.activePointers.size === 1;
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = null;
    }

    if (
      meta &&
      wasSinglePointer &&
      !meta.dragged &&
      !meta.multiTouch &&
      !this.gameplayPaused &&
      !this.isPlayerDead &&
      performance.now() - meta.downTime < 350
    ) {
      this.tryLockMonsterFromTap(e.clientX, e.clientY);
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    const step = Math.max(0.35, this.targetCamDist * 0.085);
    const dir = Math.sign(e.deltaY);
    if (dir !== 0) {
      this.targetCamDist = THREE.MathUtils.clamp(this.targetCamDist + dir * step, MIN_CAM_DIST, MAX_CAM_DIST);
    }
  };

  public setJoystickInput(x: number, y: number): void {
    this.joystickVec.x = THREE.MathUtils.clamp(x, -1, 1);
    this.joystickVec.y = THREE.MathUtils.clamp(y, -1, 1);
  }

  private launchJumpNow(speedMultiplier = 1.0): void {
    this.jumpCrouchTimer = 0;
    this.character.clearJumpCrouch();
    this.isGrounded = false;
    this.verticalVel = this.jumpSpeed * speedMultiplier;
    this.character.setAirborneState(false, this.verticalVel, false);
    this.sound.playJump();
    if (this.wsConnected) {
      this.mpClient.send({ type: 'player_action', action: 'jump' });
    }

    const dustDir = _moveVec.set(-Math.sin(this.charYaw), 0.35, -Math.cos(this.charYaw)).normalize();
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.1, this.charPos.z);
    this.world.spawnPunchSparks(_scratchOrigin, dustDir, 12, 0xc7f9cc);
  }

  public triggerJump(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    const now = performance.now() * 0.001;
    this.lastJumpPressTime = now;

    if (!this.isGrounded) {
      if (
        now - this.lastAttackPressTime <= 0.24 &&
        !this.character.isPlunging() &&
        (this.character.weaponMode !== 'bow' || this.character.canTriggerBowAirVolley())
      ) {
        this.startAirSpecialFromJump();
      }
      return;
    }

    if (now - this.lastAttackPressTime <= 0.22) {
      this.launchJumpNow(this.character.weaponMode === 'bow' ? 0.88 : 1.04);
      this.startAirSpecialFromJump();
      return;
    }

    if (this.jumpCrouchTimer > 0) return;
    this.jumpCrouchTimer = 0.095;
    this.character.startJumpCrouch();
  }

  public triggerSlide(): void {
    if (this.isPlayerDead || !this.isGrounded || this.character.isTransforming()) return;
    this.jumpCrouchTimer = 0;
    if (this.character.triggerSlide()) {
      this.sound.playSlide();
      this.slideSparkTimer = 0.05;
      if (this.wsConnected) {
        this.mpClient.send({ type: 'player_action', action: 'slide' });
      }
      const backDir = _moveVec.set(-Math.sin(this.charYaw), 0.28, -Math.cos(this.charYaw)).normalize();
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z);
      this.world.spawnPunchSparks(_scratchOrigin, backDir, 16, 0xd9f99d);
    }
  }

  public triggerTransform(): void {
    if (this.isPlayerDead) return;
    const res = this.character.triggerTransform();
    if (!res.started) return;

    this.jumpCrouchTimer = 0;
    this.sound.playTransform(res.toSeraphic);
    if (this.wsConnected) {
      this.mpClient.send({ type: 'player_action', action: 'transform', toSeraphic: res.toSeraphic });
      this.sendImmediatePlayerState();
    }
    _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.9, this.charPos.z);
    this.world.spawnPunchSparks(
      _scratchOrigin,
      _scratchUp,
      res.toSeraphic ? 24 : 14,
      res.toSeraphic ? 0xbae6fd : 0xfde68a,
    );
  }

  public triggerSkill(slot: SkillSlot): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    // Skills can ONLY be used when a living target has been clicked/locked
    if (!this.lockedTarget || this.lockedTarget.state === 'dead') return;

    const target = this.lockedTarget;
    const dx = target.position.x - this.charPos.x;
    const dz = target.position.z - this.charPos.z;
    const targetYaw = dx * dx + dz * dz > 0.001 ? Math.atan2(dx, dz) : this.charYaw;

    const res = this.character.triggerSkill(slot);
    if (!res.started) return;

    this.charYaw = targetYaw;
    this.jumpCrouchTimer = 0;
    if (this.wsConnected) {
      const targetCenter = this.findSkillTargetCenter(24, 6.5);
      this.mpClient.send({
        type: 'player_action',
        action: 'skill',
        skillSlot: slot,
        aimYaw: Math.round(targetYaw * 1000) / 1000,
        targetX: Math.round(targetCenter.x * 100) / 100,
        targetY: Math.round(targetCenter.y * 100) / 100,
        targetZ: Math.round(targetCenter.z * 100) / 100,
      });
    }
    if (this.character.weaponMode === 'bow') {
      this.bowLockedTarget = target;
      this.bowAimYaw = targetYaw;
      if (res.kit !== 'seraph_bow' || slot !== 4) {
        this.sound.playBowDraw();
      }
    } else {
      this.sound.playSwordSlash(slot === 4 ? 3 : slot);
    }
  }

  private findSkillTargetCenter(maxDist = 18, defaultForwardDist = 6.2, out: THREE.Vector3 = _targetCenter): THREE.Vector3 {
    const facingX = Math.sin(this.charYaw);
    const facingZ = Math.cos(this.charYaw);
    const focus =
      this.lockedTarget && this.lockedTarget.state !== 'dead'
        ? this.lockedTarget
        : this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
          ? this.bowLockedTarget
          : null;
    if (focus) {
      const d = Math.hypot(
        focus.position.x - this.charPos.x,
        focus.position.z - this.charPos.z,
      );
      if (d <= maxDist + 6) {
        return out.set(
          focus.position.x,
          this.world.surfaceHeightAt(focus.position.x, focus.position.z),
          focus.position.z,
        );
      }
    }

    let best: DemonMonster | null = null;
    let bestScore = -Infinity;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist || dist < 0.2) continue;
      const align = (dx * facingX + dz * facingZ) / dist;
      const score = align * 12 - dist * 0.45;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (best) {
      return out.set(
        best.position.x,
        this.world.surfaceHeightAt(best.position.x, best.position.z),
        best.position.z,
      );
    }
    const tx = this.charPos.x + facingX * defaultForwardDist;
    const tz = this.charPos.z + facingZ * defaultForwardDist;
    return out.set(tx, this.world.surfaceHeightAt(tx, tz), tz);
  }

  private syncCharacterUpgradeVisuals(): void {
    if (!this.character) return;
    const wTier = getActiveWeaponUpgradeTier(
      this.character.weaponMode,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
    );
    const bTier = getArmorSetButterflyTier(
      this.character.armorEquipped,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
    );
    this.character.setUpgradeVisualTiers(wTier, bTier);
  }

  private getPlayerStats(): PlayerCombatStats {
    return computePlayerStats(
      this.playerLevel,
      this.playerExp,
      this.character.armorEquipped,
      this.character.transformed,
      this.character.weaponMode,
      this.equippedSet,
      this.equippedGear,
      this.inventory.gearUpgradeLevels,
    );
  }

  public connectOnline(displayName?: string): void {
    if (displayName && displayName.trim()) {
      this.playerDisplayName = displayName.trim().slice(0, 48);
    }
    this.mpClient.connect(this.buildNetworkPlayerState(0, 0));
  }

  public setOnChatUpdate(cb: ((msgs: ChatMessage[]) => void) | undefined): void {
    this.onChatUpdate = cb;
    cb?.([...this.chatMessages]);
  }

  public getChatMessages(): ChatMessage[] {
    return [...this.chatMessages];
  }

  public sendChat(channel: ChatChannel, text: string): void {
    if (!text.trim()) return;
    if (!this.mpClient.isConnected()) {
      this.connectOnline();
    }
    this.mpClient.sendChat(channel, text);
  }

  private buildNetworkPlayerState(vx: number, vz: number): NetworkPlayerState {
    const stats = this.getPlayerStats();
    return {
      id: this.selfNetId ?? 'local',
      name: this.playerDisplayName || 'Knight',
      level: this.playerLevel,
      mapId: this.mapData.mapId,
      x: Math.round(this.charPos.x * 100) / 100,
      y: Math.round(this.charPos.y * 100) / 100,
      z: Math.round(this.charPos.z * 100) / 100,
      yaw: Math.round(this.charYaw * 1000) / 1000,
      vx: Math.round(vx * 100) / 100,
      vy: Math.round(this.verticalVel * 100) / 100,
      vz: Math.round(vz * 100) / 100,
      hp: Math.max(0, Math.round(this.playerHp)),
      maxHp: stats.maxHp,
      weaponMode: this.character?.weaponMode ?? 'sword',
      armorEquipped: this.character?.armorEquipped ?? true,
      equippedSet: this.equippedSet,
      equippedGear: { ...this.equippedGear },
      weaponUpgradeTier: getActiveWeaponUpgradeTier(
        this.character?.weaponMode ?? 'sword',
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
      ),
      armorButterflyTier: getArmorSetButterflyTier(
        this.character?.armorEquipped ?? true,
        this.equippedGear,
        this.inventory.gearUpgradeLevels,
      ),
      isTransformed: this.character?.transformed ?? false,
      isSliding: this.character?.isSliding() ?? false,
      isDead: this.isPlayerDead,
    };
  }

  private sendImmediatePlayerState(): void {
    if (!this.wsConnected) return;
    this.mpClient.send({ type: 'player_state', player: this.buildNetworkPlayerState(0, 0) });
  }

  private getTierAccentTint(tier: ArmorSetTier): number {
    switch (tier) {
      case 'lv50':
        return 0xfb7185;
      case 'lv40':
        return 0xfbbf24;
      case 'lv30':
        return 0xc084fc;
      case 'lv20':
        return 0x38bdf8;
      case 'lv10':
        return 0x4ade80;
      default:
        return 0xe2e8f0;
    }
  }

  private grantGearPieceDrop(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    worldX: number,
    worldZ: number,
    worldY: number,
    upgradePlus = 0,
  ): void {
    const counts = this.inventory.pieceCounts[tier];
    counts[piece] = Math.min(999, (counts[piece] ?? 0) + 1);
    const plus = Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(upgradePlus)));
    if (plus > 0) {
      const prevLv = this.inventory.gearUpgradeLevels[tier][piece] ?? 0;
      if (plus > prevLv) {
        this.inventory.gearUpgradeLevels[tier][piece] = plus;
        this.syncCharacterUpgradeVisuals();
      }
    }
    const setDef = ARMOR_SET_DEFS[tier];
    this.recentLootPopup = {
      id: this.nextLootPopupId++,
      setTier: tier,
      pieceSlot: piece,
      upgradePlus: plus > 0 ? plus : undefined,
      nameTh:
        plus > 0
          ? `${PIECE_SLOT_LABEL_TH[piece]} +${plus} · ${setDef.shortName}`
          : `${PIECE_SLOT_LABEL_TH[piece]} · ${setDef.shortName}`,
      requiredLevel: setDef.requiredLevel,
      createdAt: performance.now(),
    };
    const dropTint = this.getTierAccentTint(tier);
    this.world.spawnSlamShockwave(_scratchOrigin.set(worldX, worldY + 0.1, worldZ), dropTint);
    this.world.spawnPunchSparks(_scratchOrigin.set(worldX, worldY + 1.0, worldZ), _scratchUp, 36, dropTint);
    this.sound.playDivineImpact();
    this.hudThrottle = 1;
  }

  private handleServerMessage(msg: ServerToClientMessage): void {
    if (msg.type === 'chat_message') {
      this.chatMessages = [...this.chatMessages.slice(-99), msg.message];
      this.onChatUpdate?.([...this.chatMessages]);
      return;
    }

    if (msg.type === 'world_init') {
      this.selfNetId = msg.selfId;
      this.serverTimeOffsetMs = msg.serverTime - Date.now();
      this.onlineCount = Math.max(1, msg.onlineTotal);
      this.chatMessages = msg.chatHistory.slice(-100);
      this.onChatUpdate?.([...this.chatMessages]);
      if (msg.mapId !== this.mapData.mapId) return;
      this.netMonstersMap.clear();
      for (const m of msg.monsters) {
        this.netMonstersMap.set(m.id, m);
      }
      this.bossSpawnTimer = msg.bossNextSpawnSec;
      this.remotePlayers?.syncSnapshot(msg.players, this.selfNetId);
      this.worldDrops?.syncDrops(msg.drops);
      return;
    }

    if (msg.type === 'world_tick') {
      this.serverTimeOffsetMs = msg.serverTime - Date.now();
      this.onlineCount = Math.max(1, msg.onlineTotal);
      if (msg.mapId !== this.mapData.mapId) return;
      this.bossSpawnTimer = msg.bossNextSpawnSec;
      for (const m of msg.monsters) {
        this.netMonstersMap.set(m.id, m);
      }
      this.remotePlayers?.syncSnapshot(msg.players, this.selfNetId);
      return;
    }

    if (msg.type === 'player_left') {
      this.remotePlayers?.removePlayer(msg.playerId);
      return;
    }

    if (msg.type === 'player_event') {
      this.remotePlayers?.playAction(msg);
      return;
    }

    if (msg.type === 'monster_respawn') {
      if (msg.mapId !== this.mapData.mapId) return;
      this.netMonstersMap.set(msg.monster.id, msg.monster);
      const mob = this.monsterByNetId.get(msg.monster.id);
      if (mob) {
        mob.forceRespawn(msg.monster.x, msg.monster.z, msg.monster.y);
        if (mob.isBoss) {
          _scratchOrigin.set(mob.position.x, mob.position.y + 0.15, mob.position.z);
          this.world.spawnSlamShockwave(_scratchOrigin, 0xff4518);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 40, 0xfbbf24);
          this.sound.playBossSpawn();
        }
      }
      return;
    }

    if (msg.type === 'monster_hit_ack') {
      if (msg.mapId !== this.mapData.mapId) return;
      const net = this.netMonstersMap.get(msg.monsterId);
      if (net) {
        net.hp = msg.hp;
        if (msg.killed) net.state = 'dead';
      }
      const mob = this.monsterByNetId.get(msg.monsterId);
      const isMine = msg.attackerId === this.selfNetId;
      if (mob) {
        mob.hp = msg.hp;
        _scratchOrigin.set(mob.position.x, mob.position.y + mob.stats.hpBarHeight * 0.5, mob.position.z);
        this.pushDamagePopup(_scratchOrigin, msg.damage, msg.isCrit, false);

        const hasAttackerPos = isMine
          ? (_scratchDir.copy(this.charPos), true)
          : Boolean(this.remotePlayers?.getPlayerPosition(msg.attackerId, _scratchDir));
        const dir = hasAttackerPos
          ? _scratchDir.subVectors(mob.position, _scratchDir).setY(0.25)
          : _scratchDir.set(0, 0.3, 1);
        if (dir.lengthSq() < 0.01) dir.set(0, 0.3, 1);
        else dir.normalize();

        this.world.spawnPunchSparks(
          _scratchOrigin,
          dir,
          msg.killed ? 34 : msg.isCrit ? 28 : 18,
          msg.isCrit ? 0xfef08a : 0x7dd3fc,
        );
        if (msg.killed) {
          mob.markDeadFromNetwork();
          mob.setLocked(false);
          if (this.lockedTarget === mob) {
            this.setLockedTarget(null);
          }
        }
      }

      if (isMine) {
        if (msg.damage > this.highestDamage) {
          this.highestDamage = msg.damage;
        }
        if (msg.killed) {
          this.monstersSlain++;
          if (mob?.isBoss) {
            this.bossesSlain++;
          }
          this.sound.playMonsterSlain();
          this.awardMonsterKillExp(
            mob?.name ?? 'มอนสเตอร์',
            mob?.level ?? 1,
            msg.xpReward ?? mob?.xpReward ?? 24,
            Boolean(mob?.isBoss),
          );
          this.sendImmediatePlayerState();
        } else {
          this.sound.playMonsterHit();
          if (mob && mob.state !== 'dead' && (!this.lockedTarget || this.lockedTarget.state === 'dead')) {
            this.setLockedTarget(mob);
          }
        }
      }
      return;
    }

    if (msg.type === 'monster_attack') {
      if (msg.mapId !== this.mapData.mapId) return;
      const mob = this.monsterByNetId.get(msg.monsterId);
      const sparkHex = msg.vfxColorHex ?? mob?.stats.attackLightHex ?? 0xff7b47;
      if (msg.isBossSlam && !msg.isRanged) {
        _scratchOrigin.set(msg.x, msg.y + 0.12, msg.z);
        this.world.spawnSlamShockwave(_scratchOrigin, sparkHex);
        this.cameraShake = Math.max(this.cameraShake, 0.3);
      }

      if (msg.targetPlayerId !== this.selfNetId) {
        if (this.remotePlayers?.getPlayerPosition(msg.targetPlayerId, _scratchOrigin)) {
          _scratchOrigin.y += 1.25;
          if (msg.isRanged) {
            const muzzle = _scratchDir.set(msg.x, msg.y + (mob?.stats.targetHeight ?? 2.2) * 0.62, msg.z);
            if (mob) mob.getMuzzleWorldPos(muzzle);
            this.monsterProjectiles.spawn({
              origin: muzzle,
              targetPos: _scratchOrigin,
              speed: mob?.stats.projectileSpeed ?? 18,
              colorHex: sparkHex,
              isBoss: Boolean(mob?.isBoss),
              isSlam: msg.isBossSlam,
            });
          } else {
            _scratchDir.set(_scratchOrigin.x - msg.x, 0.2, _scratchOrigin.z - msg.z);
            if (_scratchDir.lengthSq() < 0.001) _scratchDir.set(0, 1, 0);
            else _scratchDir.normalize();
            this.world.spawnPunchSparks(_scratchOrigin, _scratchDir, 12, sparkHex);
          }
        }
        return;
      }

      if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
        return;
      }

      if (msg.isRanged) {
        const muzzle = _scratchOrigin.set(msg.x, msg.y + (mob?.stats.targetHeight ?? 2.2) * 0.62, msg.z);
        if (mob) mob.getMuzzleWorldPos(muzzle);
        const dest = _scratchDir.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
        this.monsterProjectiles.spawn({
          origin: muzzle,
          targetPos: dest,
          speed: mob?.stats.projectileSpeed ?? 18,
          colorHex: sparkHex,
          isBoss: Boolean(mob?.isBoss),
          isSlam: msg.isBossSlam,
          onImpact: (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.applyMonsterHitToPlayer(
              msg.atk,
              msg.level,
              msg.attackMult,
              msg.isBossSlam,
              impactPos,
              travelDir,
              sparkHex,
              false,
            );
          },
        });
        return;
      }

      _scratchDir.set(this.charPos.x - msg.x, 0.2, this.charPos.z - msg.z).normalize();
      this.applyMonsterHitToPlayer(
        msg.atk,
        msg.level,
        msg.attackMult,
        msg.isBossSlam,
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
        _scratchDir,
        sparkHex,
        true,
      );
      return;
    }

    if (msg.type === 'drop_spawn') {
      if (msg.mapId !== this.mapData.mapId) return;
      this.worldDrops?.spawnOrUpdateDrop(msg.drop);
      return;
    }

    if (msg.type === 'drop_removed') {
      if (msg.mapId !== this.mapData.mapId) return;
      const removed = this.worldDrops?.removeDrop(msg.dropId);
      if (removed && msg.claimedById === this.selfNetId) {
        if (removed.kind === 'gold') {
          this.inventory.gold = Math.min(10000000, this.inventory.gold + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'hp_potion') {
          this.inventory.hpPotions = Math.min(999, this.inventory.hpPotions + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'exp_potion') {
          this.inventory.expPotions = Math.min(999, this.inventory.expPotions + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'ancient_key') {
          this.inventory.ancientKeys = Math.min(9999, this.inventory.ancientKeys + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'mana_shard') {
          this.inventory.manaShards = Math.min(9999, this.inventory.manaShards + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'magic_scroll') {
          this.inventory.magicScrolls = Math.min(9999, this.inventory.magicScrolls + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'beast_trophy') {
          this.inventory.beastTrophies = Math.min(9999, this.inventory.beastTrophies + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'boss_core') {
          this.inventory.bossCores = Math.min(999, this.inventory.bossCores + removed.amount);
          this.inventory.divineElixirs = Math.min(999, this.inventory.divineElixirs + 1);
          this.sound.playDivineImpact();
        } else if (removed.kind === 'upgrade_stone_normal') {
          this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + removed.amount);
          this.sound.playCrystalHit();
        } else if (removed.kind === 'upgrade_stone_high') {
          this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + removed.amount);
          this.sound.playDivineImpact();
        } else if (removed.kind === 'upgrade_stone_super') {
          this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + removed.amount);
          this.sound.playDivineImpact();
        } else if (removed.kind === 'gear_piece' && removed.gearTier && removed.gearPiece) {
          this.grantGearPieceDrop(
            removed.gearTier,
            removed.gearPiece,
            removed.x,
            removed.z,
            removed.y,
            removed.upgradePlus ?? 0,
          );
        }
        this.hudThrottle = 1;
      }
    }
  }

  private applyMonsterHitToPlayer(
    atk: number,
    level: number,
    attackMult: number,
    isBossSlam: boolean,
    hitPos: THREE.Vector3,
    hitDir: THREE.Vector3,
    sparkHex: number,
    syncNetOnDeath: boolean,
  ): void {
    const dmg = calculateMonsterDamage(atk, level, attackMult, this.getPlayerStats());
    this.playerHp = Math.max(0, this.playerHp - dmg);
    this.timeSinceLastHurt = 0;
    this.hurtFlash = 1.0;

    this.pushDamagePopup(hitPos, dmg, isBossSlam, true);
    this.world.spawnPunchSparks(hitPos, hitDir, 14, sparkHex);

    if (this.playerHp <= 0) {
      this.isPlayerDead = true;
      this.playerDeathTimer = 0;
      this.currentSpeed = 0;
      this.jumpCrouchTimer = 0;
      this.keys.clear();
      this.joystickVec.x = 0;
      this.joystickVec.y = 0;
      this.character.triggerDeath();
      this.sound.playPlayerDeath();
      if (syncNetOnDeath || this.wsConnected) {
        this.sendImmediatePlayerState();
      }
    } else {
      this.sound.playPlayerHurt();
    }
  }

  private pushDamagePopup(worldPos: THREE.Vector3, amount: number, isCrit: boolean, isPlayerHurt = false): void {
    _projVec.copy(worldPos);
    _projVec.y += 0.45 + Math.random() * 0.35;
    _projVec.project(this.camera);
    if (_projVec.z >= 1 || _projVec.z <= -1) return;

    const xPct = THREE.MathUtils.clamp((_projVec.x * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 4, 8, 92);
    const yPct = THREE.MathUtils.clamp((-_projVec.y * 0.5 + 0.5) * 100 + (Math.random() - 0.5) * 3, 12, 86);
    this.damagePopups.push({
      id: this.nextPopupId++,
      xPct,
      yPct,
      amount,
      isCrit,
      isPlayerHurt,
      createdAt: performance.now(),
    });
    if (this.damagePopups.length > 12) {
      this.damagePopups.splice(0, this.damagePopups.length - 12);
    }
  }

  private pushSystemChatMessage(text: string): void {
    const msg: ChatMessage = {
      id: `sys_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
      channel: 'system',
      senderId: 'system',
      senderName: 'ระบบ',
      senderLevel: this.playerLevel,
      mapId: this.mapData.mapId,
      text,
      createdAt: Date.now(),
    };
    this.chatMessages = [...this.chatMessages.slice(-99), msg];
    this.onChatUpdate?.([...this.chatMessages]);
  }

  private awardMonsterKillExp(
    monsterName: string,
    monsterLevel: number,
    baseXp: number,
    isBoss: boolean,
  ): void {
    const levelGap = this.playerLevel - monsterLevel;
    const isLevelGapPenalty = levelGap > 10;
    const gained = isLevelGapPenalty ? 1 : Math.max(1, Math.round(baseXp));
    const tag = isBoss ? ' (บอส)' : '';
    if (this.playerLevel >= MAX_PLAYER_LEVEL) {
      this.playerExp = 0;
      this.pushSystemChatMessage(
        `กำจัด ${monsterName} Lv.${monsterLevel}${tag} (เลเวลเต็ม Lv.${MAX_PLAYER_LEVEL})`,
      );
      return;
    }
    this.awardExp(gained);
    this.pushSystemChatMessage(
      `กำจัด ${monsterName} Lv.${monsterLevel}${tag} ได้รับ +${gained.toLocaleString()} EXP${
        isLevelGapPenalty ? ' (เลเวลสูงเกินมอนสเตอร์มากกว่า 10)' : ''
      }`,
    );
  }

  private awardExp(xp: number): void {
    if (xp <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) {
      if (this.playerLevel >= MAX_PLAYER_LEVEL) {
        this.playerExp = 0;
      }
      return;
    }
    this.playerExp += xp;
    let leveledUp = false;
    let needed = getXpRequiredForLevel(this.playerLevel);
    while (this.playerExp >= needed && this.playerLevel < MAX_PLAYER_LEVEL) {
      this.playerExp -= needed;
      this.playerLevel++;
      leveledUp = true;
      needed = getXpRequiredForLevel(this.playerLevel);
    }
    if (this.playerLevel >= MAX_PLAYER_LEVEL) {
      this.playerExp = 0;
    }
    if (leveledUp) {
      this.levelUpBannerTimer = 2.6;
      const stats = this.getPlayerStats();
      this.playerHp = stats.maxHp;
      this.sound.playLevelUp();
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z);
      this.world.spawnSlamShockwave(_scratchOrigin, 0xfef08a);
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z);
      this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 34, 0xfde047);
    }
  }

  private damageMonster(
    m: DemonMonster,
    rawSkillDamage: number,
    hitDir: THREE.Vector3,
    sparkTint = 0x7dd3fc,
    sparkCount = 24,
  ): void {
    if (m.state === 'dead') return;
    const stats = this.getPlayerStats();
    const skillRatio = Math.max(0.35, rawSkillDamage / 36);
    const { damage, isCrit } = calculatePlayerDamage(stats, skillRatio, m.level, m.def);

    if (this.wsConnected && this.netMonstersMap.size > 0 && m.networkId) {
      m.triggerLocalHitFeedback(this.charPos);
      _scratchDir.copy(hitDir);
      _scratchDir.y = 0;
      if (_scratchDir.lengthSq() < 0.001) {
        _scratchDir.copy(m.position).sub(this.charPos);
        _scratchDir.y = 0;
      }
      if (_scratchDir.lengthSq() > 0.001) _scratchDir.normalize();
      this.mpClient.send({
        type: 'monster_hit',
        mapId: this.mapData.mapId,
        monsterId: m.networkId,
        damage,
        isCrit,
        knockX: _scratchDir.x,
        knockZ: _scratchDir.z,
      });
      return;
    }

    if (damage > this.highestDamage) {
      this.highestDamage = damage;
    }
    const killed = m.takeDamage(damage, this.charPos);
    _scratchOrigin.set(m.position.x, m.position.y + m.stats.hpBarHeight * 0.5, m.position.z);
    this.pushDamagePopup(_scratchOrigin, damage, isCrit, false);
    this.world.spawnPunchSparks(
      _scratchOrigin,
      hitDir,
      killed ? 38 : isCrit ? sparkCount + 10 : sparkCount,
      isCrit ? 0xfef08a : sparkTint,
    );

    if (killed) {
      this.monstersSlain++;
      const goldGain = m.isBoss ? 110 + m.level * 5 : 14 + m.level * 2;
      this.inventory.gold = Math.min(10000000, this.inventory.gold + goldGain);
      if (m.isBoss) {
        this.bossesSlain++;
        this.inventory.bossCores = Math.min(999, this.inventory.bossCores + 1);
        this.inventory.divineElixirs = Math.min(999, this.inventory.divineElixirs + 1);
        this.inventory.expPotions = Math.min(999, this.inventory.expPotions + 1);
      } else {
        this.inventory.beastTrophies = Math.min(9999, this.inventory.beastTrophies + 1);
        if (Math.random() < 0.36) {
          this.inventory.hpPotions = Math.min(999, this.inventory.hpPotions + 1);
        }
        if (Math.random() < 0.24) {
          this.inventory.expPotions = Math.min(999, this.inventory.expPotions + 1);
        }
        const questRoll = Math.random();
        if (questRoll < 0.12) {
          this.inventory.ancientKeys = Math.min(9999, this.inventory.ancientKeys + 1);
        } else if (questRoll < 0.24) {
          this.inventory.magicScrolls = Math.min(9999, this.inventory.magicScrolls + 1);
        } else if (questRoll < 0.36) {
          this.inventory.manaShards = Math.min(9999, this.inventory.manaShards + 1);
        }
      }

      const stoneDrops = rollUpgradeStoneDrops(m.isBoss);
      for (const stoneKind of stoneDrops) {
        if (stoneKind === 'upgrade_stone_normal') {
          this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + 1);
        } else if (stoneKind === 'upgrade_stone_high') {
          this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + 1);
        } else if (stoneKind === 'upgrade_stone_super') {
          this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + 1);
        }
      }

      const pieceDrop = rollGearPieceDropForMonsterLevel(m.level, m.isBoss);
      if (pieceDrop) {
        this.grantGearPieceDrop(
          pieceDrop.tier,
          pieceDrop.piece,
          m.position.x,
          m.position.z,
          m.position.y,
          pieceDrop.upgradePlus,
        );
      }

      if (!this.wsConnected) {
        this.spawnLocalVisualDrops(m, goldGain, pieceDrop, stoneDrops);
      }

      this.sound.playMonsterSlain();
      this.awardMonsterKillExp(m.name, m.level, m.xpReward, m.isBoss);
    } else {
      this.sound.playMonsterHit();
    }
  }

  private spawnLocalVisualDrops(
    m: DemonMonster,
    goldAmount: number,
    pieceDrop: { tier: ArmorSetTier; piece: GearPieceSlot; upgradePlus?: number } | null,
    stoneDrops: RolledUpgradeStoneKind[] = [],
  ): void {
    if (!this.worldDrops) return;
    const now = Date.now();
    const spawn = (
      kind:
        | 'gold'
        | 'boss_core'
        | 'gear_piece'
        | 'hp_potion'
        | 'exp_potion'
        | 'mana_shard'
        | 'ancient_key'
        | 'magic_scroll'
        | 'beast_trophy'
        | 'upgrade_stone_normal'
        | 'upgrade_stone_high'
        | 'upgrade_stone_super',
      amount: number,
      extra?: { gearTier?: ArmorSetTier; gearPiece?: GearPieceSlot; upgradePlus?: number },
    ) => {
      const ang = Math.random() * Math.PI * 2;
      const dist = kind === 'gold' ? 0.55 : 1.05;
      const dx = m.position.x + Math.cos(ang) * dist;
      const dz = m.position.z + Math.sin(ang) * dist;
      const dy = this.world.surfaceHeightAt(dx, dz, m.position.y);
      this.worldDrops.spawnOrUpdateDrop({
        id: `local_${kind}_${now}_${Math.floor(Math.random() * 100000)}`,
        mapId: this.mapData.mapId,
        kind,
        amount,
        x: dx,
        y: dy,
        z: dz,
        gearTier: extra?.gearTier,
        gearPiece: extra?.gearPiece,
        upgradePlus: extra?.upgradePlus,
        createdAt: now,
      });
    };

    spawn('gold', goldAmount);
    if (m.isBoss) {
      spawn('boss_core', 1);
      spawn('exp_potion', 1);
    }
    for (const stoneKind of stoneDrops) {
      spawn(stoneKind, 1);
    }
    if (pieceDrop) {
      spawn('gear_piece', 1, {
        gearTier: pieceDrop.tier,
        gearPiece: pieceDrop.piece,
        upgradePlus: pieceDrop.upgradePlus,
      });
    }
  }

  private collectDropById(dropId: string): void {
    if (dropId.startsWith('local_')) {
      const removed = this.worldDrops?.removeDrop(dropId);
      if (removed) {
        _scratchOrigin.set(removed.x, removed.y + 0.5, removed.z);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 14, 0xfacc15);
        this.sound.playCrystalHit();
      }
      return;
    }
    if (this.wsConnected) {
      this.mpClient.send({ type: 'pickup_drop', mapId: this.mapData.mapId, dropId });
    }
  }

  public useInventoryItem(itemId: BagItemId): boolean {
    if (this.isPlayerDead) return false;
    const stats = this.getPlayerStats();

    if (itemId === 'hp_potion') {
      if (this.inventory.hpPotions <= 0 || this.playerHp >= stats.maxHp) return false;
      this.inventory.hpPotions--;
      const healAmount = Math.max(25, Math.round(stats.maxHp * 0.45));
      this.playerHp = Math.min(stats.maxHp, this.playerHp + healAmount);
      this.sound.playRevive();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
        _scratchUp,
        24,
        0x4ade80,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'divine_elixir') {
      if (this.inventory.divineElixirs <= 0 || this.playerHp >= stats.maxHp) return false;
      this.inventory.divineElixirs--;
      this.playerHp = stats.maxHp;
      this.sound.playRevive();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.1, this.charPos.z),
        0xfef08a,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        32,
        0x7dd3fc,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'exp_potion') {
      if (this.inventory.expPotions <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.expPotions--;
      this.awardExp(BAG_ITEM_DEFS.exp_potion.expValue ?? 180);
      this.sound.playCrystalHit();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0xc084fc,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
        _scratchUp,
        28,
        0xfde047,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'ancient_key') {
      if (this.inventory.ancientKeys <= 0) return false;
      this.inventory.ancientKeys--;
      this.inventory.gold = Math.min(10000000, this.inventory.gold + 120);
      this.awardExp(BAG_ITEM_DEFS.ancient_key.expValue ?? 80);
      this.sound.playDivineImpact();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        26,
        0xfbbf24,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'magic_scroll') {
      if (this.inventory.magicScrolls <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.magicScrolls--;
      this.awardExp(BAG_ITEM_DEFS.magic_scroll.expValue ?? 120);
      this.sound.playCrystalHit();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0xf59e0b,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'mana_shard') {
      if (this.inventory.manaShards <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.manaShards--;
      this.awardExp(BAG_ITEM_DEFS.mana_shard.expValue ?? 60);
      this.sound.playCrystalHit();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        22,
        0x38bdf8,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'boss_core') {
      if (this.inventory.bossCores <= 0 || this.playerLevel >= MAX_PLAYER_LEVEL) return false;
      this.inventory.bossCores--;
      this.awardExp(BAG_ITEM_DEFS.boss_core.expValue ?? 240);
      this.sound.playDivineImpact();
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0xfde047,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId === 'warp_scroll') {
      if (this.inventory.warpScrolls <= 0 || this.portalTransitioning || this.isPlayerDead) return false;
      if (!this.onWarpToVillage || !this.onWarpToVillage()) return false;
      this.inventory.warpScrolls--;
      this.sound.playTransform(false);
      this.world.spawnSlamShockwave(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
        0x38bdf8,
      );
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        28,
        0x7dd3fc,
      );
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return true;
    }

    if (itemId.startsWith('set_')) {
      const tier = BAG_ITEM_DEFS[itemId]?.setTier;
      if (tier) {
        return this.equipArmorSet(tier).ok;
      }
    }

    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      return this.equipGearPiece(parsedPiece.piece, parsedPiece.tier).ok;
    }

    return false;
  }

  public setOnBlacksmithInteract(cb?: () => void): void {
    this.onBlacksmithInteract = cb;
  }

  public setOnShopInteract(cb?: () => void): void {
    this.onShopInteract = cb;
  }

  public setOnWarpToVillage(cb?: () => boolean): void {
    this.onWarpToVillage = cb;
  }

  private getNearbyOre() {
    if (!this.world?.miningOres?.length) return null;
    let best = null;
    let bestDist = 3.45;
    for (let i = 0; i < this.world.miningOres.length; i++) {
      const ore = this.world.miningOres[i];
      const d = Math.hypot(ore.x - this.charPos.x, ore.z - this.charPos.z);
      if (d <= bestDist) {
        bestDist = d;
        best = ore;
      }
    }
    return best;
  }

  public startMining(autoMode = false): boolean {
    if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused) return false;
    const ore = this.getNearbyOre();
    if (!ore) return false;

    this.autoAttackActive = false;
    this.setLockedTarget(null);
    this.charYaw = Math.atan2(ore.x - this.charPos.x, ore.z - this.charPos.z);

    if (this.inventory.miningGloveDurability <= 0 && this.inventory.miningGloves > 0) {
      this.inventory.miningGloves -= 1;
      this.inventory.miningGloveDurability = 100;
    }

    const hasGlove = this.inventory.miningGloveDurability > 0;
    this.miningDuration = hasGlove ? 3.0 : 5.0;
    this.miningOreId = ore.id;
    this.miningAuto = autoMode;
    this.miningElapsed = 0;
    this.miningSparkAccum = 0;
    ore.hitFlash = 1.0;
    this.sound.playCrystalHit();
    this.hudThrottle = 1;
    return true;
  }

  public stopMining(): void {
    if (!this.miningOreId && !this.miningAuto) return;
    this.miningOreId = null;
    this.miningAuto = false;
    this.miningElapsed = 0;
    this.miningSparkAccum = 0;
    this.hudThrottle = 1;
  }

  public toggleAutoMining(): boolean {
    if (this.miningAuto) {
      this.stopMining();
      return false;
    }
    return this.startMining(true);
  }

  public extractUpgradeStones(
    kind: 'normal' | 'high' | 'super',
    batchCount = 1,
  ): ExtractStonesResult {
    const qty = Math.max(1, Math.min(100, Math.round(batchCount)));

    if (kind === 'normal') {
      const costPerStone = 100;
      const totalCost = costPerStone * qty;
      if (this.inventory.crystalSeals < totalCost) {
        return {
          ok: false,
          attempted: 0,
          succeeded: 0,
          failed: 0,
          message: `ผนึกคริสตั้นไม่พอ (ต้องการ ${totalCost.toLocaleString()} ชิ้น)`,
        };
      }
      this.inventory.crystalSeals -= totalCost;
      let succeeded = 0;
      let failed = 0;
      for (let i = 0; i < qty; i++) {
        if (Math.random() < 0.95) succeeded += 1;
        else failed += 1;
      }
      this.inventory.upgradeStonesNormal = Math.min(99999, this.inventory.upgradeStonesNormal + succeeded);
      this.sound.playCrystalHit();
      this.hudThrottle = 1;
      return {
        ok: true,
        attempted: qty,
        succeeded,
        failed,
        message:
          failed === 0
            ? `สกัดหินตีบวกธรรมดาสำเร็จ ${succeeded} เม็ด!`
            : `สกัดสำเร็จ ${succeeded} เม็ด · แตกสลาย ${failed} เม็ด (โอกาสติด 95%)`,
      };
    }

    if (kind === 'high') {
      const cost = 5000 * qty;
      if (this.inventory.crystalSeals < cost) {
        return {
          ok: false,
          attempted: 0,
          succeeded: 0,
          failed: 0,
          message: `ผนึกคริสตั้นไม่พอ (ต้องการ ${cost.toLocaleString()} ชิ้น)`,
        };
      }
      this.inventory.crystalSeals -= cost;
      this.inventory.upgradeStonesHigh = Math.min(99999, this.inventory.upgradeStonesHigh + qty);
      this.sound.playDivineImpact();
      this.hudThrottle = 1;
      return {
        ok: true,
        attempted: qty,
        succeeded: qty,
        failed: 0,
        message: `แลกหินสกัดระดับสูง x${qty} สำเร็จ! (ป้องกันลดระดับ 100%)`,
      };
    }

    const superCost = 10000 * qty;
    if (this.inventory.crystalSeals < superCost) {
      return {
        ok: false,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        message: `ผนึกคริสตั้นไม่พอ (ต้องการ ${superCost.toLocaleString()} ชิ้น)`,
      };
    }
    this.inventory.crystalSeals -= superCost;
    this.inventory.upgradeStonesSuper = Math.min(99999, this.inventory.upgradeStonesSuper + qty);
    this.sound.playTransform(true);
    this.hudThrottle = 1;
    return {
      ok: true,
      attempted: qty,
      succeeded: qty,
      failed: 0,
      message: `แลกหินซุปเปอร์ x${qty} สำเร็จ! (ตีบวกติด 100%)`,
    };
  }

  public upgradeGearItem(
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    stoneType: UpgradeStoneType,
  ): UpgradeGearResult {
    const ownedCount = this.inventory.pieceCounts[tier]?.[piece] ?? 0;
    if (ownedCount <= 0) {
      return { ok: false, message: 'ยังไม่มีชิ้นส่วนอุปกรณ์นี้ในกระเป๋า' };
    }
    const prevLevel = this.inventory.gearUpgradeLevels[tier]?.[piece] ?? 0;
    if (prevLevel >= MAX_UPGRADE_LEVEL) {
      return { ok: false, message: `อุปกรณ์นี้ตีบวกถึงระดับสูงสุด +${MAX_UPGRADE_LEVEL} แล้ว` };
    }

    if (stoneType === 'normal' && this.inventory.upgradeStonesNormal <= 0) {
      return { ok: false, message: 'ไม่มีหินตีบวกธรรมดา' };
    }
    if (stoneType === 'high' && this.inventory.upgradeStonesHigh <= 0) {
      return { ok: false, message: 'ไม่มีหินสกัดระดับสูง' };
    }
    if (stoneType === 'super' && this.inventory.upgradeStonesSuper <= 0) {
      return { ok: false, message: 'ไม่มีหินซุปเปอร์' };
    }

    if (stoneType === 'normal') this.inventory.upgradeStonesNormal -= 1;
    else if (stoneType === 'high') this.inventory.upgradeStonesHigh -= 1;
    else this.inventory.upgradeStonesSuper -= 1;

    const prevMaxHp = this.getPlayerStats().maxHp;
    const result = rollUpgradeAttempt(prevLevel, stoneType);
    const label = `${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName})`;
    let destroyed = false;
    let message = '';

    if (result.outcome === 'damaged') {
      destroyed = true;
      this.inventory.gearUpgradeLevels[tier][piece] = 0;
      const isStarterBaseWeapon = tier === 'lv1' && (piece === 'sword' || piece === 'bow');
      if (!isStarterBaseWeapon) {
        const nextCount = Math.max(0, ownedCount - 1);
        this.inventory.pieceCounts[tier][piece] = nextCount;
        if (nextCount <= 0 && this.equippedGear[piece] === tier) {
          this.equippedGear[piece] = piece === 'sword' || piece === 'bow' ? 'lv1' : 'none';
          this.equippedSet = getDominantArmorTier(this.equippedGear);
          this.character.applyEquippedGear(this.equippedGear, this.character.armorEquipped);
        }
      }
      this.sound.playPlayerHurt();
      this.world.spawnPunchSparks(
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
        _scratchUp,
        24,
        0xef4444,
      );
      message = `ตีบวกพลาด! ${label} ได้รับความเสียหาย (รีเซ็ตระดับเป็น +0)`;
    } else {
      this.inventory.gearUpgradeLevels[tier][piece] = result.nextLevel;
      if (result.outcome === 'success') {
        if (result.nextLevel >= 13) {
          this.sound.playTransform(true);
          this.world.spawnSlamShockwave(_scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z), 0xfde047);
        } else {
          this.sound.playDivineImpact();
        }
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z),
          _scratchUp,
          30,
          result.nextLevel >= 13 ? 0xfbbf24 : 0x38bdf8,
        );
        message = `ตีบวกสำเร็จ! ${label} เลื่อนเป็น +${result.nextLevel}`;
      } else if (result.outcome === 'no_change') {
        this.sound.playSwordSlash(1);
        message = result.protectedByStone
          ? `ตีบวกไม่ติด แต่หินสกัดระดับสูงป้องกันการลดระดับไว้ที่ +${result.nextLevel}`
          : `ตีบวกไม่ติด แต่ระดับยังคงที่ +${result.nextLevel} (ไม่ลดระดับ)`;
      } else {
        this.sound.playPlayerHurt();
        const dropAmt = prevLevel - result.nextLevel;
        message = `ตีบวกไม่ติด! ${label} ลดลง ${dropAmt} ระดับ เหลือ +${result.nextLevel}`;
      }
    }

    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;

    return {
      ok: true,
      outcome: result.outcome,
      prevLevel,
      nextLevel: result.nextLevel,
      destroyed,
      message,
    };
  }

  public buyShopItem(
    itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves',
    count = 1,
  ): boolean {
    const def = BAG_ITEM_DEFS[itemId];
    const price = (def.buyGold ?? 9999) * Math.max(1, count);
    if (this.inventory.gold < price) return false;

    if (itemId === 'hp_potion') {
      if (this.inventory.hpPotions + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.hpPotions += count;
    } else if (itemId === 'divine_elixir') {
      if (this.inventory.divineElixirs + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.divineElixirs += count;
    } else if (itemId === 'warp_scroll') {
      if (this.inventory.warpScrolls + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.warpScrolls += count;
    } else {
      if (this.inventory.miningGloves + count > 999) return false;
      this.inventory.gold -= price;
      this.inventory.miningGloves += count;
      if (this.inventory.miningGloveDurability <= 0 && this.inventory.miningGloves > 0) {
        this.inventory.miningGloves -= 1;
        this.inventory.miningGloveDurability = 100;
      }
    }
    this.sound.playCrystalHit();
    this.hudThrottle = 1;
    return true;
  }

  public buyShopGear(
    tier: ArmorSetTier,
    target: GearPieceSlot | 'full_set',
  ): { ok: boolean; message: string } {
    if (!SHOP_EQUIPMENT_TIERS.includes(tier)) {
      return { ok: false, message: 'อุปกรณ์ระดับนี้ไม่มีวางขายในร้าน (ต้องล่าจากมอนสเตอร์)' };
    }

    if (target === 'full_set') {
      const def = BAG_ITEM_DEFS[makeFullSetBagItemId(tier)];
      const price = def?.buyGold ?? 999999;
      if (this.inventory.gold < price) {
        return { ok: false, message: `ทองไม่พอ (ต้องการ ${price.toLocaleString()} G)` };
      }
      if ((this.inventory.setCounts[tier] ?? 0) >= 999) {
        return { ok: false, message: 'จำนวนในกระเป๋าเต็มแล้ว' };
      }
      this.inventory.gold -= price;
      this.inventory.setCounts[tier] = Math.min(999, (this.inventory.setCounts[tier] ?? 0) + 1);
      for (const p of GEAR_PIECE_ORDER) {
        this.inventory.pieceCounts[tier][p] = Math.min(999, (this.inventory.pieceCounts[tier][p] ?? 0) + 1);
      }
      this.sound.playDivineImpact();
      this.sendImmediatePlayerState();
      this.hudThrottle = 1;
      return { ok: true, message: `ซื้อ ${def?.nameTh ?? ARMOR_SET_DEFS[tier].nameTh} สำเร็จ!` };
    }

    const pieceItemId = makeGearPieceItemId(tier, target);
    const def = BAG_ITEM_DEFS[pieceItemId];
    const price = def?.buyGold ?? 999999;
    if (this.inventory.gold < price) {
      return { ok: false, message: `ทองไม่พอ (ต้องการ ${price.toLocaleString()} G)` };
    }
    const curCount = this.inventory.pieceCounts[tier]?.[target] ?? 0;
    if (curCount >= 999) {
      return { ok: false, message: 'จำนวนในกระเป๋าเต็มแล้ว' };
    }
    this.inventory.gold -= price;
    this.inventory.pieceCounts[tier][target] = Math.min(999, curCount + 1);
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
    return { ok: true, message: `ซื้อ ${def?.nameTh ?? PIECE_SLOT_LABEL_TH[target]} สำเร็จ!` };
  }

  public sellInventoryItem(itemId: BagItemId, sellAll = false): boolean {
    const unitGold = BAG_ITEM_DEFS[itemId]?.sellGold ?? 0;
    if (unitGold <= 0) return false;

    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      const owned = this.inventory.pieceCounts[parsedPiece.tier]?.[parsedPiece.piece] ?? 0;
      const isCurrentlyEquipped = this.equippedGear[parsedPiece.piece] === parsedPiece.tier;
      const minKeep = isCurrentlyEquipped ? 1 : 0;
      if (owned <= minKeep) return false;
      const qty = sellAll ? owned - minKeep : 1;
      this.inventory.pieceCounts[parsedPiece.tier][parsedPiece.piece] = owned - qty;
      this.inventory.gold = Math.min(10000000, this.inventory.gold + unitGold * qty);
      this.sound.playCrystalHit();
      this.hudThrottle = 1;
      return true;
    }

    const setTier = itemId.startsWith('set_') ? BAG_ITEM_DEFS[itemId]?.setTier : undefined;
    if (setTier) {
      const owned = this.inventory.setCounts[setTier] ?? 0;
      const minKeep = setTier === 'lv1' ? 1 : 0;
      if (owned <= minKeep) return false;
      const qty = sellAll ? owned - minKeep : 1;
      this.inventory.setCounts[setTier] = owned - qty;
      this.inventory.gold = Math.min(10000000, this.inventory.gold + unitGold * qty);
      this.sound.playCrystalHit();
      this.hudThrottle = 1;
      return true;
    }

    if (
      itemId !== 'exp_potion' &&
      itemId !== 'ancient_key' &&
      itemId !== 'magic_scroll' &&
      itemId !== 'mana_shard' &&
      itemId !== 'beast_trophy' &&
      itemId !== 'boss_core'
    ) {
      return false;
    }
    const key =
      itemId === 'exp_potion'
        ? 'expPotions'
        : itemId === 'ancient_key'
          ? 'ancientKeys'
          : itemId === 'magic_scroll'
            ? 'magicScrolls'
            : itemId === 'mana_shard'
              ? 'manaShards'
              : itemId === 'beast_trophy'
                ? 'beastTrophies'
                : 'bossCores';
    const owned = this.inventory[key];

    if (owned <= 0) return false;
    const qty = sellAll ? owned : 1;
    this.inventory[key] = owned - qty;
    this.inventory.gold = Math.min(10000000, this.inventory.gold + unitGold * qty);
    this.sound.playCrystalHit();
    this.hudThrottle = 1;
    return true;
  }

  private applySkillAreaDamage(
    center: THREE.Vector3,
    radius: number,
    damage: number,
    sparkTint = 0x7dd3fc,
    sparkCount = 24,
  ): DemonMonster[] {
    const hitMonsters: DemonMonster[] = [];
    const hitDir = _skillScratch4.set(Math.sin(this.charYaw), 0.25, Math.cos(this.charYaw)).normalize();
    for (const m of this.monsters) {
      if (m.state === 'dead') continue;
      const dist = Math.hypot(m.position.x - center.x, m.position.z - center.z);
      if (dist < radius + m.stats.bodyRadius * 0.7) {
        hitMonsters.push(m);
        this.damageMonster(m, damage, hitDir, sparkTint, sparkCount);
      }
    }
    return hitMonsters;
  }

  private handleSkillEvent(ev: SkillEvent): void {
    const beatIndex = ev.beatIndex ?? 0;
    const facing = _skillScratch1.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw)).normalize();
    const chestOrigin = _skillScratch2.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);

    if (ev.kit === 'normal_sword') {
      if (ev.slot === 1) {
        const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 1.9);
        const hits = this.applySkillAreaDamage(hitCenter, 3.3, ev.beat === 'uppercut' ? 56 : 44, 0x7dd3fc, 28);
        const boltEnd = _skillScratch4;
        if (hits[0]) {
          boltEnd.set(hits[0].position.x, hits[0].position.y + (ev.beat === 'uppercut' ? 2.4 : 1.2), hits[0].position.z);
        } else {
          boltEnd.set(hitCenter.x, hitCenter.y + (ev.beat === 'uppercut' ? 1.8 : 0.1), hitCenter.z);
        }
        this.skills.spawnLightningBolt(ev.worldOrigin, boltEnd, {
          maxAge: 0.3,
          jag: 0.34,
          width: 0.056,
          branches: 3,
          withLight: true,
        });
        if (ev.beat === 'uppercut') {
          this.skills.spawnRadialLightningBurst(boltEnd, 3.2, 6, 0x38bdf8);
          this.world.spawnSlamShockwave(_skillScratch4.set(hitCenter.x, this.charPos.y + 0.1, hitCenter.z), 0x7dd3fc);
          this.cameraShake = 0.2;
        }
        this.sound.playSwordSlash(ev.beat === 'uppercut' ? 3 : 1);
        this.sound.playLightningBolt(ev.beat === 'uppercut' ? 1.2 : 0.9);
      } else if (ev.slot === 2) {
        const targetPos = this.findSkillTargetCenter(16, 9.5);
        const apexPos = _skillScratch3.set(targetPos.x, targetPos.y + 1.28, targetPos.z);
        this.skills.launchShieldBoomerang(ev.worldOrigin, apexPos);
        this.sound.playShieldThrow();
        this.sound.playLightningBolt(0.85);
      } else if (ev.slot === 3) {
        if (ev.beat === 'shield_raise') {
          this.skills.spawnHandChargeAura(0.45, false);
          this.skills.spawnLightningBolt(
            ev.worldOrigin,
            _skillScratch3.copy(ev.worldOrigin).add(_skillScratch4.set(0, 7.5, 0)),
            { maxAge: 0.28, jag: 0.38, width: 0.044, branches: 2, glowHex: 0x7dd3fc },
          );
          this.sound.playLightningBolt(0.75);
        } else {
          // Bring shield down -> sky lightning bolts strike surrounding monsters!
          let targetCount = 0;
          for (let i = 0; i < this.monsters.length && targetCount < _strikeTargetPool.length; i++) {
            const m = this.monsters[i];
            if (m.state === 'dead') continue;
            const d = Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z);
            if (d <= 15) {
              _strikeTargetPool[targetCount].copy(m.position);
              targetCount++;
            }
          }
          if (targetCount === 0) {
            this.findSkillTargetCenter(15, 5.5, _strikeTargetPool[0]);
            targetCount = 1;
          }
          for (let i = 0; i < targetCount; i++) {
            const tp = _strikeTargetPool[i];
            const skyTop = _skillScratch3.set(
              tp.x + (Math.random() - 0.5) * 1.4,
              tp.y + 15,
              tp.z + (Math.random() - 0.5) * 1.4,
            );
            this.skills.spawnLightningBolt(skyTop, tp, {
              maxAge: 0.38,
              jag: 0.48,
              width: 0.068,
              branches: 3,
              withLight: i === 0,
            });
            this.world.spawnSlamShockwave(tp, 0x38bdf8);
            this.applySkillAreaDamage(tp, 3.6, 78, 0x7dd3fc, 28);
          }
          this.cameraShake = 0.28;
          this.sound.playLightningBolt(1.3);
        }
      } else {
        // Normal Sword Skill 4: 2 giant slashes + forward thrust wave
        if (ev.beat === 'slash1' || ev.beat === 'slash2') {
          const cleaveCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.2);
          this.applySkillAreaDamage(cleaveCenter, 3.8, 46, 0xbae6fd, 26);
          const arcStart = _skillScratch4.set(cleaveCenter.x - facing.z * 1.8, cleaveCenter.y + 0.4, cleaveCenter.z + facing.x * 1.8);
          const arcEnd = _skillScratch2.set(cleaveCenter.x + facing.z * 1.8, cleaveCenter.y - 0.3, cleaveCenter.z - facing.x * 1.8);
          this.skills.spawnLightningBolt(arcStart, arcEnd, { maxAge: 0.24, jag: 0.32, width: 0.048, branches: 2 });
          this.sound.playSwordSlash(beatIndex);
          this.sound.playLightningBolt(0.85);
        } else {
          this.skills.launchSwordWave(ev.worldOrigin, facing);
          this.skills.spawnLightningBolt(
            chestOrigin,
            _skillScratch3.copy(chestOrigin).addScaledVector(facing, 4.5),
            {
              maxAge: 0.24,
              jag: 0.3,
              width: 0.05,
              branches: 2,
              withLight: true,
            },
          );
          this.cameraShake = 0.2;
          this.sound.playSwordSlash(3);
          this.sound.playLightningBolt(1.1);
        }
      }
      return;
    }

    if (ev.kit === 'normal_bow') {
      const aimDir = _skillScratch5.set(Math.sin(this.bowAimYaw), 0, Math.cos(this.bowAimYaw)).normalize();
      if (ev.slot === 1) {
        // 3 lightning arrows flying together
        for (const offset of [-0.14, 0, 0.14]) {
          const c = Math.cos(offset);
          const s = Math.sin(offset);
          const dir = _skillScratch3.set(aimDir.x * c - aimDir.z * s, 0.02, aimDir.x * s + aimDir.z * c).normalize();
          this.arrows.launchArrow(ev.worldOrigin, dir, this.monsters, offset === 0 ? this.bowLockedTarget : null, false, false, {
            scale: 1.24,
            speed: 38,
            damage: 48,
            isLightning: true,
            noHoming: offset !== 0,
          });
        }
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, 2.4, 5, 0x38bdf8);
        this.sound.playBowRelease();
        this.sound.playLightningBolt(0.9);
      } else if (ev.slot === 2) {
        // Shoot 3 arrows into the sky + overhead magic rune ring + 3 falling blue lightning arrows
        this.arrows.launchArrow(ev.worldOrigin, ev.forwardDir, this.monsters, null, false, false, {
          isSkyShot: true,
          isLightning: true,
          speed: 34,
          maxAge: 0.38,
        });
        this.sound.playBowRelease();
        if (ev.beatIndex === 0) {
          const targetCenter = this.findSkillTargetCenter(26, 8.5);
          this.skills.spawnSkyArrowRain(targetCenter, this.bowLockedTarget);
          this.sound.playMagicCircle();
        }
      } else if (ev.slot === 3) {
        // Leap somersault ground shot + erupting ground lightning arrows
        const ix = this.charPos.x + facing.x * 2.4;
        const iz = this.charPos.z + facing.z * 2.4;
        const impactCenter = _skillScratch3.set(ix, this.world.surfaceHeightAt(ix, iz), iz);
        const topStart = _skillScratch4.set(this.charPos.x, this.charPos.y + 2.2, this.charPos.z);
        this.skills.spawnLightningBolt(topStart, impactCenter, {
          maxAge: 0.32,
          jag: 0.3,
          width: 0.056,
          branches: 2,
          withLight: true,
        });
        this.skills.spawnGroundArrowEruption(impactCenter, this.world.surfaceHeightAt);
        this.world.spawnSlamShockwave(impactCenter, 0x38bdf8);
        this.applySkillAreaDamage(impactCenter, 5.4, 72, 0x7dd3fc, 30);
        this.cameraShake = 0.24;
        this.sound.playBowRelease();
        this.sound.playLightningBolt(1.2);
      } else {
        // Spin 360 firing radial lightning arrows & radial lightning arcs around player
        const origin = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
        const count = 6;
        for (let i = 0; i < count; i++) {
          const ang = (i / count) * Math.PI * 2 + beatIndex * 0.52;
          const dir = _skillScratch4.set(Math.sin(ang), 0.02, Math.cos(ang));
          const launchOrigin = _skillScratch5.copy(origin).addScaledVector(dir, 0.6);
          this.arrows.launchArrow(launchOrigin, dir, this.monsters, null, false, false, {
            scale: 1.18,
            speed: 34,
            damage: 46,
            isLightning: true,
            noHoming: true,
          });
        }
        this.skills.spawnRadialLightningBurst(origin, 6.4, 8, 0x38bdf8);
        this.sound.playBowRelease();
        this.sound.playLightningBolt(1.0);
      }
      return;
    }

    if (ev.kit === 'seraph_sword') {
      if (ev.slot === 1) {
        if (ev.beat === 'twirl_charge') {
          this.skills.spawnHandChargeAura(0.45, true);
          const lPos = this.character.getLeftHandWorldPos(_skillScratch3);
          const rPos = this.character.getRightHandWorldPos(_skillScratch4);
          _skillScratch5.copy(lPos).addScaledVector(_scratchUp, 2.2);
          this.skills.spawnLightningBolt(lPos, _skillScratch5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0xbae6fd });
          _skillScratch5.copy(rPos).addScaledVector(_scratchUp, 2.2);
          this.skills.spawnLightningBolt(rPos, _skillScratch5, { maxAge: 0.38, jag: 0.28, width: 0.042, glowHex: 0x38bdf8 });
          this.sound.playLightningBolt(0.85);
        } else {
          // Arms fling open -> omni-directional lightning explosion
          const burstPos = _skillScratch3.set(this.charPos.x, this.charPos.y + 1.35, this.charPos.z);
          this.skills.spawnRadialLightningBurst(burstPos, 8.2, 12, 0x7dd3fc);
          const groundBurst = _skillScratch4.set(this.charPos.x, this.charPos.y + 0.15, this.charPos.z);
          this.world.spawnSlamShockwave(groundBurst, 0x7dd3fc);
          this.world.spawnSlamShockwave(groundBurst, 0xffffff);
          this.applySkillAreaDamage(this.charPos, 7.6, 88, 0xbae6fd, 36);
          this.cameraShake = 0.3;
          this.sound.playDivineImpact();
        }
      } else if (ev.slot === 2) {
        const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.3);
        const isRight = ev.beat === 'right_slash';
        this.applySkillAreaDamage(hitCenter, 4.2, isRight ? 70 : 58, 0xbae6fd, 30);
        const p1 = _skillScratch4.set(hitCenter.x + (isRight ? 2.2 : -2.2), hitCenter.y + 0.8, hitCenter.z + 0.5);
        const p2 = _skillScratch5.set(hitCenter.x + (isRight ? -2.2 : 2.2), hitCenter.y - 0.4, hitCenter.z - 0.5);
        this.skills.spawnLightningBolt(p1, p2, { maxAge: 0.32, jag: 0.38, width: 0.06, branches: 3, withLight: true });
        this.world.spawnSlamShockwave(_skillScratch4.set(hitCenter.x, this.charPos.y + 0.12, hitCenter.z), 0x7dd3fc);
        this.cameraShake = 0.22;
        this.sound.playSwordSlash(isRight ? 3 : 1);
        this.sound.playLightningBolt(1.15);
      } else if (ev.slot === 3) {
        if (ev.beat === 'left_cleave') {
          const cleaveCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.0);
          this.applySkillAreaDamage(cleaveCenter, 3.6, 48, 0xbae6fd, 22);
          this.skills.spawnLightningBolt(chestOrigin, cleaveCenter, { maxAge: 0.22, jag: 0.25, width: 0.044 });
          this.sound.playSwordSlash(1);
          this.sound.playLightningBolt(0.8);
        } else if (ev.beat === 'dual_plunge_jump') {
          this.world.spawnPunchSparks(chestOrigin, _scratchUp, 22, 0xbae6fd);
        } else {
          // Dual-sword earth plunge lightning blast
          const groundPos = _skillScratch3.set(
            this.charPos.x,
            this.world.surfaceHeightAt(this.charPos.x, this.charPos.z),
            this.charPos.z,
          );
          _skillScratch4.set(groundPos.x, groundPos.y + 0.6, groundPos.z);
          this.skills.spawnRadialLightningBurst(_skillScratch4, 7.2, 10, 0x38bdf8);
          for (let b = 0; b < 5; b++) {
            const a = (b / 5) * Math.PI * 2;
            const bx = groundPos.x + Math.cos(a) * 2.5;
            const bz = groundPos.z + Math.sin(a) * 2.5;
            const bEnd = _skillScratch4.set(bx, groundPos.y, bz);
            const bTop = _skillScratch5.set(bx, groundPos.y + 12, bz);
            this.skills.spawnLightningBolt(bTop, bEnd, {
              maxAge: 0.38,
              jag: 0.44,
              width: 0.062,
              branches: 2,
              withLight: b === 0,
            });
          }
          this.world.spawnSlamShockwave(groundPos, 0x7dd3fc);
          this.world.spawnSlamShockwave(groundPos, 0xfef08a);
          this.applySkillAreaDamage(groundPos, 6.6, 108, 0xbae6fd, 38);
          this.cameraShake = 0.38;
          this.sound.playDivineImpact();
        }
      } else {
        // Skill 4: 4 light-speed flashes + beat 5 colossal God-Sword drop
        if (ev.beat === 'light_slash') {
          const hitCenter = _skillScratch3.copy(chestOrigin).addScaledVector(facing, 2.5);
          this.applySkillAreaDamage(hitCenter, 4.4, 34, 0xe0f2fe, 18);
          const offX = (Math.random() - 0.5) * 3.4;
          const offZ = (Math.random() - 0.5) * 3.4;
          _skillScratch4.set(hitCenter.x - offX, hitCenter.y + 1.4, hitCenter.z - offZ);
          _skillScratch5.set(hitCenter.x + offX, hitCenter.y - 0.5, hitCenter.z + offZ);
          this.skills.spawnLightningBolt(_skillScratch4, _skillScratch5, {
            maxAge: 0.2,
            jag: 0.3,
            width: 0.048,
            branches: 2,
            withLight: beatIndex === 0,
          });
          this.sound.playSwordSlash((beatIndex % 3) + 1);
          this.sound.playLightningBolt(0.8);
        } else {
          const dropCenter = this.findSkillTargetCenter(16, 4.8);
          this.skills.spawnGodDrop(dropCenter, false);
          this.sound.playMagicCircle();
        }
      }
      return;
    }

    // seraph_bow
    const aimDir = _skillScratch5.set(Math.sin(this.bowAimYaw), 0, Math.cos(this.bowAimYaw)).normalize();
    if (ev.slot === 1) {
      // Giant arrow straight ahead + giant glowing avian wings
      this.skills.spawnWingBurst(ev.worldOrigin, aimDir);
      this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, true, {
        scale: 2.55,
        speed: 45,
        damage: 115,
        isLightning: true,
        hitRadius: 2.1,
      });
      this.skills.spawnRadialLightningBurst(ev.worldOrigin, 3.6, 6, 0x7dd3fc);
      this.cameraShake = 0.22;
      this.sound.playBowRelease();
      this.sound.playLightningBolt(1.25);
    } else if (ev.slot === 2) {
      // Sky shot + Colossal celestial arrow drop
      this.arrows.launchArrow(ev.worldOrigin, ev.forwardDir, this.monsters, null, false, true, {
        isSkyShot: true,
        isLightning: true,
        scale: 1.5,
        speed: 38,
        maxAge: 0.36,
      });
      const dropCenter = this.findSkillTargetCenter(26, 8.5);
      this.skills.spawnGodDrop(dropCenter, true);
      this.sound.playBowRelease();
      this.sound.playMagicCircle();
    } else if (ev.slot === 3) {
      // 3 shots: normal, 360 spin, leap-backward shot
      const scale = beatIndex === 1 ? 1.28 : beatIndex === 2 ? 1.55 : 1.9;
      const dmg = beatIndex === 1 ? 54 : beatIndex === 2 ? 68 : 88;
      this.arrows.launchArrow(ev.worldOrigin, aimDir, this.monsters, this.bowLockedTarget, false, true, {
        scale,
        speed: 40,
        damage: dmg,
        isLightning: true,
        hitRadius: beatIndex === 3 ? 1.75 : 1.35,
      });
      if (beatIndex >= 2) {
        this.skills.spawnRadialLightningBurst(ev.worldOrigin, beatIndex === 3 ? 5.2 : 3.6, 7, 0x38bdf8);
      }
      this.sound.playBowRelease();
      this.sound.playLightningBolt(0.85 + beatIndex * 0.15);
    } else {
      // Stand raising bow/hands skyward + Ground & Sky Magic Rune Rings + Lightning Prison Cage Compress
      const cageCenter = this.findSkillTargetCenter(22, 6.5);
      this.skills.spawnHandChargeAura(1.9, true);
      this.skills.spawnLightningCage(cageCenter, cageCenter.y);
      this.sound.playMagicCircle();
      this.sound.playLightningBolt(1.2);
    }
  }

  private startAirSpecialFromJump(): void {
    if (this.character.weaponMode === 'bow') {
      const facing = _moveVec.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw));
      const lockedOk =
        this.lockedTarget &&
        this.lockedTarget.state !== 'dead' &&
        Math.hypot(this.lockedTarget.position.x - this.charPos.x, this.lockedTarget.position.z - this.charPos.z) <= 10.0;
      const target = lockedOk
        ? this.lockedTarget
        : this.arrows.findBestTarget(this.charPos, facing, this.monsters, 10.0);
      this.bowLockedTarget = target;
      if (target) {
        this.bowAimYaw = Math.atan2(target.position.x - this.charPos.x, target.position.z - this.charPos.z);
      } else {
        this.bowAimYaw = this.charYaw;
      }
      if (this.character.triggerBowAirVolley()) {
        const gyNow = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y);
        const airHeight = Math.max(0, this.charPos.y - gyNow);
        const maxVy = Math.sqrt(Math.max(0.2, 2.45 - airHeight) * this.gravity);
        const minVy = airHeight < 0.8 ? 4.4 : 1.5;
        this.verticalVel = THREE.MathUtils.clamp(this.verticalVel, minVy, Math.max(minVy, maxVy));
        this.sound.playBowDraw();
        if (this.wsConnected) {
          this.mpClient.send({
            type: 'player_action',
            action: 'air_volley',
            aimYaw: Math.round(this.bowAimYaw * 1000) / 1000,
          });
        }
      }
      return;
    }

    if (this.character.triggerPlungeSlash()) {
      if (this.verticalVel > -1.0 && this.verticalVel < 4.5) {
        this.verticalVel = 5.2;
      }
      this.sound.playSwordSlash(2);
      if (this.wsConnected) {
        this.mpClient.send({ type: 'player_action', action: 'plunge' });
      }
    }
  }

  private setLockedTarget(target: DemonMonster | null): void {
    const valid = target && target.state !== 'dead' ? target : null;
    if (this.lockedTarget && this.lockedTarget !== valid) {
      this.lockedTarget.setLocked(false);
    }
    this.lockedTarget = valid;
    if (valid) {
      valid.setLocked(true);
      this.bowLockedTarget = valid;
    } else {
      this.autoAttackActive = false;
    }
    this.hudThrottle = 1;
  }

  private findBestMonsterForLock(maxDist = 6.0): DemonMonster | null {
    const facingX = Math.sin(this.charYaw);
    const facingZ = Math.cos(this.charYaw);
    let best: DemonMonster | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const d = Math.hypot(dx, dz);
      if (d > maxDist) continue;
      const align = d > 0.05 ? (dx * facingX + dz * facingZ) / d : 1;
      const score = align * 3.2 - d * 1.1;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  private tryLockMonsterFromTap(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const tapPxX = clientX - rect.left;
    const tapPxY = clientY - rect.top;

    // 0. Check tap on shared world drop orb
    this.tapNdc.set((tapPxX / rect.width) * 2 - 1, -(tapPxY / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.tapNdc, this.camera);
    const clickedDropId = this.worldDrops?.tryPickDropRay(this.raycaster, this.charPos);
    if (clickedDropId) {
      this.collectDropById(clickedDropId);
      return;
    }

    // 0b. Check tap on Blacksmith NPC or Interactive Shopkeeper NPC when nearby
    if (this.blacksmithNpc && this.nearbyBlacksmith) {
      this.rayHitsScratch.length = 0;
      this.raycaster.intersectObject(this.blacksmithNpc.group, true, this.rayHitsScratch);
      if (this.rayHitsScratch.length > 0 && this.onBlacksmithInteract) {
        this.onBlacksmithInteract();
        return;
      }
    }
    if (this.nearbyShopNpc && this.onShopInteract) {
      const shopNpc = this.villageNpcs.find((n) => n.kind === 'shopkeeper');
      if (shopNpc) {
        this.rayHitsScratch.length = 0;
        this.raycaster.intersectObject(shopNpc.group, true, this.rayHitsScratch);
        if (this.rayHitsScratch.length > 0) {
          this.onShopInteract();
          return;
        }
      }
    }

    // 1. Prioritized tap detection directly on monster/boss head (screen-space radius scaled by camera distance)
    let bestHeadMob: DemonMonster | null = null;
    let bestHeadScore = Infinity;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      m.getHeadWorldPos(this.tapHeadWorld);
      this.tapProj.copy(this.tapHeadWorld).project(this.camera);
      if (this.tapProj.z <= -1 || this.tapProj.z >= 1) continue;

      const hx = (this.tapProj.x * 0.5 + 0.5) * rect.width;
      const hy = (-this.tapProj.y * 0.5 + 0.5) * rect.height;
      const camDist = this.camera.position.distanceTo(this.tapHeadWorld);
      if (camDist > 42) continue;

      const headRadiusPx = THREE.MathUtils.clamp((m.isBoss ? 145 : 92) * (7.5 / Math.max(2.4, camDist)), 34, 82);
      const pxDist = Math.hypot(tapPxX - hx, tapPxY - hy);
      if (pxDist <= headRadiusPx) {
        const score = pxDist + camDist * 0.5;
        if (score < bestHeadScore) {
          bestHeadScore = score;
          bestHeadMob = m;
        }
      }
    }

    if (bestHeadMob) {
      this.setLockedTarget(bestHeadMob);
      return;
    }

    // 2. Fallback 3D raycast onto any monster mesh (head/body/wings)
    let closestHitDist = Infinity;
    let rayMob: DemonMonster | null = null;

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      const camDist = this.camera.position.distanceTo(m.position);
      if (camDist > 44) continue;
      this.rayHitsScratch.length = 0;
      this.raycaster.intersectObject(m.group, true, this.rayHitsScratch);
      if (this.rayHitsScratch.length > 0 && this.rayHitsScratch[0].distance < closestHitDist) {
        closestHitDist = this.rayHitsScratch[0].distance;
        rayMob = m;
      }
    }

    if (rayMob) {
      this.setLockedTarget(rayMob);
    } else {
      // Tapping empty ground/sky clears target lock so skills stay disabled until a target is clicked
      this.setLockedTarget(null);
    }
  }

  private executeNormalAttackOnCurrentTarget(wasSliding = false): boolean {
    let resolvedBowTarget: DemonMonster | null = null;
    if (this.character.weaponMode === 'bow') {
      const maxRange = wasSliding ? 22.0 : 10.0;
      const lockedValid =
        this.lockedTarget &&
        this.lockedTarget.state !== 'dead' &&
        Math.hypot(this.lockedTarget.position.x - this.charPos.x, this.lockedTarget.position.z - this.charPos.z) <= maxRange
          ? this.lockedTarget
          : null;
      if (wasSliding) {
        resolvedBowTarget = lockedValid ?? this.findBestMonsterForLock(14.0);
      } else {
        const facing = _moveVec.set(Math.sin(this.charYaw), 0, Math.cos(this.charYaw));
        resolvedBowTarget = lockedValid ?? this.arrows.findBestTarget(this.charPos, facing, this.monsters, 10.0);
      }
    }

    const started = this.character.triggerAttack(Boolean(wasSliding && resolvedBowTarget));
    if (!started) return false;
    if (this.character.weaponMode === 'bow') {
      if (wasSliding) {
        this.slideLungeYaw = resolvedBowTarget ? this.charYaw : null;
        this.bowLockedTarget = resolvedBowTarget;
        if (resolvedBowTarget) {
          this.setLockedTarget(resolvedBowTarget);
          this.autoAttackActive = true;
          this.bowAimYaw = Math.atan2(
            resolvedBowTarget.position.x - this.charPos.x,
            resolvedBowTarget.position.z - this.charPos.z,
          );
        } else {
          this.bowAimYaw = this.charYaw;
        }
      } else {
        this.slideLungeYaw = null;
        this.bowLockedTarget = resolvedBowTarget;
        if (resolvedBowTarget) {
          this.bowAimYaw = Math.atan2(
            resolvedBowTarget.position.x - this.charPos.x,
            resolvedBowTarget.position.z - this.charPos.z,
          );
        } else {
          this.bowAimYaw = this.charYaw;
        }
      }
      if (this.wsConnected) {
        this.mpClient.send({
          type: 'player_action',
          action: 'attack',
          comboStep: this.character.currentCombo,
          aimYaw: Math.round(this.bowAimYaw * 1000) / 1000,
          isSlideCombo: wasSliding,
          ...(resolvedBowTarget
            ? {
                targetX: Math.round(resolvedBowTarget.position.x * 100) / 100,
                targetY: Math.round(resolvedBowTarget.position.y * 100) / 100,
                targetZ: Math.round(resolvedBowTarget.position.z * 100) / 100,
              }
            : {}),
        });
      }
      this.sound.playBowDraw();
    } else {
      this.slideLungeYaw = null;
      if (this.lockedTarget && this.lockedTarget.state !== 'dead') {
        const dx = this.lockedTarget.position.x - this.charPos.x;
        const dz = this.lockedTarget.position.z - this.charPos.z;
        const dist = Math.hypot(dx, dz);
        if (dx * dx + dz * dz > 0.01 && (!wasSliding || dist <= 10.0)) {
          this.charYaw = Math.atan2(dx, dz);
        }
        if (wasSliding && dist <= 10.0) {
          this.autoAttackActive = true;
        }
      }
      if (this.wsConnected) {
        this.mpClient.send({
          type: 'player_action',
          action: 'attack',
          comboStep: this.character.currentCombo,
          aimYaw: Math.round(this.charYaw * 1000) / 1000,
          isSlideCombo: wasSliding,
        });
      }
      if (this.equippedGear.sword !== 'none' || this.character.transformed) {
        this.sound.playSwordSlash(this.character.currentCombo);
        if (this.character.currentCombo === 3 && !wasSliding) {
          this.sound.playShieldBash();
        }
      } else {
        this.sound.playPunchWhoosh(this.character.currentCombo);
      }
    }
    return true;
  }

  public triggerAttack(): void {
    if (this.isPlayerDead || this.character.isTransforming()) return;
    const now = performance.now() * 0.001;
    this.lastAttackPressTime = now;
    const wasSliding = this.character.isSliding();

    const isBow = this.character.weaponMode === 'bow';
    const lockRange = isBow ? 10.0 : 6.0;
    let target = this.lockedTarget && this.lockedTarget.state !== 'dead' ? this.lockedTarget : null;
    let targetDist = target
      ? Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z)
      : Infinity;

    if (!wasSliding) {
      if (!target || targetDist > lockRange) {
        const nearTarget = this.findBestMonsterForLock(lockRange);
        if (nearTarget) {
          target = nearTarget;
          targetDist = Math.hypot(target.position.x - this.charPos.x, target.position.z - this.charPos.z);
        }
      }
      if (target && targetDist <= lockRange) {
        this.setLockedTarget(target);
        this.autoAttackActive = true;
      }
    }

    // Simultaneous Jump + Attack OR airborne Attack -> Front-Flip Sword Stab OR Single Mid-Air 3-Arrow Bow Volley!
    if (!wasSliding && (!this.isGrounded || this.jumpCrouchTimer > 0 || now - this.lastJumpPressTime <= 0.24)) {
      if (isBow && !this.character.canTriggerBowAirVolley()) {
        return;
      }
      if (this.isGrounded) {
        this.launchJumpNow(isBow ? 0.88 : 1.04);
      }
      this.startAirSpecialFromJump();
      return;
    }

    // Sword mode (within 6m, when NOT sliding): sprint in to attack rather than swinging in air
    if (!wasSliding && !isBow && target && targetDist <= lockRange) {
      const strikeReach =
        (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
        target.stats.bodyRadius * 0.65;
      if (targetDist > strikeReach) {
        this.charYaw = Math.atan2(target.position.x - this.charPos.x, target.position.z - this.charPos.z);
        return;
      }
    }

    this.executeNormalAttackOnCurrentTarget(wasSliding);
  }

  public triggerPunch(): void {
    this.triggerAttack();
  }

  public equipGearPiece(piece: GearPieceSlot, tier: GearSlotTier): { ok: boolean; message: string } {
    if (tier !== 'none') {
      const pieceOwned = (this.inventory.pieceCounts[tier]?.[piece] ?? 0) > 0;
      const fullSetOwned = (this.inventory.setCounts[tier] ?? 0) > 0;
      if (!pieceOwned && !fullSetOwned) {
        return { ok: false, message: 'ยังไม่มีชิ้นส่วนอุปกรณ์นี้ในกระเป๋า' };
      }
      const def = ARMOR_SET_DEFS[tier];
      if (this.playerLevel < def.requiredLevel) {
        return {
          ok: false,
          message: `ต้องมีเลเวล ${def.requiredLevel} ขึ้นไป (ปัจจุบัน Lv.${this.playerLevel})`,
        };
      }
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    this.equippedGear[piece] = tier;
    this.equippedSet = getDominantArmorTier(this.equippedGear);
    const shouldShowArmor =
      piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots'
        ? tier !== 'none'
          ? true
          : this.character.armorEquipped
        : this.character.armorEquipped;

    this.character.applyEquippedGear(this.equippedGear, shouldShowArmor);
    this.syncCharacterUpgradeVisuals();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    const tint = tier === 'none' ? 0xe2e8f0 : this.getTierAccentTint(tier);
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
      _scratchUp,
      20,
      tint,
    );
    this.sound.playCrystalHit();
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
    if (tier === 'none') {
      return { ok: true, message: `ถอด${PIECE_SLOT_LABEL_TH[piece]}ออกเป็นชุดเริ่มต้นแล้ว` };
    }
    return { ok: true, message: `สวมใส่${PIECE_SLOT_LABEL_TH[piece]} (${ARMOR_SET_DEFS[tier].shortName}) แล้ว!` };
  }

  public equipArmorSet(tier: ArmorSetTier): { ok: boolean; message: string } {
    const fullSetOwned = this.inventory.setCounts[tier] ?? 0;
    const anyPieceOwned = GEAR_PIECE_ORDER.some((p) => (this.inventory.pieceCounts[tier]?.[p] ?? 0) > 0);
    if (fullSetOwned <= 0 && !anyPieceOwned) {
      return { ok: false, message: 'ยังไม่มีชุดเกราะนี้ในกระเป๋า' };
    }
    const def = ARMOR_SET_DEFS[tier];
    if (this.playerLevel < def.requiredLevel) {
      return {
        ok: false,
        message: `ต้องมีเลเวล ${def.requiredLevel} ขึ้นไป (ปัจจุบัน Lv.${this.playerLevel})`,
      };
    }

    const prevMaxHp = this.getPlayerStats().maxHp;
    this.equippedSet = tier;
    for (const p of GEAR_PIECE_ORDER) {
      if (fullSetOwned > 0 || (this.inventory.pieceCounts[tier]?.[p] ?? 0) > 0) {
        this.equippedGear[p] = tier;
      }
    }
    this.character.applyEquippedGear(this.equippedGear, true);
    this.syncCharacterUpgradeVisuals();
    const nextMaxHp = this.getPlayerStats().maxHp;
    if (nextMaxHp > prevMaxHp) {
      this.playerHp = Math.min(nextMaxHp, this.playerHp + (nextMaxHp - prevMaxHp));
    } else if (this.playerHp > nextMaxHp) {
      this.playerHp = nextMaxHp;
    }

    const tint = this.getTierAccentTint(tier);
    this.world.spawnSlamShockwave(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z),
      tint,
    );
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
      _scratchUp,
      28,
      tint,
    );
    this.sound.playTransform(tier === 'lv40' || tier === 'lv50');
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
    return { ok: true, message: `สวมใส่ ${def.nameTh} แล้ว!` };
  }

  public setArmorEquipped(equipped: boolean): void {
    this.character.setArmorEquipped(equipped);
    this.syncCharacterUpgradeVisuals();
    const maxHp = this.getPlayerStats().maxHp;
    if (this.playerHp > maxHp) {
      this.playerHp = maxHp;
    }
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
  }

  public setWeaponMode(mode: WeaponMode): void {
    this.autoAttackActive = false;
    this.character.setWeaponMode(mode);
    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
  }

  public toggleWeaponMode(): WeaponMode {
    const next: WeaponMode = this.character.weaponMode === 'sword' ? 'bow' : 'sword';
    this.autoAttackActive = false;
    this.character.setWeaponMode(next);
    this.syncCharacterUpgradeVisuals();
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
    return next;
  }

  public setCameraPreset(preset: CameraPreset): void {
    if (preset === 'close') {
      this.targetCamDist = BASE_CAM_DIST * 0.65;
      this.targetCamPitch = 0.2;
      this.camLookOffsetY = 1.55;
    } else if (preset === 'standard') {
      this.targetCamDist = BASE_CAM_DIST;
      this.targetCamPitch = 0.24;
      this.camLookOffsetY = 1.48;
    } else {
      // Wide scenic view tilted gently upward to showcase both character and Floating Castle
      this.targetCamDist = BASE_CAM_DIST * 2.2;
      this.targetCamPitch = 0.14;
      this.camLookOffsetY = 1.85;
    }
  }

  public setZoomMultiplier(mult: number): void {
    const clamped = THREE.MathUtils.clamp(mult, MIN_CAM_DIST / BASE_CAM_DIST, 5.0);
    this.targetCamDist = clamped * BASE_CAM_DIST;
  }

  public adjustZoomMultiplier(delta: number): void {
    const current = this.targetCamDist / BASE_CAM_DIST;
    this.setZoomMultiplier(current + delta);
  }

  public setGrassCullDistance(meters: number): void {
    this.grassField?.setCullDistance(meters);
    this.hudThrottle = 1;
  }

  public setGrassLodDistance(meters: number): void {
    this.grassField?.setLodDistance(meters);
    this.hudThrottle = 1;
  }

  public setGrassEnabled(enabled: boolean): void {
    this.grassField?.setEnabled(enabled);
    this.hudThrottle = 1;
  }

  private renderSceneWithStats(frameDeltaMs: number): void {
    const measureFull = this.settings.showProfiler;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const ext = measureFull ? this.gpuTimerExt : null;

    if (ext && this.gpuPendingQuery) {
      const available = gl.getQueryParameter(this.gpuPendingQuery, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (available && !disjoint) {
        const ns = gl.getQueryParameter(this.gpuPendingQuery, gl.QUERY_RESULT) as number;
        this.perfGpuMs = Math.round((ns / 1_000_000) * 100) / 100;
        gl.deleteQuery(this.gpuPendingQuery);
        this.gpuPendingQuery = null;
      } else if (disjoint) {
        gl.deleteQuery(this.gpuPendingQuery);
        this.gpuPendingQuery = null;
      }
    }

    let startedQuery: WebGLQuery | null = null;
    if (ext && !this.gpuPendingQuery) {
      startedQuery = gl.createQuery();
      if (startedQuery) {
        gl.beginQuery(ext.TIME_ELAPSED_EXT, startedQuery);
      }
    }

    const rStart = performance.now();
    if (this.settings.hdrEnabled && this.composer) {
      if (measureFull) {
        this.renderer.info.autoReset = false;
        this.renderer.info.reset();
        this.composer.render();
        this.renderer.info.autoReset = true;
      } else {
        this.composer.render();
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    const renderElapsedMs = performance.now() - rStart;

    if (ext && startedQuery) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      this.gpuPendingQuery = startedQuery;
    }

    const clampedFrameMs = THREE.MathUtils.clamp(frameDeltaMs, 1, 250);
    const instantFps = 1000 / clampedFrameMs;
    this.perfSmoothedFrameMs = this.perfSmoothedFrameMs * 0.9 + clampedFrameMs * 0.1;
    this.perfSmoothedFps = this.perfSmoothedFps * 0.88 + instantFps * 0.12;
    this.perfSmoothedRenderMs = this.perfSmoothedRenderMs * 0.88 + renderElapsedMs * 0.12;
    this.perfLastDrawCalls = this.renderer.info.render.calls;
    this.perfLastTriangles = this.renderer.info.render.triangles;
  }

  private buildPerfSnapshot(): PerfSnapshot {
    const grassStats: GrassTelemetry = this.grassField
      ? this.grassField.getStats()
      : {
          enabled: false,
          totalTufts: 0,
          visibleTufts: 0,
          nearTufts: 0,
          farTufts: 0,
          culledTufts: 0,
          visibleChunks: 0,
          totalChunks: 0,
          grassDrawCalls: 0,
          grassTriangles: 0,
          cullDistanceM: 0,
          lodDistanceM: 0,
        };
    return {
      fps: Math.round(this.perfSmoothedFps),
      frameMs: Math.round(this.perfSmoothedFrameMs * 10) / 10,
      renderPassMs: Math.round(this.perfSmoothedRenderMs * 100) / 100,
      gpuMs: this.perfGpuMs,
      drawCalls: this.perfLastDrawCalls,
      triangles: this.perfLastTriangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
      shadowMapRes: this.renderer.shadowMap.enabled ? this.sunLight.shadow.mapSize.x : 0,
      shadowsEnabled: this.renderer.shadowMap.enabled,
      lightsCount: 3,
      dpr: Math.round(this.renderer.getPixelRatio() * 100) / 100,
      grass: grassStats,
    };
  }

  public applySettings(next: GameSettings): void {
    const prevQuality = this.settings.quality;
    const prevHdr = this.settings.hdrEnabled;
    const firstApply = !this.qualityAppliedOnce;
    this.settings = { ...next };

    if (firstApply || prevQuality !== next.quality) {
      this.qualityAppliedOnce = true;
      this.adaptiveDprScale = 1.0;
      this.slowFrameCount = 0;
      const targetDpr = this.computeTargetDpr(next.quality);
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(w, h);
      if (this.composer) {
        this.composer.setPixelRatio(targetDpr);
        this.composer.setSize(w, h);
      }
      if (this.bloomPass) {
        const bloomScale = this.isMobile ? 0.25 : 0.5;
        this.bloomPass.resolution.set(
          Math.max(1, Math.floor(w * bloomScale)),
          Math.max(1, Math.floor(h * bloomScale)),
        );
      }

      const shadowsOn = !this.isSoftwareGl && next.quality !== 'low';
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.autoUpdate = !(this.isMobile && next.quality === 'medium');
      this.sunLight.castShadow = shadowsOn;
      const targetShadowSize = this.isMobile
        ? next.quality === 'high' ? 1024 : 512
        : next.quality === 'high' ? 1536 : 1024;
      if (shadowsOn && this.sunLight.shadow.mapSize.x !== targetShadowSize) {
        this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;

      this.grassField.setQuality(next.quality);
      this.world.setQuality(next.quality);
      this.skills.setQuality(next.quality);
      this.arrows.setQuality(next.quality);
    }

    if (firstApply || prevHdr !== next.hdrEnabled) {
      if (next.hdrEnabled && !this.isSoftwareGl) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.ensureComposer(w, h, this.computeTargetDpr(next.quality));
      } else {
        this.disposeComposer();
      }
    }

    if (firstApply || prevHdr !== next.hdrEnabled || prevQuality !== next.quality) {
      this.updateLightingAndPost();
    }
  }

  private updateLightingAndPost(): void {
    const mode = this.atmosphere;
    const hdr = this.settings.hdrEnabled;
    const q = this.settings.quality;

    this.renderer.toneMapping = hdr ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;

    if (this.mapData.biome === 'demon_cave') {
      this.sunLight.color.set(0xffb4a2);
      this.sunLight.intensity = hdr ? 1.15 : 0.95;
      this.hemiLight.color.set(0xf87171);
      this.hemiLight.groundColor.set(0x2a1418);
      this.hemiLight.intensity = 0.85;
      this.rimLight.color.set(0xfb7185);
      this.rimLight.intensity = 0.72;
      this.renderer.toneMappingExposure = hdr ? 1.18 : 1.05;
      return;
    }

    if (this.mapData.biome === 'ghost_wasteland') {
      this.sunLight.color.set(0xc4b5fd);
      this.sunLight.intensity = hdr ? 1.28 : 1.05;
      this.hemiLight.color.set(0x818cf8);
      this.hemiLight.groundColor.set(0x1f1933);
      this.hemiLight.intensity = 0.82;
      this.rimLight.color.set(0x5eead4);
      this.rimLight.intensity = 0.78;
      this.renderer.toneMappingExposure = hdr ? 1.18 : 1.04;
      return;
    }

    if (mode === 'day') {
      this.scene.environment = this.dayEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.15 : 0.85;
      this.sunLight.color.set(0xfff0d4);
      this.sunLight.intensity = hdr ? 2.35 : 1.72;
      this.hemiLight.color.set(0xbbe6ff);
      this.hemiLight.groundColor.set(0x355c32);
      this.hemiLight.intensity = hdr ? 0.82 : 0.68;
      this.rimLight.color.set(0x7ee8fa);
      this.rimLight.intensity = hdr ? 0.62 : 0.42;
      this.renderer.toneMappingExposure = hdr ? 1.12 : 1.0;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.12 : q === 'medium' ? 0.18 : 0.24;
        this.bloomPass.threshold = 0.96;
      }
    } else {
      this.scene.environment = this.twilightEnvRT.texture;
      this.scene.environmentIntensity = hdr ? 1.05 : 0.78;
      this.sunLight.color.set(0xa5b4fc);
      this.sunLight.intensity = hdr ? 1.38 : 1.12;
      this.hemiLight.color.set(0x38bdf8);
      this.hemiLight.groundColor.set(0x142621);
      this.hemiLight.intensity = hdr ? 0.7 : 0.62;
      this.rimLight.color.set(0x5eead4);
      this.rimLight.intensity = hdr ? 0.72 : 0.52;
      this.renderer.toneMappingExposure = hdr ? 1.2 : 1.0;
      if (this.bloomPass) {
        this.bloomPass.strength = q === 'low' ? 0.18 : q === 'medium' ? 0.26 : 0.34;
        this.bloomPass.threshold = 0.86;
      }
    }
  }

  public setAtmosphere(mode: AtmosphereMode): void {
    this.atmosphere = mode;
    this.world.setAtmosphere(mode);
    this.updateLightingAndPost();
  }

  public setPaused(paused: boolean): void {
    this.gameplayPaused = paused;
    if (!paused) {
      this.lastFrameMs = performance.now();
      this.clock.getDelta();
      this.hudThrottle = 1; // Push fresh HUD snapshot immediately on resume
      this.handleResize();
    } else {
      this.keys.clear();
      this.activePointers.clear();
      this.lastPinchDist = null;
      this.joystickVec.x = 0;
      this.joystickVec.y = 0;
      this.warmRenderPending = true;
    }
  }

  public startGameplay(): void {
    this.setPaused(false);
  }

  public getCurrentMapId(): string {
    return this.mapData.mapId;
  }

  public applyPlayerSave(save: PlayerSaveData, restoreCoords = false): void {
    this.playerDisplayName = save.displayName || this.playerDisplayName;
    this.playerLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(save.level)));
    this.playerExp = this.playerLevel >= MAX_PLAYER_LEVEL ? 0 : Math.max(0, Math.round(save.exp));
    this.monstersSlain = Math.max(0, Math.round(save.monstersSlain));
    this.bossesSlain = Math.max(0, Math.round(save.bossesSlain ?? 0));
    this.manaHits = Math.max(0, Math.round(save.manaHits));
    this.highestDamage = Math.max(0, Math.round(save.highestDamage ?? 0));
    const setCounts: Record<ArmorSetTier, number> = {
      lv1: Math.min(999, Math.max(1, Math.round(save.setCounts?.lv1 ?? save.starterSets ?? 1))),
      lv10: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv10 ?? 0))),
      lv20: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv20 ?? save.kings1Sets ?? 0))),
      lv30: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv30 ?? save.kings2Sets ?? 0))),
      lv40: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv40 ?? 0))),
      lv50: Math.min(999, Math.max(0, Math.round(save.setCounts?.lv50 ?? 0))),
    };

    const pieceCounts: GearPieceCounts = createInitialPieceCounts(1);
    const rawPieces = save.pieceCounts as Partial<Record<string, Partial<Record<GearPieceSlot, number>>>> | undefined;
    for (const tier of ARMOR_SET_ORDER) {
      const legacyTierKey = tier === 'lv1' ? 'starter' : tier === 'lv20' ? 'kings1' : tier === 'lv30' ? 'kings2' : null;
      const tierSrc = rawPieces?.[tier] ?? (legacyTierKey ? rawPieces?.[legacyTierKey] : undefined);
      const bundleCount = setCounts[tier] ?? 0;
      for (const piece of GEAR_PIECE_ORDER) {
        const savedCnt = tierSrc?.[piece];
        pieceCounts[tier][piece] =
          typeof savedCnt === 'number' && Number.isFinite(savedCnt)
            ? Math.min(999, Math.max(tier === 'lv1' && (piece === 'sword' || piece === 'bow') ? 1 : 0, Math.round(savedCnt)))
            : bundleCount;
      }
    }

    const gearUpgradeLevels: GearUpgradeLevels = createInitialUpgradeLevels();
    const rawUpgrades = save.gearUpgradeLevels as Partial<Record<string, Partial<Record<GearPieceSlot, number>>>> | undefined;
    for (const tier of ARMOR_SET_ORDER) {
      const legacyTierKey = tier === 'lv1' ? 'starter' : tier === 'lv20' ? 'kings1' : tier === 'lv30' ? 'kings2' : null;
      const tierSrc = rawUpgrades?.[tier] ?? (legacyTierKey ? rawUpgrades?.[legacyTierKey] : undefined);
      for (const piece of GEAR_PIECE_ORDER) {
        const savedLv = tierSrc?.[piece];
        gearUpgradeLevels[tier][piece] =
          typeof savedLv === 'number' && Number.isFinite(savedLv)
            ? Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(savedLv)))
            : 0;
      }
    }

    this.inventory = {
      gold: Math.max(0, Math.round(save.gold ?? DEFAULT_INVENTORY.gold)),
      hpPotions: Math.min(999, Math.max(0, Math.round(save.hpPotions ?? DEFAULT_INVENTORY.hpPotions))),
      expPotions: Math.min(999, Math.max(0, Math.round(save.expPotions ?? 0))),
      divineElixirs: Math.min(999, Math.max(0, Math.round(save.divineElixirs ?? DEFAULT_INVENTORY.divineElixirs))),
      warpScrolls: Math.min(999, Math.max(0, Math.round(save.warpScrolls ?? DEFAULT_INVENTORY.warpScrolls))),
      manaShards: Math.min(9999, Math.max(0, Math.round(save.manaShards ?? 0))),
      ancientKeys: Math.min(9999, Math.max(0, Math.round(save.ancientKeys ?? 0))),
      magicScrolls: Math.min(9999, Math.max(0, Math.round(save.magicScrolls ?? 0))),
      beastTrophies: Math.min(9999, Math.max(0, Math.round(save.beastTrophies ?? 0))),
      bossCores: Math.min(999, Math.max(0, Math.round(save.bossCores ?? 0))),
      crystalSeals: Math.min(999999, Math.max(0, Math.round(save.crystalSeals ?? 0))),
      upgradeStonesNormal: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesNormal ?? 0))),
      upgradeStonesHigh: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesHigh ?? 0))),
      upgradeStonesSuper: Math.min(99999, Math.max(0, Math.round(save.upgradeStonesSuper ?? 0))),
      miningGloves: Math.min(999, Math.max(0, Math.round(save.miningGloves ?? 0))),
      miningGloveDurability: Math.min(100, Math.max(0, Math.round(save.miningGloveDurability ?? 0))),
      setCounts,
      pieceCounts,
      gearUpgradeLevels,
    };

    const candidateSet: ArmorSetTier = normalizeArmorSetTier(save.equippedSet, 'lv1');
    const nextGear: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
    const rawGear = save.equippedGear as Partial<Record<string, unknown>> | undefined;
    if (rawGear && typeof rawGear === 'object') {
      for (const piece of GEAR_PIECE_ORDER) {
        const t = normalizeGearSlotTier(rawGear[piece], DEFAULT_EQUIPPED_GEAR[piece]);
        if (t === 'none') {
          nextGear[piece] = piece === 'sword' || piece === 'bow' ? 'lv1' : 'none';
        } else {
          const hasPiece = (this.inventory.pieceCounts[t]?.[piece] ?? 0) > 0 || (this.inventory.setCounts[t] ?? 0) > 0;
          const meetsLv = this.playerLevel >= ARMOR_SET_DEFS[t].requiredLevel;
          nextGear[piece] = hasPiece && meetsLv ? t : DEFAULT_EQUIPPED_GEAR[piece];
        }
      }
    } else if (candidateSet !== 'lv1') {
      const ownsCandidate = (this.inventory.setCounts[candidateSet] ?? 0) > 0;
      const meetsReqLevel = this.playerLevel >= ARMOR_SET_DEFS[candidateSet].requiredLevel;
      if (ownsCandidate && meetsReqLevel) {
        for (const piece of GEAR_PIECE_ORDER) nextGear[piece] = candidateSet;
      }
    }

    this.equippedGear = nextGear;
    this.equippedSet = getDominantArmorTier(nextGear);
    this.character.applyEquippedGear(nextGear, typeof save.armorEquipped === 'boolean' ? save.armorEquipped : true);
    this.character.setWeaponMode(save.weaponMode === 'bow' ? 'bow' : 'sword');
    this.character.syncTransformState(Boolean(save.isTransformed));
    this.syncCharacterUpgradeVisuals();

    const stats = this.getPlayerStats();
    this.playerHp =
      typeof save.playerHp === 'number' && save.playerHp > 0
        ? Math.min(stats.maxHp, Math.max(1, Math.round(save.playerHp)))
        : stats.maxHp;

    if (restoreCoords && this.mapData.mapId === save.lastMapId && save.playerHp > 0) {
      const maxR = Math.max(16, this.mapData.playableRadius - 2.8);
      let rx = Number.isFinite(save.lastPosX) ? save.lastPosX : this.mapData.playerSpawn.x;
      let rz = Number.isFinite(save.lastPosZ) ? save.lastPosZ : this.mapData.playerSpawn.z;
      const dist = Math.hypot(rx, rz);
      if (dist > maxR && dist > 0.001) {
        rx *= maxR / dist;
        rz *= maxR / dist;
      }
      // Push gently clear of colliders in case landmarks shifted
      for (const col of this.world.colliders) {
        const dx = rx - col.x;
        const dz = rz - col.z;
        const d = Math.hypot(dx, dz);
        const minD = col.radius + 0.45;
        if (d < minD && d > 0.0001) {
          const push = minD - d;
          rx += (dx / d) * push;
          rz += (dz / d) * push;
        }
      }
      this.charPos.set(rx, this.world.surfaceHeightAt(rx, rz), rz);
      this.prevCharPos.copy(this.charPos);
      this.charYaw = Number.isFinite(save.lastYaw) ? save.lastYaw : this.mapData.playerSpawn.yaw;
      this.verticalVel = 0;
      this.isGrounded = true;
      this.character.group.position.copy(this.charPos);
      this.character.group.rotation.y = this.charYaw;
      this.snapCameraToCharacter();
    }

    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
  }

  private cloneGearRecords<T extends GearPieceCounts | GearUpgradeLevels>(src: T): T {
    return {
      lv1: { ...src.lv1 },
      lv10: { ...src.lv10 },
      lv20: { ...src.lv20 },
      lv30: { ...src.lv30 },
      lv40: { ...src.lv40 },
      lv50: { ...src.lv50 },
    } as T;
  }

  public getPlayerSaveSnapshot(
    userId: string,
    displayName?: string,
    preferences?: PlayerPreferences,
  ): PlayerSaveData {
    let wrappedYaw = (this.charYaw + Math.PI) % (Math.PI * 2);
    if (wrappedYaw < 0) wrappedYaw += Math.PI * 2;
    wrappedYaw -= Math.PI;

    return {
      userId,
      displayName: (displayName || this.playerDisplayName || 'Knight').slice(0, 48),
      level: this.playerLevel,
      exp: this.playerExp,
      monstersSlain: this.monstersSlain,
      bossesSlain: this.bossesSlain,
      manaHits: this.manaHits,
      highestDamage: this.highestDamage,
      gold: this.inventory.gold,
      hpPotions: this.inventory.hpPotions,
      expPotions: this.inventory.expPotions,
      divineElixirs: this.inventory.divineElixirs,
      warpScrolls: this.inventory.warpScrolls,
      manaShards: this.inventory.manaShards,
      ancientKeys: this.inventory.ancientKeys,
      magicScrolls: this.inventory.magicScrolls,
      beastTrophies: this.inventory.beastTrophies,
      bossCores: this.inventory.bossCores,
      crystalSeals: this.inventory.crystalSeals,
      upgradeStonesNormal: this.inventory.upgradeStonesNormal,
      upgradeStonesHigh: this.inventory.upgradeStonesHigh,
      upgradeStonesSuper: this.inventory.upgradeStonesSuper,
      miningGloves: this.inventory.miningGloves,
      miningGloveDurability: this.inventory.miningGloveDurability,
      setCounts: { ...this.inventory.setCounts },
      pieceCounts: this.cloneGearRecords(this.inventory.pieceCounts),
      gearUpgradeLevels: this.cloneGearRecords(this.inventory.gearUpgradeLevels),
      equippedSet: this.equippedSet,
      equippedGear: { ...this.equippedGear },
      armorEquipped: this.character.armorEquipped,
      weaponMode: this.character.weaponMode,
      isTransformed: this.character.transformed,
      lastMapId: this.mapData.mapId,
      lastPosX: Math.round(this.charPos.x * 100) / 100,
      lastPosZ: Math.round(this.charPos.z * 100) / 100,
      lastYaw: Math.round(wrappedYaw * 100) / 100,
      playerHp: this.isPlayerDead ? 0 : Math.max(0, Math.round(this.playerHp)),
      ...(preferences ? { preferences: { ...preferences } } : {}),
    };
  }

  public resetCharacterPosition(): void {
    const sx = this.mapData.playerSpawn.x;
    const sz = this.mapData.playerSpawn.z;
    this.setLockedTarget(null);
    this.charPos.set(sx, this.world.surfaceHeightAt(sx, sz), sz);
    this.charYaw = this.mapData.playerSpawn.yaw;
    this.verticalVel = 0;
    this.jumpCrouchTimer = 0;
    this.character.clearJumpCrouch();
    this.isGrounded = true;
    this.camYaw = 0;
    this.setCameraPreset('standard');
    this.snapCameraToCharacter();
  }

  public completeVillageRespawn(): void {
    this.isPlayerDead = false;
    this.playerDeathTimer = 0;
    this.playerHp = this.getPlayerStats().maxHp;
    this.hurtFlash = 0;
    this.timeSinceLastHurt = 10;
    this.currentSpeed = 0;
    this.verticalVel = 0;
    this.jumpCrouchTimer = 0;
    this.isGrounded = true;
    this.keys.clear();
    this.pointerMeta.clear();
    this.activePointers.clear();
    this.setLockedTarget(null);
    this.bowLockedTarget = null;
    this.autoAttackActive = false;
    this.joystickVec.x = 0;
    this.joystickVec.y = 0;
    this.character.revive();
    this.sound.playRevive();
    this.world.spawnPunchSparks(
      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.0, this.charPos.z),
      _scratchUp,
      28,
      0xfef08a,
    );
    this.sendImmediatePlayerState();
    this.hudThrottle = 1;
  }

  public respawnPlayer(): void {
    this.completeVillageRespawn();
    this.resetCharacterPosition();
    this.sendImmediatePlayerState();
  }

  private executePlungeGroundImpact(groundY: number): void {
    this.character.notifyPlungeLanded();
    this.sound.playPlungeSlam();
    this.cameraShake = 0.28;
    this.smoothCamPos.y -= 0.14;

    const impactPos = _scratchOrigin.set(this.charPos.x, groundY, this.charPos.z);
    const forwardDir = _scratchDir.set(Math.sin(this.charYaw), 0.2, Math.cos(this.charYaw)).normalize();
    this.world.spawnSlamShockwave(impactPos, 0x7ef9ff);

    const plungeReach = this.character.transformed ? 5.25 : 4.75;
    const plungeDmg = this.character.transformed ? 90 : this.character.armorEquipped ? 72 : 52;

    for (const m of this.monsters) {
      if (m.state === 'dead') continue;
      const dx = m.position.x - impactPos.x;
      const dy = m.position.y - impactPos.y;
      const dz = m.position.z - impactPos.z;
      const dist = Math.hypot(dx, dy * 0.5, dz);
      if (dist < plungeReach + m.stats.bodyRadius * 0.65) {
        this.damageMonster(m, plungeDmg, forwardDir, 0xfde047, 24);
      }
    }
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();

    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;

      if (this.gameplayPaused) {
        if (this.warmRenderPending && !this.contextLost) {
          this.warmRenderPending = false;
          this.stepSimulation(0.016, this.simElapsed);
          if (this.settings.hdrEnabled && this.composer) {
            this.composer.render();
          } else {
            this.renderer.render(this.scene, this.camera);
          }
        }
        this.lastFrameMs = performance.now();
        this.frameId = this.isSoftwareGl
          ? window.setTimeout(tick, 120)
          : requestAnimationFrame(tick);
        return;
      }

      if (!this.isSoftwareGl) {
        const nowMs = performance.now();
        const deltaMs = nowMs - this.lastFrameMs;
        const targetFps = this.settings.targetFps;

        if (targetFps !== 'max') {
          const targetInterval = 1000 / Math.max(30, targetFps);
          if (deltaMs < targetInterval - 1.5) {
            this.frameId = requestAnimationFrame(tick);
            return;
          }
          this.lastFrameMs =
            deltaMs > targetInterval * 2.5 ? nowMs : nowMs - (deltaMs % targetInterval);
        } else {
          // Uncapped native hardware refresh rate (60/90/120/144Hz): zero frame skipping!
          this.lastFrameMs = nowMs;

          // Subtle adaptive DPR governor on mobile if GPU stays below ~44fps
          if (this.isMobile && deltaMs > 22.5 && deltaMs < 120 && this.adaptiveDprScale > 0.78) {
            this.slowFrameCount++;
            if (this.slowFrameCount >= 45) {
              this.slowFrameCount = 0;
              this.adaptiveDprScale = Math.max(0.75, this.adaptiveDprScale * 0.88);
              const nextDpr = this.computeTargetDpr(this.settings.quality);
              this.renderer.setPixelRatio(nextDpr);
              this.composer?.setPixelRatio(nextDpr);
            }
          } else if (deltaMs < 17) {
            this.slowFrameCount = 0;
          }
        }

        const dt = Math.min(deltaMs * 0.001, 0.05);
        this.simElapsed += dt;

        if (!this.contextLost) {
          this.stepSimulation(dt, this.simElapsed);
          this.renderSceneWithStats(deltaMs);
        }
        this.frameId = requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.simElapsed += dt;
      if (!this.contextLost) {
        this.stepSimulation(dt, this.simElapsed);
        this.renderSceneWithStats(dt * 1000);
      }
      afterDraw(tick);
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stepSimulation(dt: number, elapsed: number): void {
    // 1. Combine Virtual Joystick + Keyboard Input (suppressed while knight is fallen)
    let ix = this.isPlayerDead ? 0 : this.joystickVec.x;
    let iy = this.isPlayerDead ? 0 : this.joystickVec.y;
    let keyMag = 0;

    let kx = 0;
    let ky = 0;
    if (!this.isPlayerDead) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    }

    if (kx !== 0 || ky !== 0) {
      const kLen = Math.hypot(kx, ky);
      const shiftRun = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      keyMag = shiftRun ? 1.0 : 0.48; // Keyboard defaults to smooth walk, Shift = run!
      ix = (kx / kLen) * keyMag;
      iy = (ky / kLen) * keyMag;
    }

    const inputMag = this.isPlayerDead ? 0 : Math.min(Math.hypot(ix, iy), 1);
    const isRunning = inputMag > 0.58;
    const walkSpeed = 3.4;
    const runSpeed = 7.6;

    let targetSpeed = 0;
    if (inputMag > 0.05) {
      if (isRunning) {
        targetSpeed = THREE.MathUtils.lerp(walkSpeed, runSpeed, (inputMag - 0.58) / 0.42);
      } else {
        targetSpeed = THREE.MathUtils.lerp(1.4, walkSpeed, inputMag / 0.58);
      }
    }
    const inBowAction = !this.isPlayerDead && this.character.isInBowAction();
    if (inBowAction) {
      targetSpeed *= 0.32;
    } else if (this.character.isSkillActive()) {
      targetSpeed *= 0.24;
    } else if (this.character.isSliding()) {
      targetSpeed *= 0.22;
    }
    this.currentSpeed = THREE.MathUtils.damp(this.currentSpeed, targetSpeed, 10, dt);

    // 2. Camera-relative horizontal movement vector
    if (inputMag > 0.05 && this.currentSpeed > 0.05) {
      // Camera forward on XZ plane is (-sin(camYaw), -cos(camYaw)); right is (cos(camYaw), -sin(camYaw))
      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      const forwardInput = -iy; // joystick up (y < 0) => forward
      const rightInput = ix;

      const worldDirX = rightInput * cosY - forwardInput * sinY;
      const worldDirZ = -rightInput * sinY - forwardInput * cosY;
      _moveVec.set(worldDirX, 0, worldDirZ).normalize();

      this.charPos.x += _moveVec.x * this.currentSpeed * dt;
      this.charPos.z += _moveVec.z * this.currentSpeed * dt;

      // Rotate character smoothly toward movement direction unless aiming bow!
      if (!inBowAction) {
        const targetYaw = Math.atan2(_moveVec.x, _moveVec.z);
        this.charYaw += shortestAngleDiff(this.charYaw, targetYaw) * Math.min(1, dt * 12);
      }

      // Subtle grass footsteps (suppressed while airborne, sliding, or floating in Seraphic form)
      if (this.isGrounded && !this.character.isSliding() && !this.character.transformed) {
        this.footstepTimer -= dt * (isRunning ? 1.75 : 1.05);
        if (this.footstepTimer <= 0) {
          this.footstepTimer = 0.42;
          this.sound.playFootstep(isRunning);
        }
      }
    }

    // 2.5 Auto-Normal-Attack Lock & Approach/Combo Loop after hitting/attacking a monster
    let autoMoveMag = 0;
    let autoMoveRun = false;
    if (this.lockedTarget && this.lockedTarget.state === 'dead') {
      this.setLockedTarget(null);
    }
    if (this.isPlayerDead) {
      this.autoAttackActive = false;
    } else if (this.autoAttackActive && this.lockedTarget && this.lockedTarget.state !== 'dead') {
      const dxT = this.lockedTarget.position.x - this.charPos.x;
      const dzT = this.lockedTarget.position.z - this.charPos.z;
      const distToTarget = Math.hypot(dxT, dzT);

      if (inputMag > 0.14) {
        // Player is manually moving; stop auto-attack if they run away out of engagement range
        const exitDist = this.character.weaponMode === 'bow' ? 10.6 : 6.8;
        if (distToTarget > exitDist) {
          this.autoAttackActive = false;
        }
      } else if (
        this.isGrounded &&
        !this.character.isTransforming() &&
        !this.character.isSkillActive() &&
        !this.character.isSliding() &&
        !this.character.isPlunging() &&
        !this.character.isInBowAirVolley()
      ) {
        const angleToTarget = Math.atan2(dxT, dzT);
        this.charYaw += shortestAngleDiff(this.charYaw, angleToTarget) * Math.min(1, dt * 16);

        if (this.character.weaponMode === 'sword') {
          const strikeReach =
            (this.character.transformed ? 2.85 : this.character.armorEquipped ? 2.45 : 2.05) +
            this.lockedTarget.stats.bodyRadius * 0.65;
          if (distToTarget <= strikeReach) {
            if (this.character.canAutoNormalAttack()) {
              this.executeNormalAttackOnCurrentTarget();
            }
          } else if (distToTarget <= 6.4) {
            if (!this.character.isAttacking() && distToTarget > 0.05) {
              const chaseSpeed = 6.8;
              const step = Math.min(distToTarget - strikeReach * 0.85, chaseSpeed * dt);
              if (step > 0) {
                this.charPos.x += (dxT / distToTarget) * step;
                this.charPos.z += (dzT / distToTarget) * step;
                this.currentSpeed = chaseSpeed;
                autoMoveMag = 0.9;
                autoMoveRun = true;
              }
            }
          } else {
            this.autoAttackActive = false;
          }
        } else {
          this.bowLockedTarget = this.lockedTarget;
          this.bowAimYaw = angleToTarget;
          if (distToTarget <= 10.2) {
            if (this.character.canAutoNormalAttack()) {
              this.executeNormalAttackOnCurrentTarget();
            }
          } else {
            this.autoAttackActive = false;
          }
        }
      }
    } else if (this.autoAttackActive) {
      this.autoAttackActive = false;
    }

    // 2a. Smooth realistic character turn toward arrow aim target while drawing & releasing bow
    if (inBowAction) {
      if (this.bowLockedTarget && this.bowLockedTarget.state !== 'dead') {
        const dx = this.bowLockedTarget.position.x - this.charPos.x;
        const dz = this.bowLockedTarget.position.z - this.charPos.z;
        const horizDist = Math.max(1.2, Math.hypot(dx, dz));
        const dy = this.bowLockedTarget.position.y + 1.25 - (this.charPos.y + 1.38);
        this.bowAimYaw = Math.atan2(dx, dz);
        this.character.setBowAimPitch(Math.atan2(dy, horizDist));
      } else {
        this.character.setBowAimPitch(0);
      }
      const turnAlpha = 1 - Math.exp(-18 * dt);
      this.charYaw += shortestAngleDiff(this.charYaw, this.bowAimYaw) * turnAlpha;
    } else {
      this.character.setBowAimPitch(0);
    }

    // 2b. Combat Lunge, Backward Leap, Slide Impulse & Aerial Plunge Momentum along facing direction
    const plungeForward = this.character.isPlunging() && !this.isGrounded ? 4.4 : 0;
    if (!this.character.isAttacking() || Math.abs(this.character.combatForwardSpeed) <= 0.1) {
      this.slideLungeYaw = null;
    }
    if (this.slideLungeYaw !== null && Math.abs(this.character.combatForwardSpeed) > 0.05) {
      this.charPos.x += Math.sin(this.slideLungeYaw) * this.character.combatForwardSpeed * dt;
      this.charPos.z += Math.cos(this.slideLungeYaw) * this.character.combatForwardSpeed * dt;
      const remImpulse = this.character.slideForwardSpeed + plungeForward;
      if (Math.abs(remImpulse) > 0.05) {
        this.charPos.x += Math.sin(this.charYaw) * remImpulse * dt;
        this.charPos.z += Math.cos(this.charYaw) * remImpulse * dt;
      }
    } else {
      const totalForwardImpulse =
        this.character.combatForwardSpeed + this.character.slideForwardSpeed + plungeForward;
      if (Math.abs(totalForwardImpulse) > 0.05) {
        this.charPos.x += Math.sin(this.charYaw) * totalForwardImpulse * dt;
        this.charPos.z += Math.cos(this.charYaw) * totalForwardImpulse * dt;
      }
    }

    // Emit crisp turf sparks while sliding across the meadow
    if (this.character.isSliding()) {
      this.slideSparkTimer -= dt;
      if (this.slideSparkTimer <= 0) {
        this.slideSparkTimer = 0.08;
        const backDir = _moveVec.set(-Math.sin(this.charYaw), 0.3, -Math.cos(this.charYaw)).normalize();
        _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.12, this.charPos.z);
        this.world.spawnPunchSparks(_scratchOrigin, backDir, 5, 0xd9f99d);
      }
    }

    // 3. Collision resolution with trees, rocks, crystals, and natural outer perimeter
    const playerRadius = 0.42;
    for (const col of this.world.colliders) {
      const dx = this.charPos.x - col.x;
      const dz = this.charPos.z - col.z;
      const dist = Math.hypot(dx, dz);
      const minDist = col.radius + playerRadius;
      if (dist < minDist && dist > 0.0001) {
        const push = minDist - dist;
        this.charPos.x += (dx / dist) * push;
        this.charPos.z += (dz / dist) * push;
      }
    }

    const radialDist = Math.hypot(this.charPos.x, this.charPos.z);
    const maxPlayable = this.mapData.playableRadius - 2.5;
    if (radialDist > maxPlayable) {
      const s = maxPlayable / radialDist;
      this.charPos.x *= s;
      this.charPos.z *= s;
    }

    // Check skill-triggered aerial launches (Normal Bow 3 somersault, Seraph Sword 3 dual plunge)
    const skillJumpVel = this.character.consumeSkillJumpVel();
    if (skillJumpVel !== null) {
      this.isGrounded = false;
      this.verticalVel = skillJumpVel;
      this.character.setAirborneState(false, this.verticalVel, false);
      this.sound.playJump();
    }

    // Pre-jump crouch anticipation launch check
    if (this.jumpCrouchTimer > 0 && this.isGrounded) {
      this.jumpCrouchTimer -= dt;
      if (this.jumpCrouchTimer <= 0) {
        this.launchJumpNow(1.0);
      }
    }

    // Vertical Kinematics: True Jump / Hover Volley / Front-Flip Plunge + Grounding
    const gy = this.world.surfaceHeightAt(this.charPos.x, this.charPos.z, this.charPos.y);
    if (this.isGrounded) {
      if (this.charPos.y > gy + 0.55) {
        // Stepped off a platform edge -> fall smoothly
        this.isGrounded = false;
        this.verticalVel = 0;
        this.character.setAirborneState(false, 0, false);
      } else {
        this.charPos.y = THREE.MathUtils.damp(this.charPos.y, gy, gy > this.charPos.y ? 24 : 18, dt);
        this.character.setAirborneState(true, 0, false);
      }
    } else {
      const inAirVolley = this.character.isInBowAirVolley();
      const plungingNow = this.character.isPlunging();

      if (inAirVolley) {
        // Balanced mid-air bow suspension: normal ascent curve to ~2.45m apex, then gentle hover for 3 shots
        const airGScale = this.verticalVel > 0 ? 0.5 : 0.22;
        this.verticalVel -= this.gravity * airGScale * dt;
        if (this.verticalVel < -1.6) {
          this.verticalVel = THREE.MathUtils.damp(this.verticalVel, -1.6, 10, dt);
        }
      } else {
        const gScale = plungingNow && this.verticalVel < 0.8 ? 1.72 : 1.0;
        this.verticalVel -= this.gravity * gScale * dt;
        if (plungingNow && this.verticalVel < 0.2) {
          this.verticalVel = Math.min(this.verticalVel, -12.4);
        }
      }

      this.charPos.y += this.verticalVel * dt;

      if (this.charPos.y <= gy) {
        const impactVy = this.verticalVel;
        this.charPos.y = gy;
        this.verticalVel = 0;
        this.isGrounded = true;
        this.lastJumpPressTime = -10;
        this.lastAttackPressTime = -10;

        if (plungingNow) {
          this.executePlungeGroundImpact(gy);
        } else if (this.character.isSkillActive()) {
          this.character.notifySkillPlungeLanded();
        } else if (impactVy < -3.0) {
          this.sound.playLand();
        }
        this.character.setAirborneState(true, impactVy, true);
      } else {
        this.character.setAirborneState(false, this.verticalVel, false);
      }
    }

    this.character.group.position.copy(this.charPos);
    this.character.group.rotation.y = this.charYaw;

    // 4. Update Character Articulated Animations & Sword/Shield or Bow Hit Detection + 16-Skill Events
    this.character.update(dt, Math.max(inputMag, autoMoveMag), isRunning || autoMoveRun, (impact) => {
      if (impact.weapon === 'bow') {
        this.sound.playBowRelease();
        const isDivineBow = this.character.transformed;
        const sparkHex = isDivineBow ? 0xbae6fd : 0x7ef9ff;
        if (impact.isAerialVolley) {
          const shotIdx = impact.volleyShotIndex ?? 1;
          const spreadAngle = (shotIdx - 1) * 0.14;
          const dir = _bowVolleyDir.copy(impact.forwardDir);
          const cosA = Math.cos(spreadAngle);
          const sinA = Math.sin(spreadAngle);
          const rx = dir.x * cosA - dir.z * sinA;
          const rz = dir.x * sinA + dir.z * cosA;
          dir.set(rx, Math.min(dir.y, -0.42), rz).normalize();

          this.world.spawnPunchSparks(impact.worldOrigin, dir, isDivineBow ? 24 : 18, sparkHex);
          this.arrows.launchArrow(
            impact.worldOrigin,
            dir,
            this.monsters,
            this.bowLockedTarget,
            true,
            isDivineBow,
            { damage: isDivineBow ? 48 : 38 },
          );
        } else if (impact.isSlideCombo) {
          const aimTarget =
            this.bowLockedTarget && this.bowLockedTarget.state !== 'dead'
              ? this.bowLockedTarget
              : this.lockedTarget && this.lockedTarget.state !== 'dead'
                ? this.lockedTarget
                : null;
          const shotDir = _bowVolleyDir.copy(impact.forwardDir);
          if (aimTarget) {
            shotDir
              .set(
                aimTarget.position.x - impact.worldOrigin.x,
                aimTarget.position.y + aimTarget.stats.hpBarHeight * 0.48 - impact.worldOrigin.y,
                aimTarget.position.z - impact.worldOrigin.z,
              )
              .normalize();
          }
          this.world.spawnPunchSparks(impact.worldOrigin, shotDir, 24, 0xfde047);
          this.arrows.launchArrow(
            impact.worldOrigin,
            shotDir,
            this.monsters,
            aimTarget,
            false,
            isDivineBow,
            {
              damage: isDivineBow ? 76 : 62,
              speed: 42,
              noHoming: !aimTarget,
              maxLockRange: 22.0,
              isLightning: true,
            },
          );
        } else {
          this.world.spawnPunchSparks(impact.worldOrigin, impact.forwardDir, isDivineBow ? 20 : 14, sparkHex);
          this.arrows.launchArrow(
            impact.worldOrigin,
            impact.forwardDir,
            this.monsters,
            this.bowLockedTarget,
            false,
            isDivineBow,
            { damage: isDivineBow ? 58 : 46 },
          );
        }
        return;
      }

      const sparkTint = this.character.transformed
        ? 0xbae6fd
        : impact.isSlideCombo || impact.comboStep === 3
          ? 0xfde047
          : 0x8ef9ff;
      this.world.spawnPunchSparks(
        impact.worldOrigin,
        impact.forwardDir,
        impact.isSlideCombo || impact.comboStep === 3 ? 30 : 20,
        sparkTint,
      );

      if (impact.isShieldBash || impact.isSlideCombo) {
        this.smoothCamPos.y += 0.08;
      }
      if (impact.isSlideCombo) {
        this.world.spawnSlamShockwave(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.14, this.charPos.z),
          sparkTint,
        );
      }

      const hasBlade = this.character.transformed || this.equippedGear.sword !== 'none';
      const reachBonus = this.character.transformed ? 0.65 : 0;
      const dmgBonus = this.character.transformed ? 20 : 0;
      const reach =
        (impact.isSlideCombo
          ? hasBlade ? 3.85 : 3.05
          : hasBlade
            ? impact.comboStep === 2 ? 3.35 : impact.comboStep === 3 ? 3.25 : 2.95
            : impact.comboStep === 2 ? 2.65 : 2.35) + reachBonus;
      const baseDmg =
        (impact.isSlideCombo
          ? hasBlade ? 56 : 36
          : hasBlade
            ? impact.comboStep === 3 ? 58 : impact.comboStep === 2 ? 40 : 34
            : impact.comboStep === 3 ? 38 : 24) + dmgBonus;

      const originRefX = impact.isSlideCombo ? this.charPos.x : impact.worldOrigin.x;
      const originRefY = impact.isSlideCombo ? this.charPos.y + 1.15 : impact.worldOrigin.y;
      const originRefZ = impact.isSlideCombo ? this.charPos.z : impact.worldOrigin.z;

      for (const m of this.monsters) {
        if (m.state === 'dead') continue;
        const mCenterY = m.position.y + m.stats.hpBarHeight * 0.48;
        const dx = m.position.x - originRefX;
        const dy = (mCenterY - originRefY) * 0.72;
        const dz = m.position.z - originRefZ;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < reach + m.stats.bodyRadius * 0.7) {
          this.damageMonster(m, baseDmg, impact.forwardDir, sparkTint, 22);
          if (m.hp > 0) {
            if (!this.lockedTarget || this.lockedTarget.state === 'dead') {
              this.setLockedTarget(m);
            }
            this.autoAttackActive = true;
          }
        }
      }
    }, (ev) => {
      this.handleSkillEvent(ev);
    });

    // 4-T. Handle Seraphic Transformation Burst (Small Leap + Fantasy Radial Shockwave & Spark Shower)
    if (this.character.consumeTransformBurstEvent()) {
      const burstOrigin = _scratchOrigin.set(this.charPos.x, this.charPos.y + 0.06, this.charPos.z);
      if (this.character.transformed) {
        if (this.isGrounded) {
          this.isGrounded = false;
          this.verticalVel = 7.1; // Small majestic fantasy leap as arms burst wide!
          this.character.setAirborneState(false, this.verticalVel, false);
        }
        this.cameraShake = 0.18;
        this.world.spawnSlamShockwave(burstOrigin, 0x7dd3fc);
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z),
          _scratchUp,
          36,
          0xfef08a,
        );
      } else {
        this.world.spawnPunchSparks(
          _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.15, this.charPos.z),
          _scratchDir.set(0, 0.8, 0),
          18,
          0xbae6fd,
        );
      }
    }

    // 4a. Update Flying Arrows & Homing Monster Impacts
    this.arrows.update(dt, this.monsters, this.world.crystals, {
      getSurfaceHeight: this.world.surfaceHeightAt,
      spawnSparks: this.world.spawnPunchSparks,
      onMonsterHit: (m, dmg, _hitPos, dir) => {
        this.damageMonster(m, dmg, dir, 0xfde047, 24);
        if (m.state !== 'dead' && (!this.lockedTarget || this.lockedTarget.state === 'dead')) {
          this.setLockedTarget(m);
        }
      },
      onVolleyGroundHit: (hitPos) => {
        this.world.spawnSlamShockwave(hitPos, 0x67e8f9);
        this.sound.playCrystalHit();
        const blastRadius = 2.45;
        for (const m of this.monsters) {
          if (m.state === 'dead') continue;
          const dist = Math.hypot(m.position.x - hitPos.x, m.position.z - hitPos.z);
          if (dist < blastRadius + m.stats.bodyRadius * 0.6) {
            this.damageMonster(m, 26, _scratchUp, 0x7dd3fc, 16);
          }
        }
      },
      onVisualVolleyImpact: (hitPos) => {
        this.world.spawnSlamShockwave(hitPos, 0x67e8f9);
      },
      onLightningArc: (from, to, isGiant) => {
        this.skills.spawnLightningBolt(from, to, {
          maxAge: 0.16,
          jag: isGiant ? 0.34 : 0.2,
          width: isGiant ? 0.048 : 0.028,
          branches: isGiant ? 2 : 1,
          glowHex: 0x38bdf8,
        });
      },
    });

    // 4a-S. Update 16-Skill 3D Lightning & Magic VFX
    this.skills.update(dt, this.charPos, this.monsters, this.world.crystals, {
      getSurfaceHeight: this.world.surfaceHeightAt,
      getLeftHandWorldPos: (out) => this.character.getLeftHandWorldPos(out),
      getRightHandWorldPos: (out) => this.character.getRightHandWorldPos(out),
      spawnSparks: this.world.spawnPunchSparks,
      spawnShockwave: this.world.spawnSlamShockwave,
      onMonsterHit: (m, dmg, _hitPos, dir) => {
        this.damageMonster(m, dmg, dir, 0x7dd3fc, 22);
      },
      onCameraShake: (amount) => {
        this.cameraShake = Math.max(this.cameraShake, amount);
      },
      onShieldReturned: () => {
        this.character.restoreShieldVisibility();
      },
      onPlaySound: (kind) => {
        if (kind === 'lightning') this.sound.playLightningBolt(1.0);
        else if (kind === 'catch') this.sound.playShieldCatch();
        else if (kind === 'magic') this.sound.playMagicCircle();
        else if (kind === 'divine') this.sound.playDivineImpact();
        else if (kind === 'compress') this.sound.playCageCompress();
        else this.sound.playSwordSlash(2);
      },
    });

    // 4b. Boss Lv.10 5-Minute Periodic Spawn Cycle (Offline fallback; server.ts is authoritative when connected)
    this.bossSpawnTimer -= dt;
    if (this.bossSpawnTimer <= 0) {
      this.bossSpawnTimer = BOSS_SPAWN_INTERVAL_SEC;
      if ((!this.wsConnected || this.netMonstersMap.size === 0) && this.bossMonster && this.bossMonster.state === 'dead') {
        const bx = this.mapData.bossSpawn.x;
        const bz = this.mapData.bossSpawn.z;
        this.bossMonster.forceRespawn(bx, bz);
        _scratchOrigin.set(bx, this.world.surfaceHeightAt(bx, bz) + 0.15, bz);
        this.world.spawnSlamShockwave(_scratchOrigin, 0xff4518);
        this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 40, 0xfbbf24);
        this.sound.playBossSpawn();
        this.cameraShake = Math.max(this.cameraShake, 0.25);
      }
    }

    // 4c. Update Monsters AI & Handle Monster Attacks Against Player
    const playerStats = this.getPlayerStats();
    const currentMaxHp = playerStats.maxHp;
    if (this.playerHp > currentMaxHp) {
      this.playerHp = currentMaxHp;
    }

    if (this.levelUpBannerTimer > 0) {
      this.levelUpBannerTimer = Math.max(0, this.levelUpBannerTimer - dt);
    }
    if (this.isPlayerDead) {
      this.playerDeathTimer += dt;
    }
    this.timeSinceLastHurt += dt;
    if (this.hurtFlash > 0) {
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    }
    const inSafeVillage = this.mapData.biome === 'village';
    const regenDelay = inSafeVillage ? 1.8 : 5.0;
    const regenRate = inSafeVillage
      ? 14 + this.playerLevel * 2.2
      : 8 + this.playerLevel * 1.1;
    if (!this.isPlayerDead && this.timeSinceLastHurt > regenDelay && this.playerHp < currentMaxHp) {
      this.playerHp = Math.min(currentMaxHp, this.playerHp + regenRate * dt);
    }

    const onMonsterAttack = (attackEv: MonsterAttackEvent) => {
      const sparkHex = attackEv.vfxColorHex ?? 0xff7b47;
      if (attackEv.isBossSlam && !attackEv.isRanged) {
        _scratchOrigin.set(attackEv.origin.x, attackEv.origin.y + 0.12, attackEv.origin.z);
        this.world.spawnSlamShockwave(_scratchOrigin, sparkHex);
        this.cameraShake = Math.max(this.cameraShake, 0.34);
      }
      if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
        return;
      }

      if (attackEv.isRanged) {
        const dest = attackEv.targetPos ?? _scratchDir.set(this.charPos.x, this.charPos.y + 1.22, this.charPos.z);
        this.monsterProjectiles.spawn({
          origin: attackEv.origin,
          targetPos: dest,
          speed: attackEv.projectileSpeed ?? 18,
          colorHex: sparkHex,
          isBoss: attackEv.level === 31 || Boolean(attackEv.isBossSlam),
          isSlam: Boolean(attackEv.isBossSlam),
          onImpact: (impactPos, travelDir) => {
            if (this.isPlayerDead || this.portalTransitioning || this.gameplayPaused || this.isPlayerInPortalSafeZone()) {
              return;
            }
            this.applyMonsterHitToPlayer(
              attackEv.atk,
              attackEv.level,
              attackEv.attackMult,
              Boolean(attackEv.isBossSlam),
              impactPos,
              travelDir,
              sparkHex,
              false,
            );
          },
        });
        return;
      }

      _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.25, this.charPos.z);
      _scratchDir.copy(_scratchOrigin).sub(attackEv.origin).normalize();
      this.applyMonsterHitToPlayer(
        attackEv.atk,
        attackEv.level,
        attackEv.attackMult,
        Boolean(attackEv.isBossSlam),
        _scratchOrigin,
        _scratchDir,
        sparkHex,
        false,
      );
    };

    const hpRange = this.character.weaponMode === 'bow' ? 10.0 : 6.0;
    const useNetworkMonsters = this.wsConnected && this.netMonstersMap.size > 0;
    const shadowsEnabled = this.renderer.shadowMap.enabled;
    const canBeAttackedByMonsters =
      !this.isPlayerDead && !this.portalTransitioning && !this.isPlayerInPortalSafeZone();

    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      const net = useNetworkMonsters && m.networkId ? this.netMonstersMap.get(m.networkId) : undefined;
      const distToPlayer = Math.hypot(m.position.x - this.charPos.x, m.position.z - this.charPos.z);
      const enterSightDist = m.isBoss ? (this.isMobile ? 42 : 48) : (this.isMobile ? 32 : 38);
      const exitSightDist = enterSightDist + 6;
      const keepActive =
        m === this.lockedTarget || m.state === 'chase' || m.state === 'windup' || m.state === 'attack';
      const inSight = m.isVisibleInSight()
        ? distToPlayer <= exitSightDist || keepActive
        : distToPlayer <= enterSightDist || keepActive;

      m.setSightVisible(inSight, true);
      m.setCastShadow(inSight && shadowsEnabled && distToPlayer <= 22);

      if (!inSight) {
        m.stepOutOfSight(dt, this.world.surfaceHeightAt, net);
        continue;
      }

      if (net) {
        m.syncFromNetwork(
          net,
          dt,
          this.charPos,
          this.camera.position,
          this.world.surfaceHeightAt,
          hpRange,
        );
        continue;
      }

      m.update(
        dt,
        this.charPos,
        this.camera.position,
        this.world.colliders,
        onMonsterAttack,
        this.world.surfaceHeightAt,
        canBeAttackedByMonsters,
        hpRange,
        this.mapData.playableRadius,
        this.mapData.portals,
      );
    }

    _scratchOrigin.set(this.charPos.x, this.charPos.y + 1.2, this.charPos.z);
    this.monsterProjectiles.update(
      dt,
      _scratchOrigin,
      (pos, dir, count, colorHex) => this.world.spawnPunchSparks(pos, dir, count, colorHex),
      (pos, dir, count, colorHex) => this.world.spawnPunchSparks(pos, dir, count, colorHex),
      (pos, colorHex) => this.world.spawnSlamShockwave(pos, colorHex),
    );

    // 4c-MP. Update Remote Players, World Loot Drops & Broadcast Local Player State (~15Hz)
    this.remotePlayers?.update(dt, this.camera.position, this.world.surfaceHeightAt);
    this.worldDrops?.update(dt, this.charPos, this.camera.position, this.isPlayerDead, (dropId) => {
      this.collectDropById(dropId);
    });

    if (this.wsConnected) {
      this.playerSyncTimer += dt;
      if (this.playerSyncTimer >= 0.066) {
        const invDt = 1 / Math.max(0.016, this.playerSyncTimer);
        const vx = (this.charPos.x - this.prevCharPos.x) * invDt;
        const vz = (this.charPos.z - this.prevCharPos.z) * invDt;
        this.prevCharPos.copy(this.charPos);
        this.playerSyncTimer = 0;
        this.mpClient.send({ type: 'player_state', player: this.buildNetworkPlayerState(vx, vz) });
      }
    } else {
      this.prevCharPos.copy(this.charPos);
    }

    // 4d. Update Village Guards (synced to shared server time when online) & Detect Warp Portal Entry
    const guardSyncedSec = this.wsConnected
      ? (Date.now() + this.serverTimeOffsetMs) * 0.001
      : undefined;
    for (let i = 0; i < this.guards.length; i++) {
      this.guards[i].update(dt, this.world.colliders, this.world.surfaceHeightAt, guardSyncedSec);
    }
    this.blacksmithNpc?.update(dt);
    this.nearbyBlacksmith = Boolean(
      this.blacksmithNpc &&
        !this.isPlayerDead &&
        Math.hypot(this.blacksmithNpc.position.x - this.charPos.x, this.blacksmithNpc.position.z - this.charPos.z) <= 3.85,
    );
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].update(dt);
    }
    const shopNpc = this.villageNpcs.find((n) => n.kind === 'shopkeeper');
    this.nearbyShopNpc = Boolean(
      shopNpc &&
        !this.isPlayerDead &&
        Math.hypot(shopNpc.position.x - this.charPos.x, shopNpc.position.z - this.charPos.z) <= 3.85,
    );

    // 4d-Mine. Update Crystal Mining & Auto-Mining Progress
    if (this.miningToastTimer > 0) {
      this.miningToastTimer = Math.max(0, this.miningToastTimer - dt);
      if (this.miningToastTimer <= 0) {
        this.miningToast = null;
      }
    }
    const nearbyOre = this.getNearbyOre();
    if (this.miningOreId) {
      if (this.isPlayerDead || !nearbyOre || nearbyOre.id !== this.miningOreId || this.currentSpeed > 1.25) {
        this.stopMining();
      } else {
        this.miningElapsed += dt;
        this.miningSparkAccum += dt;
        if (this.miningSparkAccum >= 0.45) {
          this.miningSparkAccum = 0;
          nearbyOre.hitFlash = 0.65;
          _scratchOrigin.set(nearbyOre.x, nearbyOre.y + 0.85, nearbyOre.z);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 6, 0x38bdf8);
        }
        if (this.miningElapsed >= this.miningDuration) {
          this.inventory.crystalSeals = Math.min(999999, this.inventory.crystalSeals + 1);
          nearbyOre.hitFlash = 1.0;
          _scratchOrigin.set(nearbyOre.x, nearbyOre.y + 0.9, nearbyOre.z);
          this.world.spawnPunchSparks(_scratchOrigin, _scratchUp, 18, 0x7ef9ff);
          this.sound.playCrystalHit();

          if (this.inventory.miningGloveDurability > 0) {
            this.inventory.miningGloveDurability = Math.max(0, this.inventory.miningGloveDurability - 1);
            if (this.inventory.miningGloveDurability <= 0) {
              if (this.inventory.miningGloves > 0) {
                this.inventory.miningGloves -= 1;
                this.inventory.miningGloveDurability = 100;
                this.miningToast = `ถุงมือขุดแร่พัง · สวมคู่อื่นอัตโนมัติ (เหลือ ${this.inventory.miningGloves} ชิ้น)`;
                this.miningToastTimer = 3.2;
              } else {
                this.miningToast = 'ถุงมือขุดแร่ครบ 100 ครั้ง พังหายไปแล้ว (เวลาขุด 5 วินาที)';
                this.miningToastTimer = 3.6;
              }
            } else {
              this.miningToast = 'ขุดได้ ผนึกคริสตั้น +1 ชิ้น';
              this.miningToastTimer = 1.6;
            }
          } else {
            this.miningToast = 'ขุดได้ ผนึกคริสตั้น +1 ชิ้น';
            this.miningToastTimer = 1.6;
          }

          if (this.miningAuto) {
            this.miningElapsed = 0;
            this.miningDuration = this.inventory.miningGloveDurability > 0 ? 3.0 : 5.0;
          } else {
            this.miningOreId = null;
            this.miningElapsed = 0;
          }
          this.hudThrottle = 1;
        }
      }
    }

    if (this.portalCooldown > 0) {
      this.portalCooldown = Math.max(0, this.portalCooldown - dt);
    }
    let closestPortal: PortalDef | null = null;
    let closestPortalDist = Infinity;
    for (let i = 0; i < this.world.portals.length; i++) {
      const pr = this.world.portals[i];
      const dist = Math.hypot(pr.def.x - this.charPos.x, pr.def.z - this.charPos.z);
      if (dist < closestPortalDist) {
        closestPortalDist = dist;
        closestPortal = pr.def;
      }
    }
    this.nearbyPortal = closestPortal && closestPortalDist <= 4.2 ? closestPortal : null;
    if (
      !this.isPlayerDead &&
      !this.portalTransitioning &&
      this.portalCooldown <= 0 &&
      closestPortal &&
      closestPortalDist <= 2.15
    ) {
      if (this.portalStayId === closestPortal.id) {
        this.portalDwellTimer += dt;
      } else {
        this.portalStayId = closestPortal.id;
        this.portalDwellTimer = dt;
      }
      if (this.portalDwellTimer >= 0.25 && this.onPortalEnter) {
        this.portalTransitioning = true;
        this.portalDwellTimer = 0;
        this.onPortalEnter(closestPortal);
      }
    } else {
      this.portalStayId = null;
      this.portalDwellTimer = 0;
    }

    // 5. Update Third-Person Follow Camera (smooth damping + terrain safety + up to 5x zoom)
    const activeCamDist = this.isPlayerDead ? Math.min(this.targetCamDist, 5.2) : this.targetCamDist;
    const activeCamPitch = this.isPlayerDead ? 0.18 : this.targetCamPitch;
    const activeLookOffsetY = this.isPlayerDead ? 0.92 : this.camLookOffsetY;
    this.camDist = THREE.MathUtils.damp(this.camDist, activeCamDist, 9, dt);
    this.camPitch = THREE.MathUtils.damp(this.camPitch, activeCamPitch, 9, dt);

    const horiz = Math.cos(this.camPitch) * this.camDist;
    const vert = Math.sin(this.camPitch) * this.camDist;

    _camTarget.set(this.charPos.x, this.charPos.y + activeLookOffsetY, this.charPos.z);
    _desiredCamPos.set(
      this.charPos.x + Math.sin(this.camYaw) * horiz,
      this.charPos.y + activeLookOffsetY + vert,
      this.charPos.z + Math.cos(this.camYaw) * horiz,
    );

    const terrainUnderCam = this.world.surfaceHeightAt(_desiredCamPos.x, _desiredCamPos.z) + 0.9;
    if (_desiredCamPos.y < terrainUnderCam) {
      _desiredCamPos.y = terrainUnderCam;
    }

    this.smoothCamLook.x = THREE.MathUtils.damp(this.smoothCamLook.x, _camTarget.x, 12, dt);
    this.smoothCamLook.y = THREE.MathUtils.damp(this.smoothCamLook.y, _camTarget.y, 12, dt);
    this.smoothCamLook.z = THREE.MathUtils.damp(this.smoothCamLook.z, _camTarget.z, 12, dt);

    this.smoothCamPos.x = THREE.MathUtils.damp(this.smoothCamPos.x, _desiredCamPos.x, 10, dt);
    this.smoothCamPos.y = THREE.MathUtils.damp(this.smoothCamPos.y, _desiredCamPos.y, 10, dt);
    this.smoothCamPos.z = THREE.MathUtils.damp(this.smoothCamPos.z, _desiredCamPos.z, 10, dt);

    this.camera.position.copy(this.smoothCamPos);
    if (this.cameraShake > 0.002) {
      this.cameraShake = Math.max(0, this.cameraShake - dt * 1.45);
      const shakeAmp = this.cameraShake * this.cameraShake * 0.65;
      this.camera.position.x += Math.sin(elapsed * 58) * shakeAmp;
      this.camera.position.y += Math.cos(elapsed * 47) * shakeAmp;
    }
    this.camera.lookAt(this.smoothCamLook);

    const targetFov = isRunning && this.currentSpeed > 4.2 ? 62 : 56;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    // 6. Follow sun shadow frustum snapped to 0.5m grid (and throttle shadow pass on mobile medium)
    const snapX = Math.round(this.charPos.x * 2) * 0.5;
    const snapY = Math.round(this.charPos.y * 2) * 0.5;
    const snapZ = Math.round(this.charPos.z * 2) * 0.5;
    this.sunLight.position.set(snapX + _sunOffset.x, snapY + _sunOffset.y, snapZ + _sunOffset.z);
    this.sunLight.target.position.set(snapX, snapY, snapZ);
    if (this.isMobile && this.settings.quality === 'medium' && this.renderer.shadowMap.enabled) {
      this.shadowFrameSkip = (this.shadowFrameSkip + 1) & 1;
      if (this.shadowFrameSkip === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // 7. Update Interactive Grass Parting (player footsteps, sword gust & nearest monster) & World Props
    let nearestMonsterPos: THREE.Vector3 | null = null;
    let nearestDistSq = 256;
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i];
      if (m.state === 'dead') continue;
      const dx = m.position.x - this.charPos.x;
      const dz = m.position.z - this.charPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestMonsterPos = m.position;
      }
    }
    this.grassField.update(
      dt,
      this.charPos,
      nearestMonsterPos,
      this.character.slashPulse,
      this.camera,
      this.settings.freezeScenery,
    );
    this.world.update(dt, elapsed, this.settings.freezeScenery, this.charPos);

    // 8. Throttled HUD snapshot (zero array allocation when no popup expired)
    const nowMs = performance.now();
    if (this.recentLootPopup && nowMs - this.recentLootPopup.createdAt > 4800) {
      this.recentLootPopup = null;
    }
    if (this.damagePopups.length > 0) {
      let writeIdx = 0;
      for (let i = 0; i < this.damagePopups.length; i++) {
        if (nowMs - this.damagePopups[i].createdAt < 950) {
          this.damagePopups[writeIdx++] = this.damagePopups[i];
        }
      }
      this.damagePopups.length = writeIdx;
    }

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.12) {
      this.hudThrottle = 0;
      const bossAlive = Boolean(this.bossMonster && this.bossMonster.state !== 'dead');
      const bossDist = this.bossMonster
        ? Math.round(
            Math.hypot(
              this.bossMonster.position.x - this.charPos.x,
              this.bossMonster.position.z - this.charPos.z,
            ),
          )
        : 0;

      const activeLocked =
        this.lockedTarget && this.lockedTarget.state !== 'dead' ? this.lockedTarget : null;
      const lockedDist = activeLocked
        ? Math.hypot(
            activeLocked.position.x - this.charPos.x,
            activeLocked.position.z - this.charPos.z,
          )
        : 999;
      const targetWithinRange = Boolean(activeLocked && lockedDist <= 38);

      const activeOre = this.getNearbyOre();
      this.onHudUpdate({
        locomotion: this.character.locomotionState,
        speedMps: this.currentSpeed,
        manaHits: this.manaHits,
        monstersSlain: this.monstersSlain,
        bossesSlain: this.bossesSlain,
        highestDamage: this.highestDamage,
        playerHp: Math.round(this.playerHp),
        playerMaxHp: currentMaxHp,
        playerLevel: playerStats.level,
        playerExp: playerStats.exp,
        playerExpToNext: playerStats.expToNext,
        playerAtk: playerStats.atk,
        playerDef: playerStats.def,
        levelUpFlash: this.levelUpBannerTimer > 0,
        zoomMultiplier: Number((this.targetCamDist / BASE_CAM_DIST).toFixed(1)),
        boss: {
          alive: bossAlive,
          name: this.bossMonster?.name ?? this.mapData.bossSpawn.name,
          level: this.bossMonster?.level ?? this.mapData.bossSpawn.level,
          hp: Math.round(this.bossMonster?.hp ?? 0),
          maxHp: this.bossMonster?.maxHp ?? 1,
          nextSpawnSec: Math.max(0, Math.ceil(this.bossSpawnTimer)),
          distanceM: bossDist,
        },
        lockedTarget: activeLocked
          ? {
              active: targetWithinRange,
              name: activeLocked.name,
              level: activeLocked.level,
              hp: Math.round(activeLocked.hp),
              maxHp: activeLocked.maxHp,
              distanceM: Math.round(lockedDist * 10) / 10,
              isBoss: activeLocked.isBoss,
              kind: activeLocked.kind,
            }
          : {
              active: false,
              name: '',
              level: 0,
              hp: 0,
              maxHp: 1,
              distanceM: 0,
              isBoss: false,
              kind: 'lv3_deer',
            },
        hasLockedTarget: Boolean(activeLocked),
        autoAttackActive: this.autoAttackActive && Boolean(activeLocked),
        damagePopups: this.damagePopups.length > 0 ? [...this.damagePopups] : EMPTY_POPUPS,
        hurtFlash: this.hurtFlash,
        comboStep: this.character.currentCombo,
        weaponMode: this.character.weaponMode,
        armorEquipped: this.character.armorEquipped,
        equippedSet: this.equippedSet,
        equippedGear: { ...this.equippedGear },
        weaponUpgradeTier: this.character.weaponUpgradeTier,
        armorButterflyTier: this.character.armorButterflyTier,
        recentLootPopup: this.recentLootPopup,
        isAirborne: !this.isGrounded,
        isSliding: this.character.isSliding(),
        isPlunging: this.character.isPlunging() || this.character.isInBowAirVolley(),
        isTransformed: this.character.transformed,
        isTransforming: this.character.isTransforming(),
        isDead: this.isPlayerDead,
        canRespawn: this.isPlayerDead && this.playerDeathTimer >= 0.95,
        coords: { x: Math.round(this.charPos.x), z: Math.round(this.charPos.z) },
        skillKit: this.character.getSkillKitId(),
        skillCooldowns: this.character.getSkillCooldowns(),
        skillMaxCooldowns: this.character.getSkillMaxCooldowns(),
        activeSkillActive: this.character.isSkillActive(),
        currentMapId: this.mapData.mapId,
        currentMapName: this.mapData.name,
        nearbyPortal: this.nearbyPortal,
        nearbyBlacksmith: this.nearbyBlacksmith,
        nearbyShopNpc: this.nearbyShopNpc,
        mining: {
          nearbyOreId: activeOre?.id ?? null,
          nearbyOreName: activeOre?.name ?? null,
          active: Boolean(this.miningOreId),
          autoMode: this.miningAuto,
          progress:
            this.miningOreId && this.miningDuration > 0
              ? Math.min(1, Math.max(0, this.miningElapsed / this.miningDuration))
              : 0,
          durationSec: this.inventory.miningGloveDurability > 0 ? 3.0 : 5.0,
          hasActiveGlove: this.inventory.miningGloveDurability > 0 || this.inventory.miningGloves > 0,
          gloveDurability: this.inventory.miningGloveDurability,
          toast: this.miningToast,
        },
        inventory: {
          ...this.inventory,
          setCounts: { ...this.inventory.setCounts },
          pieceCounts: this.cloneGearRecords(this.inventory.pieceCounts),
          gearUpgradeLevels: this.cloneGearRecords(this.inventory.gearUpgradeLevels),
        },
        onlineCount: this.onlineCount,
        wsConnected: this.wsConnected,
        perf: this.buildPerfSnapshot(),
      });
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('wheel', this.handleWheel);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.mpClient?.dispose();
    this.remotePlayers?.dispose();
    this.worldDrops?.dispose();
    this.skills?.dispose();
    this.monsterProjectiles?.dispose();
    this.arrows?.dispose();
    this.character?.dispose();
    this.monsters.forEach((m) => m.dispose());
    this.guards.forEach((g) => g.dispose());
    this.blacksmithNpc?.dispose();
    this.blacksmithNpc = null;
    for (let i = 0; i < this.villageNpcs.length; i++) {
      this.villageNpcs[i].dispose();
    }
    this.villageNpcs.length = 0;
    this.world?.dispose();
    this.terrain?.geometry.dispose();
    (this.terrain?.material as THREE.Material | undefined)?.dispose();
    this.grassField?.dispose();
    if (this.gpuPendingQuery) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      gl.deleteQuery(this.gpuPendingQuery);
      this.gpuPendingQuery = null;
    }
    this.textures?.dispose();
    this.dayEnvRT.dispose();
    this.twilightEnvRT.dispose();
    this.composer?.dispose();
    this.hdrRT?.dispose();
    this.bloomPass?.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
