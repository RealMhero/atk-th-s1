import {
  ARMOR_SET_DEFS,
  type ArmorSetTier,
  createInitialPieceCounts,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearPieceSlot,
} from './progression';

export type SetPieceKey = GearPieceSlot;
export type GearPieceItemId = `piece_${ArmorSetTier}_${GearPieceSlot}`;

export type BagItemId =
  | 'hp_potion'
  | 'exp_potion'
  | 'divine_elixir'
  | 'mana_shard'
  | 'ancient_key'
  | 'magic_scroll'
  | 'beast_trophy'
  | 'boss_core'
  | 'set_starter'
  | 'set_kings1'
  | 'set_kings2'
  | 'knight_sword_set'
  | 'celestial_bow'
  | 'silver_plate_armor'
  | 'knight_helm'
  | 'knight_gauntlets'
  | 'knight_greaves'
  | 'aether_pendant'
  | 'lion_ring'
  | GearPieceItemId;

export type EquipSlotId = 'helm' | 'arms' | 'neck' | 'armor' | 'weapon' | 'sword' | 'bow' | 'ring' | 'boots';

export type BagItemCategory = 'consumable' | 'material' | 'quest' | 'equipment';

export type BagItemRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface InventoryState {
  gold: number;
  hpPotions: number;
  expPotions: number;
  divineElixirs: number;
  manaShards: number;
  ancientKeys: number;
  magicScrolls: number;
  beastTrophies: number;
  bossCores: number;
  starterSets: number;
  kings1Sets: number;
  kings2Sets: number;
  pieceCounts: GearPieceCounts;
}

export const DEFAULT_INVENTORY: InventoryState = {
  gold: 250,
  hpPotions: 5,
  expPotions: 0,
  divineElixirs: 2,
  manaShards: 0,
  ancientKeys: 0,
  magicScrolls: 0,
  beastTrophies: 0,
  bossCores: 0,
  starterSets: 1,
  kings1Sets: 0,
  kings2Sets: 0,
  pieceCounts: createInitialPieceCounts(1),
};

export function getSetPieceIconPath(tier: ArmorSetTier, piece: SetPieceKey): string {
  return `/ui/sets/${tier}_${piece}.webp`;
}

export function makeGearPieceItemId(tier: ArmorSetTier, piece: GearPieceSlot): GearPieceItemId {
  return `piece_${tier}_${piece}`;
}

export function parseGearPieceItemId(itemId: string): { tier: ArmorSetTier; piece: GearPieceSlot } | null {
  if (!itemId.startsWith('piece_')) return null;
  const parts = itemId.split('_');
  if (parts.length !== 3) return null;
  const tier = parts[1] as ArmorSetTier;
  const piece = parts[2] as GearPieceSlot;
  if ((tier === 'starter' || tier === 'kings1' || tier === 'kings2') && GEAR_PIECE_ORDER.includes(piece)) {
    return { tier, piece };
  }
  return null;
}

export const PIECE_SLOT_LABEL_TH: Record<GearPieceSlot, string> = {
  helm: 'ส่วนหัว',
  armor: 'ส่วนตัว',
  arms: 'ส่วนแขน',
  boots: 'ส่วนขา',
  ring: 'ส่วนแหวน',
  neck: 'ส่วนสร้อย',
  sword: 'ดาบโล่',
  bow: 'คันธนู',
};

export const SET_PIECE_NAMES_TH: Record<ArmorSetTier, Record<SetPieceKey, string>> = {
  starter: {
    helm: 'หมวกเหล็กเริ่มต้น',
    armor: 'เกราะอกเหล็กเริ่มต้น',
    arms: 'ปลอกแขนเริ่มต้น',
    boots: 'สนับแข้งเริ่มต้น',
    ring: 'แหวนอัศวินเริ่มต้น',
    neck: 'สร้อยคริสตัลเริ่มต้น',
    sword: 'ดาบเหล็กเริ่มต้น',
    bow: 'ธนูไม้เริ่มต้น',
  },
  kings1: {
    helm: 'มงกุฎเหล็ก Set Kings I',
    armor: 'เกราะราชัน Set Kings I',
    arms: 'ปลอกแขนทอง Set Kings I',
    boots: 'รองเท้าเกราะ Set Kings I',
    ring: 'แหวนราชัน Set Kings I',
    neck: 'สร้อยไพลิน Set Kings I',
    sword: 'ดาบราชัน Set Kings I',
    bow: 'ธนูปีกทอง Set Kings I',
  },
  kings2: {
    helm: 'มหาเศียรราชสีห์ Set Kings II',
    armor: 'มหาเกราะเซราฟ Set Kings II',
    arms: 'ปลอกแขนราชสีห์ Set Kings II',
    boots: 'สนับแข้งเทพ Set Kings II',
    ring: 'แหวนราชสีห์ Set Kings II',
    neck: 'สร้อยมหาเวท Set Kings II',
    sword: 'ดาบสายฟ้าราชัน Set Kings II',
    bow: 'ธนูสายฟ้าเทพ Set Kings II',
  },
};

