import React, { useCallback, useEffect, useState } from 'react';
import { Hammer, Pickaxe, ShoppingBag, Sparkles, Users } from 'lucide-react';
import type { AtmosphereMode, CameraPreset, HudSnapshot } from '../game/GameEngine';
import type { WeaponMode } from '../game/character';
import type { BagItemId } from '../game/inventory';
import type { MapBiome, PortalDef } from '../game/mapData';
import type { GameSettings } from '../game/settings';
import type { ArmorSetTier, GearPieceSlot, GearSlotTier } from '../game/progression';
import type { SkillSlot } from '../game/skills';
import type { ChatChannel, ChatMessage } from '../shared/multiplayer';
import { MapLoadingOverlay } from './MapLoadingOverlay';
import { CharacterInfoModal } from './hud/CharacterInfoModal';
import { ChatRoomBox } from './hud/ChatRoomBox';
import { CombatControls } from './hud/CombatControls';
import { InventoryModal } from './hud/InventoryModal';
import { KnightMenuModal, type KnightMenuTab } from './hud/KnightMenuModal';
import { PerfProfilerOverlay } from './hud/PerfProfilerOverlay';
import { SettingsModal } from './hud/SettingsModal';
import {
  BossStatusFrame,
  DamagePopupsLayer,
  EntryFullscreenModal,
  LootDropBanner,
  PlayerStatusFrame,
  RespawnModal,
} from './hud/StatusBars';
import { VirtualJoystick } from './hud/VirtualJoystick';

export interface PortalTransitionState {
  active: boolean;
  targetMapId: string;
  targetMapName: string;
  targetBiome?: MapBiome;
  progressPct: number;
  statusLabel: string;
}

