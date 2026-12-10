import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Sparkles, Shield, Swords } from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagGridEntry,
  type BagItemId,
  buildBagGridEntries,
  type InventoryState,
  makeGearPieceItemId,
  parseGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  type ArmorSetTier,
  type EquippedGearMap,
  type GearPieceSlot,
  type GearSlotTier,
} from '../../game/progression';
import type { WeaponMode } from '../../game/character';
import { BagItemIcon } from './BagItemIcon';

// Measured pixel-accurately from /public/ui/bag-window.webp (2544 x 1473)
const BAG_COL_LEFT_PCT = ['54.01%', '59.47%', '64.94%', '70.40%', '75.86%', '81.33%', '86.79%'] as const;
const BAG_ROW_TOP_PCT = ['35.17%', '44.81%', '54.45%', '64.15%', '73.73%'] as const;

interface EquipSlotLayout {
  slotId: GearPieceSlot;
  leftPct: string;
  topPct: string;
  shortTag?: string;
}

// 8 Independent Equipment Slots (with separate ดาบโล่ & คันธนู slots!)
const EQUIP_SLOTS: readonly EquipSlotLayout[] = [
  { slotId: 'helm', leftPct: '24.30%', topPct: '23.40%', shortTag: 'หัว' },
  { slotId: 'arms', leftPct: '11.50%', topPct: '35.60%', shortTag: 'แขน' },
  { slotId: 'neck', leftPct: '37.10%', topPct: '35.60%', shortTag: 'สร้อย' },
  { slotId: 'armor', leftPct: '24.30%', topPct: '44.60%', shortTag: 'ตัว' },
  { slotId: 'sword', leftPct: '10.20%', topPct: '55.00%', shortTag: 'ดาบ' },
  { slotId: 'ring', leftPct: '38.60%', topPct: '55.00%', shortTag: 'แหวน' },
  { slotId: 'bow', leftPct: '10.20%', topPct: '66.80%', shortTag: 'ธนู' },
  { slotId: 'boots', leftPct: '24.30%', topPct: '66.80%', shortTag: 'ขา' },
];

const TIER_PILL_LABEL: Record<GearSlotTier, string> = {
  none: 'ปกติ',
  starter: 'Lv.1',
  kings1: 'Lv.20',
  kings2: 'Lv.35',
};

export interface InventoryModalProps {
  inventory: InventoryState;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  isDivine: boolean;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerAtk: number;
  playerDef: number;
  onClose: () => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onEquipGearPiece: (piece: GearPieceSlot, tier: GearSlotTier) => { ok: boolean; message: string };
  onToggleArmor: () => void;
  onWeaponModeChange: (mode: WeaponMode) => void;
  onOpenShop: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = React.memo(
  ({
    inventory,
    weaponMode,
    armorEquipped,
    equippedSet,
    equippedGear,
    isDivine,
    playerLevel,
    playerHp,
    playerMaxHp,
    playerAtk,
    playerDef,
    onClose,
    onUseItem,
    onEquipArmorSet,
    onEquipGearPiece,
    onToggleArmor,
    onWeaponModeChange,
    onOpenShop,
  }) => {
    const [selectedItemId, setSelectedItemId] = useState<BagItemId>(
      makeGearPieceItemId(
        equippedGear.armor === 'none' ? 'starter' : equippedGear.armor,
        'armor',
      ),
    );
    const [focusedSlot, setFocusedSlot] = useState<GearPieceSlot | null>('armor');
    const [actionHint, setActionHint] = useState<string | null>(null);

    useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', handleKey, true);
      return () => window.removeEventListener('keydown', handleKey, true);
    }, [onClose]);

    const bagEntries = useMemo(
      () => buildBagGridEntries(inventory, weaponMode, armorEquipped, equippedSet, equippedGear),
      [inventory, weaponMode, armorEquipped, equippedSet, equippedGear],
    );

    const entryBySlot = useMemo(() => {
      const map = new Map<number, BagGridEntry>();
      for (const entry of bagEntries) {
        map.set(entry.slotIndex, entry);
      }
      return map;
    }, [bagEntries]);

