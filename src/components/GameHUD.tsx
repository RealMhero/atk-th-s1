import React, { useCallback, useEffect, useState } from 'react';
import { Sparkles, Users } from 'lucide-react';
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
  onBuyShopItem: (itemId: 'hp_potion' | 'divine_elixir') => boolean;
  onSellInventoryItem: (itemId: BagItemId, sellAll?: boolean) => boolean;
  onToggleMute: () => void;
  onSignOut: () => void;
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
  { id: 'shop', label: 'ร้านค้า', iconSrc: '/ui/menu-shop.webp' },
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
  onSellInventoryItem,
  onToggleMute,
  onSignOut,
  onRespawn,
  onSetGrassCullDistance,
  onSetGrassLodDistance,
  onSetGrassEnabled,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [characterOpen, setCharacterOpen] = useState(false);
  const [knightModalTab, setKnightModalTab] = useState<KnightMenuTab | null>(null);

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
            setKnightModalTab('shop');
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
          onSignOut={onSignOut}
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
            manaHits={hud.manaHits}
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
