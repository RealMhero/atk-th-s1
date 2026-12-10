export const MAX_PLAYER_LEVEL = 50;

export const VILLAGE_GUARD_IMAGE_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg5jwPqGRE_1V9Ynes82caAbRxvEW682jvZkodNyNPeIFHA9ZC3ofLe-3h8Nlx-sf1vhzlUvFSHqnk9r7aCPJFE74xA-hfrcdodCFCeucgYu-3BdmMtDRykHNhyphenhyphenJethsKcyQzTrPWSBPRhzkTXa9nENO_46XFj6_N_Ju2mRW6sJjD3OnP7eszM_VmNlwLpT/s2304/3272.png';

export type MonsterKind =
  | 'lv3_leopard'
  | 'lv5_bear'
  | 'lv10_stag'
  | 'lv15_treant'
  | 'lv18_bat'
  | 'lv23_spider'
  | 'lv27_worm'
  | 'lv31_bone'
  | 'lv36_skeleton'
  | 'lv39_shaman'
  | 'lv44_spirit'
  | 'lv50_giant';

export type MonsterArchetype =
  | 'leopard'
  | 'bear'
  | 'stag'
  | 'treant'
  | 'bat'
  | 'spider'
  | 'worm'
  | 'bone_fiend'
  | 'skeleton'
  | 'shaman'
  | 'spirit'
  | 'giant';

export interface MonsterTierStats {
  kind: MonsterKind;
  archetype: MonsterArchetype;
  name: string;
  level: number;
  isBoss: boolean;
  maxHp: number;
  atk: number;
  def: number;
  xpReward: number;
  scale: number;
  aggroRange: number;
  leashRange: number;
  attackRange: number;
  hitReach: number;
  moveSpeed: number;
  bodyRadius: number;
  hpBarHeight: number;
  accentHex: number;
  portraitUrl: string;
}