    const selectedDef = BAG_ITEM_DEFS[selectedItemId] ?? BAG_ITEM_DEFS.hp_potion;
    const activeSetDef = ARMOR_SET_DEFS[equippedSet];

    const triggerActionFeedback = (msg: string) => {
      setActionHint(msg);
      window.setTimeout(() => {
        setActionHint((curr) => (curr === msg ? null : curr));
      }, 2400);
    };

    const getOwnedCount = (id: BagItemId): number => {
      const parsed = parseGearPieceItemId(id);
      if (parsed) {
        return inventory.pieceCounts?.[parsed.tier]?.[parsed.piece] ?? 0;
      }
      switch (id) {
        case 'hp_potion':
          return inventory.hpPotions;
        case 'exp_potion':
          return inventory.expPotions;
        case 'divine_elixir':
          return inventory.divineElixirs;
        case 'ancient_key':
          return inventory.ancientKeys;
        case 'mana_shard':
          return inventory.manaShards;
        case 'magic_scroll':
          return inventory.magicScrolls;
        case 'beast_trophy':
          return inventory.beastTrophies;
        case 'boss_core':
          return inventory.bossCores;
        case 'set_starter':
          return inventory.starterSets;
        case 'set_kings1':
          return inventory.kings1Sets;
        case 'set_kings2':
          return inventory.kings2Sets;
        default:
          return 1;
      }
    };

    const ownsPieceTier = (piece: GearPieceSlot, tier: ArmorSetTier): boolean => {
      const pieceCnt = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
      const legacySet =
        tier === 'starter'
          ? inventory.starterSets
          : tier === 'kings1'
            ? inventory.kings1Sets
            : inventory.kings2Sets;
      return pieceCnt > 0 || legacySet > 0;
    };

    const handleEquipPieceTier = (piece: GearPieceSlot, tier: GearSlotTier) => {
      const res = onEquipGearPiece(piece, tier);
      if (res.ok && tier !== 'none') {
        setSelectedItemId(makeGearPieceItemId(tier, piece));
      }
      triggerActionFeedback(res.message);
    };