export interface GameHUDProps {
  hud: HudSnapshot;
  playerName?: string;
  chatMessages: ChatMessage[];
  cameraPreset: CameraPreset;
  atmosphere: AtmosphereMode;
  armorEquipped: boolean;
  muted: boolean;
  isFullscreen: boolean;
  entryPromptOpen: boolean;
  portalTransition: PortalTransitionState;
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onEnterLandscapeFullscreen: () => void;
  onDismissEntryPrompt: () => void;
  onUsePortal: (portal: PortalDef) => void;
  onJoystickMove: (x: number, y: number) => void;
  onPunch: () => void;
  onJump: () => void;
  onSlide: () => void;
  onToggleTransform: () => void;
  onSkillTrigger: (slot: SkillSlot) => void;
  onUseQuickPotion: () => void;
  onSendChat: (channel: ChatChannel, text: string) => void;
  onCameraPresetChange: (preset: CameraPreset) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleFullscreen: () => void;
  onAtmosphereChange: (mode: AtmosphereMode) => void;
  onToggleArmor: () => void;
  onWeaponModeChange: (mode: WeaponMode) => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onEquipGearPiece: (piece: GearPieceSlot, tier: GearSlotTier) => { ok: boolean; message: string };
  onBuyShopItem: (itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves') => boolean;
  onBuyShopGear: (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => { ok: boolean; message: string };
  onSellInventoryItem: (itemId: BagItemId, sellAll?: boolean) => boolean;
  onOpenBlacksmith: () => void;
  openShopCounter?: number;
  onOpenShop: () => void;
  onStartMining: () => void;
  onToggleAutoMining: () => void;
  onToggleMute: () => void;
  onRespawn: () => void;
  onSetGrassCullDistance: (meters: number) => void;
  onSetGrassLodDistance: (meters: number) => void;
  onSetGrassEnabled: (enabled: boolean) => void;
}

const TOP_RIGHT_STRIP: ReadonlyArray<{
  id: 'bag' | 'character' | KnightMenuTab | 'settings';
  label: string;
  iconSrc: string;
}> = [
  { id: 'bag', label: 'กระเป๋า', iconSrc: '/ui/menu-bag.webp' },
  { id: 'character', label: 'ข้อมูลตัวละคร', iconSrc: '/ui/menu-knight.webp' },
  { id: 'skills', label: 'สกิล', iconSrc: '/ui/menu-skills.webp' },
  { id: 'quests', label: 'ภารกิจ', iconSrc: '/ui/menu-quests.webp' },
  { id: 'shop', label: 'ร้านค้า Cash', iconSrc: '/ui/menu-shop.webp' },
  { id: 'rank', label: 'เกียรติยศ', iconSrc: '/ui/menu-rank.webp' },
  { id: 'settings', label: 'ตั้งค่า', iconSrc: '/ui/gear-btn.webp' },
];

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  hud,
  playerName,
  chatMessages,
  armorEquipped,
  muted,
  isFullscreen,
  entryPromptOpen,
  portalTransition,
  settings,
  onSettingsChange,
  onEnterLandscapeFullscreen,
  onDismissEntryPrompt,
  onUsePortal,
  onJoystickMove,
  onPunch,
  onJump,
  onSlide,
  onToggleTransform,
  onSkillTrigger,
  onUseQuickPotion,
  onSendChat,
  onZoomStep,
  onSetZoom,
  onToggleFullscreen,
  onToggleArmor,
  onWeaponModeChange,
  onUseItem,
  onEquipArmorSet,
  onEquipGearPiece,
  onBuyShopItem,
  onBuyShopGear,
  onSellInventoryItem,
  onOpenBlacksmith,
  openShopCounter = 0,
  onOpenShop,
  onStartMining,
  onToggleAutoMining,
  onToggleMute,
  onRespawn,
  onSetGrassCullDistance,
  onSetGrassLodDistance,
  onSetGrassEnabled,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [characterOpen, setCharacterOpen] = useState(false);
  const [knightModalTab, setKnightModalTab] = useState<KnightMenuTab | null>(null);

  useEffect(() => {
    if (openShopCounter > 0) {
      setSettingsOpen(false);
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab('npc_shop');
    }
  }, [openShopCounter]);

  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const closeBag = useCallback(() => setBagOpen(false), []);
  const closeCharacter = useCallback(() => setCharacterOpen(false), []);
  const closeKnightModal = useCallback(() => setKnightModalTab(null), []);

  // Keyboard shortcut: B / I = Bag & 8-Slot Equipment Window
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.code === 'KeyB' || e.code === 'KeyI') {
        e.preventDefault();
        setSettingsOpen(false);
        setCharacterOpen(false);
        setKnightModalTab(null);
        setBagOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStripPick = useCallback((id: 'bag' | 'character' | KnightMenuTab | 'settings') => {
    if (id === 'settings') {
      setBagOpen(false);
      setCharacterOpen(false);
      setKnightModalTab(null);
      setSettingsOpen((prev) => !prev);
      return;
    }
    setSettingsOpen(false);
    if (id === 'bag') {
      setCharacterOpen(false);
      setKnightModalTab(null);
      setBagOpen((prev) => !prev);
      return;
    }
    if (id === 'character') {
      setBagOpen(false);
      setKnightModalTab(null);
      setCharacterOpen((prev) => !prev);
      return;
    }
    setBagOpen(false);
    setCharacterOpen(false);
    setKnightModalTab((prev) => (prev === id ? null : id));
  }, []);

  const isDivine = hud.isTransformed || hud.isTransforming;
  const totalConsumables = hud.inventory.hpPotions + hud.inventory.divineElixirs;

  return (
    <div
      className="hud-safe-pad pointer-events-none fixed inset-0 z-10 flex flex-col justify-between"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Floating Combat Damage Numbers */}
      <DamagePopupsLayer popups={hud.damagePopups} />

      {/* Rare Gear Piece Drop Notification */}
      <LootDropBanner popup={hud.recentLootPopup} />

      {/* Subtle Crimson Damage Vignette */}
      {(hud.hurtFlash > 0.02 || hud.isDead) && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 transition-opacity duration-300"
          style={{
            opacity: hud.isDead ? 0.62 : hud.hurtFlash * 0.45,
            boxShadow: 'inset 0 0 110px 32px rgba(153, 27, 27, 0.92)',
          }}
        />
      )}

      {/* Map Transition Overlay showing Map Scene, Map Name & Steady Bottom Loading Line */}
      {portalTransition.active && (
        <MapLoadingOverlay
          mapId={portalTransition.targetMapId}
          mapName={portalTransition.targetMapName}
          biome={portalTransition.targetBiome}
          progressPct={portalTransition.progressPct}
          statusLabel={portalTransition.statusLabel}
        />
      )}

      {/* Immediate Landscape Fullscreen Entry Prompt */}
      {entryPromptOpen && !isFullscreen && !hud.isDead && (
        <EntryFullscreenModal
          isDivine={isDivine}
          onEnterLandscapeFullscreen={onEnterLandscapeFullscreen}
          onDismiss={onDismissEntryPrompt}
        />
      )}

      {/* Fallen Knight Respawn Overlay */}
      {hud.isDead && (
        <RespawnModal
          canRespawn={hud.canRespawn}
          isDivine={isDivine}
          onRespawn={onRespawn}
        />
      )}