export const MONSTER_TIER_STATS: Record<MonsterKind, MonsterTierStats> = {
  lv3_leopard: {
    kind: 'lv3_leopard',
    archetype: 'leopard',
    name: 'เสือดาว',
    level: 3,
    isBoss: false,
    maxHp: 145,
    atk: 12,
    def: 4,
    xpReward: 52,
    scale: 1.05,
    aggroRange: 11.5,
    leashRange: 16,
    attackRange: 2.0,
    hitReach: 2.45,
    moveSpeed: 5.4,
    bodyRadius: 0.62,
    hpBarHeight: 1.85,
    accentHex: 0xf59e0b,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg-QU3xZyMqToRj0cvqh1zEaMfeElPhaaBB8kXCyoEIA_8jxgkqsxQmd7L8sV6MjK3tvfTBy7y7SHEdMk-mjk9aKpXQ3OhNrzuKzc58t7hMQI-MqLQccuNy4GQ7ygzh_WzfdeDD8D_s4UGxNA_hhpu1uq0nQ0BW_HiNVhoJ0BbOiMzPp5BT2hunOUCYynLN/s2304/3391.png',
  },
  lv5_bear: {
    kind: 'lv5_bear',
    archetype: 'bear',
    name: 'หมีป่า',
    level: 5,
    isBoss: false,
    maxHp: 255,
    atk: 19,
    def: 8,
    xpReward: 95,
    scale: 1.24,
    aggroRange: 12,
    leashRange: 16.5,
    attackRange: 2.2,
    hitReach: 2.65,
    moveSpeed: 4.5,
    bodyRadius: 0.78,
    hpBarHeight: 2.35,
    accentHex: 0xd97706,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhFlqTlp3UzOL512Yx5mbr-H3UEPm_VCA1dxHL1IeL2X9bEdd4oLgZByZ06nnhyQ_2BEofpTDWvbNGCjWEvfZrv1N9Dw-5TF3NtLaNALPiWno3lwsfnQIOCFR7UAZePLQaTc7tPuRIUvrD6XOFY3DmMntOp5SwdwWAQNBrf-YhLc_0YlKwXWPPPybmeg1Kr/s2304/3392.png',
  },
  lv10_stag: {
    kind: 'lv10_stag',
    archetype: 'stag',
    name: 'กวางปีศาจ',
    level: 10,
    isBoss: false,
    maxHp: 580,
    atk: 34,
    def: 15,
    xpReward: 210,
    scale: 1.32,
    aggroRange: 12.5,
    leashRange: 17.5,
    attackRange: 2.4,
    hitReach: 2.9,
    moveSpeed: 5.2,
    bodyRadius: 0.76,
    hpBarHeight: 2.85,
    accentHex: 0xc084fc,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgYxHckkewUOJpcTxAhOB5gOqSGsfK7ABI8ee1oxaKXxtjnfL6-l0nY7DWj55KZdeg63HL0AYUXoTHoLi9A2H_QyZmROR-OdAMjJbhyZ8uMvuUTTafCahzWcSJ6266j_Pag__wXef9TBy5P7IpIbk8Zlc8O_9hEQuBTCtHU9LTC7UPW6idOTkFy_Ara01Ui/s2304/3390.png',
  },
  lv15_treant: {
    kind: 'lv15_treant',
    archetype: 'treant',
    name: 'ต้นไม้ปีศาจ',
    level: 15,
    isBoss: true,
    maxHp: 1650,
    atk: 52,
    def: 24,
    xpReward: 580,
    scale: 2.15,
    aggroRange: 22,
    leashRange: 38,
    attackRange: 3.8,
    hitReach: 4.8,
    moveSpeed: 3.9,
    bodyRadius: 1.25,
    hpBarHeight: 4.95,
    accentHex: 0x4ade80,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh4jOHD7Ea9x1o8tloszjbx0XJhb94W3pvBBxYb2VpKIRjnFre__vTsClGI3rvWxAE6JDd7ZD_oPz079YlbANjRiulrQYz4xYIfvhyphenhyphenfgIi0vSJaQVCXEfhzxazQwdSLtaplnC85y0uyhHGPQPlIDHbk44cJN-wFH8dDH34CABAFegZ0yUgn2YqHm-CNxgN1/s2304/3393.png',
  },
  lv18_bat: {
    kind: 'lv18_bat',
    archetype: 'bat',
    name: 'ค้างคาวปีศาจ',
    level: 18,
    isBoss: false,
    maxHp: 1380,
    atk: 62,
    def: 28,
    xpReward: 420,
    scale: 1.2,
    aggroRange: 12,
    leashRange: 17,
    attackRange: 2.35,
    hitReach: 2.8,
    moveSpeed: 5.5,
    bodyRadius: 0.68,
    hpBarHeight: 2.9,
    accentHex: 0xf43f5e,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiBdCQk7aONtUhjDih60poGEUkF9yjsY4hDxI4vtDOOfVrMMgGv4AshnXgLfmbVObHDInJmDIGRGBEg4hBkdOX6qIeivsLq6T-x23NbZy7dJMdwGzQDgHBNh7bBsPRV24Bva_Kza35qFViw85123uIVL-e8wSy2kBucmCXquYvVbSbjNQteliRF_fsO5dcU/s2304/3397.png',
  },
  lv23_spider: {
    kind: 'lv23_spider',
    archetype: 'spider',
    name: 'แมงมุมปีศาจ',
    level: 23,
    isBoss: false,
    maxHp: 2250,
    atk: 84,
    def: 36,
    xpReward: 680,
    scale: 1.34,
    aggroRange: 12.5,
    leashRange: 17.5,
    attackRange: 2.5,
    hitReach: 3.0,
    moveSpeed: 5.2,
    bodyRadius: 0.92,
    hpBarHeight: 2.2,
    accentHex: 0xa855f7,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg7i5txNPa60dv64tTgXdNBNx3jC-5fQq_KD7mOtLDZ4ljZMJhltJQhaRLB4NUpxFWsCRvy8hrpxo6VcqYPJX0LxHcNHL-mWMLej3tcTgpK3kuWVkoVMn6Zc3mPBn4ZnVPkyaemhVOGO67dAkUJkLlljPjAD_hZz5QhFKII1XuPfLJIjSXZaEnNUIxI-UIh/s2304/3394.png',
  },
  lv27_worm: {
    kind: 'lv27_worm',
    archetype: 'worm',
    name: 'หนอนยักษ์',
    level: 27,
    isBoss: false,
    maxHp: 3400,
    atk: 105,
    def: 45,
    xpReward: 980,
    scale: 1.5,
    aggroRange: 12.5,
    leashRange: 17.5,
    attackRange: 2.8,
    hitReach: 3.3,
    moveSpeed: 4.1,
    bodyRadius: 0.95,
    hpBarHeight: 3.25,
    accentHex: 0x84cc16,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjvSzNP9uixMjCKMtpca5KoiItP9GeuZup1YXw2PT568tdW8FEr-zjecmVuKQSajZtF77Nwlbw1nuldHdleB2DvbS1wNxxQXtVb39LAbKena7DPC73bfu7OPWdxzA0jvFx6OlQjtqV84nDeUUlhfteLFvEIRYJehL2XXDk1OyLHgS5NZY5jYMclVvvpRFj7/s2304/3395.png',
  },
  lv31_bone: {
    kind: 'lv31_bone',
    archetype: 'bone_fiend',
    name: 'กระดูกปีศาจ',
    level: 31,
    isBoss: true,
    maxHp: 6800,
    atk: 132,
    def: 56,
    xpReward: 2200,
    scale: 2.2,
    aggroRange: 24,
    leashRange: 40,
    attackRange: 4.1,
    hitReach: 5.0,
    moveSpeed: 4.9,
    bodyRadius: 1.24,
    hpBarHeight: 5.1,
    accentHex: 0xf97316,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhNkWEr5mX9GQ01dQWBBLUBkFK5fX1Oj_UWKC3xrQcbBLJCvceaHg-x6xaN4Soyjyz-OagY1e9pfIF0Cg2PqM7XSEFVAGqaVim3BiKUb0_yLsrak_7XWdRlZQMcVU4u7hPY9faRF9uMcf2WwtP-aixY6f2zg9UPGnlVD5biPpt_NrtVtlFBnWWdyia9RoaO/s2304/3396.png',
  },
  lv36_skeleton: {
    kind: 'lv36_skeleton',
    archetype: 'skeleton',
    name: 'สเกวตั้น',
    level: 36,
    isBoss: false,
    maxHp: 5400,
    atk: 158,
    def: 66,
    xpReward: 1650,
    scale: 1.26,
    aggroRange: 12.5,
    leashRange: 17.5,
    attackRange: 2.35,
    hitReach: 2.85,
    moveSpeed: 5.1,
    bodyRadius: 0.66,
    hpBarHeight: 2.75,
    accentHex: 0x94a3b8,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh9UlM88mVE7D_-5PyQIs7ZhGuQ1_Xaz079T9BAaWT-VhW3UK6I6IPyx6yqOVm_sT51B17Pl1YYYpMjbL7fRX5zF82WyQ-Lepao4TqNXMAVoG1iTN15-VvhxszEiiJ3QfFaYo2z62fHWNisSxWz1NCqPw6Cn0tx5Mv93_3pnL8KjDY4l5geT5a6BjpYZTC2/s2304/3401.png',
  },
  lv39_shaman: {
    kind: 'lv39_shaman',
    archetype: 'shaman',
    name: 'หมอผีปีศาจ',
    level: 39,
    isBoss: false,
    maxHp: 7200,
    atk: 182,
    def: 74,
    xpReward: 2200,
    scale: 1.32,
    aggroRange: 13,
    leashRange: 18,
    attackRange: 2.6,
    hitReach: 3.15,
    moveSpeed: 4.8,
    bodyRadius: 0.72,
    hpBarHeight: 3.0,
    accentHex: 0xc026d3,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEi9b4xW1-2NvoyRCJYDL5CYHV2esVQctwnCOn82Ry-4KLGbvqFHvoxkTQGz0hpSF4lJH-_SoKOmrpEsH_Nuie2wcXnszGom9RojqYH3UK9IroNGPIQ6gwv9_7zXL7_lcXlbY1-4rvTaVDx1qEnbHfwcItgVxbY4oVB088rDugwDrPrGKjKEo_LxPH1idaO7/s2304/3400.png',
  },
  lv44_spirit: {
    kind: 'lv44_spirit',
    archetype: 'spirit',
    name: 'วิญญาณปีศาจ',
    level: 44,
    isBoss: false,
    maxHp: 10200,
    atk: 218,
    def: 88,
    xpReward: 3200,
    scale: 1.44,
    aggroRange: 13.5,
    leashRange: 18.5,
    attackRange: 2.75,
    hitReach: 3.35,
    moveSpeed: 5.5,
    bodyRadius: 0.76,
    hpBarHeight: 3.35,
    accentHex: 0x2dd4bf,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgMKbGnn7nNS-OOW45RHQoDj54z1XH6DwOUYITzQHVjyyTQhR0MKEYnEl3OxPMvOg5JXJ-IyTSYCl64922JUwerE1eO6TJHQatNlPF6f1GOOTLR21ZlusQNK8f8q01ga8_3671f2TJtN8d2ZUgXDvPMg9Fi2e1ovMRXwmH4wQnIKejnKVCHKLwoDNBFcGwU/s2304/3398.png',
  },
  lv50_giant: {
    kind: 'lv50_giant',
    archetype: 'giant',
    name: 'ยักษ์ปีศาจ',
    level: 50,
    isBoss: true,
    maxHp: 22000,
    atk: 275,
    def: 108,
    xpReward: 8500,
    scale: 2.65,
    aggroRange: 26,
    leashRange: 46,
    attackRange: 4.5,
    hitReach: 5.7,
    moveSpeed: 5.0,
    bodyRadius: 1.45,
    hpBarHeight: 6.1,
    accentHex: 0xef4444,
    portraitUrl:
      'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiDl8pDzwMY98xPd3bkmIm4-FSNzr2TnsoGJDeTPGRzofvpwpkoVBoccUAB5uNOyU1QMs5gb8ZzppiudJ-LzApUrDE-2_Wwi35Xb4VMU9IKhFK0gzWyT_tl0z4xjGS27k8aPvH9_T8Kw7TFGUNUYsV5PNE48bgnGB5NC_6WKDPAoO6-V8WZEo_OdCF64ilB/s2304/3399.png',
  },
};