    const handlePrimaryAction = (itemId: BagItemId) => {
      const def = BAG_ITEM_DEFS[itemId];
      const parsedPiece = parseGearPieceItemId(itemId);
      if (parsedPiece) {
        const isCurrentlyEquipped = equippedGear[parsedPiece.piece] === parsedPiece.tier;
        if (isCurrentlyEquipped && parsedPiece.piece !== 'sword' && parsedPiece.piece !== 'bow') {
          handleEquipPieceTier(parsedPiece.piece, 'none');
        } else {
          handleEquipPieceTier(parsedPiece.piece, parsedPiece.tier);
          if (parsedPiece.piece === 'sword') onWeaponModeChange('sword');
          if (parsedPiece.piece === 'bow') onWeaponModeChange('bow');
        }
        return;
      }

      if (itemId === 'set_starter' || itemId === 'set_kings1' || itemId === 'set_kings2') {
        const tier: ArmorSetTier =
          itemId === 'set_kings2' ? 'kings2' : itemId === 'set_kings1' ? 'kings1' : 'starter';
        const res = onEquipArmorSet(tier);
        triggerActionFeedback(res.message);
        return;
      }
      if (itemId === 'knight_sword_set') {
        onWeaponModeChange('sword');
        const swTier = equippedGear.sword === 'none' ? 'starter' : equippedGear.sword;
        triggerActionFeedback(`สวมใส่ ${SET_PIECE_NAMES_TH[swTier].sword} แล้ว`);
        return;
      }
      if (itemId === 'celestial_bow') {
        onWeaponModeChange('bow');
        const bwTier = equippedGear.bow === 'none' ? 'starter' : equippedGear.bow;
        triggerActionFeedback(`สวมใส่ ${SET_PIECE_NAMES_TH[bwTier].bow} แล้ว`);
        return;
      }
      if (
        itemId === 'silver_plate_armor' ||
        itemId === 'knight_helm' ||
        itemId === 'knight_gauntlets' ||
        itemId === 'knight_greaves'
      ) {
        onToggleArmor();
        triggerActionFeedback(
          armorEquipped ? `ถอดชุดเกราะแสดงร่างปกติ` : `สวมใส่เกราะจากอุปกรณ์ที่เลือกแล้ว`,
        );
        return;
      }
      if (itemId === 'hp_potion' || itemId === 'divine_elixir') {
        if (playerHp >= playerMaxHp) {
          triggerActionFeedback('พลังชีวิตเต็ม 100% อยู่แล้ว');
          return;
        }
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ใช้ ${def.nameTh} ฟื้นฟูพลังชีวิตแล้ว!` : 'ไม่มีไอเทมในกระเป๋า');
        return;
      }
      if (itemId === 'exp_potion' || itemId === 'mana_shard' || itemId === 'magic_scroll' || itemId === 'boss_core') {
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ใช้ ${def.nameTh} รับ +${def.expValue ?? 0} EXP!` : 'ไม่สามารถใช้ได้ในขณะนี้');
        return;
      }
      if (itemId === 'ancient_key') {
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ไขขุมทรัพย์รับ +120 ทอง และ +${def.expValue ?? 80} EXP!` : 'ไม่สามารถใช้ได้ในขณะนี้');
        return;
      }
      if (itemId === 'beast_trophy') {
        onOpenShop();
      }
    };

    const parsedSelectedPiece = parseGearPieceItemId(selectedItemId);
    const activeSlotForSwitch: GearPieceSlot | null =
      focusedSlot ?? parsedSelectedPiece?.piece ?? null;

    const rarityTextClass =
      selectedDef.rarity === 'legendary'
        ? 'text-sky-300'
        : selectedDef.rarity === 'epic'
          ? 'text-amber-300'
          : selectedDef.rarity === 'rare'
            ? 'text-emerald-300'
            : 'text-amber-100';

    const ownedCount = getOwnedCount(selectedItemId);
    const selectedSetTier = selectedDef.setTier;
    const isLevelLockedSet = Boolean(
      selectedSetTier && playerLevel < ARMOR_SET_DEFS[selectedSetTier].requiredLevel,
    );
    const isPieceEquipped = Boolean(
      parsedSelectedPiece && equippedGear[parsedSelectedPiece.piece] === parsedSelectedPiece.tier,
    );
    const isFullSetItem = selectedItemId === 'set_starter' || selectedItemId === 'set_kings1' || selectedItemId === 'set_kings2';
    const isSelectedSetEquipped = Boolean(
      isFullSetItem && selectedSetTier && armorEquipped && equippedSet === selectedSetTier,
    );

    const canUseSelected = parsedSelectedPiece
      ? isPieceEquipped
        ? parsedSelectedPiece.piece !== 'sword' && parsedSelectedPiece.piece !== 'bow'
        : ownedCount > 0 && !isLevelLockedSet
      : selectedSetTier !== undefined
        ? ownedCount > 0 && !isLevelLockedSet && !isSelectedSetEquipped
        : selectedDef.category === 'equipment' ||
          ((selectedItemId === 'hp_potion' ||
            selectedItemId === 'exp_potion' ||
            selectedItemId === 'divine_elixir' ||
            selectedItemId === 'ancient_key' ||
            selectedItemId === 'mana_shard' ||
            selectedItemId === 'magic_scroll' ||
            selectedItemId === 'boss_core') &&
            ownedCount > 0) ||
          (selectedItemId === 'beast_trophy' && ownedCount > 0);

    const primaryButtonLabel = parsedSelectedPiece
      ? isPieceEquipped
        ? parsedSelectedPiece.piece === 'sword' || parsedSelectedPiece.piece === 'bow'
          ? 'สวมใส่อยู่'
          : 'ถอดออก'
        : isLevelLockedSet
          ? `ต้องการ Lv.${ARMOR_SET_DEFS[parsedSelectedPiece.tier].requiredLevel}`
          : `สวมใส่${PIECE_SLOT_LABEL_TH[parsedSelectedPiece.piece]}`
      : selectedSetTier
        ? isSelectedSetEquipped
          ? 'กำลังสวมใส่'
          : isLevelLockedSet
            ? `ต้องการ Lv.${ARMOR_SET_DEFS[selectedSetTier].requiredLevel}`
            : 'สวมใส่ทั้งชุด'
        : selectedItemId === 'knight_sword_set'
          ? weaponMode === 'sword'
            ? 'ถือดาบอยู่'
            : 'ถือดาบโล่'
          : selectedItemId === 'celestial_bow'
            ? weaponMode === 'bow'
              ? 'ถือธนูอยู่'
              : 'ถือคันธนู'
            : selectedItemId === 'beast_trophy'
              ? 'ไปร้านค้าเพื่อขาย'
              : selectedItemId === 'ancient_key'
                ? 'ใช้เปิดขุมทรัพย์'
                : selectedItemId === 'exp_potion' ||
                    selectedItemId === 'mana_shard' ||
                    selectedItemId === 'magic_scroll' ||
                    selectedItemId === 'boss_core'
                  ? 'กดใช้รับ EXP'
                  : 'ใช้ฟื้นพลังทันที';

    const slotInspectorName = useMemo(() => {
      if (focusedSlot && equippedGear[focusedSlot] === 'none') {
        return `${PIECE_SLOT_LABEL_TH[focusedSlot]} · ชุดเริ่มต้น (ร่างปกติ)`;
      }
      if (parsedSelectedPiece) {
        return SET_PIECE_NAMES_TH[parsedSelectedPiece.tier][parsedSelectedPiece.piece];
      }
      return selectedDef.nameTh;
    }, [focusedSlot, equippedGear, parsedSelectedPiece, selectedDef.nameTh]);

    const availableSlotTiers: GearSlotTier[] =
      activeSlotForSwitch === 'sword' || activeSlotForSwitch === 'bow'
        ? ['starter', 'kings1', 'kings2']
        : ['none', 'starter', 'kings1', 'kings2'];

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-2 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="หน้าต่างกระเป๋าและอุปกรณ์อัศวิน 8 ชิ้น"
      >
        <div
          className="relative aspect-[2544/1473] w-[min(94vw,146dvh)] max-w-[1000px] select-none drop-shadow-[0_22px_48px_rgba(0,0,0,0.95)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <img
            src="/ui/bag-window.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {/* Top-Right Ornate Bronze Close Rosette (X) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างกระเป๋า"
            className="tactile-hud-btn absolute left-[91.8%] top-[9.5%] h-[11.2%] w-[6.5%] rounded-full transition-colors hover:bg-amber-300/20 hover:ring-2 hover:ring-amber-300/65 focus-visible:outline-2 focus-visible:outline-amber-300"
          />

          {/* Left Panel Top: Knight Combat Stats + Visual Armor Toggle */}
          <div className="absolute left-[7.2%] top-[16.4%] flex w-[40.5%] items-center justify-between gap-1 rounded border border-amber-500/25 bg-stone-950/80 px-2 py-0.5 text-[clamp(7.5px,1vw,11px)] font-bold text-amber-100">
            <span className="flex items-center gap-1 whitespace-nowrap text-amber-300">
              <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Lv.{playerLevel}</span>
              <span
                className="hidden min-[540px]:inline text-[clamp(7px,0.9vw,10px)]"
                style={{ color: activeSetDef.accentColor }}
              >
                · {activeSetDef.shortName}
              </span>
              {isDivine && <Sparkles className="h-3 w-3 text-sky-300" aria-hidden="true" />}
            </span>
            <span className="whitespace-nowrap tabular-nums text-emerald-200">
              HP {playerHp}/{playerMaxHp}
            </span>
            <span className="whitespace-nowrap tabular-nums text-amber-200">
              ATK {playerAtk} · DEF {playerDef}
            </span>
            <button
              type="button"
              onClick={() => {
                onToggleArmor();
                triggerActionFeedback(
                  armorEquipped ? 'แสดงร่างปกติ (ไม่สวมเกราะ)' : 'เปิดแสดงผลชิ้นเกราะ 3D',
                );
              }}
              className="pointer-events-auto rounded border border-amber-400/45 bg-stone-900 px-1.5 py-0.5 text-[clamp(6.5px,0.8vw,9.5px)] font-extrabold text-amber-200 hover:brightness-115"
            >
              {armorEquipped ? 'แสดงเกราะ' : 'ร่างปกติ'}
            </button>
          </div>

          {/* Left Panel: 8 Independent Equipment Slots */}
          {EQUIP_SLOTS.map((slot) => {
            const slotTier = equippedGear[slot.slotId];
            const isNone = slotTier === 'none';
            const displayTier: ArmorSetTier = isNone ? 'starter' : slotTier;
            const pieceItemId = makeGearPieceItemId(displayTier, slot.slotId);
            const isWeaponSlot = slot.slotId === 'sword' || slot.slotId === 'bow';
            const isActiveWeapon =
              (slot.slotId === 'sword' && weaponMode === 'sword') ||
              (slot.slotId === 'bow' && weaponMode === 'bow');
            const selected =
              focusedSlot === slot.slotId ||
              (!focusedSlot && selectedItemId === pieceItemId);
            const pieceName = isNone
              ? `${PIECE_SLOT_LABEL_TH[slot.slotId]} (ชุดเริ่มต้น)`
              : SET_PIECE_NAMES_TH[displayTier][slot.slotId];

            return (
              <button
                key={slot.slotId}
                type="button"
                onClick={() => {
                  setFocusedSlot(slot.slotId);
                  setSelectedItemId(pieceItemId);
                  if (slot.slotId === 'sword' && weaponMode !== 'sword') {
                    onWeaponModeChange('sword');
                    triggerActionFeedback(`ถือ ${SET_PIECE_NAMES_TH[displayTier].sword}`);
                  } else if (slot.slotId === 'bow' && weaponMode !== 'bow') {
                    onWeaponModeChange('bow');
                    triggerActionFeedback(`ถือ ${SET_PIECE_NAMES_TH[displayTier].bow}`);
                  }
                }}
                aria-label={`${pieceName}`}
                className={`tactile-hud-btn absolute flex h-[10.8%] w-[6.3%] items-center justify-center rounded-sm p-[0.5%] transition-all ${
                  selected
                    ? 'bg-amber-400/25 ring-2 ring-amber-300'
                    : isWeaponSlot && isActiveWeapon
                      ? 'bg-sky-950/60 ring-1 ring-sky-300/80'
                      : isNone || (!armorEquipped && !isWeaponSlot && slot.slotId !== 'ring' && slot.slotId !== 'neck')
                        ? 'bg-stone-950/75 opacity-55 grayscale hover:opacity-90'
                        : slotTier === 'kings2'
                          ? 'bg-sky-950/55 ring-1 ring-sky-300/75 hover:brightness-115'
                          : slotTier === 'kings1'
                            ? 'bg-amber-950/60 ring-1 ring-amber-300/75 hover:brightness-115'
                            : 'bg-amber-950/55 hover:bg-amber-400/15'
                }`}
                style={{ left: slot.leftPct, top: slot.topPct }}
              >
                <BagItemIcon
                  itemId={pieceItemId}
                  equippedSet={displayTier}
                  className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                />
                <span
                  className={`pointer-events-none absolute -bottom-0.5 right-0 rounded bg-stone-950/95 px-1 text-[clamp(6px,0.72vw,8.5px)] font-extrabold leading-tight ${
                    slotTier === 'kings2'
                      ? 'text-sky-300'
                      : slotTier === 'kings1'
                        ? 'text-amber-300'
                        : isNone
                          ? 'text-stone-400'
                          : 'text-emerald-200'
                  }`}
                >
                  {isWeaponSlot && isActiveWeapon
                    ? slot.slotId === 'bow'
                      ? 'ถือธนู'
                      : 'ถือดาบ'
                    : isNone
                      ? slot.shortTag
                      : slotTier === 'kings2'
                        ? '35'
                        : slotTier === 'kings1'
                          ? '20'
                          : slot.shortTag ?? '1'}
                </span>
              </button>
            );
          })}

          {/* Left Panel Bottom Margin: Selected Piece / Item Inspector + Per-Piece Tier Switcher */}
          <div className="absolute left-[6.4%] top-[81.0%] flex h-[12.6%] w-[41.8%] items-center justify-between gap-1.5 rounded-md border border-amber-500/45 bg-stone-950/94 px-2 py-1 shadow-[inset_0_1px_0_rgba(255,220,140,0.18)]">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <div className="h-[clamp(22px,3vw,34px)] w-[clamp(22px,3vw,34px)] shrink-0 rounded border border-amber-400/45 bg-stone-900 p-0.5">
                <BagItemIcon itemId={selectedItemId} equippedSet={equippedSet} />
              </div>
              <div className="min-w-0 flex-1">
                <div className={`truncate text-[clamp(8.5px,1.08vw,12px)] font-extrabold ${rarityTextClass}`}>
                  {slotInspectorName}
                  {!focusedSlot && (selectedDef.category !== 'equipment' || selectedSetTier) && (
                    <span className="ml-1 text-[clamp(7.5px,0.9vw,10px)] tabular-nums text-amber-200/85">
                      (x{ownedCount})
                    </span>
                  )}
                </div>

                {activeSlotForSwitch ? (
                  <div className="mt-0.5 flex flex-wrap items-center gap-1">
                    {availableSlotTiers.map((tierOption) => {
                      const active = equippedGear[activeSlotForSwitch] === tierOption;
                      const owned =
                        tierOption === 'none' || ownsPieceTier(activeSlotForSwitch, tierOption);
                      const reqLv = tierOption === 'none' ? 1 : ARMOR_SET_DEFS[tierOption].requiredLevel;
                      const lvOk = playerLevel >= reqLv;
                      const enabled = owned && lvOk;

                      return (
                        <button
                          key={tierOption}
                          type="button"
                          disabled={!enabled}
                          onClick={() => handleEquipPieceTier(activeSlotForSwitch, tierOption)}
                          title={
                            !owned
                              ? 'ยังไม่มีชิ้นนี้ในกระเป๋า'
                              : !lvOk
                                ? `กำหนด Lv.${reqLv}+`
                                : TIER_PILL_LABEL[tierOption]
                          }
                          className={`rounded border px-1.5 py-[1px] text-[clamp(6.5px,0.8vw,9.5px)] font-extrabold transition-colors ${
                            active
                              ? tierOption === 'kings2'
                                ? 'border-sky-300 bg-sky-700/80 text-white'
                                : 'border-amber-300 bg-amber-600/85 text-stone-950'
                              : enabled
                                ? 'border-amber-500/40 bg-stone-900 text-amber-100 hover:border-amber-300'
                                : 'cursor-not-allowed border-stone-700/50 bg-stone-950 text-stone-600'
                          }`}
                        >
                          {TIER_PILL_LABEL[tierOption]}
                        </button>
                      );
                    })}
                    {actionHint && (
                      <span className="truncate text-[clamp(6.5px,0.78vw,9px)] text-emerald-300">
                        {actionHint}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="truncate text-[clamp(7.5px,0.9vw,10px)] text-amber-100/80">
                    {actionHint ?? selectedDef.shortEffect}
                  </div>
                )}
              </div>
            </div>

            {!activeSlotForSwitch && (
              <button
                type="button"
                disabled={!canUseSelected}
                onClick={() => handlePrimaryAction(selectedItemId)}
                className="knight-btn inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-amber-300/80 bg-gradient-to-b from-amber-700 to-amber-950 px-2 py-1 text-[clamp(7.5px,0.95vw,11px)] font-extrabold text-amber-100 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isLevelLockedSet ? (
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Swords className="h-3 w-3 shrink-0" aria-hidden="true" />
                )}
                <span>{primaryButtonLabel}</span>
              </button>
            )}
          </div>

          {/* Right Panel: 35-Slot (7 columns x 5 rows) Inventory Grid */}
          {Array.from({ length: 35 }, (_, idx) => {
            const row = Math.floor(idx / 7);
            const col = idx % 7;
            const entry = entryBySlot.get(idx);
            const isSelected = entry ? !focusedSlot && selectedItemId === entry.itemId : false;
            const entryDef = entry ? BAG_ITEM_DEFS[entry.itemId] : null;
            const entrySetReq = entryDef?.setTier ? ARMOR_SET_DEFS[entryDef.setTier].requiredLevel : 0;
            const entryLocked = entrySetReq > 0 && playerLevel < entrySetReq;

            return (
              <button
                key={idx}
                type="button"
                disabled={!entry}
                onClick={() => {
                  if (!entry) return;
                  const parsed = parseGearPieceItemId(entry.itemId);
                  setFocusedSlot(null);
                  if (!focusedSlot && selectedItemId === entry.itemId) {
                    handlePrimaryAction(entry.itemId);
                  } else {
                    setSelectedItemId(entry.itemId);
                    if (parsed) {
                      if (entryLocked) {
                        triggerActionFeedback(
                          `${PIECE_SLOT_LABEL_TH[parsed.piece]} กำหนด Lv.${entrySetReq}+ (ปัจจุบัน Lv.${playerLevel})`,
                        );
                      } else {
                        triggerActionFeedback(
                          `แตะซ้ำเพื่อสวมใส่${PIECE_SLOT_LABEL_TH[parsed.piece]} (${ARMOR_SET_DEFS[parsed.tier].shortName})`,
                        );
                      }
                    } else if (entryLocked) {
                      triggerActionFeedback(`ชุดนี้กำหนดเลเวล ${entrySetReq}+ (ปัจจุบัน Lv.${playerLevel})`);
                    }
                  }
                }}
                aria-label={
                  entry
                    ? `${BAG_ITEM_DEFS[entry.itemId]?.nameTh ?? entry.itemId} จำนวน ${entry.count}`
                    : `ช่องเก็บของว่าง ${idx + 1}`
                }
                className={`tactile-hud-btn absolute flex h-[7.26%] w-[4.17%] items-center justify-center rounded-[2px] p-[0.3%] transition-all ${
                  entry
                    ? isSelected
                      ? 'bg-amber-300/20 ring-2 ring-amber-300'
                      : entryLocked
                        ? 'opacity-65 hover:bg-rose-400/15'
                        : 'hover:bg-amber-300/12'
                    : 'cursor-default opacity-0'
                }`}
                style={{ left: BAG_COL_LEFT_PCT[col], top: BAG_ROW_TOP_PCT[row] }}
              >
                {entry && (
                  <>
                    <BagItemIcon
                      itemId={entry.itemId}
                      equippedSet={equippedSet}
                      className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                    />
                    {entry.count > 1 && (
                      <span className="font-display pointer-events-none absolute -bottom-0.5 right-0 rounded bg-stone-950/90 px-0.5 text-[clamp(7px,0.85vw,10px)] font-extrabold leading-tight tabular-nums text-amber-100">
                        {entry.count}
                      </span>
                    )}
                    {entry.equipped && (
                      <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-emerald-950/95 px-1 text-[clamp(6px,0.7vw,8.5px)] font-extrabold text-emerald-300">
                        ใช้
                      </span>
                    )}
                    {entryLocked && (
                      <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-rose-950/95 px-0.5 text-[clamp(5.5px,0.65vw,8px)] font-extrabold text-rose-200">
                        Lv.{entrySetReq}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}

          {/* Bottom-Right Gold Coin Bar Display */}
          <div className="pointer-events-none absolute left-[67.6%] top-[82.7%] flex h-[4.4%] w-[11.3%] items-center justify-end gap-1 pr-2">
            <img
              src="/ui/drops/gold-coin.webp"
              alt=""
              draggable={false}
              className="h-[clamp(12px,1.4vw,17px)] w-[clamp(12px,1.4vw,17px)] shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
            />
            <span className="font-display truncate text-[clamp(9px,1.2vw,13.5px)] font-extrabold tabular-nums text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {inventory.gold.toLocaleString()}
            </span>
          </div>
        </div>
      </div>
    );
  },
);
