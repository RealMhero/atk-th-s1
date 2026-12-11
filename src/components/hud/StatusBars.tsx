import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCcw, Skull, Sparkles } from 'lucide-react';
import type { HudSnapshot, LootDropPopup } from '../../game/GameEngine';
import { getSetPieceIconPath } from '../../game/inventory';
import { getMonsterPortraitDataUrl, onMonsterPortraitReady } from '../../game/monsterGlbModels';
import { ARMOR_SET_DEFS, MONSTER_TIER_STATS, type MonsterKind } from '../../game/progression';
import { KnightCrestIcon, OrnateModalFrame } from './OrnateModalFrame';

export const DamagePopupsLayer: React.FC<{ popups: HudSnapshot['damagePopups'] }> = React.memo(
  ({ popups }) => (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {popups.map((p) => (
        <span
          key={p.id}
          className={`dmg-popup font-display absolute font-extrabold tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] ${
            p.isPlayerHurt
              ? 'text-sm text-rose-400 sm:text-base'
              : p.isCrit
                ? 'text-base text-amber-300 sm:text-xl'
                : 'text-xs text-amber-50 sm:text-sm'
          }`}
          style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
        >
          {p.isCrit && !p.isPlayerHurt ? `CRIT -${p.amount}!` : `-${p.amount}`}
        </span>
      ))}
    </div>
  ),
);

interface PlayerStatusFrameProps {
  playerName?: string;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerExp: number;
  playerExpToNext: number;
  playerAtk: number;
  playerDef: number;
  monstersSlain: number;
  bossesSlain?: number;
  manaHits?: number;
  highestDamage: number;
  isDivine: boolean;
}