export type ArmorSetTier = 'starter' | 'kings1' | 'kings2';

export interface ArmorSetDefinition {
  tier: ArmorSetTier;
  nameTh: string;
  shortName: string;
  requiredLevel: number;
  minDropMonsterLevel: number;
  dropRate: number;
  bonusHp: number;
  atkMultiplier: number;
  bonusDef: number;
  bonusCritChance: number;
  rarity: 'common' | 'epic' | 'legendary';
  accentColor: string;
  sellGold: number;
}

export const ARMOR_SET_DEFS: Record<ArmorSetTier, ArmorSetDefinition> = {
  starter: {
    tier: 'starter',
    nameTh: 'ชุดเริ่มต้น',
    shortName: 'Starter Set',
    requiredLevel: 1,
    minDropMonsterLevel: 3,
    dropRate: 0.015,
    bonusHp: 0,
    atkMultiplier: 1.0,
    bonusDef: 7,
    bonusCritChance: 0,
    rarity: 'common',
    accentColor: '#cbd5e1',
    sellGold: 120,
  },
  kings1: {
    tier: 'kings1',
    nameTh: 'ชุด Set Kings I',
    shortName: 'Kings I',
    requiredLevel: 20,
    minDropMonsterLevel: 23,
    dropRate: 0.015,
    bonusHp: 220,
    atkMultiplier: 1.24,
    bonusDef: 24,
    bonusCritChance: 0.06,
    rarity: 'epic',
    accentColor: '#fbbf24',
    sellGold: 650,
  },
  kings2: {
    tier: 'kings2',
    nameTh: 'ชุด Set Kings II',
    shortName: 'Kings II',
    requiredLevel: 35,
    minDropMonsterLevel: 33,
    dropRate: 0.015,
    bonusHp: 560,
    atkMultiplier: 1.48,
    bonusDef: 48,
    bonusCritChance: 0.12,
    rarity: 'legendary',
    accentColor: '#38bdf8',
    sellGold: 1450,
  },
};