      {/* Bag & Independent 8-Slot Equipment Window */}
      {bagOpen && (
        <InventoryModal
          inventory={hud.inventory}
          weaponMode={hud.weaponMode}
          armorEquipped={armorEquipped}
          equippedSet={hud.equippedSet}
          equippedGear={hud.equippedGear}
          isDivine={isDivine}
          playerLevel={hud.playerLevel}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          onClose={closeBag}
          onUseItem={onUseItem}
          onEquipArmorSet={onEquipArmorSet}
          onEquipGearPiece={onEquipGearPiece}
          onToggleArmor={onToggleArmor}
          onWeaponModeChange={onWeaponModeChange}
          onOpenShop={() => {
            setBagOpen(false);
            setKnightModalTab('npc_shop');
          }}
        />
      )}

      {/* Detailed Character Info / Capabilities / EXP Modal */}
      {characterOpen && (
        <CharacterInfoModal
          playerName={playerName}
          playerLevel={hud.playerLevel}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          playerExp={hud.playerExp}
          playerExpToNext={hud.playerExpToNext}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          weaponMode={hud.weaponMode}
          armorEquipped={armorEquipped}
          equippedSet={hud.equippedSet}
          equippedGear={hud.equippedGear}
          isDivine={isDivine}
          skillKit={hud.skillKit}
          monstersSlain={hud.monstersSlain}
          bossesSlain={hud.bossesSlain}
          manaHits={hud.manaHits}
          highestDamage={hud.highestDamage}
          currentMapName={hud.currentMapName}
          coords={hud.coords}
          inventory={hud.inventory}
          onClose={closeCharacter}
          onOpenBag={() => {
            setCharacterOpen(false);
            setBagOpen(true);
          }}
        />
      )}

      {/* Knight Menu Codex / Quests / Merchant Shop / Honor Rank Modal */}
      {knightModalTab && (
        <KnightMenuModal
          initialTab={knightModalTab}
          inventory={hud.inventory}
          equippedSet={hud.equippedSet}
          playerLevel={hud.playerLevel}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          playerMaxHp={hud.playerMaxHp}
          monstersSlain={hud.monstersSlain}
          bossesSlain={hud.bossesSlain}
          manaHits={hud.manaHits}
          highestDamage={hud.highestDamage}
          skillKit={hud.skillKit}
          weaponMode={hud.weaponMode}
          isDivine={isDivine}
          onClose={closeKnightModal}
          onOpenBag={() => {
            setKnightModalTab(null);
            setBagOpen(true);
          }}
          onBuyItem={onBuyShopItem}
          onBuyGear={onBuyShopGear}
          onSellItem={onSellInventoryItem}
        />
      )}

      {/* Settings Backdrop & Centered Ornate Modal */}
      {settingsOpen && (
        <SettingsModal
          zoomMultiplier={hud.zoomMultiplier}
          muted={muted}
          isFullscreen={isFullscreen}
          settings={settings}
          onClose={closeSettings}
          onSettingsChange={onSettingsChange}
          onZoomStep={onZoomStep}
          onSetZoom={onSetZoom}
          onToggleMute={onToggleMute}
          onToggleFullscreen={onToggleFullscreen}
        />
      )}

      {/* 3D Frame Debugger & Performance Profiler Overlay */}
      {settings.showProfiler && (
        <PerfProfilerOverlay
          perf={hud.perf}
          settings={settings}
          onSettingsChange={onSettingsChange}
          onSetGrassCullDistance={onSetGrassCullDistance}
          onSetGrassLodDistance={onSetGrassLodDistance}
          onSetGrassEnabled={onSetGrassEnabled}
          onClose={() => onSettingsChange({ ...settings, showProfiler: false })}
        />
      )}

      {/* TOP BAR */}
      <div className="relative z-30 flex w-full items-start justify-between gap-1 max-[519px]:flex-wrap">
        <div className="flex shrink-0 flex-col items-start gap-0.5">
          <PlayerStatusFrame
            playerName={playerName}
            playerLevel={hud.playerLevel}
            playerHp={hud.playerHp}
            playerMaxHp={hud.playerMaxHp}
            playerExp={hud.playerExp}
            playerExpToNext={hud.playerExpToNext}
            playerAtk={hud.playerAtk}
            playerDef={hud.playerDef}
            monstersSlain={hud.monstersSlain}
            bossesSlain={hud.bossesSlain}
            highestDamage={hud.highestDamage}
            isDivine={isDivine}
          />
          <div className="flex items-center gap-2 px-1.5 text-[10px] font-bold tracking-wide text-amber-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            <span>{hud.currentMapName}</span>
            <span className="inline-flex items-center gap-1 rounded border border-emerald-400/35 bg-stone-950/75 px-1.5 py-[1px] text-[9px] font-extrabold text-emerald-200 tabular-nums">
              <Users className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
              <span>ออนไลน์ {hud.onlineCount}</span>
            </span>
          </div>
        </div>

