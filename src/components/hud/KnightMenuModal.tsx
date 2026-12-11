import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, ScrollText, Shield, ShoppingBag, Sparkles, Swords } from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  computeKnightRank,
  type InventoryState,
  makeFullSetBagItemId,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SHOP_EQUIPMENT_TIERS,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  GEAR_PIECE_ORDER,
  type GearPieceSlot,
} from '../../game/progression';
import type { WeaponMode } from '../../game/character';
import type { SkillKitId, SkillSlot } from '../../game/skills';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export type KnightMenuTab = 'skills' | 'quests' | 'shop' | 'npc_shop' | 'rank';

interface SkillMeta {
  slot: SkillSlot;
  name: string;
  desc: string;
}

const KIT_SKILL_GUIDE: Record<SkillKitId, { label: string; skills: SkillMeta[] }> = {
  normal_sword: {
    label: 'วิถีดาบโล่ (Normal Sword)',
    skills: [
      { slot: 1, name: 'ฟันสายฟ้าทลายฟ้า', desc: 'ฟาดฟัน 2 จังหวะต่อเนื่องปิดด้วยคลื่นเสยสายฟ้า' },
      { slot: 2, name: 'โล่บูมเมอแรงสายฟ้า', desc: 'ขว้างโล่สายฟ้าวนกวาดศัตรูรอบเป้าหมายแล้วรับกลับ' },
      { slot: 3, name: 'อัสนีบาตฟาดพิภพ', desc: 'ชูโล่เรียกสายฟ้าจากท้องฟ้าฟาดลงสู่เป้าหมายรอบตัว' },
      { slot: 4, name: 'คอมโบคลื่นดาบแสง', desc: 'กระหน่ำฟัน 2 ครั้งแล้วแทงปล่อยคลื่นดาบสายฟ้าระยะไกล' },
    ],
  },
  normal_bow: {
    label: 'วิถีธนู (Normal Bow)',
    skills: [
      { slot: 1, name: 'ศรสายฟ้า 3 ทิศทาง', desc: 'ยิงลูกศรสายฟ้า 3 ดอกพร้อมกันทะลุแนวศัตรู' },
      { slot: 2, name: 'ฝนธนูรูนสวรรค์', desc: 'ยิงขึ้นฟ้าเปิดวงเวทโปรยศรสายฟ้าลงมา 3 ระลอก' },
      { slot: 3, name: 'ตีลังกาศรปฐพี', desc: 'กระโดดตีลังกายิงลงพื้นปลดปล่อยสายฟ้าปะทุรอบทิศ' },
      { slot: 4, name: 'พายุศร 360 องศา', desc: 'หมุนตัวยิงศรสายฟ้ารอบตัว 3 รอบอย่างต่อเนื่อง' },
    ],
  },
  seraph_sword: {
    label: 'ดาบคู่เซราฟิม (กด R แปลงร่าง)',
    skills: [
      { slot: 1, name: 'ระเบิดรัศมีปีกสวรรค์', desc: 'ชาร์จพลังในมือแล้วปลดปล่อยคลื่นแสงรอบตัว 360°' },
      { slot: 2, name: 'ดาบคู่ตัดอากาศ', desc: 'ฟันไขว้ซ้าย-ขวาพลังสายฟ้าศักดิ์สิทธิ์ระยะกว้าง' },
      { slot: 3, name: 'ทะยานฟันทิ่มพิภพ', desc: 'ฟันกวาดซ้าย กระโดดสูง แล้วปักดาบคู่ลงพื้นระเบิดสายฟ้า' },
      { slot: 4, name: 'มหาดาบเทพประทาน', desc: 'ฟันเร็วเหนือแสง 4 ครั้ง ปิดฉากด้วยดาบยักษ์จากฟากฟ้า' },
    ],
  },
  seraph_bow: {
    label: 'ธนูเทพเซราฟิม (กด R แปลงร่าง)',
    skills: [
      { slot: 1, name: 'มหาศรปีกเซราฟิม', desc: 'ง้างศรขนาดยักษ์พร้อมปีกเทพทะลวงเป้าหมาย' },
      { slot: 2, name: 'ศรยักษ์ลงทัณฑ์จากสวรรค์', desc: 'ยิงเบิกฟ้าเรียกศรเทพขนาดมหึมาปักกลางวงศัตรู' },
      { slot: 3, name: 'ทริปเปิลศรหมุน 360°', desc: 'ยิงนำ 1 ดอก หมุนตัว 360° และกระโดดถอยยิงปิดฉาก' },
      { slot: 4, name: 'กรงสายฟ้าลงทัณฑ์', desc: 'กางวงเวทบนฟ้าและพื้นดินกักขังศัตรูในกรงสายฟ้าแล้วบีบอัด' },
    ],
  },
};