export const ARMOR_SET_ORDER: readonly ArmorSetTier[] = ['starter', 'kings1', 'kings2'];

export type GearPieceSlot = 'helm' | 'armor' | 'arms' | 'boots' | 'ring' | 'neck' | 'sword' | 'bow';
export type GearSlotTier = 'none' | ArmorSetTier;
export type EquippedGearMap = Record<GearPieceSlot, GearSlotTier>;
export type GearPieceCounts = Record<ArmorSetTier, Record<GearPieceSlot, number>>;

export const GEAR_PIECE_ORDER: readonly GearPieceSlot[] = [
  'helm',
  'armor',
  'arms',
  'boots',
  'ring',
  'neck',
  'sword',
  'bow',
];

export const PIECE_SLOT_WEIGHTS: Record<GearPieceSlot, number> = {
  armor: 0.24,
  helm: 0.14,
  arms: 0.12,
  boots: 0.12,
  neck: 0.05,
  ring: 0.05,
  sword: 0.14,
  bow: 0.14,
};

export const DEFAULT_EQUIPPED_GEAR: EquippedGearMap = {
  helm: 'none',
  armor: 'none',
  arms: 'none',
  boots: 'none',
  ring: 'none',
  neck: 'none',
  sword: 'starter',
  bow: 'starter',
};