export interface BagItemDef {
  id: BagItemId;
  nameTh: string;
  category: BagItemCategory;
  rarity: BagItemRarity;
  shortEffect: string;
  description: string;
  buyGold?: number;
  sellGold?: number;
  expValue?: number;
  healPct?: number;
  equipSlot?: EquipSlotId;
  pieceSlot?: GearPieceSlot;
  setTier?: ArmorSetTier;
  requiredLevel?: number;
}

function buildGearPieceItemDefs(): Record<GearPieceItemId, BagItemDef> {
  const out = {} as Record<GearPieceItemId, BagItemDef>;
  const tiers: ArmorSetTier[] = ['starter', 'kings1', 'kings2'];
  for (const tier of tiers) {
    const def = ARMOR_SET_DEFS[tier];
    const rarity: BagItemRarity = tier === 'kings2' ? 'legendary' : tier === 'kings1' ? 'epic' : 'common';
    for (const piece of GEAR_PIECE_ORDER) {
      const id = makeGearPieceItemId(tier, piece);
      out[id] = {
        id,
        nameTh: SET_PIECE_NAMES_TH[tier][piece],
        category: 'equipment',
        rarity,
        shortEffect: `Lv.${def.requiredLevel}+ · ${PIECE_SLOT_LABEL_TH[piece]} · ${def.shortName}`,
        description: `ชิ้นส่วน ${PIECE_SLOT_LABEL_TH[piece]} ของ ${def.nameTh} สวมใส่แยกชิ้นเพื่อแสดงรูปลักษณ์ 3D และเสริมพลังเฉพาะส่วนทันที (กำหนด Lv.${def.requiredLevel}+)`,
        sellGold: Math.max(25, Math.round(def.sellGold / 5)),
        equipSlot: piece,
        pieceSlot: piece,
        setTier: tier,
        requiredLevel: def.requiredLevel,
      };
    }
  }
  return out;
}

