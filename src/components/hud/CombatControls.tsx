import React, { useState } from 'react';
import type { WeaponMode } from '../../game/character';
import type { SkillKitId, SkillSlot } from '../../game/skills';

const SKILL_SLOT_LEFT_PCT: Record<SkillSlot, string> = {
  1: '7.51%',
  2: '30.92%',
  3: '54.19%',
  4: '77.60%',
};

const SKILL_SLOTS: readonly SkillSlot[] = [1, 2, 3, 4];

interface CombatControlsProps {
  weaponMode: WeaponMode;
  isTransformed: boolean;
  isDivine: boolean;
  isSliding: boolean;
  isAirborne: boolean;
  isPlunging: boolean;
  armorEquipped: boolean;
  comboStep: number;
  hasLockedTarget?: boolean;
  autoAttackActive?: boolean;
  hpPotions?: number;
  divineElixirs?: number;
  playerHp?: number;
  playerMaxHp?: number;
  skillKit: SkillKitId;
  skillCooldowns: [number, number, number, number];
  skillMaxCooldowns: [number, number, number, number];
  onToggleTransform: () => void;
  onWeaponModeChange: (mode: WeaponMode) => void;
  onSkillTrigger: (slot: SkillSlot) => void;
  onUseQuickPotion?: () => void;
  onSlide: () => void;
  onJump: () => void;
  onPunch: () => void;
}