export interface KnightMenuModalProps {
  initialTab: KnightMenuTab;
  inventory: InventoryState;
  equippedSet: ArmorSetTier;
  playerLevel: number;
  playerAtk: number;
  playerDef: number;
  playerMaxHp: number;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  skillKit: SkillKitId;
  weaponMode: WeaponMode;
  isDivine: boolean;
  onClose: () => void;
  onOpenBag: () => void;
  onBuyItem: (itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves') => boolean;
  onBuyGear: (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => { ok: boolean; message: string };
  onSellItem: (itemId: BagItemId, sellAll?: boolean) => boolean;
}

export const KnightMenuModal: React.FC<KnightMenuModalProps> = React.memo(({
  initialTab,
  inventory,
  equippedSet,
  playerLevel,
  playerAtk,
  playerDef,
  playerMaxHp,
  monstersSlain,
  bossesSlain,
  manaHits: _manaHits,
  highestDamage,
  skillKit,
  isDivine,
  onClose,
  onOpenBag,
  onBuyItem,
  onBuyGear,
  onSellItem,
}) => {
  const [tab, setTab] = useState<KnightMenuTab>(initialTab);
  const [shopCategory, setShopCategory] = useState<'items' | 'equipment'>('items');
  const [shopMsg, setShopMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rank = computeKnightRank(playerLevel, bossesSlain, monstersSlain);
  const kitInfo = KIT_SKILL_GUIDE[skillKit];

  const notifyShop = (msg: string) => {
    setShopMsg(msg);
    window.setTimeout(() => {
      setShopMsg((c) => (c === msg ? null : c));
    }, 1800);
  };

  const tabMeta: Array<{ id: KnightMenuTab; label: string; iconSrc: string }> = [
    { id: 'skills', label: 'คัมภีร์สกิล', iconSrc: '/ui/menu-skills.webp' },
    { id: 'quests', label: 'ภารกิจ', iconSrc: '/ui/menu-quests.webp' },
    { id: 'shop', label: 'ร้านค้า Cash', iconSrc: '/ui/menu-shop.webp' },
    { id: 'rank', label: 'เกียรติยศ', iconSrc: '/ui/menu-rank.webp' },
  ];

  const activeTitle =
    tab === 'npc_shop'
      ? 'ร้านขายของจิปาถะ'
      : (tabMeta.find((t) => t.id === tab)?.label ?? 'เมนูอัศวิน');

  const quests = [
    { title: 'นักล่าอสูรฝึกหัด', current: monstersSlain, target: 15, reward: 'โบนัสทองคำ + ความชำนาญ' },
    {
      title: 'นักรบผู้พิชิตดินแดน',
      current: bossesSlain * 5 + Math.floor(monstersSlain / 5),
      target: 25,
      reward: 'ผลึกอัญมณีเวทมนตร์ & ยาเสริมพลัง',
    },
    { title: 'ผู้ปราบบอสแห่งแดนปีศาจ', current: bossesSlain, target: 3, reward: 'แก่นวิญญาณบอส & ยาเซราฟิม' },
    { title: 'เส้นทางสู่ยอดอัศวิน', current: playerLevel, target: 20, reward: 'ปลดล็อกสมรภูมิระดับสูง' },
  ];

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/68 p-3"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="knight-menu-heading"
    >
      <div className="w-[min(94vw,660px)] max-h-[90dvh]" onPointerDown={(e) => e.stopPropagation()}>
        <OrnateModalFrame
          title={activeTitle}
          headingId="knight-menu-heading"
          onClose={onClose}
          bodyClassName="max-h-[70dvh] overflow-y-auto"
        >
          <div className="space-y-3 px-2 py-2 text-xs text-amber-100">
            {/* Top Medallion Navigation + Direct Bag Switch */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-500/30 bg-stone-950/80 p-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {tabMeta.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`knight-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[11px] font-bold transition-all ${
                      tab === item.id
                        ? 'border border-amber-300/80 bg-amber-900/60 text-amber-100'
                        : 'border border-transparent bg-stone-900/70 text-amber-200/75 hover:text-amber-100'
                    }`}
                  >
                    <img src={item.iconSrc} alt="" className="h-5 w-5 object-contain" draggable={false} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBag();
                }}
                className="knight-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-amber-400/60 bg-stone-900 px-2.5 py-1 text-[11px] font-extrabold text-amber-200 hover:brightness-115"
              >
                <img src="/ui/menu-bag.webp" alt="" className="h-5 w-5 object-contain" draggable={false} />
                <span>เปิดกระเป๋า</span>
              </button>
            </div>

            {/* Tab 1: Skills Codex */}
            {tab === 'skills' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-md border border-sky-400/30 bg-stone-950/75 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-sky-200">
                    <Swords className="h-4 w-4 text-sky-300" aria-hidden="true" />
                    <span>{kitInfo.label}</span>
                  </span>
                  <span className="text-[11px] font-bold text-amber-200/80">
                    {isDivine ? 'สถานะเซราฟิม' : 'สถานะปกติ (กด R แปลงร่าง)'}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {kitInfo.skills.map((sk) => (
                    <div
                      key={sk.slot}
                      className="flex items-start gap-2.5 rounded-md border border-amber-500/25 bg-stone-950/75 p-2"
                    >
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded border border-amber-400/50 bg-stone-900">
                        <img
                          src={`/ui/skills/${skillKit}_${sk.slot}.webp`}
                          alt=""
                          className="h-full w-full object-cover"
                          draggable={false}
                        />
                        <span className="font-display absolute bottom-0 right-0 bg-stone-950/90 px-1 text-[9px] font-bold text-amber-200">
                          {sk.slot}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-amber-200">{sk.name}</div>
                        <div className="mt-0.5 text-[11px] leading-snug text-amber-100/75">{sk.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="rounded-md border border-amber-500/20 bg-stone-950/70 px-3 py-2 text-[11px] text-amber-100/80">
                  ปุ่มลัดคีย์บอร์ด: <strong className="text-amber-200">WASD</strong> เคลื่อนที่ ·{' '}
                  <strong className="text-amber-200">Shift</strong> วิ่ง ·{' '}
                  <strong className="text-amber-200">J / F</strong> โจมตี ·{' '}
                  <strong className="text-amber-200">C + J</strong> สไลด์หมุนฟัน / หันหลังยิง ·{' '}
                  <strong className="text-amber-200">1–4</strong> สกิล ·{' '}
                  <strong className="text-amber-200">Q</strong> สลับดาบ/ธนู ·{' '}
                  <strong className="text-amber-200">R</strong> แปลงร่าง ·{' '}
                  <strong className="text-amber-200">B / I</strong> กระเป๋า
                </div>
              </div>
            )}

            {/* Tab 2: Quests & Armor Set Drop Codex */}
            {tab === 'quests' && (
              <div className="space-y-2.5">
                {quests.map((q) => {
                  const pct = Math.min(100, Math.round((q.current / q.target) * 100));
                  const done = q.current >= q.target;
                  return (
                    <div
                      key={q.title}
                      className="rounded-md border border-amber-500/30 bg-stone-950/78 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <ScrollText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                          )}
                          <span>{q.title}</span>
                        </span>
                        <span className="font-display text-[11px] font-bold tabular-nums text-amber-100">
                          {Math.min(q.current, q.target)} / {q.target}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-900">
                        <div
                          className={`h-full transition-all duration-300 ${
                            done ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10.5px] text-amber-200/75">รางวัล: {q.reward}</div>
                    </div>
                  );
                })}

                {/* Misc & Quest Items Codex */}
                <div className="rounded-md border border-amber-400/35 bg-stone-950/82 p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>ขวดยาดร็อป &amp; ไอเทมจิปาถะเควสในกระเป๋า</span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {([
                      { id: 'hp_potion', count: inventory.hpPotions },
                      { id: 'warp_scroll', count: inventory.warpScrolls },
                      { id: 'exp_potion', count: inventory.expPotions },
                      { id: 'ancient_key', count: inventory.ancientKeys },
                      { id: 'mana_shard', count: inventory.manaShards },
                      { id: 'magic_scroll', count: inventory.magicScrolls },
                      { id: 'crystal_seal', count: inventory.crystalSeals },
                      { id: 'upgrade_stone_normal', count: inventory.upgradeStonesNormal },
                      { id: 'upgrade_stone_high', count: inventory.upgradeStonesHigh },
                      { id: 'upgrade_stone_super', count: inventory.upgradeStonesSuper },
                      {
                        id: 'mining_gloves',
                        count: inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0),
                      },
                    ] as const).map(({ id, count }) => {
                      const def = BAG_ITEM_DEFS[id];
                      return (
                        <div
                          key={id}
                          className="flex items-center gap-2 rounded border border-amber-500/25 bg-stone-900/75 p-1.5"
                        >
                          <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                            <BagItemIcon itemId={id} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10.5px] font-extrabold text-amber-200">
                                {def.nameTh}
                              </span>
                              <span className="shrink-0 text-[10px] font-bold tabular-nums text-emerald-300">
                                x{count}
                              </span>
                            </div>
                            <div className="truncate text-[9.5px] text-amber-100/75">
                              {def.shortEffect}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-md border border-sky-400/30 bg-stone-950/82 p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                    <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>ทำเนียบชุดเกราะอัศวิน Lv.1 – Lv.50 (ดรอป 1% +1 ถึง +3)</span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-3">
                    {ARMOR_SET_ORDER.map((tier) => {
                      const def = ARMOR_SET_DEFS[tier];
                      const itemId = makeFullSetBagItemId(tier);
                      const active = equippedSet === tier;
                      return (
                        <div
                          key={tier}
                          className={`flex items-center gap-2 rounded border p-1.5 ${
                            active
                              ? 'border-amber-300/75 bg-amber-950/45'
                              : 'border-amber-500/20 bg-stone-900/75'
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                            <BagItemIcon itemId={itemId} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[10.5px] font-extrabold" style={{ color: def.accentColor }}>
                              {def.nameTh}
                            </div>
                            <div className="text-[9.5px] text-amber-100/80">
                              ใช้ได้ Lv.{def.requiredLevel}+ · มอน Lv.{def.minDropMonsterLevel}+
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Cash Shop (Empty Window for Now) */}
            {tab === 'shop' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/40 bg-stone-950/85 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-emerald-200">
                    <ShoppingBag className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    <span>ร้านค้า Cash</span>
                  </span>
                  <span className="font-display text-sm font-extrabold tabular-nums text-emerald-300">
                    0 Cash
                  </span>
                </div>

                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-amber-500/35 bg-stone-950/75 px-6 py-10 text-center">
                  <ShoppingBag className="mb-3 h-10 w-10 text-emerald-300/60" aria-hidden="true" />
                  <div className="font-display text-sm font-extrabold text-amber-100">
                    ร้านค้า Cash · ยังไม่มีสินค้าวางจำหน่ายในขณะนี้
                  </div>
                  <p className="mt-1.5 max-w-sm text-[11px] leading-relaxed text-amber-100/70">
                    หน้าต่างร้านค้า Cash เปิดรอการอัปเดตสินค้าพิเศษในอนาคต (สำหรับยาฟื้นพลัง ใบวาร์ป และชุดเกราะ Lv.1–30 สามารถซื้อขายได้ที่ NPC ร้านขายของจิปาถะภายในหมู่บ้าน)
                  </p>
                </div>
              </div>
            )}

            {/* Tab 3B: Village General Store NPC (2 Categories: Items & Equipment Lv.1-30) */}
            {tab === 'npc_shop' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/40 bg-stone-950/85 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                    <ShoppingBag className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    <span>ร้านขายของจิปาถะ &amp; ยุทโธปกรณ์</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-display text-sm font-extrabold tabular-nums text-amber-300">
                    <img
                      src="/ui/drops/gold-coin.webp"
                      alt=""
                      draggable={false}
                      className="h-4 w-4 shrink-0 object-contain"
                    />
                    <span>{inventory.gold.toLocaleString()} ทอง</span>
                  </span>
                </div>

                {/* Shop Category Sub-Tabs */}
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1">
                  <button
                    type="button"
                    onClick={() => setShopCategory('items')}
                    className={`knight-btn inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'items'
                        ? 'border border-amber-300/80 bg-amber-900/60 text-amber-100'
                        : 'border border-transparent bg-stone-900/65 text-amber-200/75 hover:text-amber-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>หมวดไอเทม (ยา · ใบวาร์ป · ขุดแร่)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopCategory('equipment')}
                    className={`knight-btn inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'equipment'
                        ? 'border border-sky-300/80 bg-sky-900/60 text-sky-100'
                        : 'border border-transparent bg-stone-900/65 text-amber-200/75 hover:text-amber-100'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>หมวดอุปกรณ์ (ชุดเกราะ &amp; อาวุธ Lv.1–30)</span>
                  </button>
                </div>

                {shopMsg && (
                  <div className="rounded border border-emerald-400/50 bg-emerald-950/75 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-200">
                    {shopMsg}
                  </div>
                )}

                {shopCategory === 'items' && (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['hp_potion', 'divine_elixir', 'warp_scroll', 'mining_gloves'] as const).map((id) => {
                        const def = BAG_ITEM_DEFS[id];
                        const price = def.buyGold ?? 99;
                        const count =
                          id === 'hp_potion'
                            ? inventory.hpPotions
                            : id === 'divine_elixir'
                              ? inventory.divineElixirs
                              : id === 'warp_scroll'
                                ? inventory.warpScrolls
                                : inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0);
                        const canBuy = inventory.gold >= price;
                        return (
                          <div
                            key={id}
                            className={`flex items-center justify-between gap-2 rounded-md border bg-stone-950/80 p-2.5 ${
                              id === 'mining_gloves' || id === 'warp_scroll'
                                ? 'border-sky-400/45'
                                : 'border-amber-500/35'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="h-10 w-10 shrink-0 rounded border border-amber-400/40 bg-stone-900 p-1">
                                <BagItemIcon itemId={id} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-extrabold text-amber-200">{def.nameTh}</div>
                                <div className="text-[10.5px] text-amber-100/75">
                                  {def.shortEffect} · มีอยู่ x{count}
                                  {id === 'mining_gloves' && inventory.miningGloveDurability > 0 && (
                                    <span className="ml-1.5 font-bold text-sky-300">
                                      (กำลังสวม {inventory.miningGloveDurability}/100)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() => {
                                const ok = onBuyItem(id);
                                notifyShop(ok ? `ซื้อ ${def.nameTh} สำเร็จ (-${price} ทอง)` : 'เหรียญทองไม่เพียงพอ');
                              }}
                              className="knight-btn shrink-0 whitespace-nowrap rounded border border-amber-300/75 bg-amber-800/80 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-100 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อ {price.toLocaleString()}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Sell Loot Trophies for Gold */}
                    <div className="rounded-md border border-amber-500/25 bg-stone-950/75 p-2.5">
                      <div className="mb-2 text-[11px] font-extrabold text-amber-200/90">รับซื้อของดรอปและอุปกรณ์ซ้ำจากสนามรบ</div>
                      <div className="grid gap-1.5">
                        {(['exp_potion', 'ancient_key', 'mana_shard', 'magic_scroll', 'beast_trophy', 'boss_core'] as const).map((id) => {
                          const def = BAG_ITEM_DEFS[id];
                          const count =
                            id === 'exp_potion'
                              ? inventory.expPotions
                              : id === 'ancient_key'
                                ? inventory.ancientKeys
                                : id === 'mana_shard'
                                  ? inventory.manaShards
                                  : id === 'magic_scroll'
                                    ? inventory.magicScrolls
                                    : id === 'beast_trophy'
                                      ? inventory.beastTrophies
                                      : inventory.bossCores;
                          const sellPrice = def.sellGold ?? 10;
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-7 w-7 shrink-0">
                                  <BagItemIcon itemId={id} />
                                </div>
                                <div className="min-w-0 truncate font-bold text-amber-100">
                                  {def.nameTh}{' '}
                                  <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                    (x{count})
                                  </span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={count <= 0}
                                  onClick={() => {
                                    if (onSellItem(id, false)) {
                                      notifyShop(`ขาย ${def.nameTh} 1 ชิ้น (+${sellPrice} ทอง)`);
                                    }
                                  }}
                                  className="knight-btn whitespace-nowrap rounded border border-emerald-400/50 bg-emerald-950/80 px-2 py-1 text-[10.5px] font-bold text-emerald-200 disabled:opacity-35"
                                >
                                  ขาย 1 (+{sellPrice})
                                </button>
                                {count > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const total = count * sellPrice;
                                      if (onSellItem(id, true)) {
                                        notifyShop(`ขาย ${count} ชิ้น (+${total} ทอง)`);
                                      }
                                    }}
                                    className="knight-btn whitespace-nowrap rounded border border-amber-400/50 bg-amber-950/80 px-2 py-1 text-[10.5px] font-bold text-amber-200"
                                  >
                                    ทั้งหมด
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {[...ARMOR_SET_ORDER].reverse().map((tier) => {
                          const id = makeFullSetBagItemId(tier);
                          const def = BAG_ITEM_DEFS[id];
                          const count = inventory.setCounts?.[tier] ?? 0;
                          const minKeep = tier === 'lv1' ? 1 : 0;
                          if (count <= minKeep) return null;
                          const sellableCount = count - minKeep;
                          const sellPrice = def.sellGold ?? 100;
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-7 w-7 shrink-0">
                                  <BagItemIcon itemId={id} />
                                </div>
                                <div className="min-w-0 truncate font-bold text-amber-100">
                                  {def.nameTh}{' '}
                                  <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                    (ขายได้ {sellableCount})
                                  </span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onSellItem(id, false)) {
                                      notifyShop(`ขาย ${def.nameTh} 1 ชุด (+${sellPrice} ทอง)`);
                                    }
                                  }}
                                  className="knight-btn whitespace-nowrap rounded border border-emerald-400/50 bg-emerald-950/80 px-2 py-1 text-[10.5px] font-bold text-emerald-200"
                                >
                                  ขาย 1 (+{sellPrice})
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {[...ARMOR_SET_ORDER].reverse().flatMap((tier) =>
                          GEAR_PIECE_ORDER.map((piece) => {
                            const cnt = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                            if (cnt <= 1) return null;
                            const pieceItemId = makeGearPieceItemId(tier, piece);
                            const def = BAG_ITEM_DEFS[pieceItemId];
                            const sellable = cnt - 1;
                            const sellPrice = def.sellGold ?? 25;
                            return (
                              <div
                                key={pieceItemId}
                                className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <div className="h-7 w-7 shrink-0">
                                    <BagItemIcon itemId={pieceItemId} />
                                  </div>
                                  <div className="min-w-0 truncate font-bold text-amber-100">
                                    {def.nameTh}{' '}
                                    <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                      (ซ้ำ {sellable})
                                    </span>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (onSellItem(pieceItemId, false)) {
                                        notifyShop(`ขาย ${def.nameTh} 1 ชิ้น (+${sellPrice} ทอง)`);
                                      }
                                    }}
                                    className="knight-btn whitespace-nowrap rounded border border-emerald-400/50 bg-emerald-950/80 px-2 py-1 text-[10.5px] font-bold text-emerald-200"
                                  >
                                    ขาย 1 (+{sellPrice})
                                  </button>
                                </div>
                              </div>
                            );
                          }),
                        )}
                      </div>
                    </div>
                  </>
                )}

                {shopCategory === 'equipment' && (
                  <div className="space-y-2.5">
                    {SHOP_EQUIPMENT_TIERS.map((tier) => {
                      const setDef = ARMOR_SET_DEFS[tier];
                      const fullSetId = makeFullSetBagItemId(tier);
                      const fullSetDef = BAG_ITEM_DEFS[fullSetId];
                      const fullPrice = fullSetDef.buyGold ?? 9999;
                      const fullOwned = inventory.setCounts?.[tier] ?? 0;
                      const canBuyFull = inventory.gold >= fullPrice;

                      return (
                        <div
                          key={tier}
                          className="rounded-md border border-amber-500/30 bg-stone-950/85 p-2.5"
                        >
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                            <div className="flex items-center gap-2">
                              <div className="h-9 w-9 shrink-0 rounded border border-amber-400/45 bg-stone-900 p-0.5">
                                <BagItemIcon itemId={fullSetId} />
                              </div>
                              <div>
                                <div
                                  className="font-display text-xs font-black"
                                  style={{ color: setDef.accentColor }}
                                >
                                  {setDef.nameTh}
                                </div>
                                <div className="text-[10px] text-amber-100/75">
                                  {fullSetDef.shortEffect} · มีแพ็คชุด x{fullOwned}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuyFull}
                              onClick={() => {
                                const res = onBuyGear(tier, 'full_set');
                                notifyShop(res.message);
                              }}
                              className="knight-btn shrink-0 whitespace-nowrap rounded border border-amber-300/80 bg-gradient-to-b from-amber-700 to-amber-900 px-3 py-1.5 text-[10.5px] font-extrabold text-amber-50 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อทั้งชุด ({fullPrice.toLocaleString()} G)
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {GEAR_PIECE_ORDER.map((piece) => {
                              const pieceId = makeGearPieceItemId(tier, piece);
                              const pieceDef = BAG_ITEM_DEFS[pieceId];
                              const price = pieceDef.buyGold ?? 9999;
                              const owned = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                              const canBuyPiece = inventory.gold >= price;
                              return (
                                <div
                                  key={pieceId}
                                  className="flex flex-col justify-between gap-1 rounded border border-amber-500/25 bg-stone-900/75 p-1.5"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <div className="h-7 w-7 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                                      <BagItemIcon itemId={pieceId} />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="truncate text-[10px] font-extrabold text-amber-100">
                                        {PIECE_SLOT_LABEL_TH[piece]}
                                      </div>
                                      <div className="text-[9px] text-amber-200/75">
                                        มี x{owned}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={!canBuyPiece}
                                    onClick={() => {
                                      const res = onBuyGear(tier, piece);
                                      notifyShop(res.message);
                                    }}
                                    className="knight-btn w-full rounded border border-sky-400/55 bg-sky-950/80 px-1.5 py-1 text-[10px] font-bold text-sky-100 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    ซื้อ {price.toLocaleString()} G
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Honor Rank */}
            {tab === 'rank' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-stone-950/85 p-3">
                  <div className="flex items-center gap-3">
                    <img src="/ui/menu-rank.webp" alt="" className="h-14 w-14 shrink-0 object-contain" draggable={false} />
                    <div>
                      <div className="text-[10.5px] font-bold text-amber-200/75">สมญานามอัศวินปัจจุบัน</div>
                      <div
                        className="font-display text-base font-black tracking-wide"
                        style={{ color: rank.badgeColor }}
                      >
                        {rank.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-amber-100/80">{rank.nextGoal}</div>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-md border border-amber-400/40 bg-stone-900 px-3 py-1.5 text-center">
                    <div className="text-[10px] text-amber-200/75">ระดับขั้น</div>
                    <div className="font-display text-base font-black text-amber-300">
                      <Award className="inline h-4 w-4 mr-1" aria-hidden="true" />
                      Tier {rank.tier}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { label: 'เลเวลอัศวิน', val: `Lv.${playerLevel}` },
                    { label: 'พลังชีวิตสูงสุด', val: playerMaxHp.toLocaleString() },
                    { label: 'พลังโจมตี / ป้องกัน', val: `${playerAtk} / ${playerDef}` },
                    { label: 'มอนสเตอร์ที่กำจัด', val: monstersSlain.toLocaleString() },
                    { label: 'บอสที่โค่นสำเร็จ', val: bossesSlain.toLocaleString() },
                    { label: 'ดาเมจสูงสุดที่ทำได้', val: highestDamage.toLocaleString() },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="rounded-md border border-amber-500/25 bg-stone-950/75 px-3 py-2"
                    >
                      <div className="text-[10px] text-amber-200/70">{row.label}</div>
                      <div className="font-display mt-0.5 text-sm font-extrabold tabular-nums text-amber-100">
                        {row.val}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 rounded border border-sky-400/30 bg-stone-950/75 px-3 py-2 text-[11px] text-sky-200">
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span>ข้อมูลเลเวล ตำแหน่ง เหรียญทอง และสถิติทั้งหมดถูกบันทึกแบบเรียลไทม์บน Firebase</span>
                </div>
              </div>
            )}
          </div>
        </OrnateModalFrame>
      </div>
    </div>
  );
});