export const BAG_ITEM_DEFS: Record<BagItemId, BagItemDef> = {
  hp_potion: {
    id: 'hp_potion',
    nameTh: 'ขวดยาฟื้นฟูพลังชีวิต (HP)',
    category: 'consumable',
    rarity: 'common',
    shortEffect: 'ฟื้นฟู HP +45%',
    description: 'โอสถสีทับทิมเข้มข้นตราสิงโต ฟื้นฟูพลังชีวิต 45% ของ HP สูงสุดทันทีระหว่างการต่อสู้',
    buyGold: 45,
    sellGold: 15,
    healPct: 0.45,
  },
  exp_potion: {
    id: 'exp_potion',
    nameTh: 'ขวดยาอัพ Exp (EXP)',
    category: 'consumable',
    rarity: 'epic',
    shortEffect: 'กดใช้ +180 EXP · ขาย 45 ทอง',
    description: 'ขวดยาเรืองแสงดาราจักรแห่งประสบการณ์ ดื่มเพื่อรับค่า EXP +180 ทันที หรือขายแลกทอง',
    sellGold: 45,
    expValue: 180,
  },
  divine_elixir: {
    id: 'divine_elixir',
    nameTh: 'ยาชุบพลังเซราฟิม',
    category: 'consumable',
    rarity: 'epic',
    shortEffect: 'ฟื้นฟู HP 100%',
    description: 'น้ำอมฤตแห่งปราสาทลอยฟ้า ฟื้นฟูพลังชีวิตเต็ม 100% พร้อมระเบิดแสงศักดิ์สิทธิ์',
    buyGold: 140,
    sellGold: 55,
    healPct: 1.0,
  },
  ancient_key: {
    id: 'ancient_key',
    nameTh: 'กุญแจทองโบราณ',
    category: 'quest',
    rarity: 'epic',
    shortEffect: 'ไอเทมเควส · ใช้รับ +120 ทอง & +80 EXP',
    description: 'กุญแจสิงโตทองคำสำหรับภารกิจโบราณสถาน สามารถใช้ไขขุมทรัพย์รับ +120 ทอง +80 EXP หรือขาย 75 ทอง',
    sellGold: 75,
    expValue: 80,
  },
  mana_shard: {
    id: 'mana_shard',
    nameTh: 'ผลึกอัญมณีเวทมนตร์',
    category: 'quest',
    rarity: 'rare',
    shortEffect: 'ไอเทมเควส · กดใช้ +60 EXP · ขาย 35 ทอง',
    description: 'ผลึกอัญมณีเวทมนตร์ส่องประกาย ดรอปจากคริสตัลและมอนสเตอร์ ใช้ดูดซับ EXP หรือส่งเควส',
    sellGold: 35,
    expValue: 60,
  },
  magic_scroll: {
    id: 'magic_scroll',
    nameTh: 'ม้วนคัมภีร์เวทมนตร์',
    category: 'quest',
    rarity: 'rare',
    shortEffect: 'ไอเทมเควส · กดใช้ +120 EXP · ขาย 65 ทอง',
    description: 'ม้วนคัมภีร์อักขระโบราณประทับตราสิงโต ใช้ศึกษารับ +120 EXP หรือจำหน่ายให้ร้านค้า',
    sellGold: 65,
    expValue: 120,
  },
  beast_trophy: {
    id: 'beast_trophy',
    nameTh: 'เขี้ยวอสูรป่า',
    category: 'material',
    rarity: 'common',
    shortEffect: 'ขายรับ 35 เหรียญทอง',
    description: 'ของรางวัลจากการพิชิตมอนสเตอร์ในป่าสวรรค์ ถ้ำปีศาจ และแดนต้องคำสาป',
    sellGold: 35,
  },
  boss_core: {
    id: 'boss_core',
    nameTh: 'แก่นวิญญาณบอส',
    category: 'material',
    rarity: 'legendary',
    shortEffect: 'กดใช้ +240 EXP · ขาย 220 ทอง',
    description: 'ผลึกแก่นพลังหายากจากบอสผู้พิทักษ์ ให้ค่าประสบการณ์มหาศาลหรือขายได้ราคาสูง',
    sellGold: 220,
    expValue: 240,
  },
  set_starter: {
    id: 'set_starter',
    nameTh: 'ชุดเริ่มต้น (Starter Set)',
    category: 'equipment',
    rarity: 'common',
    shortEffect: 'Lv.1+ · DEF +7 · สวมใส่ทั้งเซ็ต',
    description: 'ชุดเกราะอัศวินครบชุด 8 ชิ้นสำหรับผู้เริ่มต้น สวมใส่ได้ตั้งแต่ Lv.1 ดรอปจากมอนสเตอร์ Lv.3 ขึ้นไป',
    sellGold: ARMOR_SET_DEFS.starter.sellGold,
    equipSlot: 'armor',
    setTier: 'starter',
    requiredLevel: ARMOR_SET_DEFS.starter.requiredLevel,
  },
  set_kings1: {
    id: 'set_kings1',
    nameTh: 'ชุด Set Kings I',
    category: 'equipment',
    rarity: 'epic',
    shortEffect: 'Lv.20+ · HP +220 · ATK +24% · DEF +24',
    description: 'ชุดเกราะราชันทองคำครบชุด 8 ชิ้น กำหนดเลเวล 20+ ดรอปจากมอนสเตอร์ Lv.23 ขึ้นไป',
    sellGold: ARMOR_SET_DEFS.kings1.sellGold,
    equipSlot: 'armor',
    setTier: 'kings1',
    requiredLevel: ARMOR_SET_DEFS.kings1.requiredLevel,
  },
  set_kings2: {
    id: 'set_kings2',
    nameTh: 'ชุด Set Kings II',
    category: 'equipment',
    rarity: 'legendary',
    shortEffect: 'Lv.35+ · HP +560 · ATK +48% · DEF +48',
    description: 'ชุดเกราะราชสีห์เซราฟิมสูงสุดครบชุด 8 ชิ้น กำหนดเลเวล 35+ ดรอปจากมอนสเตอร์ Lv.33 ขึ้นไป',
    sellGold: ARMOR_SET_DEFS.kings2.sellGold,
    equipSlot: 'armor',
    setTier: 'kings2',
    requiredLevel: ARMOR_SET_DEFS.kings2.requiredLevel,
  },
  knight_sword_set: {
    id: 'knight_sword_set',
    nameTh: 'ดาบโล่แห่งเอเธอร์',
    category: 'equipment',
    rarity: 'epic',
    shortEffect: 'อาวุธประชิด · คอมโบ 3 จังหวะ + โล่',
    description: 'ศาสตราประจำตัวอัศวิน ใช้ฟาดฟันประชิดตัวพร้อมโล่สายฟ้าและสกิลเทพ 4 ท่า',
    equipSlot: 'sword',
    pieceSlot: 'sword',
  },
  celestial_bow: {
    id: 'celestial_bow',
    nameTh: 'ธนูสวรรค์สายฟ้า',
    category: 'equipment',
    rarity: 'epic',
    shortEffect: 'อาวุธระยะไกล 10m · ลูกธนูนำวิถี',
    description: 'คันธนูศักดิ์สิทธิ์ยิงศรสายฟ้าติดตามเป้าหมาย ระยะไกล 10 เมตร พร้อมท่ากลางอากาศ',
    equipSlot: 'bow',
    pieceSlot: 'bow',
  },
  silver_plate_armor: {
    id: 'silver_plate_armor',
    nameTh: 'เกราะอกประจำชุด',
    category: 'equipment',
    rarity: 'rare',
    shortEffect: 'สวมใส่/ถอดเกราะแสดงผล 3D ทันที',
    description: 'เกราะอกหลักของชุดเกราะที่สวมใส่อยู่ สามารถสลับสวมใส่หรือถอดออกได้ทันที',
    equipSlot: 'armor',
    pieceSlot: 'armor',
  },
  knight_helm: {
    id: 'knight_helm',
    nameTh: 'หมวกเกราะประจำชุด',
    category: 'equipment',
    rarity: 'rare',
    shortEffect: 'ป้องกันศีรษะ · สอดประสานชุดเกราะ',
    description: 'หมวกเกราะของชุดที่สวมใส่ ช่วยเสริมพลังป้องกันและสง่าราศีในสนามรบ',
    equipSlot: 'helm',
    pieceSlot: 'helm',
  },
  knight_gauntlets: {
    id: 'knight_gauntlets',
    nameTh: 'ปลอกแขนประจำชุด',
    category: 'equipment',
    rarity: 'rare',
    shortEffect: 'ควบคุมคมดาบ & สายธนูแม่นยำ',
    description: 'สนับมือเหล็กของชุด ช่วยเร่งจังหวะฟาดฟันและง้างคันธนูอย่างเฉียบคม',
    equipSlot: 'arms',
    pieceSlot: 'arms',
  },
  knight_greaves: {
    id: 'knight_greaves',
    nameTh: 'สนับแข้งประจำชุด',
    category: 'equipment',
    rarity: 'rare',
    shortEffect: 'รองรับแรงกระโดดโจมตี & สไลด์',
    description: 'เกราะขาน้ำหนักเบา คล่องตัวสูงทั้งการวิ่ง สไลด์หลบ และกระโดดทิ่มฟ้า',
    equipSlot: 'boots',
    pieceSlot: 'boots',
  },
  aether_pendant: {
    id: 'aether_pendant',
    nameTh: 'สร้อยผลึกประจำชุด',
    category: 'equipment',
    rarity: 'epic',
    shortEffect: 'ตราเชื่อมพลังปราสาทลอยฟ้า',
    description: 'เครื่องรางอัญมณีประจำชุด ที่เชื่อมสายพลังเซราฟิมเข้ากับจิตวิญญาณอัศวิน (ปุ่ม R)',
    equipSlot: 'neck',
    pieceSlot: 'neck',
  },
  lion_ring: {
    id: 'lion_ring',
    nameTh: 'แหวนตราประจำชุด',
    category: 'equipment',
    rarity: 'legendary',
    shortEffect: 'สัญลักษณ์ผู้พิทักษ์แห่งอาณาจักร',
    description: 'แหวนตราประจำชุดเกราะ เสริมโอกาสคริติคอลและขวัญกำลังใจในการพิชิตอสูร',
    equipSlot: 'ring',
    pieceSlot: 'ring',
  },
  ...buildGearPieceItemDefs(),
};

