import React, { useEffect, useState } from 'react';
import {
  CloudCheck,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  Lock,
  ShieldCheck,
  Swords,
  UploadCloud,
  UserPlus,
  User as UserIcon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { FirebaseAuthDomainStatus } from '../firebase/client';
import type { MapLoadSource } from '../firebase/mapService';
import {
  getFallbackWorldMap,
  MAP_BIOME_LABELS,
  MAP_SCENE_IMAGES,
  type PlayerSaveData,
  type WorldMapData,
} from '../game/mapData';
import { getXpRequiredForLevel } from '../game/progression';

interface HomeScreenProps {
  mapData: WorldMapData | null;
  mapSource: MapLoadSource | null;
  preloadPct: number;
  preloadLabel: string;
  isReady: boolean;
  mapPreparing?: boolean;
  user: User | null;
  isAdminUser: boolean;
  authBusy: boolean;
  authError: string | null;
  authDomainStatus?: FirebaseAuthDomainStatus | null;
  syncBusy: boolean;
  syncFeedback: string | null;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  lastSavedAt: number | null;
  saveError: string | null;
  dbPermissionBlocked?: boolean;
  useRealtimeDb?: boolean;
  rtdbConnected?: boolean;
  playerSave: PlayerSaveData | null;
  onStartGame: () => void;
  onSignInGoogle: () => void;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<void>;
  onSignOut: () => void;
  onPublishMap: () => void;
  onSaveNow: () => void;
}

const HERO_BG_URL = '/src/assets/images/aetherknight_hero_bg_1796748597484.jpg';
const LOGO_URL = '/src/assets/images/aetherknight_logo_1796748595418.jpg';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  mapData,
  mapSource,
  preloadPct,
  preloadLabel,
  isReady,
  mapPreparing = false,
  user,
  isAdminUser,
  authBusy,
  authError,
  authDomainStatus = null,
  syncBusy,
  syncFeedback,
  saveStatus,
  lastSavedAt,
  saveError,
  dbPermissionBlocked = false,
  useRealtimeDb = false,
  rtdbConnected = false,
  playerSave,
  onStartGame,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onSignOut,
  onPublishMap,
  onSaveNow,
}) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [showEmailAuth, setShowEmailAuth] = useState(false);
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [user?.uid, user?.photoURL]);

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

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalValidationError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalValidationError('กรุณากรอกอีเมลให้ถูกต้อง');
      return;
    }
    if (password.length < 6) {
      setLocalValidationError('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (authTab === 'register') {
      if (!displayName.trim()) {
        setLocalValidationError('กรุณาตั้งชื่ออัศวินของคุณ');
        return;
      }
      if (password !== confirmPassword) {
        setLocalValidationError('รหัสผ่านยืนยันไม่ตรงกัน');
        return;
      }
      await onRegisterEmail(trimmedEmail, password, displayName.trim());
    } else {
      await onSignInEmail(trimmedEmail, password);
    }
  };

  const displayedAuthError = localValidationError || authError;

  return (
    <section
      aria-label="หน้าแรกเกม Aetherknight"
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
      <header className="relative z-10 flex w-full items-center justify-between gap-4 px-4 pt-3 sm:px-8 sm:pt-4">
        <div className="flex min-w-0 items-center gap-2 text-xs text-amber-100/85 sm:text-sm">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              (useRealtimeDb ? rtdbConnected : mapSource === 'firebase')
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                : 'bg-amber-400'
            }`}
          />
          <CloudCheck className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
          <span className="truncate font-medium">
            {activeMap.name} · {useRealtimeDb && rtdbConnected ? 'Realtime DB สด' : sourceLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isAdminUser && (
            <button
              type="button"
              onClick={onPublishMap}
              disabled={syncBusy || !mapData}
              className="knight-btn inline-flex items-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-950/85 px-3 py-1.5 text-xs font-semibold text-sky-100 hover:border-sky-200 disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:py-2 sm:text-sm"
            >
              {syncBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <UploadCloud className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              )}
              <span>ซิงค์ 4 แมพขึ้น Firebase</span>
            </button>
          )}

          {user && (
            <button
              type="button"
              onClick={onSignOut}
              disabled={authBusy}
              className="knight-btn inline-flex items-center gap-1.5 rounded-xl border border-amber-300/45 bg-stone-950/85 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:border-amber-200 whitespace-nowrap sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <LogOut className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>ออกจากระบบ</span>
            </button>
          )}
        </div>
      </header>

      {/* Center Stage: Portrait-first Login Gate OR Player Stats + Start CTA */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-md flex-col items-center px-4 py-2 text-center">
        <div className="flex shrink-0 flex-col items-center">
          {/* Game Crest Logo */}
          <div className="relative mb-2 sm:mb-3">
            <div className="pointer-events-none absolute -inset-2 rounded-3xl bg-gradient-to-b from-amber-400/25 via-sky-400/15 to-transparent blur-md" />
            <div className="relative h-20 w-20 overflow-hidden rounded-2xl border-2 border-amber-300/75 bg-gradient-to-b from-stone-900 to-stone-950 shadow-[0_14px_38px_rgba(0,0,0,0.85)] sm:h-24 sm:w-24">
              {!logoImgFailed ? (
                <img
                  src={LOGO_URL}
                  alt="Aetherknight Game Crest Logo"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-b from-amber-900/60 to-stone-950">
                  <Swords className="h-10 w-10 text-amber-300" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>

          {/* Title Lockup */}
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-sky-300/95">
            REALM OF KNIGHTS &amp; GODS
          </p>
          <h1 className="font-display mt-0.5 bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-[clamp(24px,4vw,42px)] font-black tracking-wider text-transparent drop-shadow-[0_6px_18px_rgba(0,0,0,0.9)]">
            AETHERKNIGHT
          </h1>
        </div>

        {!user ? (
          /* Login / Register Gate Required Before Entering Game */
          <div className="knight-panel mt-3 w-full max-w-md rounded-2xl p-4 text-left sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-amber-100/85 sm:text-sm">
                เข้าสู่ระบบเพื่อบันทึกเลเวลและเล่นออนไลน์
              </p>
            </div>

            <button
              type="button"
              onClick={onSignInGoogle}
              disabled={authBusy}
              className="knight-btn flex w-full items-center justify-center gap-2.5 rounded-xl border border-amber-200/80 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-4 py-3 text-sm font-extrabold text-stone-950 shadow-lg hover:brightness-105 disabled:opacity-60"
            >
              {authBusy ? (
                <Loader2 className="h-4 w-4 animate-spin text-stone-950" aria-hidden="true" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.1 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
              )}
              <span>เข้าสู่ระบบด้วย Google</span>
            </button>

            {displayedAuthError && !showEmailAuth && (
              <p role="alert" className="mt-2.5 text-xs font-medium leading-relaxed text-rose-300">
                {displayedAuthError}
              </p>
            )}

            <div className="my-3 flex items-center gap-3 text-[11px] text-amber-200/55">
              <div className="h-px flex-1 bg-amber-300/20" />
              <button
                type="button"
                onClick={() => {
                  setShowEmailAuth((prev) => !prev);
                  setLocalValidationError(null);
                }}
                className="font-medium text-amber-200/80 transition-colors hover:text-amber-100"
              >
                {showEmailAuth ? 'ซ่อนแบบฟอร์มอีเมล' : 'หรือเข้าสู่ระบบด้วยอีเมล'}
              </button>
              <div className="h-px flex-1 bg-amber-300/20" />
            </div>

            {showEmailAuth && (
              <>
                {/* Segmented Login / Register Tabs */}
                <div
                  role="tablist"
                  aria-label="เลือกรูปแบบบัญชี"
                  className="mb-3 grid grid-cols-2 gap-1 rounded-xl border border-amber-400/20 bg-black/50 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'login'}
                    onClick={() => {
                      setAuthTab('login');
                      setLocalValidationError(null);
                    }}
                    className={`rounded-lg py-2 text-xs font-bold transition-colors sm:text-sm whitespace-nowrap ${
                      authTab === 'login'
                        ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 shadow'
                        : 'text-amber-100/75 hover:text-amber-100'
                    }`}
                  >
                    เข้าสู่ระบบ
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'register'}
                    onClick={() => {
                      setAuthTab('register');
                      setLocalValidationError(null);
                    }}
                    className={`rounded-lg py-2 text-xs font-bold transition-colors sm:text-sm whitespace-nowrap ${
                      authTab === 'register'
                        ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-stone-950 shadow'
                        : 'text-amber-100/75 hover:text-amber-100'
                    }`}
                  >
                    สมัครสมาชิก
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="space-y-2.5">
                  {authTab === 'register' && (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-amber-200/85">
                        ชื่ออัศวินในเกม
                      </span>
                      <div className="relative flex items-center">
                        <UserIcon className="pointer-events-none absolute left-3 h-4 w-4 text-amber-300/70" />
                        <input
                          type="text"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          maxLength={48}
                          placeholder="เช่น SirArthur"
                          required
                          className="w-full rounded-xl border border-amber-400/30 bg-black/55 py-2 pr-3 pl-9 text-sm text-amber-50 placeholder:text-amber-200/35 focus:border-amber-300 focus:outline-none"
                        />
                      </div>
                    </label>
                  )}

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-amber-200/85">อีเมล</span>
                    <div className="relative flex items-center">
                      <Mail className="pointer-events-none absolute left-3 h-4 w-4 text-amber-300/70" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        autoComplete="email"
                        required
                        className="w-full rounded-xl border border-amber-400/30 bg-black/55 py-2 pr-3 pl-9 text-sm text-amber-50 placeholder:text-amber-200/35 focus:border-amber-300 focus:outline-none"
                      />
                    </div>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-amber-200/85">รหัสผ่าน</span>
                    <div className="relative flex items-center">
                      <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-amber-300/70" />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="อย่างน้อย 6 ตัวอักษร"
                        autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        className="w-full rounded-xl border border-amber-400/30 bg-black/55 py-2 pr-3 pl-9 text-sm text-amber-50 placeholder:text-amber-200/35 focus:border-amber-300 focus:outline-none"
                      />
                    </div>
                  </label>

                  {authTab === 'register' && (
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-amber-200/85">
                        ยืนยันรหัสผ่าน
                      </span>
                      <div className="relative flex items-center">
                        <Lock className="pointer-events-none absolute left-3 h-4 w-4 text-amber-300/70" />
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="กรอกรหัสผ่านอีกครั้ง"
                          autoComplete="new-password"
                          required
                          minLength={6}
                          className="w-full rounded-xl border border-amber-400/30 bg-black/55 py-2 pr-3 pl-9 text-sm text-amber-50 placeholder:text-amber-200/35 focus:border-amber-300 focus:outline-none"
                        />
                      </div>
                    </label>
                  )}

                  {displayedAuthError && (
                    <p role="alert" className="text-xs font-medium leading-relaxed text-rose-300">
                      {displayedAuthError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="knight-btn flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300/50 bg-stone-900/90 px-4 py-2.5 text-sm font-bold text-amber-100 hover:border-amber-200 disabled:opacity-60"
                  >
                    {authBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : authTab === 'register' ? (
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <LogIn className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>
                      {authTab === 'register' ? 'สมัครสมาชิกและเข้าสู่เกม' : 'เข้าสู่ระบบด้วยอีเมล'}
                    </span>
                  </button>
                </form>
              </>
            )}

            {authDomainStatus?.checked && !authDomainStatus.authorized && (
              <p
                role="status"
                className="mt-2.5 rounded-lg border border-amber-400/35 bg-amber-950/60 px-3 py-2 text-[11px] leading-relaxed text-amber-200/90"
              >
                หมายเหตุ: โดเมน <span className="font-mono text-amber-100">{authDomainStatus.hostname}</span> ยังไม่อยู่ใน Authorized domains ของ Firebase ({authDomainStatus.projectId}) — กรุณาเพิ่มโดเมนนี้ใน Firebase Console &gt; Authentication &gt; Settings &gt; Authorized domains เพื่อให้ปุ่ม Google ทำงานได้
              </p>
            )}
          </div>
        ) : (
          /* Authenticated Knight Profile & Live Real-Time Stats + Start Game CTA */
          <div className="mt-3 flex w-full max-w-md flex-col items-center">
            <div className="knight-panel w-full rounded-2xl p-4 text-left sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  {user.photoURL && !avatarImgFailed ? (
                    <img
                      src={user.photoURL}
                      alt={playerSave?.displayName || user.displayName || 'Knight Avatar'}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarImgFailed(true)}
                      className="h-9 w-9 shrink-0 rounded-full border border-amber-300/70 object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-400/50 bg-emerald-950/60">
                      <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-amber-100 sm:text-base">
                      {playerSave?.displayName || user.displayName || user.email}
                    </p>
                    <p className="truncate text-[11px] text-amber-200/75">
                      {user.email ? `${user.email} · ` : ''}ดินแดน: {savedLastMapName}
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

              {/* Live Player Statistics Grid */}
              <div className="mt-3.5 grid grid-cols-4 gap-2 border-t border-amber-300/15 pt-3 text-center">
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

              {/* Real-time Cloud Save Sync Footer */}
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-amber-300/15 pt-2.5 text-[11px]">
                <span
                  className={`truncate font-medium ${
                    saveStatus === 'error'
                      ? 'text-rose-300'
                      : saveStatus === 'saving'
                        ? 'text-sky-200'
                        : 'text-emerald-300/90'
                  }`}
                >
                  {saveStatus === 'saving'
                    ? 'กำลังบันทึกข้อมูลผู้เล่นขึ้น Firebase...'
                    : saveStatus === 'error'
                      ? saveError || 'เกิดข้อผิดพลาดในการซิงค์ข้อมูล'
                      : lastSavedAt
                        ? `ซิงค์ข้อมูลทั้งหมดขึ้น Firebase แล้ว (${new Date(lastSavedAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })})`
                        : 'เชื่อมต่อเซฟข้อมูลผู้เล่นบน Firebase พร้อมใช้งาน'}
                </span>
                <button
                  type="button"
                  onClick={onSaveNow}
                  disabled={!isReady || saveStatus === 'saving'}
                  className="knight-btn shrink-0 rounded-lg border border-sky-300/40 bg-sky-950/70 px-2.5 py-1 text-[10.5px] font-bold text-sky-100 hover:border-sky-200 disabled:opacity-50"
                >
                  ซิงค์เซฟ
                </button>
              </div>

              {dbPermissionBlocked && useRealtimeDb && (
                <div className="mt-2.5 rounded-xl border border-amber-400/40 bg-amber-950/55 p-2.5 text-[11px] leading-relaxed text-amber-100/90">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-amber-200">
                      ฐานข้อมูล Realtime Database ยังล็อกสิทธิ์ (เล่นต่อและเซฟในเครื่องได้ระหว่างนี้)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const rulesJson = JSON.stringify(
                          {
                            rules: {
                              '.read': false,
                              '.write': false,
                              worldMaps: {
                                $mapId: {
                                  '.read': true,
                                  '.write':
                                    "auth != null && auth.token.email_verified == true && (auth.token.email == 'lifeslow34@gmail.com' || auth.token.email == 'aomhaha502022@gmail.com' || auth.token.email == 'ghostm.slowlife4@gmail.com' || auth.token.email == 'sova2519@gmail.com' || root.child('admins').child(auth.uid).exists())",
                                },
                              },
                              playerSaves: {
                                $userId: {
                                  '.read': 'auth != null && auth.uid == $userId',
                                  '.write': 'auth != null && auth.uid == $userId',
                                },
                              },
                            },
                          },
                          null,
                          2,
                        );
                        void navigator.clipboard?.writeText(rulesJson).then(() => {
                          setRulesCopied(true);
                          setTimeout(() => setRulesCopied(false), 2500);
                        });
                      }}
                      className="knight-btn shrink-0 rounded-lg border border-amber-300/50 bg-amber-900/70 px-2 py-1 text-[10.5px] font-bold text-amber-100 hover:border-amber-200"
                    >
                      {rulesCopied ? 'คัดลอกแล้ว' : 'คัดลอก Rules'}
                    </button>
                  </div>
                  <p className="mt-1 text-[10.5px] text-amber-200/80">
                    เปิด Firebase Console &gt; Realtime Database &gt; Rules วางโค้ดแล้วกด Publish จากนั้นกดปุ่ม ซิงค์เซฟ
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onStartGame}
              disabled={!isReady}
              className="knight-btn mt-4 inline-flex min-w-[230px] items-center justify-center gap-3 rounded-2xl border-2 border-amber-200/85 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 px-8 py-3 text-base font-extrabold tracking-wide text-stone-950 shadow-[0_10px_28px_rgba(245,158,11,0.42)] hover:brightness-105 disabled:cursor-wait disabled:opacity-65 whitespace-nowrap sm:min-w-[260px] sm:px-10 sm:py-3.5 sm:text-lg"
            >
              {!isReady ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-stone-900" aria-hidden="true" />
                  <span>{mapPreparing ? 'กำลังโหลดแผนที่บันทึก...' : 'กำลังโหลดแผนที่...'}</span>
                </>
              ) : (
                <>
                  <Swords className="h-5 w-5 text-stone-950" aria-hidden="true" />
                  <span>เข้าสู่เกม</span>
                </>
              )}
            </button>

            {syncFeedback && (
              <p className="mt-2 text-xs font-medium text-sky-200" role="status">
                {syncFeedback}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Steady Map Loading Line + File-Fetching Info */}
      <footer className="relative z-10 w-full px-4 pt-2 pb-3 sm:px-8 sm:pb-4">
        <div className="mx-auto max-w-5xl">
          <div className="mb-1.5 flex items-center justify-between gap-3 text-[11px] text-amber-100/85 sm:text-xs">
            <span className="truncate font-medium">
              {activeMap.name} · {MAP_BIOME_LABELS[activeMap.biome]} — {preloadLabel}
            </span>
            <span className="font-display shrink-0 font-bold text-amber-300 tabular-nums">
              {clampedPct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={clampedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="ความคืบหน้าการดึงไฟล์แผนที่และทรัพยากร"
            className="h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-amber-500 transition-[width] duration-300 ease-out"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>
      </footer>
    </section>
  );
};
