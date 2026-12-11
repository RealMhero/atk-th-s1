import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CloudCheck,
  CloudUpload,
  Download,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Swords,
  UserPlus,
} from 'lucide-react';
import type { FirebaseAuthDomainStatus } from '../firebase/client';
import type { MapLoadSource } from '../firebase/mapService';
import {
  getFallbackWorldMap,
  isAdminEmail,
  MAP_BIOME_LABELS,
  MAP_SCENE_IMAGES,
  type PlayerSaveData,
  type WorldMapData,
} from '../game/mapData';
import { getXpRequiredForLevel } from '../game/progression';

export interface PatchTelemetry {
  activeFileLabel: string | null;
  completedFiles: number;
  totalFiles: number;
  speedMbps: number;
  isCachedMode: boolean;
  isOverwriteMode?: boolean;
  cacheHits: number;
  networkFiles: number;
}

export type CloudSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface HomeScreenProps {
  user: User | null;
  authLoading: boolean;
  authBusy: boolean;
  authError: string | null;
  authDomainStatus?: FirebaseAuthDomainStatus | null;
  saveStatus?: CloudSaveStatus;
  lastSavedAt?: number | null;
  saveErrorMessage?: string | null;
  mapData: WorldMapData | null;
  mapSource: MapLoadSource | null;
  preloadPct: number;
  preloadLabel: string;
  preloadLoadedMb?: number;
  preloadTotalMb?: number;
  patchTelemetry?: PatchTelemetry;
  bootError?: string | null;
  onRetryBoot?: () => void;
  onForceRepatch?: () => void;
  isReady: boolean;
  mapPreparing?: boolean;
  playerSave: PlayerSaveData | null;
  onSignInGoogle: () => void;
  onSignInEmail: (email: string, password: string) => void;
  onRegisterEmail: (email: string, password: string, displayName: string) => void;
  onSignOut: () => void;
  onSyncSaveNow?: () => void;
  onPublishMap?: () => void;
  publishingMap?: boolean;
  publishResult?: string | null;
  onStartGame: () => void;
}