export function createEmptyTierCounts(): Record<GearPieceSlot, number> {
  return {
    helm: 0,
    armor: 0,
    arms: 0,
    boots: 0,
    ring: 0,
    neck: 0,
    sword: 0,
    bow: 0,
  };
}

export function createInitialPieceCounts(starterCount = 1): GearPieceCounts {
  return {
    starter: {
      helm: starterCount,
      armor: starterCount,
      arms: starterCount,
      boots: starterCount,
      ring: starterCount,
      neck: starterCount,
      sword: Math.max(1, starterCount),
      bow: Math.max(1, starterCount),
    },
    kings1: createEmptyTierCounts(),
    kings2: createEmptyTierCounts(),
  };
}

export function isValidArmorSetTier(val: unknown): val is ArmorSetTier {
  return val === 'starter' || val === 'kings1' || val === 'kings2';
}

export function isValidGearPieceSlot(val: unknown): val is GearPieceSlot {
  return (
    val === 'helm' ||
    val === 'armor' ||
    val === 'arms' ||
    val === 'boots' ||
    val === 'ring' ||
    val === 'neck' ||
    val === 'sword' ||
    val === 'bow'
  );
}

export function isValidGearSlotTier(val: unknown): val is GearSlotTier {
  return val === 'none' || isValidArmorSetTier(val);
}

export function getDominantArmorTier(gear: EquippedGearMap): ArmorSetTier {
  let k2 = 0;
  let k1 = 0;
  for (const slot of GEAR_PIECE_ORDER) {
    if (gear[slot] === 'kings2') k2++;
    else if (gear[slot] === 'kings1') k1++;
  }
  if (k2 >= 2) return 'kings2';
  if (k1 >= 2) return 'kings1';
  if (k2 > 0) return 'kings2';
  if (k1 > 0) return 'kings1';
  return 'starter';
}

export function rollArmorSetDropForMonsterLevel(monsterLevel: number): ArmorSetTier | null {
  if (monsterLevel >= ARMOR_SET_DEFS.kings2.minDropMonsterLevel && Math.random() < ARMOR_SET_DEFS.kings2.dropRate) {
    return 'kings2';
  }
  if (monsterLevel >= ARMOR_SET_DEFS.kings1.minDropMonsterLevel && Math.random() < ARMOR_SET_DEFS.kings1.dropRate) {
    return 'kings1';
  }
  if (monsterLevel >= ARMOR_SET_DEFS.starter.minDropMonsterLevel && Math.random() < ARMOR_SET_DEFS.starter.dropRate) {
    return 'starter';
  }
  return null;
}

export function rollGearPieceDropForMonsterLevel(
  monsterLevel: number,
  isBoss = false,
): { tier: ArmorSetTier; piece: GearPieceSlot } | null {
  const mult = isBoss ? 5.0 : 2.0;
  let droppedTier: ArmorSetTier | null = null;
  if (
    monsterLevel >= ARMOR_SET_DEFS.kings2.minDropMonsterLevel &&
    Math.random() < ARMOR_SET_DEFS.kings2.dropRate * mult
  ) {
    droppedTier = 'kings2';
  } else if (
    monsterLevel >= ARMOR_SET_DEFS.kings1.minDropMonsterLevel &&
    Math.random() < ARMOR_SET_DEFS.kings1.dropRate * mult
  ) {
    droppedTier = 'kings1';
  } else if (
    monsterLevel >= ARMOR_SET_DEFS.starter.minDropMonsterLevel &&
    Math.random() < ARMOR_SET_DEFS.starter.dropRate * mult
  ) {
    droppedTier = 'starter';
  }
  if (!droppedTier) return null;
  const piece = GEAR_PIECE_ORDER[Math.floor(Math.random() * GEAR_PIECE_ORDER.length)];
  return { tier: droppedTier, piece };
}

export interface PlayerCombatStats {
  level: number;
  exp: number;
  expToNext: number;
  maxHp: number;
  atk: number;
  def: number;
  critChance: number;
  critMultiplier: number;
}

export function getXpRequiredForLevel(level: number): number {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  return Math.round(475 * Math.pow(lv, 1.42));
}

const DEFENSE_SLOTS: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck'];
const DEFENSE_WEIGHT_SUM = 0.72;