export interface BagGridEntry {
  slotIndex: number;
  itemId: BagItemId;
  count: number;
  equipped?: boolean;
}

/**
 * Populates the 35-slot (7x5) Backpack Grid dynamically with consumables, materials, individual gear pieces & weapons.
 */
export function buildBagGridEntries(
  inv: InventoryState,
  weaponMode: 'sword' | 'bow',
  armorEquipped: boolean,
  equippedSet: ArmorSetTier = 'starter',
  equippedGear?: EquippedGearMap,
): BagGridEntry[] {
  const entries: BagGridEntry[] = [];
  let slot = 0;

  if (inv.hpPotions > 0) {
    entries.push({ slotIndex: slot++, itemId: 'hp_potion', count: inv.hpPotions });
  }
  if (inv.expPotions > 0) {
    entries.push({ slotIndex: slot++, itemId: 'exp_potion', count: inv.expPotions });
  }
  if (inv.divineElixirs > 0) {
    entries.push({ slotIndex: slot++, itemId: 'divine_elixir', count: inv.divineElixirs });
  }
  if (inv.ancientKeys > 0) {
    entries.push({ slotIndex: slot++, itemId: 'ancient_key', count: inv.ancientKeys });
  }
  if (inv.manaShards > 0) {
    entries.push({ slotIndex: slot++, itemId: 'mana_shard', count: inv.manaShards });
  }
  if (inv.magicScrolls > 0) {
    entries.push({ slotIndex: slot++, itemId: 'magic_scroll', count: inv.magicScrolls });
  }
  if (inv.beastTrophies > 0) {
    entries.push({ slotIndex: slot++, itemId: 'beast_trophy', count: inv.beastTrophies });
  }
  if (inv.bossCores > 0) {
    entries.push({ slotIndex: slot++, itemId: 'boss_core', count: inv.bossCores });
  }

  // Individual dropped/owned pieces sorted highest tier first (Kings II -> Kings I -> Starter)
  const tiers: ArmorSetTier[] = ['kings2', 'kings1', 'starter'];
  for (const tier of tiers) {
    const counts = inv.pieceCounts?.[tier];
    if (!counts) continue;
    for (const piece of GEAR_PIECE_ORDER) {
      const cnt = counts[piece] ?? 0;
      if (cnt <= 0) continue;
      const isEquipped = equippedGear
        ? equippedGear[piece] === tier &&
          (piece === 'sword' || piece === 'bow' || piece === 'ring' || piece === 'neck' || armorEquipped)
        : armorEquipped && equippedSet === tier;
      entries.push({
        slotIndex: slot++,
        itemId: makeGearPieceItemId(tier, piece),
        count: cnt,
        equipped: isEquipped,
      });
    }
  }

  // Legacy full-set quick-equip buttons (for sets owned as full set)
  if (inv.kings2Sets > 0) {
    entries.push({
      slotIndex: slot++,
      itemId: 'set_kings2',
      count: inv.kings2Sets,
      equipped: armorEquipped && equippedSet === 'kings2',
    });
  }
  if (inv.kings1Sets > 0) {
    entries.push({
      slotIndex: slot++,
      itemId: 'set_kings1',
      count: inv.kings1Sets,
      equipped: armorEquipped && equippedSet === 'kings1',
    });
  }

  // Active weapon swap shortcuts
  entries.push({
    slotIndex: slot++,
    itemId: 'knight_sword_set',
    count: 1,
    equipped: weaponMode === 'sword',
  });
  entries.push({
    slotIndex: slot++,
    itemId: 'celestial_bow',
    count: 1,
    equipped: weaponMode === 'bow',
  });

  return entries.slice(0, 35);
}