const HERO_BG_URL = '/src/assets/images/aetherknight_hero_bg_1796748597484.jpg';
const LOGO_URL = '/ui/home-logo.webp';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  authLoading,
  authBusy,
  authError,
  authDomainStatus,
  saveStatus = 'idle',
  lastSavedAt = null,
  saveErrorMessage = null,
  mapData,
  mapSource,
  preloadPct,
  preloadLabel,
  preloadLoadedMb = 0,
  preloadTotalMb = 0,
  patchTelemetry,
  bootError = null,
  onRetryBoot,
  onForceRepatch,
  isReady,
  mapPreparing = false,
  playerSave,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onSignOut,
  onSyncSaveNow,
  onPublishMap,
  publishingMap = false,
  publishResult = null,
  onStartGame,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');

  const clampedPct = Math.max(0, Math.min(100, Math.round(preloadPct)));
  const activeMap = mapData ?? getFallbackWorldMap(playerSave?.lastMapId ?? 'village_stamina_v1');
  const sceneBackdropUrl =
    MAP_SCENE_IMAGES[activeMap.mapId] || MAP_SCENE_IMAGES[activeMap.biome] || HERO_BG_URL;

  const sourceLabel =
    mapSource === 'firebase'
      ? 'ซิงค์เรียลไทม์จาก Firebase'
      : mapSource === 'cache'
        ? 'แคชแผนที่พร้อมใช้งาน'
        : 'แผนที่มาตรฐานในเครื่อง';

  const savedLastMapName = playerSave
    ? getFallbackWorldMap(playerSave.lastMapId).name
    : activeMap.name;

  const expToNext = getXpRequiredForLevel(playerSave ? playerSave.level : 1);
  const expPct = playerSave
    ? Math.min(100, Math.round((playerSave.exp / Math.max(1, expToNext)) * 100))
    : 0;

  const completedFiles = patchTelemetry?.completedFiles ?? 0;
  const totalFiles = patchTelemetry?.totalFiles ?? 0;
  const speedMbps = patchTelemetry?.speedMbps ?? 0;
  const activeFileLabel = patchTelemetry?.activeFileLabel ?? null;
  const isCachedMode = Boolean(patchTelemetry?.isCachedMode);
  const isOverwriteMode = Boolean(patchTelemetry?.isOverwriteMode);

  const liveStatusText = !user
    ? 'กรุณาเข้าสู่ระบบ Firebase เพื่อตรวจสอบแพทช์และซิงค์ข้อมูลตัวละคร'
    : bootError
      ? `เกิดข้อผิดพลาดในการโหลดแพทช์: ${bootError}`
      : activeFileLabel && !isReady
        ? `กำลังโหลดและอัพเดทไฟล์: ${activeFileLabel}`
        : preloadLabel;

  const canPublish = isAdminEmail(user?.email);

  const handleSubmitEmailForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy || !emailInput.trim() || !passwordInput) return;
    if (authTab === 'login') {
      onSignInEmail(emailInput, passwordInput);
    } else {
      onRegisterEmail(emailInput, passwordInput, displayNameInput);
    }
  };

  return (
    <section
      aria-label="หน้าเข้าสู่ระบบและโหลดแพทช์เกม Aetherknight"
      className="fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col justify-between overflow-y-auto overflow-x-hidden bg-[#07090e] text-amber-50"
    >
      {/* Full-Bleed Scene Backdrop of Active Map */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,_#1e3a5f_0%,_#07090e_72%)]">
        {!heroImgFailed && (
          <img
            src={sceneBackdropUrl}
            alt={`ฉากแผนที่ ${activeMap.name}`}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-55"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070b] via-[#080a10]/60 to-[#05070b]/85" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.1)_0%,transparent_60%)]" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 flex w-full flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-8 sm:pt-4">
        <div className="flex min-w-0 items-center gap-2 text-xs text-amber-100/85 sm:text-sm">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              mapSource === 'firebase'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                : 'bg-amber-400'
            }`}
          />
          <CloudCheck className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
          <span className="truncate font-medium">
            {activeMap.name} · {sourceLabel}
          </span>
        </div>

        {/* Real-time Patch Mode Badge */}
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {!user ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-stone-950/75 px-2.5 py-1 text-amber-200">
              <KeyRound className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>รอเข้าสู่ระบบ Firebase</span>
            </span>
          ) : isOverwriteMode ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-950/75 px-2.5 py-1 text-sky-200">
              <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>อัพเดทแพทช์ทับไฟล์เดิม 100%</span>
            </span>
          ) : isCachedMode ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-950/75 px-2.5 py-1 text-emerald-200">
              <HardDrive className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
              <span>โหลดจากแคชแพทช์ล่าสุด</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-950/75 px-2.5 py-1 text-sky-200">
              <Download className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>ดาวน์โหลดแพทช์เข้าเครื่อง</span>
            </span>
          )}
        </div>
      </header>

      {/* Center Stage */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-md flex-col items-center px-4 py-2 text-center">
        <div className="flex shrink-0 flex-col items-center">
          {/* Game Crest Logo */}
          <div className="relative mb-2 flex justify-center sm:mb-3">
            {!logoImgFailed ? (
              <img
                src={LOGO_URL}
                alt="Aetherknight Game Crest Logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoImgFailed(true)}
                className="max-h-[clamp(70px,12dvh,118px)] w-[min(74vw,320px)] select-none object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.92)]"
              />
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl border-2 border-amber-300/75 bg-gradient-to-b from-amber-900/60 to-stone-950 shadow-[0_14px_38px_rgba(0,0,0,0.85)]">
                <Swords className="h-10 w-10 text-amber-300" aria-hidden="true" />
              </div>
            )}
          </div>

          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-sky-300/95">
            REALM OF KNIGHTS &amp; GODS
          </p>
          <h1 className="font-display mt-0.5 bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-[clamp(24px,4vw,40px)] font-black tracking-wider text-transparent drop-shadow-[0_6px_18px_rgba(0,0,0,0.9)]">
            AETHERKNIGHT
          </h1>
        </div>

        {/* Auth Loading */}
        {authLoading ? (
          <div className="knight-panel mt-3 flex w-full flex-col items-center gap-2 rounded-2xl p-6 text-sm text-amber-100">
            <Loader2 className="h-7 w-7 animate-spin text-amber-300" aria-hidden="true" />
            <span>กำลังตรวจสอบบัญชี Firebase ของคุณ...</span>
          </div>
        ) : !user ? (
          /* Firebase Auth Card (Must Login Before Patching) */
          <div className="knight-panel mt-3 w-full rounded-2xl p-4 text-left sm:p-5">
            {authDomainStatus?.checked && !authDomainStatus.authorized && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-400/45 bg-amber-950/60 p-2.5 text-[11px] text-amber-100">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  โดเมน <strong>{authDomainStatus.hostname}</strong> ยังไม่อยู่ใน Authorized domains ของโปรเจกต์{' '}
                  <strong>{authDomainStatus.projectId}</strong> (อาจเข้าสู่ระบบ Google ไม่สำเร็จจนกว่าจะเพิ่มโดเมนใน Firebase Console)
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={authBusy}
              className="knight-btn flex w-full items-center justify-center gap-2.5 rounded-xl border border-amber-200/70 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-4 py-2.5 text-sm font-extrabold text-stone-950 shadow-lg hover:brightness-105 disabled:opacity-60"
            >
              {authBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="h-4 w-4" aria-hidden="true" />
              )}
              <span>เข้าสู่ระบบด้วย Google</span>
            </button>

            <div className="my-3 flex items-center gap-2 text-[11px] text-amber-200/60">
              <div className="h-px flex-1 bg-amber-300/20" />
              <span>หรือเข้าสู่ระบบด้วยอีเมล</span>
              <div className="h-px flex-1 bg-amber-300/20" />
            </div>

            {/* Login / Register Tabs */}
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl bg-black/40 p-1">
              <button
                type="button"
                onClick={() => setAuthTab('login')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                  authTab === 'login'
                    ? 'bg-amber-400/20 text-amber-200 border border-amber-300/40'
                    : 'text-amber-100/60 hover:text-amber-100'
                }`}
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>เข้าสู่ระบบ</span>
              </button>
              <button
                type="button"
                onClick={() => setAuthTab('register')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                  authTab === 'register'
                    ? 'bg-sky-400/20 text-sky-200 border border-sky-300/40'
                    : 'text-amber-100/60 hover:text-amber-100'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>สมัครสมาชิก</span>
              </button>
            </div>

            <form onSubmit={handleSubmitEmailForm} className="space-y-2">
              {authTab === 'register' && (
                <input
                  type="text"
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder="ชื่อตัวละคร (เช่น อัศวินแสง)"
                  maxLength={32}
                  className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
                />
              )}
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="อีเมล"
                autoComplete="email"
                className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
              />
              <input
                type="password"
                required
                minLength={6}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)"
                autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                className="w-full rounded-lg border border-amber-300/25 bg-black/45 px-3 py-2 text-xs text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300/70"
              />

              {authError && (
                <p className="rounded-lg border border-rose-400/40 bg-rose-950/60 px-2.5 py-1.5 text-[11px] font-medium text-rose-200">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="knight-btn w-full rounded-xl border border-sky-300/50 bg-gradient-to-b from-sky-500 to-blue-700 py-2 text-xs font-extrabold text-white shadow hover:brightness-110 disabled:opacity-60"
              >
                {authBusy
                  ? 'กำลังดำเนินการ...'
                  : authTab === 'login'
                    ? 'เข้าสู่ระบบและโหลดแพทช์เกม'
                    : 'สมัครสมาชิกและเข้าสู่หน้าโหลดแพทช์'}
              </button>
            </form>
          </div>
        ) : (
          /* Authenticated Knight Card + Post-Login Patch Download Screen */
          <div className="mt-3 flex w-full max-w-md flex-col items-center">
            <div className="knight-panel w-full rounded-2xl p-4 text-left sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={playerSave?.displayName || 'รูปโปรไฟล์'}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 shrink-0 rounded-full border border-emerald-400/60 object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-950/60">
                      <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-amber-100 sm:text-base">
                      {playerSave?.displayName || user.displayName || 'อัศวินแห่งเอเธอร์'}
                    </p>
                    <p className="truncate text-[11px] text-amber-200/75">
                      {user.email || 'บัญชี Firebase'} · ดินแดน: {savedLastMapName}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span className="font-display text-lg font-black text-amber-300 tabular-nums">
                    Lv.{playerSave?.level ?? 1}
                  </span>
                </div>
              </div>

              {/* EXP Bar */}
              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between text-[11px] text-amber-100/75 tabular-nums">
                  <span>ค่าประสบการณ์ (EXP)</span>
                  <span>
                    {playerSave?.exp ?? 0} / {expToNext} ({expPct}%)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-[width] duration-300"
                    style={{ width: `${expPct}%` }}
                  />
                </div>
              </div>

              {/* Player Statistics Grid */}
              <div className="mt-3 grid grid-cols-4 gap-2 border-t border-amber-300/15 pt-3 text-center">
                <div>
                  <div className="text-[10.5px] text-amber-200/65">มอนสเตอร์</div>
                  <div className="font-display mt-0.5 text-sm font-bold text-amber-100 tabular-nums sm:text-base">
                    {playerSave?.monstersSlain ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-amber-200/65">บอส</div>
                  <div className="font-display mt-0.5 text-sm font-bold text-rose-300 tabular-nums sm:text-base">
                    {playerSave?.bossesSlain ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-amber-200/65">ดาเมจสูงสุด</div>
                  <div className="font-display mt-0.5 text-sm font-bold text-sky-300 tabular-nums sm:text-base">
                    {playerSave?.highestDamage ?? 0}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-amber-200/65">เหรียญทอง</div>
                  <div className="font-display mt-0.5 text-sm font-bold text-amber-300 tabular-nums sm:text-base">
                    {(playerSave?.gold ?? 0).toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Cloud Save Status + Account Controls */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/15 pt-2.5 text-[11px]">
                <span
                  className={
                    saveStatus === 'error'
                      ? 'text-rose-300'
                      : saveStatus === 'saving'
                        ? 'text-sky-300'
                        : 'text-emerald-300'
                  }
                >
                  {saveStatus === 'error'
                    ? saveErrorMessage || 'ซิงค์เซฟไม่สำเร็จ'
                    : saveStatus === 'saving'
                      ? 'กำลังซิงค์เซฟขึ้น Firebase...'
                      : lastSavedAt
                        ? `ซิงค์เซฟล่าสุด ${new Date(lastSavedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`
                        : 'เชื่อมต่อ Firebase Save พร้อมแล้ว'}
                </span>

                <div className="flex items-center gap-1.5">
                  {onSyncSaveNow && (
                    <button
                      type="button"
                      onClick={onSyncSaveNow}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-950/60 px-2 py-1 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-900/70"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>ซิงค์เซฟ</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    disabled={authBusy}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-rose-950/55 px-2 py-1 text-[10.5px] font-semibold text-rose-200 hover:bg-rose-900/70 disabled:opacity-50"
                  >
                    <LogOut className="h-3 w-3" aria-hidden="true" />
                    <span>ออกจากระบบ</span>
                  </button>
                </div>
              </div>

              {canPublish && onPublishMap && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/10 pt-2 text-[10.5px]">
                  <button
                    type="button"
                    onClick={onPublishMap}
                    disabled={publishingMap}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300/40 bg-amber-950/60 px-2.5 py-1 font-bold text-amber-200 hover:bg-amber-900/70 disabled:opacity-50"
                  >
                    {publishingMap ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>ซิงค์ 4 แมพขึ้น Firebase</span>
                  </button>
                  {publishResult && (
                    <span className="truncate text-emerald-300">{publishResult}</span>
                  )}
                </div>
              )}
            </div>

            {bootError ? (
              <button
                type="button"
                onClick={onRetryBoot}
                className="knight-btn mt-4 inline-flex min-w-[240px] items-center justify-center gap-2.5 rounded-2xl border-2 border-rose-300/80 bg-gradient-to-b from-rose-500 to-rose-700 px-8 py-3 text-sm font-extrabold text-white shadow-[0_10px_28px_rgba(244,63,94,0.38)] hover:brightness-110 sm:text-base"
              >
                <RefreshCw className="h-5 w-5" aria-hidden="true" />
                <span>โหลดแพทช์ใหม่อีกครั้ง</span>
              </button>
            ) : (
              <div className="mt-4 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={!isReady}
                  className="knight-btn inline-flex min-w-[230px] items-center justify-center gap-3 rounded-2xl border-2 border-amber-200/85 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-8 py-3 text-base font-extrabold tracking-wide text-stone-950 shadow-[0_10px_28px_rgba(245,158,11,0.42)] hover:brightness-105 disabled:cursor-wait disabled:opacity-65 whitespace-nowrap sm:min-w-[260px] sm:px-10 sm:py-3.5 sm:text-lg"
                >
                  {!isReady ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin text-stone-900" aria-hidden="true" />
                      <span className="tabular-nums">
                        {mapPreparing
                          ? 'กำลังเตรียมแผนที่...'
                          : preloadTotalMb > 0
                            ? `โหลดแพทช์ ${preloadLoadedMb.toFixed(1)} / ${preloadTotalMb.toFixed(1)} MB (${clampedPct}%)`
                            : `กำลังโหลดแพทช์ ${clampedPct}%`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Swords className="h-5 w-5 text-stone-950" aria-hidden="true" />
                      <span>เข้าสู่เกม</span>
                    </>
                  )}
                </button>

                {isReady && onForceRepatch && (
                  <button
                    type="button"
                    onClick={onForceRepatch}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300/30 bg-stone-950/65 px-3 py-1 text-[11px] font-semibold text-sky-200/90 hover:border-sky-300/60 hover:bg-sky-950/65"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>โหลดแพทช์ทับไฟล์เดิมทั้งหมด (100%)</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Real-Time Patch Progress */}
      <footer className="relative z-10 w-full px-4 pt-2 pb-3 sm:px-8 sm:pb-4">
        <div className="mx-auto max-w-5xl rounded-xl border border-amber-400/20 bg-stone-950/75 px-3.5 py-2.5">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100/90 sm:text-xs">
            <span className="min-w-0 truncate font-semibold">
              {activeMap.name} · {MAP_BIOME_LABELS[activeMap.biome]} —{' '}
              <span className={bootError ? 'text-rose-300' : 'text-sky-200'}>
                {liveStatusText}
              </span>
            </span>
            {user && (
              <span className="font-display shrink-0 font-bold text-amber-300 tabular-nums">
                {totalFiles > 0 && `ไฟล์ ${completedFiles}/${totalFiles} · `}
                {preloadTotalMb > 0 && `${preloadLoadedMb.toFixed(1)}/${preloadTotalMb.toFixed(1)} MB`}
                {speedMbps > 0.05 && !isCachedMode ? ` · ${speedMbps.toFixed(1)} MB/s` : ''}
                {` · ${clampedPct}%`}
              </span>
            )}
          </div>

          <div
            role="progressbar"
            aria-valuenow={user ? clampedPct : 0}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="ความคืบหน้าการดาวน์โหลดและอัพเดทแพทช์แบบเรียลไทม์"
            className="h-2 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-150 ease-out ${
                bootError
                  ? 'bg-rose-500'
                  : isCachedMode && !isOverwriteMode
                    ? 'bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-400'
                    : 'bg-gradient-to-r from-sky-400 via-amber-300 to-amber-500'
              }`}
              style={{ width: `${user ? clampedPct : 0}%` }}
            />
          </div>

          <div className="mt-1.5 flex items-center gap-1.5 text-[10.5px] font-medium text-amber-200/85 sm:text-[11px]">
            <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
            <span>
              หมายเหตุ: ระบบจะตรวจสอบและอัพเดทแพทช์ทับไฟล์เดิม 100% ทันทีหลังเข้าสู่ระบบ Firebase (ครั้งถัดไปเปิดจากแคชในเครื่องได้ทันที)
            </span>
          </div>
        </div>
      </footer>
    </section>
  );
};