export function computePlayerStats(
  level: number,
  exp: number,
  armorEquipped: boolean,
  isTransformed: boolean,
  weaponMode: 'sword' | 'bow',
  equippedSet: ArmorSetTier = 'starter',
  equippedGear?: EquippedGearMap,
): PlayerCombatStats {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));

  let bonusHp = 0;
  let bonusDef = 0;
  let bonusCrit = 0;
  let atkGearMult = 1.0;
  let hasAnyArmorPiece = false;

  if (equippedGear) {
    let armorAtkBoost = 0;
    for (const slot of DEFENSE_SLOTS) {
      const slotTier = armorEquipped ? equippedGear[slot] : slot === 'ring' || slot === 'neck' ? equippedGear[slot] : 'none';
      if (slotTier === 'none') continue;
      hasAnyArmorPiece = true;
      const def = ARMOR_SET_DEFS[slotTier];
      const share = PIECE_SLOT_WEIGHTS[slot] / DEFENSE_WEIGHT_SUM;
      bonusHp += def.bonusHp * share;
      bonusDef += def.bonusDef * share;
      bonusCrit += def.bonusCritChance * share;
      armorAtkBoost += (def.atkMultiplier - 1) * share;
    }

    const activeWeaponSlot: GearPieceSlot = weaponMode === 'bow' ? 'bow' : 'sword';
    const wTier = equippedGear[activeWeaponSlot];
    const wDef = wTier === 'none' ? ARMOR_SET_DEFS.starter : ARMOR_SET_DEFS[wTier];
    const weaponAtkBoost = wDef.atkMultiplier - 1;
    atkGearMult = 1.0 + weaponAtkBoost * 0.45 + armorAtkBoost * 0.55;
  } else {
    const setBonus = armorEquipped ? ARMOR_SET_DEFS[equippedSet] : null;
    if (setBonus) {
      hasAnyArmorPiece = true;
      bonusHp = setBonus.bonusHp;
      bonusDef = setBonus.bonusDef;
      bonusCrit = setBonus.bonusCritChance;
      atkGearMult = setBonus.atkMultiplier;
    }
  }

  const maxHp = Math.round(
    120 +
      (lv - 1) * 42 +
      Math.pow(lv - 1, 1.25) * 3.5 +
      (isTransformed ? 140 : 0) +
      bonusHp,
  );

  const baseAtk = 22 + (lv - 1) * 5.9;
  const equipmentMult =
    (isTransformed ? 1.44 : hasAnyArmorPiece || armorEquipped ? 1.18 : 0.98) * atkGearMult;
  const weaponMult = weaponMode === 'bow' ? 1.05 : 1.09;
  const atk = Math.round(baseAtk * equipmentMult * weaponMult);

  const baseDef = 5 + Math.round((lv - 1) * 2.75);
  const def = Math.round(baseDef + bonusDef + (isTransformed ? 12 : 0));

  const critChance = Math.min(
    0.65,
    0.12 + (lv - 1) * 0.007 + (isTransformed ? 0.1 : 0) + bonusCrit,
  );
  const critMultiplier = isTransformed ? 1.78 : 1.56;

  return {
    level: lv,
    exp: lv >= MAX_PLAYER_LEVEL ? 0 : exp,
    expToNext: getXpRequiredForLevel(lv),
    maxHp,
    atk,
    def,
    critChance,
    critMultiplier,
  };
}

export interface DamageResult {
  damage: number;
  isCrit: boolean;
}

export function calculatePlayerDamage(
  playerStats: PlayerCombatStats,
  skillPowerRatio: number,
  targetLevel: number,
  targetDef: number,
): DamageResult {
  const levelDiff = playerStats.level - targetLevel;
  const levelFactor = Math.max(0.76, Math.min(1.48, 1 + levelDiff * 0.032));
  const defMitigation = 100 / (100 + targetDef * 1.45);
  const isCrit = Math.random() < playerStats.critChance;
  const critFactor = isCrit ? playerStats.critMultiplier : 1.0;
  const variance = 0.94 + Math.random() * 0.12;

  const raw = playerStats.atk * skillPowerRatio * levelFactor * defMitigation * critFactor * variance;
  return {
    damage: Math.max(1, Math.round(raw)),
    isCrit,
  };
}

export function calculateMonsterDamage(
  monsterAtk: number,
  monsterLevel: number,
  attackMult: number,
  playerStats: PlayerCombatStats,
): number {
  const levelDiff = monsterLevel - playerStats.level;
  const levelFactor = Math.max(0.65, Math.min(1.45, 1 + levelDiff * 0.03));
  const defMitigation = 100 / (100 + playerStats.def * 1.75);
  const variance = 0.93 + Math.random() * 0.14;
  return Math.max(2, Math.round(monsterAtk * attackMult * levelFactor * defMitigation * variance));
}