export interface KnightRankInfo {
  title: string;
  tier: number;
  badgeColor: string;
  nextGoal: string;
}

export function computeKnightRank(level: number, bossesSlain: number, monstersSlain: number): KnightRankInfo {
  if (level >= 40 || bossesSlain >= 10) {
    return {
      title: 'ราชาอัศวินเซราฟิม',
      tier: 5,
      badgeColor: '#38bdf8',
      nextGoal: 'พิทักษ์แดนทั้ง 4 สู่ความสงบสุขนิรันดร์',
    };
  }
  if (level >= 25 || bossesSlain >= 4) {
    return {
      title: 'จอมทัพแห่งแสง',
      tier: 4,
      badgeColor: '#fbbf24',
      nextGoal: 'บรรลุ Lv.40 หรือพิชิตบอส 10 ตัวเพื่อสู่ขั้นสูงสุด',
    };
  }
  if (level >= 14 || bossesSlain >= 1) {
    return {
      title: 'ราชองครักษ์ศักดิ์สิทธิ์',
      tier: 3,
      badgeColor: '#c084fc',
      nextGoal: `บรรลุ Lv.25 หรือสังหารบอสครบ 4 ตัว (${bossesSlain}/4)`,
    };
  }
  if (level >= 5 || monstersSlain >= 10) {
    return {
      title: 'อัศวินผู้กล้า',
      tier: 2,
      badgeColor: '#34d399',
      nextGoal: `บรรลุ Lv.14 หรือปราบบอสผู้พิทักษ์ (${bossesSlain}/1)`,
    };
  }
  return {
    title: 'อัศวินฝึกหัด',
    tier: 1,
    badgeColor: '#e5e7eb',
    nextGoal: `เก็บเลเวลถึง Lv.5 หรือปราบมอนสเตอร์ 10 ตัว (${monstersSlain}/10)`,
  };
}
