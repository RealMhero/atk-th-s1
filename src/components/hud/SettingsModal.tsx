import React, { useEffect } from 'react';
import {
  LogOut,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { FPS_OPTIONS, type GameSettings, type QualityLevel } from '../../game/settings';
import { OrnateModalFrame } from './OrnateModalFrame';

const QUALITY_OPTIONS: ReadonlyArray<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'ต่ำ' },
  { id: 'medium', label: 'กลาง' },
  { id: 'high', label: 'สูง' },
];

interface SettingsModalProps {
  zoomMultiplier: number;
  muted: boolean;
  isFullscreen: boolean;
  settings: GameSettings;
  onClose: () => void;
  onSettingsChange: (next: GameSettings) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSignOut: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = React.memo(({
  zoomMultiplier,
  muted,
  isFullscreen,
  settings,
  onClose,
  onSettingsChange,
  onZoomStep,
  onSetZoom,
  onToggleMute,
  onToggleFullscreen,
  onSignOut,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cycleZoomStep = () => {
    if (zoomMultiplier < 0.8) onSetZoom(1.0);
    else if (zoomMultiplier < 1.7) onSetZoom(2.0);
    else if (zoomMultiplier < 2.8) onSetZoom(3.0);
    else if (zoomMultiplier < 4.5) onSetZoom(5.0);
    else onSetZoom(0.6);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="settings-heading" className="w-[min(95vw,540px)]">
        <OrnateModalFrame
          title="ตั้งค่าเกม"
          headingId="settings-heading"
          onClose={onClose}
          className="w-full"
          bodyClassName="max-h-[72dvh] overflow-y-auto"
        >
          <div className="grid grid-cols-1 gap-3 landscape:grid-cols-2 sm:grid-cols-2">
            {/* Left Column: Camera, Sound/Fullscreen, Quality & Sign Out */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-200">มุมกล้อง (ซูม ×5)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onZoomStep(-0.5)}
                    aria-label="ซูมเข้า"
                    className="knight-btn flex h-8 w-8 items-center justify-center rounded border border-amber-500/35 bg-black/45 text-amber-200 hover:border-amber-300"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleZoomStep}
                    aria-label="ระดับซูม"
                    className="knight-btn flex h-8 min-w-[3rem] items-center justify-center rounded border border-amber-500/45 bg-black/55 px-2 text-[11px] font-bold text-amber-200 tabular-nums hover:border-amber-300"
                  >
                    <span className="font-display">{zoomMultiplier.toFixed(1)}×</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onZoomStep(0.5)}
                    aria-label="ซูมออก"
                    className="knight-btn flex h-8 w-8 items-center justify-center rounded border border-amber-500/35 bg-black/45 text-amber-200 hover:border-amber-300"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={!muted}
                  className={`knight-btn flex flex-col items-center justify-center gap-0.5 rounded-md border py-1.5 text-[10px] font-semibold ${
                    !muted
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      : 'border-amber-500/25 bg-black/40 text-stone-400'
                  }`}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span>{muted ? 'ปิดเสียง' : 'เสียง'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className={`knight-btn flex flex-col items-center justify-center gap-0.5 rounded-md border py-1.5 text-[10px] font-semibold ${
                    isFullscreen
                      ? 'border-amber-300/75 bg-amber-400/20 text-amber-100'
                      : 'border-amber-500/35 bg-black/45 text-amber-200'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>เต็มจอ</span>
                </button>
              </div>

              {/* Quality (Effects & Grass) */}
              <div className="border-t border-amber-500/25 pt-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-200">คุณภาพของเกม</span>
                  <span className="text-[10px] text-amber-200/70">ต่ำปิดหญ้า · เอฟเฟค</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active = settings.quality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, quality: opt.id })}
                        aria-pressed={active}
                        className={`knight-btn rounded-md border py-1.5 text-xs font-bold ${
                          active
                            ? 'border-amber-200 bg-gradient-to-b from-amber-300 via-amber-400 to-amber-600 text-stone-950 shadow'
                            : 'border-amber-500/35 bg-black/45 text-amber-200/85 hover:border-amber-300/70'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Logout Button */}
              <div className="border-t border-amber-500/25 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="knight-btn flex w-full items-center justify-center gap-2 rounded-lg border border-rose-400/55 bg-rose-950/65 px-3 py-2 text-xs font-extrabold text-rose-100 hover:border-rose-300 hover:bg-rose-900/70"
                >
                  <LogOut className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
            </div>

            {/* Right Column: Target FPS + Performance Toggles */}
            <div className="space-y-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-200">เฟรมเรทของเกม</span>
                  <span className="font-display text-[10px] font-bold text-amber-300 tabular-nums">
                    {settings.targetFps === 'max' ? 'สูงสุด (Auto)' : `${settings.targetFps} FPS`}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {FPS_OPTIONS.map((fps) => {
                    const active = settings.targetFps === fps;
                    return (
                      <button
                        key={fps}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, targetFps: fps })}
                        aria-pressed={active}
                        className={`font-display knight-btn rounded-md border py-1 text-xs font-bold tabular-nums ${
                          active
                            ? 'border-sky-200 bg-gradient-to-b from-sky-300 via-cyan-400 to-sky-600 text-stone-950 shadow'
                            : 'border-amber-500/35 bg-black/45 text-amber-200/85 hover:border-sky-300/70'
                        }`}
                      >
                        {fps === 'max' ? 'สูงสุด' : fps}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5 border-t border-amber-500/25 pt-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!settings.hdrEnabled}
                  onClick={() => onSettingsChange({ ...settings, hdrEnabled: !settings.hdrEnabled })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิด HDR</div>
                    <div className="text-[10px] text-amber-200/70">ลดภาระแสง Bloom</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      !settings.hdrEnabled
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        !settings.hdrEnabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.freezeScenery}
                  onClick={() => onSettingsChange({ ...settings, freezeScenery: !settings.freezeScenery })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิดการเคลื่อนไหวของฉาก</div>
                    <div className="text-[10px] text-amber-200/70">หยุดหญ้า ต้นไม้ เมฆ</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.freezeScenery
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.freezeScenery ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showProfiler}
                  onClick={() => onSettingsChange({ ...settings, showProfiler: !settings.showProfiler })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">เครื่องมือวัดสเปค 3D (Profiler)</div>
                    <div className="text-[10px] text-amber-200/70">Draw Call · Polygon · LOD หญ้า</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.showProfiler
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.showProfiler ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>
          </div>
        </OrnateModalFrame>
      </div>
    </div>
  );
});