export const PlayerStatusFrame: React.FC<PlayerStatusFrameProps> = React.memo(({
  playerName,
  playerLevel,
  playerHp,
  playerMaxHp,
  playerExp,
  playerExpToNext,
  playerAtk: _playerAtk,
  playerDef: _playerDef,
  monstersSlain: _monstersSlain,
  bossesSlain: _bossesSlain = 0,
  highestDamage: _highestDamage,
  isDivine,
}) => {
  const hpPct = Math.max(0, Math.min(100, (playerHp / Math.max(1, playerMaxHp)) * 100));
  const expPct = Math.max(0, Math.min(100, (playerExp / Math.max(1, playerExpToNext)) * 100));
  const isCriticalHp = hpPct <= 28;
  const [trailHpPct, setTrailHpPct] = useState(hpPct);

  useEffect(() => {
    const t = window.setTimeout(() => setTrailHpPct(hpPct), 240);
    return () => window.clearTimeout(t);
  }, [hpPct]);

  return (
    <div
      className={`pointer-events-auto relative order-1 shrink-0 select-none ${
        isDivine ? 'drop-shadow-[0_0_12px_rgba(56,189,248,0.45)]' : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]'
      } portrait:w-[min(70vw,280px)] landscape:w-[clamp(215px,26vw,356px)]`}
    >
      <div className="relative aspect-[1280/416] w-full">
        <img
          src="/ui/player-frame.webp"
          alt=""
          draggable={false}
          className="pointer-events-none block h-full w-full select-none object-contain"
        />

        {/* Level Crest inside Left Medallion */}
        <div className="pointer-events-none absolute left-[16.8%] top-[40.5%] flex h-[17.5%] w-[7.0%] flex-col items-center justify-center">
          <span className="font-display text-[clamp(5.5px,0.58vw,7px)] font-bold leading-none tracking-wider text-amber-200/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
            LV
          </span>
          <span className="font-display text-[clamp(8px,0.98vw,13px)] font-black leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
            {playerLevel}
          </span>
        </div>

        {/* Brushed Silver Nameplate Banner */}
        <div className="pointer-events-none absolute left-[35.0%] top-[29.6%] flex h-[10.8%] w-[34.5%] items-center justify-center px-1.5">
          <span
            className={`font-display truncate text-[clamp(7.5px,0.92vw,12px)] font-black tracking-wide drop-shadow-[0_1px_0_rgba(255,255,255,0.65)] ${
              isDivine ? 'text-sky-900' : 'text-stone-900'
            }`}
          >
            {playerName || (isDivine ? 'SERAPH' : 'KNIGHT')}
          </span>
        </div>

        {/* HP Bar Track (beside Ruby Heart) */}
        <div className="pointer-events-none absolute left-[41.6%] top-[50.8%] h-[8.5%] w-[41.8%] overflow-hidden rounded-full">
          <div
            className="absolute inset-y-0 left-0 w-full origin-left bg-amber-300/80 transition-transform duration-500 ease-out"
            style={{ transform: `scaleX(${trailHpPct / 100})` }}
          />
          <div
            className="relative h-full w-full origin-left transition-transform duration-150 ease-out"
            style={{
              transform: `scaleX(${hpPct / 100})`,
              background: isCriticalHp
                ? 'linear-gradient(180deg, #fb7185 0%, #dc2626 55%, #7f1d1d 100%)'
                : isDivine
                  ? 'linear-gradient(180deg, #7dd3fc 0%, #0284c7 55%, #0c4a6e 100%)'
                  : 'linear-gradient(180deg, #f87171 0%, #dc2626 52%, #7f1d1d 100%)',
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[clamp(6.5px,0.78vw,10px)] font-extrabold leading-none text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
            {playerHp}/{playerMaxHp}
          </span>
        </div>

        {/* EXP Bar Track (Golden-Amber) */}
        <div className="pointer-events-none absolute left-[34.2%] top-[71.3%] h-[7.2%] w-[38.6%] overflow-hidden rounded-full">
          <div
            className="relative h-full w-full origin-left transition-transform duration-200 ease-out"
            style={{
              transform: `scaleX(${expPct / 100})`,
              background: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 48%, #b45309 100%)',
              boxShadow: '0 0 6px rgba(245, 158, 11, 0.55)',
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[clamp(5.5px,0.68vw,8.5px)] font-extrabold leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
            {playerExp}/{playerExpToNext}
          </span>
        </div>
      </div>

    </div>
  );
});

interface BossStatusFrameProps {
  lockedTarget: HudSnapshot['lockedTarget'];
  levelUpFlash: boolean;
  playerLevel: number;
  playerAtk: number;
  playerDef: number;
  playerMaxHp: number;
}

export const MonsterPortrait3DIcon: React.FC<{
  kind: MonsterKind;
  name: string;
  isBoss?: boolean;
  className?: string;
}> = React.memo(({ kind, name, isBoss = false, className = '' }) => {
  const [src, setSrc] = useState<string | null>(() => getMonsterPortraitDataUrl(kind));

  useEffect(() => {
    setSrc(getMonsterPortraitDataUrl(kind));
    return onMonsterPortraitReady(kind, (url) => {
      setSrc(url);
    });
  }, [kind]);

  const accentHex = MONSTER_TIER_STATS[kind]?.accentHex ?? 0xf59e0b;
  const accentCss = `#${accentHex.toString(16).padStart(6, '0')}`;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border-2 bg-stone-950 shadow-md ${
        isBoss ? 'border-amber-300' : 'border-amber-300/80'
      } ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 50% 42%, ${accentCss}38 0%, rgba(12,10,9,0.96) 72%)`,
      }}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          draggable={false}
          className="h-full w-full select-none object-contain p-0.5"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-amber-200/70">
          <Skull className="h-4 w-4" aria-hidden="true" />
        </div>
      )}
    </div>
  );
});

export const BossStatusFrame: React.FC<BossStatusFrameProps> = React.memo(({
  lockedTarget,
  levelUpFlash,
  playerLevel,
  playerAtk,
  playerDef,
  playerMaxHp,
}) => {
  const showTarget = lockedTarget.active && lockedTarget.hp > 0;
  const targetHpPct = showTarget
    ? Math.max(0, Math.min(100, (lockedTarget.hp / Math.max(1, lockedTarget.maxHp)) * 100))
    : 0;

  if (!showTarget && !levelUpFlash) {
    return (
      <div className="hidden landscape:order-2 landscape:block landscape:flex-1" />
    );
  }

  const barGradient = lockedTarget.isBoss
    ? 'linear-gradient(180deg, #fbbf24 0%, #dc2626 48%, #7f1d1d 100%)'
    : lockedTarget.level >= 33
      ? 'linear-gradient(180deg, #c084fc 0%, #7e22ce 52%, #3b0764 100%)'
      : lockedTarget.level >= 20
        ? 'linear-gradient(180deg, #fb7185 0%, #be123c 52%, #4c0519 100%)'
        : 'linear-gradient(180deg, #f87171 0%, #dc2626 48%, #7f1d1d 100%)';

  const labelPrefix = lockedTarget.isBoss ? `BOSS ${lockedTarget.name}` : lockedTarget.name;

  return (
    <div className="flex min-w-0 flex-col items-center justify-center gap-1 portrait:order-3 portrait:basis-full landscape:order-2 landscape:flex-1 landscape:items-center landscape:px-1">
      {showTarget && (
        <div
          className={`pointer-events-auto relative flex max-w-full items-center gap-1.5 select-none ${
            lockedTarget.isBoss
              ? 'drop-shadow-[0_0_14px_rgba(245,158,11,0.5)]'
              : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.78)]'
          }`}
        >
          <MonsterPortrait3DIcon
            kind={lockedTarget.kind}
            name={lockedTarget.name}
            isBoss={lockedTarget.isBoss}
            className="h-9 w-9 landscape:h-11 landscape:w-11"
          />

          <div className="relative portrait:w-[min(54vw,206px)] landscape:w-[clamp(150px,19.5vw,264px)]">
            <div className="relative aspect-[670/197] w-full">
              <img
                src="/ui/boss-frame.webp"
                alt=""
                draggable={false}
                className="pointer-events-none block h-full w-full select-none object-contain"
              />

              {/* Target HP Fill */}
              <div className="pointer-events-none absolute left-[25.5%] top-[24.8%] h-[35%] w-[64.5%] overflow-hidden rounded-r-md">
                <div
                  className="h-full w-full origin-left transition-transform duration-150 ease-out"
                  style={{
                    transform: `scaleX(${targetHpPct / 100})`,
                    background: barGradient,
                  }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[clamp(8px,1vw,11px)] font-extrabold leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                  {`${lockedTarget.hp}/${lockedTarget.maxHp}`}
                </span>
              </div>

              {/* Target Parchment Scroll Label */}
              <div className="pointer-events-none absolute left-[25.5%] top-[64%] flex h-[23%] w-[44.5%] items-center justify-center px-1">
                <span className="font-display truncate text-[clamp(7.5px,0.95vw,11px)] font-extrabold tracking-tight text-stone-900 tabular-nums">
                  {`${labelPrefix} Lv.${lockedTarget.level} · ${lockedTarget.distanceM.toFixed(1)}m`}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {levelUpFlash && (
        <OrnateModalFrame
          title={`LEVEL UP · Lv.${playerLevel}`}
          className="pointer-events-none w-[min(78vw,300px)]"
          bodyClassName="py-1 text-center"
        >
          <span className="font-display text-[11px] font-bold tracking-wide text-amber-200 tabular-nums">
            ATK {playerAtk} · DEF {playerDef} · HP {playerMaxHp}
          </span>
        </OrnateModalFrame>
      )}
    </div>
  );
});

export const LootDropBanner: React.FC<{ popup: LootDropPopup | null }> = React.memo(({ popup }) => {
  if (!popup) return null;
  const setDef = ARMOR_SET_DEFS[popup.setTier];
  const borderClass =
    popup.setTier === 'lv50'
      ? 'border-rose-400/90 shadow-[0_10px_28px_rgba(244,63,94,0.48)]'
      : popup.setTier === 'lv40'
        ? 'border-amber-300/90 shadow-[0_10px_28px_rgba(251,191,36,0.48)]'
        : popup.setTier === 'lv30'
          ? 'border-purple-300/85 shadow-[0_10px_28px_rgba(192,132,252,0.42)]'
          : popup.setTier === 'lv20'
            ? 'border-sky-300/85 shadow-[0_10px_28px_rgba(56,189,248,0.42)]'
            : popup.setTier === 'lv10'
              ? 'border-emerald-300/80 shadow-[0_8px_24px_rgba(134,239,172,0.35)]'
              : 'border-slate-300/75 shadow-[0_8px_22px_rgba(0,0,0,0.7)]';

  const isHighTierChest =
    popup.setTier === 'lv30' || popup.setTier === 'lv40' || popup.setTier === 'lv50';

  return (
    <div className="pointer-events-none fixed left-1/2 top-[clamp(66px,12dvh,106px)] z-20 -translate-x-1/2">
      <div
        className={`flex items-center gap-2.5 rounded-xl border bg-stone-950/92 px-3 py-1.5 text-amber-50 ${borderClass}`}
      >
        <img
          src={isHighTierChest ? '/ui/drops/chest-open.webp' : '/ui/drops/chest-closed.webp'}
          alt=""
          draggable={false}
          className="h-9 w-9 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(251,191,36,0.5)]"
        />
        <img
          src={getSetPieceIconPath(popup.setTier, popup.pieceSlot ?? 'armor')}
          alt=""
          draggable={false}
          className="h-9 w-9 shrink-0 rounded border border-amber-400/40 bg-stone-900 object-contain p-0.5"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200 sm:text-xs">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span className="whitespace-nowrap">ได้รับแรร์ไอเทม: {popup.nameTh}</span>
            {popup.upgradePlus !== undefined && popup.upgradePlus > 0 && (
              <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-stone-950">
                +{popup.upgradePlus}
              </span>
            )}
          </div>
          <div className="text-[10px] font-semibold text-amber-100/80">
            เลเวลกำหนด Lv.{popup.requiredLevel}+ · เปิดกระเป๋า (B) เพื่อสวมใส่ ({setDef.shortName})
          </div>
        </div>
      </div>
    </div>
  );
});

export const EntryFullscreenModal: React.FC<{
  isDivine: boolean;
  onEnterLandscapeFullscreen: () => void;
  onDismiss: () => void;
}> = React.memo(({ isDivine, onEnterLandscapeFullscreen, onDismiss }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="entry-heading"
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <OrnateModalFrame
      title="AETHERKNIGHT"
      headingId="entry-heading"
      onClose={onDismiss}
      className="w-[min(92vw,440px)]"
      bodyClassName="text-center"
    >
      <div className="mx-auto mb-1.5 flex h-10 w-10 items-center justify-center">
        <KnightCrestIcon className="h-10 w-8 drop-shadow" divine={isDivine} />
      </div>
      <p className="text-xs font-semibold text-amber-100/90 sm:text-sm">
        แตะเพื่อเข้าสู่โหมดเต็มจอแนวนอนและเริ่มการผจญภัย
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onEnterLandscapeFullscreen}
          className="knight-btn inline-flex min-h-[42px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-amber-200/85 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-5 py-2 text-xs font-extrabold text-stone-950 shadow-lg sm:text-sm"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
          <span>เข้าเล่นเต็มจอแนวนอน</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="knight-btn inline-flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-lg border border-amber-500/40 bg-black/45 px-4 py-2 text-xs font-semibold text-amber-200 hover:border-amber-300"
        >
          เล่นต่อเลย
        </button>
      </div>
    </OrnateModalFrame>
  </div>
));

export const RespawnModal: React.FC<{
  canRespawn: boolean;
  isDivine: boolean;
  onRespawn: () => void;
}> = React.memo(({ canRespawn, isDivine, onRespawn }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="respawn-heading"
    className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-3"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <div
      className={`transition-all duration-300 ${
        canRespawn ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      <OrnateModalFrame
        title="FALLEN · สิ้นพลัง"
        headingId="respawn-heading"
        className="w-[min(92vw,420px)]"
        bodyClassName="text-center"
      >
        <div className="mx-auto mb-1.5 flex h-10 w-10 items-center justify-center">
          <KnightCrestIcon className="h-10 w-8 drop-shadow" divine={isDivine} />
        </div>
        <p className="text-xs font-semibold text-amber-100/90 sm:text-sm">
          อัศวินล้มลงในสมรภูมิ — กลับไปฟื้นคืนพลังที่หมู่บ้านสเตมิน่า
        </p>
        <button
          type="button"
          onClick={onRespawn}
          className="knight-btn mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-amber-200/80 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-6 py-2 text-sm font-extrabold text-stone-950 shadow-lg"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          <span>กลับไปเกิดใหม่ที่หมู่บ้าน</span>
        </button>
      </OrnateModalFrame>
    </div>
  </div>
));