export const CombatControls: React.FC<CombatControlsProps> = React.memo(({
  weaponMode,
  isTransformed,
  isDivine,
  isSliding,
  isAirborne,
  isPlunging,
  armorEquipped,
  comboStep,
  hasLockedTarget = false,
  autoAttackActive = false,
  hpPotions = 0,
  divineElixirs = 0,
  playerHp = 100,
  playerMaxHp = 100,
  skillKit,
  skillCooldowns,
  skillMaxCooldowns,
  onToggleTransform,
  onWeaponModeChange,
  onSkillTrigger,
  onUseQuickPotion,
  onSlide,
  onJump,
  onPunch,
}) => {
  const [attackPressed, setAttackPressed] = useState(false);
  const [jumpPressed, setJumpPressed] = useState(false);
  const [slidePressed, setSlidePressed] = useState(false);
  const [transformPressed, setTransformPressed] = useState(false);
  const [potionPressed, setPotionPressed] = useState(false);
  const [pressedSkill, setPressedSkill] = useState<SkillSlot | null>(null);

  const isBow = weaponMode === 'bow';
  const totalPotions = hpPotions + divineElixirs;
  const canDrinkPotion = totalPotions > 0 && playerHp < playerMaxHp;

  return (
    <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-1 landscape:gap-[clamp(3px,0.75dvh,8px)]">
      {/* Row 1 (Far Right): แปลงร่างเทวปีก Medallion */}
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setTransformPressed(true);
          onToggleTransform();
        }}
        onPointerUp={() => setTransformPressed(false)}
        onPointerLeave={() => setTransformPressed(false)}
        onPointerCancel={() => setTransformPressed(false)}
        aria-pressed={isTransformed}
        aria-label={isTransformed ? 'คืนร่างปกติ (R)' : 'แปลงร่างเทวปีก (R)'}
        title={isTransformed ? 'คืนร่าง (R)' : 'แปลงร่างเทวปีก (R)'}
        className={`tactile-hud-btn relative aspect-[106/101] w-[clamp(44px,12dvh,80px)] shrink-0 focus-visible:outline-2 focus-visible:outline-sky-300 ${
          isDivine
            ? 'brightness-115 drop-shadow-[0_0_14px_rgba(56,189,248,0.9)]'
            : 'drop-shadow-[0_5px_12px_rgba(0,0,0,0.88)] hover:brightness-105'
        }`}
        style={{ transform: transformPressed ? 'scale(0.9)' : 'scale(1)' }}
      >
        <img
          src="/ui/btn-transform.webp"
          alt=""
          draggable={false}
          className="pointer-events-none block h-full w-full select-none object-contain"
        />
        <span
          aria-hidden="true"
          className={`font-display pointer-events-none absolute -top-0.5 right-0 rounded-full border px-1 text-[7.5px] font-extrabold leading-tight ${
            isDivine
              ? 'border-sky-200 bg-sky-950/95 text-sky-200'
              : 'border-amber-300/80 bg-stone-950/95 text-amber-200'
          }`}
        >
          R
        </span>
      </button>

      {/* Row 2: Stance Medallions (ธนู | ดาบโล่ -> swaps to ดาบคู่ when transformed) */}
      <div className="flex items-end gap-1.5 landscape:gap-2">
        {/* ธนู (Bow / Divine Bow) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onWeaponModeChange('bow');
          }}
          aria-pressed={isBow}
          aria-label={isDivine ? 'ธนูเทพ' : 'ธนู'}
          title={isDivine ? 'สลับใช้ธนูเทพ' : 'สลับใช้ธนู'}
          className={`tactile-hud-btn relative aspect-[72/87] w-[clamp(36px,9.6dvh,62px)] shrink-0 focus-visible:outline-2 focus-visible:outline-amber-300 ${
            isBow
              ? isDivine
                ? 'scale-[1.06] brightness-115 drop-shadow-[0_0_12px_rgba(56,189,248,0.9)]'
                : 'scale-[1.06] brightness-115 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]'
              : 'opacity-80 brightness-90 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:opacity-100 hover:brightness-105'
          }`}
        >
          <img
            src="/ui/btn-bow.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />
        </button>

        {/* ดาบโล่ (Normal) / ดาบคู่ (Overlays exact ดาบโล่ position when transformed) */}
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onWeaponModeChange('sword');
          }}
          aria-pressed={!isBow}
          aria-label={isDivine ? 'ดาบคู่ (ร่างเทวปีก)' : 'ดาบโล่'}
          title={isDivine ? 'ดาบคู่เทวปีก' : 'ดาบโล่อัศวิน'}
          className={`tactile-hud-btn relative aspect-[72/86] w-[clamp(36px,9.6dvh,62px)] shrink-0 focus-visible:outline-2 ${
            isDivine ? 'focus-visible:outline-sky-300' : 'focus-visible:outline-amber-300'
          } ${
            !isBow
              ? isDivine
                ? 'scale-[1.06] brightness-115 drop-shadow-[0_0_14px_rgba(56,189,248,0.95)]'
                : 'scale-[1.06] brightness-115 drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]'
              : 'opacity-80 brightness-90 drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)] hover:opacity-100 hover:brightness-105'
          }`}
        >
          <img
            src={isDivine ? '/ui/btn-dual-sword.webp' : '/ui/btn-sword-shield.webp'}
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />
        </button>
      </div>

      {/* Row 3: Ruby HP Potion Medallion + 4-Slot Ornate Gothic Skill Rack */}
      <div className="flex items-center gap-1.5">
        {onUseQuickPotion && (
          <button
            type="button"
            disabled={!canDrinkPotion}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!canDrinkPotion) return;
              setPotionPressed(true);
              onUseQuickPotion();
            }}
            onPointerUp={() => setPotionPressed(false)}
            onPointerLeave={() => setPotionPressed(false)}
            onPointerCancel={() => setPotionPressed(false)}
            aria-label={`ใช้ยาฟื้นพลัง (คงเหลือ ${totalPotions})`}
            title={`ยาฟื้นพลัง (คงเหลือ ${totalPotions})`}
            className={`tactile-hud-btn relative aspect-square w-[clamp(36px,9.6dvh,64px)] shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-rose-300 ${
              canDrinkPotion
                ? 'brightness-110 drop-shadow-[0_0_10px_rgba(244,63,94,0.65)] hover:brightness-120'
                : 'cursor-not-allowed opacity-65 grayscale-[30%] drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)]'
            }`}
            style={{ transform: potionPressed ? 'scale(0.89)' : 'scale(1)' }}
          >
            <img
              src="/ui/btn-potion.webp"
              alt=""
              draggable={false}
              className="pointer-events-none block h-full w-full select-none object-contain"
            />
            <span className="font-display pointer-events-none absolute -bottom-0.5 right-0 rounded-full border border-amber-300/85 bg-stone-950/95 px-1 text-[8.5px] font-extrabold leading-tight tabular-nums text-amber-100">
              {totalPotions}
            </span>
          </button>
        )}

        <div
          className={`relative aspect-[692/204] select-none portrait:w-[178px] portrait:min-[400px]:w-[202px] landscape:w-[clamp(174px,23.5vw,286px)] ${
            isDivine
              ? 'drop-shadow-[0_0_12px_rgba(56,189,248,0.5)]'
              : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]'
          }`}
        >
          <img
            src="/ui/skills-rack.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {SKILL_SLOTS.map((slot) => {
            const cd = skillCooldowns[slot - 1] ?? 0;
            const maxCd = Math.max(0.1, skillMaxCooldowns[slot - 1] ?? 1);
            const onCd = cd > 0.05;
            const cdRatio = Math.min(1, Math.max(0, cd / maxCd));
            const isPressed = pressedSkill === slot;

            return (
              <button
                key={slot}
                type="button"
                disabled={!hasLockedTarget}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!hasLockedTarget) return;
                  setPressedSkill(slot);
                  onSkillTrigger(slot);
                }}
                onPointerUp={() => setPressedSkill(null)}
                onPointerLeave={() => setPressedSkill(null)}
                onPointerCancel={() => setPressedSkill(null)}
                aria-label={`Skill ${slot}${hasLockedTarget ? '' : ' (คลิกเป้าหมายก่อน)'}`}
                className={`tactile-hud-btn absolute top-[22%] h-[59%] w-[15%] rounded-[2px] focus-visible:outline-2 focus-visible:outline-amber-300 ${
                  !hasLockedTarget ? 'cursor-not-allowed opacity-50' : ''
                }`}
                style={{
                  left: SKILL_SLOT_LEFT_PCT[slot],
                  transform: isPressed && hasLockedTarget ? 'scale(0.88)' : 'scale(1)',
                }}
              >
                <span aria-hidden="true" className="absolute -inset-1.5" />

                <span className="pointer-events-none relative block h-full w-full overflow-hidden rounded-[2px]">
                  <img
                    src={`/ui/skills/${skillKit}_${slot}.webp`}
                    alt=""
                    draggable={false}
                    className={`block h-full w-full select-none object-cover transition-[filter] duration-150 ${
                      !hasLockedTarget
                        ? 'brightness-45 grayscale'
                        : onCd
                          ? 'brightness-40 saturate-50'
                          : 'brightness-105'
                    }`}
                  />
                  {onCd && (
                    <>
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 origin-bottom bg-black/65"
                        style={{ transform: `scaleY(${cdRatio})` }}
                      />
                      <span className="font-display absolute inset-0 z-10 flex items-center justify-center text-[clamp(10px,1.35vw,14px)] font-extrabold tabular-nums text-sky-100 drop-shadow-[0_1px_3px_rgba(0,0,0,1)]">
                        {cd.toFixed(1)}
                      </span>
                    </>
                  )}
                </span>

                <span
                  aria-hidden="true"
                  className={`font-display pointer-events-none absolute -bottom-1 -right-1 z-20 flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[8px] font-bold leading-none landscape:sm:h-4 landscape:sm:w-4 landscape:sm:text-[9px] ${
                    isDivine
                      ? 'border-sky-200 bg-sky-950 text-sky-200'
                      : 'border-amber-300 bg-stone-950 text-amber-200'
                  }`}
                >
                  {slot}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 4: Slide Boot | Jump Winged Boot | Crossed-Swords Shield Attack */}
      <div className="flex items-end gap-1.5 landscape:gap-2">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setSlidePressed(true);
            onSlide();
          }}
          onPointerUp={() => setSlidePressed(false)}
          onPointerLeave={() => setSlidePressed(false)}
          onPointerCancel={() => setSlidePressed(false)}
          aria-label="สไลด์ (C)"
          className={`tactile-hud-btn relative aspect-[167/169] w-[clamp(36px,9.8dvh,58px)] shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] ${
            isSliding ? 'brightness-125 drop-shadow-[0_0_12px_rgba(52,211,153,0.75)]' : ''
          }`}
          style={{ transform: slidePressed ? 'scale(0.89)' : 'scale(1)' }}
        >
          <img
            src="/ui/btn-slide.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />
          <span
            aria-hidden="true"
            className="font-display pointer-events-none absolute -bottom-0.5 right-0 rounded-full border border-amber-300/80 bg-stone-950/95 px-1 text-[8px] font-extrabold text-amber-200"
          >
            C
          </span>
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setJumpPressed(true);
            onJump();
          }}
          onPointerUp={() => setJumpPressed(false)}
          onPointerLeave={() => setJumpPressed(false)}
          onPointerCancel={() => setJumpPressed(false)}
          aria-label="กระโดด"
          className={`tactile-hud-btn relative aspect-square w-[clamp(36px,9.8dvh,58px)] shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.85)] ${
            isAirborne || isPlunging
              ? 'brightness-125 drop-shadow-[0_0_12px_rgba(103,232,249,0.75)]'
              : ''
          }`}
          style={{ transform: jumpPressed ? 'scale(0.89)' : 'scale(1)' }}
        >
          <img
            src="/ui/btn-jump.webp"
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />
        </button>

        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setAttackPressed(true);
            onPunch();
          }}
          onPointerUp={() => setAttackPressed(false)}
          onPointerLeave={() => setAttackPressed(false)}
          onPointerCancel={() => setAttackPressed(false)}
          aria-label={isBow ? 'ยิง' : armorEquipped || isDivine ? 'ฟัน' : 'ต่อย'}
          className={`tactile-hud-btn relative aspect-[257/245] w-[clamp(52px,14dvh,88px)] shrink-0 drop-shadow-[0_8px_16px_rgba(0,0,0,0.88)] ${
            isSliding
              ? 'brightness-125 drop-shadow-[0_0_16px_rgba(52,211,153,0.9)]'
              : autoAttackActive
                ? 'brightness-110 drop-shadow-[0_0_16px_rgba(251,191,36,0.9)]'
                : isDivine
                  ? 'drop-shadow-[0_0_16px_rgba(56,189,248,0.8)]'
                  : isPlunging
                    ? 'drop-shadow-[0_0_14px_rgba(103,232,249,0.8)]'
                    : ''
          }`}
          style={{ transform: attackPressed ? 'scale(0.90)' : 'scale(1)' }}
        >
          <img
            src={isBow ? '/ui/btn-bow-attack.webp' : '/ui/btn-attack.webp'}
            alt=""
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {isSliding ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-emerald-300/90 bg-stone-950/95 px-1.5 py-[1px] text-[7.5px] font-extrabold text-emerald-200 shadow"
            >
              {isBow ? 'หันยิง!' : 'หมุนฟัน!'}
            </span>
          ) : autoAttackActive ? (
            <span
              aria-hidden="true"
              className="font-display pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-amber-300/90 bg-stone-950/95 px-1.5 py-[1px] text-[7.5px] font-extrabold tracking-wider text-amber-200 shadow"
            >
              AUTO
            </span>
          ) : null}

          {!isBow && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[8%] left-1/2 flex -translate-x-1/2 items-center gap-1"
            >
              {[1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 w-1.5 rotate-45 transition-colors duration-150 ${
                    comboStep === step
                      ? isDivine
                        ? 'bg-sky-300 shadow-[0_0_6px_rgba(125,211,252,0.95)]'
                        : 'bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.95)]'
                      : 'bg-amber-200/25'
                  }`}
                />
              ))}
            </span>
          )}
        </button>
      </div>
    </div>
  );
});