        <BossStatusFrame
          lockedTarget={hud.lockedTarget}
          levelUpFlash={hud.levelUpFlash}
          playerLevel={hud.playerLevel}
          playerAtk={hud.playerAtk}
          playerDef={hud.playerDef}
          playerMaxHp={hud.playerMaxHp}
        />

        {/* Top-Right Direct 7-Medallion Strip (matching 3415.png layout) */}
        <div
          className="pointer-events-auto relative order-2 flex shrink-0 items-center gap-1 landscape:order-3 sm:gap-1.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {TOP_RIGHT_STRIP.map((item) => {
            const isActive =
              (item.id === 'bag' && bagOpen) ||
              (item.id === 'character' && characterOpen) ||
              (item.id === 'settings' && settingsOpen) ||
              knightModalTab === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleStripPick(item.id);
                }}
                title={item.label}
                aria-label={item.label}
                aria-pressed={isActive}
                className={`tactile-hud-btn relative h-8 w-8 shrink-0 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-amber-300 landscape:h-[clamp(28px,4.2vw,42px)] landscape:w-[clamp(28px,4.2vw,42px)] sm:h-10 sm:w-10 ${
                  isActive
                    ? 'scale-105 brightness-120 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]'
                    : 'drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)] hover:scale-105 hover:brightness-110'
                }`}
              >
                <img
                  src={item.iconSrc}
                  alt=""
                  draggable={false}
                  className={`h-full w-full select-none object-contain ${
                    item.id === 'settings' && settingsOpen ? 'rotate-45 transition-transform duration-200' : ''
                  }`}
                />
                {item.id === 'bag' && totalConsumables > 0 && (
                  <span className="font-display pointer-events-none absolute -bottom-0.5 -right-0.5 rounded-full border border-amber-300/85 bg-stone-950/95 px-1 text-[8px] font-extrabold leading-tight tabular-nums text-amber-200">
                    {totalConsumables}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Nearby Warp Portal Tap Button */}
      {hud.nearbyPortal && !portalTransition.active && (
        <div
          className="pointer-events-auto relative z-30 mx-auto my-auto flex justify-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onUsePortal(hud.nearbyPortal!)}
            className="knight-btn inline-flex items-center gap-2 rounded-xl border border-sky-300/80 bg-stone-950/90 px-4 py-2 text-xs font-extrabold text-sky-100 shadow-[0_8px_24px_rgba(14,165,233,0.4)] hover:brightness-110 sm:text-sm"
          >
            <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
            <span>เข้าประตูวาป: {hud.nearbyPortal.label}</span>
          </button>
        </div>
      )}

      {/* Nearby Blacksmith NPC Prompt */}
      {hud.nearbyBlacksmith && !portalTransition.active && (
        <div
          className="pointer-events-auto relative z-30 mx-auto my-auto flex justify-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onOpenBlacksmith}
            className="knight-btn inline-flex items-center gap-2 rounded-xl border border-amber-300/85 bg-stone-950/92 px-4 py-2 text-xs font-extrabold text-amber-100 shadow-[0_8px_24px_rgba(245,158,11,0.35)] hover:brightness-110 sm:text-sm"
          >
            <Hammer className="h-4 w-4 text-amber-300" aria-hidden="true" />
            <span>คุยกับช่างตีเหล็ก [E]</span>
          </button>
        </div>
      )}

      {/* Nearby Shopkeeper NPC Prompt */}
      {hud.nearbyShopNpc && !portalTransition.active && (
        <div
          className="pointer-events-auto relative z-30 mx-auto my-auto flex justify-center"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onOpenShop}
            className="knight-btn inline-flex items-center gap-2 rounded-xl border border-sky-300/85 bg-stone-950/92 px-4 py-2 text-xs font-extrabold text-sky-100 shadow-[0_8px_24px_rgba(56,189,248,0.35)] hover:brightness-110 sm:text-sm"
          >
            <ShoppingBag className="h-4 w-4 text-sky-300" aria-hidden="true" />
            <span>คุยกับร้านค้าจิปาถะ [E]</span>
          </button>
        </div>
      )}

      {/* Crystal Mine Interactive Prompt & Auto-Mining Progress */}
      {(hud.mining.nearbyOreId || hud.mining.active || hud.mining.toast) && !portalTransition.active && (
        <div
          className="pointer-events-auto relative z-30 mx-auto my-auto flex w-[min(92vw,360px)] flex-col gap-1.5 rounded-xl border border-sky-400/65 bg-stone-950/92 px-3.5 py-2.5 text-amber-100 shadow-[0_10px_28px_rgba(14,165,233,0.35)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-extrabold text-sky-200">
              <Pickaxe className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>{hud.mining.nearbyOreName ?? 'กองแร่ผนึกคริสตั้น'}</span>
            </span>
            <span className="flex items-center gap-1.5 rounded border border-sky-400/35 bg-stone-900 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums">
              <img
                src="/ui/drops/crystal-seal-ore.webp"
                alt=""
                draggable={false}
                className="h-4 w-4 shrink-0 rounded-sm object-contain"
              />
              <span>ผนึกคริสตั้น: {hud.inventory.crystalSeals.toLocaleString()}</span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="text-amber-100/80">
              เวลาขุด: <strong className="text-sky-300">{hud.mining.durationSec.toFixed(0)} วิ / ชิ้น</strong>
            </span>
            {hud.mining.gloveDurability > 0 ? (
              <span className="font-bold text-emerald-300 tabular-nums">
                ถุงมือขุดแร่ ({hud.mining.gloveDurability}/100)
              </span>
            ) : (
              <span className="text-amber-200/70">ไม่มีถุงมือขุดแร่</span>
            )}
          </div>

          {hud.mining.active && (
            <div className="space-y-1">
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-sky-400/45 bg-stone-900">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 via-cyan-300 to-amber-300 transition-[width] duration-100"
                  style={{ width: `${Math.round(hud.mining.progress * 100)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-bold text-sky-200 tabular-nums">
                <span>{hud.mining.autoMode ? 'กำลังขุดแร่อัตโนมัติ...' : 'กำลังขุดแร่...'}</span>
                <span>{Math.round(hud.mining.progress * 100)}%</span>
              </div>
            </div>
          )}

          {hud.mining.toast && (
            <div className="rounded border border-emerald-400/45 bg-emerald-950/75 px-2 py-1 text-center text-[10.5px] font-bold text-emerald-200">
              {hud.mining.toast}
            </div>
          )}

          {hud.mining.nearbyOreId && (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={onStartMining}
                className="knight-btn flex-1 rounded-lg border border-sky-300/75 bg-sky-800/85 px-2.5 py-1.5 text-[11px] font-extrabold text-sky-50 hover:brightness-110"
              >
                ขุดแร่ [E]
              </button>
              <button
                type="button"
                onClick={onToggleAutoMining}
                className={`knight-btn flex-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold hover:brightness-110 ${
                  hud.mining.autoMode
                    ? 'border-rose-300/80 bg-rose-800/85 text-rose-50'
                    : 'border-amber-300/75 bg-amber-800/85 text-amber-50'
                }`}
              >
                {hud.mining.autoMode ? 'หยุดออโต้ขุด' : 'ออโต้ขุด'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* BOTTOM HUD: Joystick | Ornate Multi-Channel Chat Room | Skills + Potion + Actions */}
      <div className="relative z-20 flex w-full items-end justify-between gap-2">
        <VirtualJoystick isDivine={isDivine} onJoystickMove={onJoystickMove} />

        <ChatRoomBox
          messages={chatMessages}
          wsConnected={hud.wsConnected}
          onlineCount={hud.onlineCount}
          onSendChat={onSendChat}
        />

        <CombatControls
          weaponMode={hud.weaponMode}
          isTransformed={hud.isTransformed}
          isDivine={isDivine}
          isSliding={hud.isSliding}
          isAirborne={hud.isAirborne}
          isPlunging={hud.isPlunging}
          armorEquipped={armorEquipped}
          comboStep={hud.comboStep}
          hasLockedTarget={hud.hasLockedTarget}
          autoAttackActive={hud.autoAttackActive}
          hpPotions={hud.inventory.hpPotions}
          divineElixirs={hud.inventory.divineElixirs}
          playerHp={hud.playerHp}
          playerMaxHp={hud.playerMaxHp}
          skillKit={hud.skillKit}
          skillCooldowns={hud.skillCooldowns}
          skillMaxCooldowns={hud.skillMaxCooldowns}
          onToggleTransform={onToggleTransform}
          onWeaponModeChange={onWeaponModeChange}
          onSkillTrigger={onSkillTrigger}
          onUseQuickPotion={onUseQuickPotion}
          onSlide={onSlide}
          onJump={onJump}
          onPunch={onPunch}
        />
      </div>
    </div>
  );
});

export default GameHUD;
