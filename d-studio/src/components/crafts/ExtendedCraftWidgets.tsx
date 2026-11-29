import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Package,
  Radio,
  Sparkles,
  Sprout,
  Truck,
  Wifi,
} from 'lucide-react';
import { FittedPluginStage } from './FittedPluginStage';

// ============================================================================
// 1. 赛博电子萌宠 (Cyber Companion Pet)
// ============================================================================

export type CyberPetSpecies = 'mochi' | 'pixel-bot' | 'shiba';
export type CyberPetMood = 'happy' | 'chill' | 'focus';

export interface CraftCyberPetWidgetProps {
  paused?: boolean;
  petName?: string;
  species?: CyberPetSpecies;
  mood?: CyberPetMood;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

const PET_MOOD_COPY: Record<CyberPetMood, { label: string; bubble: string }> = {
  happy: { label: '活力满格', bubble: '今天也要元气满满呀！' },
  chill: { label: '慵懒打盹', bubble: 'Zzz… 休息片刻再出发' },
  focus: { label: '专注陪伴', bubble: '已开启静音护航模式' },
};

export const CraftCyberPetWidget: React.FC<CraftCyberPetWidgetProps> = ({
  paused = false,
  petName = 'Mochi',
  species = 'mochi',
  mood = 'happy',
  accentColor = '#F472B6',
  className = '',
}) => {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => setTick((t) => (t + 1) % 60), 750);
    return () => window.clearInterval(timer);
  }, []);

  const isBlink = tick % 7 === 0;
  const bobOffset = mood === 'happy' ? (tick % 2 === 0 ? -2 : 1) : mood === 'chill' ? (tick % 2 === 0 ? 0 : 1) : -1;
  const energy = mood === 'happy' ? 92 : mood === 'focus' ? 84 : 68;
  const moodInfo = PET_MOOD_COPY[mood] || PET_MOOD_COPY.happy;

  return (
    <FittedPluginStage
      baseWidth={268}
      baseHeight={106}
      portraitBaseWidth={168}
      portraitBaseHeight={210}
      backgroundClassName="bg-[#0C0B16]"
      backgroundStyle={{
        backgroundImage: `radial-gradient(circle at 30% 50%, ${accentColor}16, transparent 65%)`,
      }}
      className={className}
    >
      {({ isPortrait }) => (
        <div
          className={`flex h-full w-full items-center justify-between text-slate-100 select-none ${
            isPortrait ? 'flex-col justify-center gap-3 px-3 py-4 text-center' : 'gap-3 px-3.5 py-2.5'
          }`}
        >
          {/* Animated Pet Avatar Stage */}
          <div
            className={`relative flex shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-900/80 ${
              isPortrait ? 'h-20 w-20' : 'h-[72px] w-[72px]'
            }`}
            style={{ boxShadow: `inset 0 0 18px ${accentColor}22` }}
          >
            <svg
              viewBox="0 0 64 64"
              className="h-[84%] w-[84%] transition-transform duration-300"
              style={{ transform: `translateY(${bobOffset}px)` }}
            >
              {species === 'pixel-bot' ? (
                <>
                  <line x1="32" y1="8" x2="32" y2="16" stroke={accentColor} strokeWidth="3" strokeLinecap="round" />
                  <circle cx="32" cy="7" r="3.5" fill={accentColor} />
                  <rect x="14" y="16" width="36" height="30" rx="8" fill="#1E293B" stroke={accentColor} strokeWidth="2.5" />
                  <rect x="20" y="24" width="24" height="14" rx="4" fill="#0F172A" />
                  {isBlink || mood === 'chill' ? (
                    <>
                      <line x1="24" y1="31" x2="29" y2="31" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
                      <line x1="35" y1="31" x2="40" y2="31" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
                    </>
                  ) : (
                    <>
                      <circle cx="26.5" cy="31" r="2.6" fill="#38BDF8" />
                      <circle cx="37.5" cy="31" r="2.6" fill="#38BDF8" />
                    </>
                  )}
                  <rect x="22" y="48" width="20" height="6" rx="3" fill="#334155" />
                </>
              ) : species === 'shiba' ? (
                <>
                  <polygon points="15,24 20,10 28,20" fill="#F59E0B" />
                  <polygon points="49,24 44,10 36,20" fill="#F59E0B" />
                  <ellipse cx="32" cy="34" rx="18" ry="15" fill="#FBBF24" />
                  <ellipse cx="32" cy="38" rx="13" ry="10" fill="#FEF3C7" />
                  {isBlink || mood === 'chill' ? (
                    <>
                      <path d="M22 31 Q25 33 28 31" stroke="#1E293B" strokeWidth="2.2" fill="none" strokeLinecap="round" />
                      <path d="M36 31 Q39 33 42 31" stroke="#1E293B" strokeWidth="2.2" fill="none" strokeLinecap="round" />
                    </>
                  ) : (
                    <>
                      <circle cx="25" cy="31" r="2.4" fill="#1E293B" />
                      <circle cx="39" cy="31" r="2.4" fill="#1E293B" />
                    </>
                  )}
                  <ellipse cx="32" cy="36" rx="3" ry="2" fill="#1E293B" />
                  <path d="M29 40 Q32 43 35 40" stroke="#1E293B" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <polygon points="16,24 20,10 27,19" fill={accentColor} />
                  <polygon points="48,24 44,10 37,19" fill={accentColor} />
                  <ellipse cx="32" cy="35" rx="18" ry="15" fill="#1F2937" stroke={accentColor} strokeWidth="2.2" />
                  <ellipse cx="22" cy="37" rx="3" ry="1.8" fill="#FB7185" opacity="0.55" />
                  <ellipse cx="42" cy="37" rx="3" ry="1.8" fill="#FB7185" opacity="0.55" />
                  {isBlink || mood === 'chill' ? (
                    <>
                      <line x1="22" y1="32" x2="27" y2="32" stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round" />
                      <line x1="37" y1="32" x2="42" y2="32" stroke="#F8FAFC" strokeWidth="2.2" strokeLinecap="round" />
                    </>
                  ) : (
                    <>
                      <circle cx="24.5" cy="32" r="2.5" fill="#F8FAFC" />
                      <circle cx="39.5" cy="32" r="2.5" fill="#F8FAFC" />
                    </>
                  )}
                  <path d="M29 37 Q32 40 35 37" stroke="#F8FAFC" strokeWidth="1.8" fill="none" strokeLinecap="round" />
                </>
              )}
            </svg>
          </div>

          {/* Pet Telemetry */}
          <div className={`min-w-0 ${isPortrait ? 'w-full' : 'flex-1'}`}>
            <div className={`flex items-center gap-1.5 ${isPortrait ? 'flex-col' : 'justify-between'}`}>
              <span className="truncate text-[14px] font-bold text-white">{petName || 'Mochi'}</span>
              <span className="shrink-0 font-mono-tabular text-[10px] font-semibold" style={{ color: accentColor }}>
                {moodInfo.label}
              </span>
            </div>
            <div className="mt-1 truncate text-[10.5px] text-slate-400">{moodInfo.bubble}</div>
            <div className="mt-2 flex items-center gap-2">
              <span className="shrink-0 font-mono-tabular text-[9.5px] text-slate-400">元气值</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${energy}%`, backgroundColor: accentColor }}
                />
              </div>
              <span className="shrink-0 font-mono-tabular text-[10px] font-bold text-slate-200">{energy}%</span>
            </div>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 2. 深夜暖炉篝火 (Ambient Campfire)
// ============================================================================

export interface CraftCampfireWidgetProps {
  flameIntensity?: 'low' | 'medium' | 'high';
  emberDensity?: 'low' | 'medium' | 'high';
  showSoundHint?: boolean;
  compact?: boolean;
  interactive?: boolean;
  paused?: boolean;
  className?: string;
}

export const CraftCampfireWidget: React.FC<CraftCampfireWidgetProps> = React.memo(({
  flameIntensity = 'medium',
  emberDensity = 'medium',
  showSoundHint = true,
  compact = false,
  interactive = true,
  paused = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d', { alpha: false }) || canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let disposed = false;
    let width = Math.max(120, (canvas.width = container.clientWidth || 260));
    let height = Math.max(70, (canvas.height = container.clientHeight || 120));

    const flameScale = flameIntensity === 'high' ? 1.25 : flameIntensity === 'low' ? 0.78 : 1.0;

    // Offscreen cache for radial glow backdrop and crossed wood logs
    const backdropCanvas = document.createElement('canvas');
    const buildBackdrop = () => {
      backdropCanvas.width = width;
      backdropCanvas.height = height;
      const bctx = backdropCanvas.getContext('2d', { alpha: false }) || backdropCanvas.getContext('2d');
      if (!bctx) return;

      bctx.fillStyle = '#09070B';
      bctx.fillRect(0, 0, width, height);

      const bg = bctx.createRadialGradient(
        width / 2,
        height * 0.72,
        Math.max(8, Math.min(width, height) * 0.04),
        width / 2,
        height * 0.7,
        Math.max(width, height) * 0.72
      );
      bg.addColorStop(0, 'rgba(249, 115, 22, 0.28)');
      bg.addColorStop(0.45, 'rgba(124, 45, 18, 0.16)');
      bg.addColorStop(1, '#09070B');
      bctx.fillStyle = bg;
      bctx.fillRect(0, 0, width, height);

      const cx = width / 2;
      const baseY = height * 0.82;
      const fSize = Math.min(width * 0.34, height * 0.44) * flameScale;
      const logDy = Math.max(3, fSize * 0.09);

      bctx.save();
      bctx.strokeStyle = '#451A03';
      bctx.lineWidth = Math.max(4, fSize * 0.18);
      bctx.lineCap = 'round';
      bctx.beginPath();
      bctx.moveTo(cx - fSize * 0.9, baseY + logDy);
      bctx.lineTo(cx + fSize * 0.85, baseY - logDy);
      bctx.stroke();
      bctx.beginPath();
      bctx.moveTo(cx + fSize * 0.9, baseY + logDy);
      bctx.lineTo(cx - fSize * 0.85, baseY - logDy);
      bctx.stroke();
      bctx.restore();
    };
    buildBackdrop();

    const updateSize = () => {
      if (!container) return;
      const nextW = Math.max(120, container.clientWidth);
      const nextH = Math.max(70, container.clientHeight);
      if (nextW !== width || nextH !== height) {
        width = canvas.width = nextW;
        height = canvas.height = nextH;
        buildBackdrop();
      }
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(container);

    const sparkCount = emberDensity === 'high' ? 28 : emberDensity === 'low' ? 10 : 18;
    const sparks = Array.from({ length: sparkCount }, () => ({
      x: width * (0.4 + Math.random() * 0.2),
      y: height * (0.55 + Math.random() * 0.25),
      vy: 0.4 + Math.random() * 1.1,
      vx: (Math.random() - 0.5) * 0.5,
      rSeed: Math.random(),
      life: Math.random(),
    }));

    const flameLayers = [
      { color: 'rgba(234, 88, 12, 0.85)', w: 0.78, h: 1.45, phase: 0 },
      { color: 'rgba(249, 115, 22, 0.92)', w: 0.56, h: 1.18, phase: 1.7 },
      { color: 'rgba(253, 224, 71, 0.95)', w: 0.34, h: 0.82, phase: 3.1 },
    ];

    let time = 0;
    let lastTs = 0;
    let lastFrameAt = 0;
    const minFrameMs = interactive ? 16 : 33;

    const renderFrame = (nowMs: number) => {
      if (disposed) return;

      if (!paused && typeof document !== 'undefined' && document.hidden) {
        lastTs = nowMs;
        animId = window.requestAnimationFrame(renderFrame);
        return;
      }

      if (!paused && lastFrameAt > 0 && nowMs - lastFrameAt < minFrameMs) {
        animId = window.requestAnimationFrame(renderFrame);
        return;
      }

      const dtSec = lastTs > 0 ? Math.min(0.08, Math.max(0.001, (nowMs - lastTs) / 1000)) : 1 / 60;
      const dtFactor = paused ? 0 : dtSec * 60;
      lastTs = nowMs;
      lastFrameAt = nowMs;
      time += 0.04 * dtFactor;

      // Blit static radial backdrop + wood logs
      ctx.drawImage(backdropCanvas, 0, 0);

      const cx = width / 2;
      const baseY = height * 0.82;
      const fSize = Math.min(width * 0.34, height * 0.44) * flameScale;

      // Flickering flame tongues
      for (const l of flameLayers) {
        const sway = Math.sin(time * 2.1 + l.phase) * (fSize * 0.14);
        const hBob = Math.cos(time * 2.6 + l.phase) * (fSize * 0.1);
        ctx.fillStyle = l.color;
        ctx.beginPath();
        ctx.moveTo(cx - fSize * l.w, baseY);
        ctx.quadraticCurveTo(
          cx - fSize * l.w * 0.8,
          baseY - fSize * l.h * 0.55,
          cx + sway,
          baseY - fSize * l.h + hBob
        );
        ctx.quadraticCurveTo(
          cx + fSize * l.w * 0.8,
          baseY - fSize * l.h * 0.55,
          cx + fSize * l.w,
          baseY
        );
        ctx.closePath();
        ctx.fill();
      }

      // Embers
      const speedScale = Math.max(0.7, height / 130);
      const minR = Math.max(1, fSize * 0.024);
      const spanR = Math.max(1.5, fSize * 0.042);
      ctx.fillStyle = '#FDBA74';
      for (const s of sparks) {
        if (!paused) {
          s.y -= s.vy * flameScale * speedScale * dtFactor;
          s.x += (s.vx + Math.sin(time * 2 + s.y * 0.05) * 0.28) * speedScale * dtFactor;
          s.life -= 0.012 * dtFactor;
          if (s.y < height * 0.08 || s.life <= 0) {
            s.x = cx + (Math.random() - 0.5) * fSize * 0.95;
            s.y = baseY - Math.random() * Math.max(8, fSize * 0.25);
            s.life = 0.7 + Math.random() * 0.3;
          }
        }
        ctx.globalAlpha = Math.max(0, Math.min(1, s.life));
        ctx.beginPath();
        ctx.arc(s.x, s.y, minR + s.rSeed * spanR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (!paused) {
        animId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame(performance.now());
    return () => {
      disposed = true;
      window.cancelAnimationFrame(animId);
      ro?.disconnect();
    };
  }, [flameIntensity, emberDensity, interactive, paused]);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden [container-type:size] select-none ${className}`}
    >
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div
        className="pointer-events-none absolute left-[3%] top-[4%] flex items-center text-amber-200/90"
        style={{ gap: 'clamp(4px, min(2.4cqmin, 1.4cqw), 12px)' }}
      >
        <Flame
          className="text-orange-400"
          style={{
            width: 'clamp(10px, min(8cqmin, 4.5cqw), 28px)',
            height: 'clamp(10px, min(8cqmin, 4.5cqw), 28px)',
          }}
        />
        <span
          className="font-semibold"
          style={{ fontSize: 'clamp(9px, min(7.2cqmin, 4cqw), 24px)' }}
        >
          深夜篝火
        </span>
      </div>
      {showSoundHint && !compact && (
        <div
          className="pointer-events-none absolute bottom-[4%] right-[3%] font-mono text-amber-300/70"
          style={{ fontSize: 'clamp(8px, min(5.6cqmin, 3.2cqw), 18px)' }}
        >
          壁炉白噪音 · 伴随氛围
        </div>
      )}
    </div>
  );
});

// ============================================================================
// 3. 微景观桌面盆栽 (Zen Bonsai Oasis)
// ============================================================================

export type BonsaiSpecies = 'pine' | 'succulent' | 'sakura';
export type BonsaiSunlight = 'warm' | 'cool' | 'mist';

export interface CraftBonsaiWidgetProps {
  species?: BonsaiSpecies;
  growthDays?: number;
  sunlightTone?: BonsaiSunlight;
  compact?: boolean;
  className?: string;
}

export const CraftBonsaiWidget: React.FC<CraftBonsaiWidgetProps> = ({
  species = 'pine',
  growthDays = 28,
  sunlightTone = 'warm',
  className = '',
}) => {
  const bgTone =
    sunlightTone === 'warm'
      ? 'from-amber-950/50 via-[#0E1614] to-[#080D0C]'
      : sunlightTone === 'cool'
        ? 'from-sky-950/55 via-[#0B121B] to-[#070A10]'
        : 'from-emerald-950/50 via-[#0B1513] to-[#070B0A]';
  const leafColor = species === 'sakura' ? '#F472B6' : species === 'succulent' ? '#34D399' : '#22C55E';
  const leafSub = species === 'sakura' ? '#FBCFE8' : species === 'succulent' ? '#6EE7B7' : '#86EFAC';
  const speciesLabel = species === 'sakura' ? '春樱盆景' : species === 'succulent' ? '玉露多肉' : '青松微景';

  return (
    <FittedPluginStage
      baseWidth={248}
      baseHeight={108}
      portraitBaseWidth={164}
      portraitBaseHeight={208}
      backgroundClassName={`bg-gradient-to-br ${bgTone}`}
      className={className}
    >
      {({ isPortrait }) => (
        <div
          className={`relative flex h-full w-full items-center justify-between text-slate-100 select-none ${
            isPortrait ? 'flex-col justify-center gap-2.5 px-3 py-4 text-center' : 'gap-2.5 px-3.5 py-2.5'
          }`}
        >
          <div className="relative flex shrink-0 items-center justify-center">
            <svg viewBox="0 0 80 80" className={isPortrait ? 'h-24 w-24' : 'h-[82px] w-[82px]'}>
              {/* Pot */}
              <polygon points="22,56 58,56 52,70 28,70" fill="#334155" stroke="#475569" strokeWidth="1.5" />
              <rect x="20" y="53" width="40" height="4" rx="2" fill="#475569" />
              {/* Soil */}
              <ellipse cx="40" cy="53" rx="16" ry="2.2" fill="#292524" />
              {species === 'succulent' ? (
                <g>
                  <ellipse cx="40" cy="43" rx="13" ry="9" fill="#059669" />
                  <ellipse cx="32" cy="40" rx="8" ry="6" fill={leafColor} />
                  <ellipse cx="48" cy="40" rx="8" ry="6" fill={leafColor} />
                  <ellipse cx="40" cy="36" rx="7" ry="6" fill={leafSub} />
                </g>
              ) : (
                <g>
                  {/* Trunk */}
                  <path d="M40 53 Q35 42 42 32 Q45 25 36 22" stroke="#78350F" strokeWidth="4.5" fill="none" strokeLinecap="round" />
                  <path d="M40 40 Q48 36 53 33" stroke="#78350F" strokeWidth="2.8" fill="none" strokeLinecap="round" />
                  {/* Foliage */}
                  <ellipse cx="32" cy="24" rx="14" ry="8" fill={leafColor} opacity="0.92" />
                  <ellipse cx="51" cy="31" rx="11" ry="6.5" fill={leafColor} opacity="0.88" />
                  <ellipse cx="37" cy="19" rx="10" ry="6" fill={leafSub} opacity="0.92" />
                </g>
              )}
            </svg>
          </div>

          <div className={`min-w-0 ${isPortrait ? 'w-full text-center' : 'flex-1 text-right'}`}>
            <div
              className="inline-flex items-center gap-1 text-[10.5px] font-semibold"
              style={{ color: leafSub }}
            >
              <Sprout className="h-3.5 w-3.5" />
              <span>{speciesLabel}</span>
            </div>
            <div className="mt-0.5 font-mono-tabular text-[19px] font-bold text-white">
              Day {growthDays}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">
              {sunlightTone === 'warm' ? '晨光滋养 · 状态良好' : sunlightTone === 'cool' ? '月夜静谧 · 水分充足' : '微雾润叶 · 生长中'}
            </div>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 4. 机械翻页大时钟 (Mechanical Flip Clock)
// ============================================================================

export type FlipShellStyle = 'obsidian' | 'warmwood' | 'titanium';

export interface CraftFlipClockWidgetProps {
  paused?: boolean;
  showSeconds?: boolean;
  use24Hour?: boolean;
  showDate?: boolean;
  shellStyle?: FlipShellStyle;
  compact?: boolean;
  now?: Date;
  className?: string;
}

export const CraftFlipClockWidget: React.FC<CraftFlipClockWidgetProps> = ({
  paused = false,
  showSeconds = true,
  use24Hour = true,
  showDate = true,
  shellStyle = 'obsidian',
  now: externalNow,
  className = '',
}) => {
  const [internalNow, setInternalNow] = useState(() => new Date());

  useEffect(() => {
    if (paused) return;
    if (externalNow) return;
    const t = window.setInterval(() => setInternalNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [externalNow]);

  const time = externalNow ?? internalNow;
  const rawH = time.getHours();
  const displayH = use24Hour ? rawH : rawH % 12 || 12;
  const hh = String(displayH).padStart(2, '0');
  const mm = String(time.getMinutes()).padStart(2, '0');
  const ss = String(time.getSeconds()).padStart(2, '0');

  const cardTheme =
    shellStyle === 'warmwood'
      ? { bg: 'bg-[#29201B]', border: 'border-[#574236]', num: 'text-[#FEF3C7]', wrapper: 'bg-[#17110E]' }
      : shellStyle === 'titanium'
        ? { bg: 'bg-slate-800', border: 'border-slate-500/50', num: 'text-slate-50', wrapper: 'bg-slate-950' }
        : { bg: 'bg-[#151822]', border: 'border-white/12', num: 'text-white', wrapper: 'bg-[#090B10]' };

  const renderTile = (val: string, unit: string, tall = false) => (
    <div className="flex flex-col items-center">
      <div
        className={`relative flex items-center justify-center overflow-hidden rounded-xl border shadow-inner ${cardTheme.bg} ${cardTheme.border} ${
          tall ? 'h-14 w-16' : 'h-16 w-16'
        }`}
      >
        <div className="absolute inset-x-0 top-0 h-1/2 bg-white/[0.04]" />
        <div className="absolute inset-x-0 top-1/2 z-10 h-[1.5px] bg-black/75 shadow-[0_1px_0_rgba(255,255,255,0.08)]" />
        <div className="absolute left-0 top-1/2 z-10 h-2.5 w-0.5 -translate-y-1/2 bg-black/80" />
        <div className="absolute right-0 top-1/2 z-10 h-2.5 w-0.5 -translate-y-1/2 bg-black/80" />
        <span className={`font-mono-tabular font-black tracking-tight ${cardTheme.num} ${tall ? 'text-[27px]' : 'text-[30px]'}`}>
          {val}
        </span>
      </div>
      <span className="mt-1 font-mono text-[8.5px] tracking-widest text-slate-500">{unit}</span>
    </div>
  );

  return (
    <FittedPluginStage
      baseWidth={showSeconds ? 264 : 182}
      baseHeight={showDate ? 112 : 92}
      portraitBaseWidth={118}
      portraitBaseHeight={showSeconds ? 248 : 174}
      backgroundClassName={cardTheme.wrapper}
      className={className}
    >
      {({ isPortrait }) => (
        <div className="flex h-full w-full flex-col items-center justify-center p-2.5 select-none">
          {isPortrait ? (
            <div className="flex flex-col items-center gap-1.5">
              {renderTile(hh, 'HR', true)}
              {renderTile(mm, 'MIN', true)}
              {showSeconds && renderTile(ss, 'SEC', true)}
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {renderTile(hh, 'HR')}
              <span className="-mt-3 font-mono text-xl font-bold text-slate-500">:</span>
              {renderTile(mm, 'MIN')}
              {showSeconds && (
                <>
                  <span className="-mt-3 font-mono text-xl font-bold text-slate-500">:</span>
                  {renderTile(ss, 'SEC')}
                </>
              )}
            </div>
          )}
          {showDate && (
            <div className="mt-1.5 font-mono text-[10px] text-slate-400">
              {time.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', weekday: 'short' })}
              {!use24Hour && ` · ${rawH >= 12 ? 'PM' : 'AM'}`}
            </div>
          )}
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 5. 双通道模拟 VU 电平表 (Analog VU Meter)
// ============================================================================

export type VuBacklightHue = 'warm-amber' | 'emerald' | 'ice-blue';
export type VuSensitivity = 'smooth' | 'balanced' | 'punchy';

export interface CraftVuMeterWidgetProps {
  paused?: boolean;
  backlightHue?: VuBacklightHue;
  sensitivity?: VuSensitivity;
  deckLabel?: string;
  compact?: boolean;
  className?: string;
}

export const CraftVuMeterWidget: React.FC<CraftVuMeterWidgetProps> = ({
  paused = false,
  backlightHue = 'warm-amber',
  sensitivity = 'balanced',
  deckLabel = 'MASTER STEREO',
  className = '',
}) => {
  const [levels, setLevels] = useState<[number, number]>([0.45, 0.52]);

  useEffect(() => {
    if (paused) return;
    const intervalMs = sensitivity === 'punchy' ? 140 : sensitivity === 'smooth' ? 280 : 200;
    let phase = 0;
    const timer = window.setInterval(() => {
      phase += 0.45;
      const baseL = 0.42 + Math.sin(phase * 1.1) * 0.25 + (Math.random() - 0.35) * 0.28;
      const baseR = 0.44 + Math.cos(phase * 0.9) * 0.25 + (Math.random() - 0.35) * 0.28;
      setLevels([Math.max(0.05, Math.min(0.98, baseL)), Math.max(0.05, Math.min(0.98, baseR))]);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [sensitivity]);

  const dialColors =
    backlightHue === 'emerald'
      ? { face: 'from-[#062C22] to-[#041712]', glow: '#10B981', needle: '#34D399' }
      : backlightHue === 'ice-blue'
        ? { face: 'from-[#0B253A] to-[#061320]', glow: '#38BDF8', needle: '#7DD3FC' }
        : { face: 'from-[#32220B] to-[#1A1105]', glow: '#F59E0B', needle: '#FDE68A' };

  const renderDial = (ch: 'L' | 'R', level: number) => {
    const angleDeg = -42 + level * 84;
    const isPeak = level > 0.78;
    return (
      <div
        className={`relative flex flex-1 flex-col items-center justify-end overflow-hidden rounded-lg border border-white/15 bg-gradient-to-b ${dialColors.face} p-1.5 shadow-inner`}
      >
        <svg viewBox="0 0 120 68" className="h-full w-full">
          {/* Scale arc */}
          <path d="M 18 54 A 46 46 0 0 1 84 22" fill="none" stroke={dialColors.glow} strokeWidth="2" opacity="0.55" />
          <path d="M 84 22 A 46 46 0 0 1 102 54" fill="none" stroke="#EF4444" strokeWidth="2.5" opacity="0.85" />
          {/* Tick marks */}
          {[-40, -25, -10, 5, 20, 36].map((deg, idx) => (
            <line
              key={idx}
              x1="60"
              y1="14"
              x2="60"
              y2="20"
              stroke={deg > 10 ? '#F87171' : dialColors.glow}
              strokeWidth="1.5"
              transform={`rotate(${deg} 60 62)`}
            />
          ))}
          <text x="60" y="39" textAnchor="middle" fill={dialColors.glow} fontSize="9" fontWeight="700" opacity="0.75">
            VU · {ch}
          </text>
          {/* Needle */}
          <line
            x1="60"
            y1="62"
            x2="60"
            y2="14"
            stroke={dialColors.needle}
            strokeWidth="2"
            strokeLinecap="round"
            style={{
              transformOrigin: '60px 62px',
              transform: `rotate(${angleDeg}deg)`,
              transition: 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          <circle cx="60" cy="62" r="4" fill="#0F172A" stroke={dialColors.glow} strokeWidth="1.5" />
        </svg>
        <span
          className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full transition-opacity ${
            isPeak ? 'bg-red-500 opacity-100 shadow-[0_0_6px_#EF4444]' : 'bg-red-950 opacity-40'
          }`}
        />
      </div>
    );
  };

  return (
    <FittedPluginStage
      baseWidth={276}
      baseHeight={118}
      portraitBaseWidth={168}
      portraitBaseHeight={232}
      backgroundClassName="bg-[#0E0F14]"
      className={className}
    >
      {({ isPortrait }) => (
        <div className="flex h-full w-full flex-col justify-between p-2.5 text-slate-100 select-none">
          <div className="flex items-center justify-between gap-2 font-mono text-[9.5px] text-slate-400">
            <span className="truncate font-semibold text-slate-200">{deckLabel}</span>
            <span className="shrink-0">-20 ~ +3 dB</span>
          </div>
          <div className={`mt-1.5 flex min-h-0 flex-1 gap-2 ${isPortrait ? 'flex-col' : ''}`}>
            {renderDial('L', levels[0])}
            {renderDial('R', levels[1])}
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 6. 复古磁带卡座 (Retro Cassette Deck)
// ============================================================================

export type CassetteShellColor = 'smoke' | 'amber' | 'indigo';

export interface CraftCassetteWidgetProps {
  trackTitle?: string;
  artistLabel?: string;
  shellColor?: CassetteShellColor;
  tapeSpeed?: number;
  compact?: boolean;
  className?: string;
}

export const CraftCassetteWidget: React.FC<CraftCassetteWidgetProps> = ({
  trackTitle = 'City Pop Tape #04',
  artistLabel = 'SIDE A · 90MIN',
  shellColor = 'smoke',
  tapeSpeed = 1.0,
  className = '',
}) => {
  const shellStyle =
    shellColor === 'amber'
      ? 'bg-[#28180A] border-amber-500/35'
      : shellColor === 'indigo'
        ? 'bg-[#12162F] border-indigo-400/35'
        : 'bg-[#15171E] border-white/15';
  const spinSec = (3.4 / Math.max(0.4, tapeSpeed)).toFixed(2);

  return (
    <FittedPluginStage
      baseWidth={256}
      baseHeight={134}
      portraitBaseWidth={184}
      portraitBaseHeight={148}
      backgroundClassName="bg-[#09090D]"
      className={className}
    >
      {({ isPortrait }) => (
        <div className="flex h-full w-full items-center justify-center p-2.5 select-none">
          <div className={`flex h-full w-full flex-col justify-between rounded-xl border p-2.5 ${shellStyle}`}>
            {/* Paper label strip */}
            <div className="flex items-center justify-between gap-2 rounded-md bg-amber-100/90 px-2.5 py-1 text-slate-900">
              <span className="truncate text-[11px] font-bold">{trackTitle}</span>
              {!isPortrait && (
                <span className="shrink-0 font-mono text-[8.5px] font-semibold text-slate-600">{artistLabel}</span>
              )}
            </div>

            {/* Window with two spinning spools */}
            <div className="my-1.5 flex flex-1 items-center justify-around rounded-lg border border-white/10 bg-black/65 px-3 py-1">
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="relative flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed border-slate-300/70"
                  style={{ animation: `teOrbitSpin ${spinSec}s linear infinite` }}
                >
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/90" />
                </div>
              ))}
            </div>

            {/* Bottom tape trapezoid hint */}
            <div className="mx-auto flex w-[72%] items-center justify-between rounded-t border border-b-0 border-white/15 bg-black/50 px-3 py-0.5 font-mono text-[8.5px] text-slate-400">
              <span>DOLBY NR</span>
              <span>{isPortrait ? artistLabel : 'CH-II'}</span>
            </div>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 7. 今日星座能量签 (Daily Zodiac Oracle)
// ============================================================================

export type ZodiacSignKey =
  | 'aries'
  | 'taurus'
  | 'gemini'
  | 'cancer'
  | 'leo'
  | 'virgo'
  | 'libra'
  | 'scorpio'
  | 'sagittarius'
  | 'capricorn'
  | 'aquarius'
  | 'pisces';

const ZODIAC_DATA: Record<
  ZodiacSignKey,
  { name: string; focus: number; luck: number; luckyColor: string; motto: string }
> = {
  aries: { name: '白羊座', focus: 88, luck: 91, luckyColor: '焰橙', motto: '果断推进新灵感，行动力拉满' },
  taurus: { name: '金牛座', focus: 92, luck: 85, luckyColor: '琥珀', motto: '稳步收网关键任务，收获踏实成果' },
  gemini: { name: '双子座', focus: 84, luck: 89, luckyColor: '天青', motto: '沟通协作高效顺畅，创意频出' },
  cancer: { name: '巨蟹座', focus: 86, luck: 90, luckyColor: '月银', motto: '守护专注节奏，适合深度创作' },
  leo: { name: '狮子座', focus: 90, luck: 94, luckyColor: '耀金', motto: '舞台聚光聚焦于你，自信表达' },
  virgo: { name: '处女座', focus: 95, luck: 86, luckyColor: '松绿', motto: '细节打磨臻于完美，效率拔群' },
  libra: { name: '天秤座', focus: 87, luck: 92, luckyColor: '暮紫', motto: '平衡工作与松弛感，美感在线' },
  scorpio: { name: '天蝎座', focus: 94, luck: 88, luckyColor: '深绯', motto: '洞察力敏锐，适合攻克难点' },
  sagittarius: { name: '射手座', focus: 83, luck: 93, luckyColor: '湖蓝', motto: '跨界探索带来意外惊喜' },
  capricorn: { name: '摩羯座', focus: 96, luck: 87, luckyColor: '墨岩', motto: '长期主义稳步兑现里程碑' },
  aquarius: { name: '水瓶座', focus: 89, luck: 91, luckyColor: '霓虹青', motto: '跳出定式思维，解锁奇思妙想' },
  pisces: { name: '双鱼座', focus: 85, luck: 95, luckyColor: '星粉', motto: '直觉敏锐温柔，艺术感饱满' },
};

export interface CraftZodiacWidgetProps {
  sign?: ZodiacSignKey;
  showConstellationGlow?: boolean;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

export const CraftZodiacWidget: React.FC<CraftZodiacWidgetProps> = ({
  sign = 'aquarius',
  showConstellationGlow = true,
  accentColor = '#A78BFA',
  className = '',
}) => {
  const info = ZODIAC_DATA[sign] || ZODIAC_DATA.aquarius;

  return (
    <FittedPluginStage
      baseWidth={276}
      baseHeight={108}
      portraitBaseWidth={172}
      portraitBaseHeight={224}
      backgroundClassName="bg-[#100D1E]"
      backgroundStyle={{
        backgroundImage: showConstellationGlow
          ? `radial-gradient(circle at 24% 50%, ${accentColor}1E, transparent 62%)`
          : undefined,
      }}
      className={className}
    >
      {({ isPortrait }) => (
        <div
          className={`relative flex h-full w-full items-center justify-between overflow-hidden text-slate-100 select-none ${
            isPortrait ? 'flex-col justify-center gap-3 px-3 py-4 text-center' : 'gap-3 px-3.5 py-2.5'
          }`}
        >
          {/* Constellation Star Diagram */}
          <div
            className={`relative flex shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.03] ${
              isPortrait ? 'h-20 w-20' : 'h-[70px] w-[70px]'
            }`}
          >
            {showConstellationGlow && (
              <div
                className="absolute inset-1 rounded-full blur-md"
                style={{ backgroundColor: `${accentColor}30` }}
              />
            )}
            <svg viewBox="0 0 60 60" className="relative h-[82%] w-[82%]">
              <polyline
                points="12,38 24,22 38,26 48,14"
                fill="none"
                stroke={accentColor}
                strokeWidth="1.5"
                strokeDasharray="2 2"
              />
              <polyline points="24,22 29,44 46,42" fill="none" stroke={accentColor} strokeWidth="1.3" opacity="0.7" />
              {[
                [12, 38],
                [24, 22],
                [38, 26],
                [48, 14],
                [29, 44],
                [46, 42],
              ].map(([cx, cy], idx) => (
                <circle key={idx} cx={cx} cy={cy} r={idx % 2 === 0 ? 2.4 : 1.8} fill="#F8FAFC" />
              ))}
            </svg>
          </div>

          {/* Horoscope Details */}
          <div className={`min-w-0 ${isPortrait ? 'w-full' : 'flex-1'}`}>
            <div className={`flex items-center gap-1.5 ${isPortrait ? 'flex-col' : 'justify-between'}`}>
              <div className="flex items-center gap-1 font-bold text-white">
                <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
                <span className="text-[13.5px]">{info.name}</span>
              </div>
              <span className="font-mono-tabular text-[10px] font-semibold" style={{ color: accentColor }}>
                幸运色 · {info.luckyColor}
              </span>
            </div>
            <div className={`mt-1 text-[10.5px] text-slate-300 ${isPortrait ? 'line-clamp-2' : 'line-clamp-1'}`}>
              {info.motto}
            </div>
            <div
              className={`mt-2 flex items-center gap-3 font-mono-tabular text-[10px] text-slate-400 ${
                isPortrait ? 'justify-center' : ''
              }`}
            >
              <span>
                专注 <strong className="text-white">{info.focus}%</strong>
              </span>
              <span>
                幸运 <strong className="text-white">{info.luck}%</strong>
              </span>
            </div>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 8. 快递物流追踪卡 (Parcel Delivery Radar)
// ============================================================================

export type ParcelStage = 'collected' | 'transit' | 'delivering' | 'delivered';

const PARCEL_STEPS: { id: ParcelStage; label: string }[] = [
  { id: 'collected', label: '已揽收' },
  { id: 'transit', label: '干线中' },
  { id: 'delivering', label: '派送中' },
  { id: 'delivered', label: '已签收' },
];

export interface CraftParcelWidgetProps {
  parcelName?: string;
  carrier?: string;
  stage?: ParcelStage;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

export const CraftParcelWidget: React.FC<CraftParcelWidgetProps> = ({
  parcelName = '客制化机械键盘套件',
  carrier = '顺丰速运',
  stage = 'delivering',
  accentColor = '#38BDF8',
  className = '',
}) => {
  const activeIdx = Math.max(0, PARCEL_STEPS.findIndex((s) => s.id === stage));

  return (
    <FittedPluginStage
      baseWidth={278}
      baseHeight={114}
      portraitBaseWidth={178}
      portraitBaseHeight={216}
      backgroundClassName="bg-[#0B121D]"
      backgroundStyle={{
        backgroundImage: `radial-gradient(circle at 80% 18%, ${accentColor}16, transparent 60%)`,
      }}
      className={className}
    >
      {({ isPortrait }) => (
        <div className="flex h-full w-full flex-col justify-between p-3 text-slate-100 select-none">
          <div className={`flex gap-1.5 ${isPortrait ? 'flex-col' : 'items-center justify-between'}`}>
            <div className="flex min-w-0 items-center gap-1.5">
              {stage === 'delivered' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : stage === 'delivering' ? (
                <Truck className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
              ) : (
                <Package className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
              )}
              <span className="truncate text-[12.5px] font-bold text-white">{parcelName}</span>
            </div>
            <span className="shrink-0 font-mono text-[9.5px] text-slate-400">{carrier}</span>
          </div>

          {/* 4-stage timeline */}
          {isPortrait ? (
            <div className="my-2 flex flex-col justify-between gap-2 pl-1">
              {PARCEL_STEPS.map((st, idx) => {
                const done = idx <= activeIdx;
                const current = idx === activeIdx;
                return (
                  <div key={st.id} className="flex items-center gap-2.5">
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all ${
                        current ? 'scale-125 ring-2 ring-white/25' : ''
                      }`}
                      style={{
                        backgroundColor: done ? accentColor : 'rgba(255,255,255,0.16)',
                      }}
                    />
                    <span className={`text-[11px] font-medium ${done ? 'text-white' : 'text-slate-500'}`}>
                      {st.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="my-1.5 flex items-center justify-between gap-1">
              {PARCEL_STEPS.map((st, idx) => {
                const done = idx <= activeIdx;
                const current = idx === activeIdx;
                return (
                  <React.Fragment key={st.id}>
                    <div className="flex flex-col items-center">
                      <span
                        className={`h-2.5 w-2.5 rounded-full transition-all ${
                          current ? 'scale-125 ring-2 ring-white/25' : ''
                        }`}
                        style={{
                          backgroundColor: done ? accentColor : 'rgba(255,255,255,0.16)',
                        }}
                      />
                      <span className={`mt-1 text-[9.5px] font-medium ${done ? 'text-white' : 'text-slate-500'}`}>
                        {st.label}
                      </span>
                    </div>
                    {idx < PARCEL_STEPS.length - 1 && (
                      <div
                        className="-mt-3.5 h-0.5 flex-1 rounded-full"
                        style={{
                          backgroundColor: idx < activeIdx ? accentColor : 'rgba(255,255,255,0.12)',
                        }}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between font-mono text-[9.5px] text-slate-400">
            <span>状态：{PARCEL_STEPS[activeIdx]?.label}</span>
            <span>{stage === 'delivered' ? '已完成派送' : '预计今日送达'}</span>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 9. 纪念日倒数日历 (Milestone Countdown)
// ============================================================================

export type MilestoneMode = 'countdown' | 'countup';

export interface CraftCountdownWidgetProps {
  milestoneTitle?: string;
  targetDays?: number;
  countMode?: MilestoneMode;
  targetDateLabel?: string;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

export const CraftCountdownWidget: React.FC<CraftCountdownWidgetProps> = ({
  milestoneTitle = '年度版本发布',
  targetDays = 18,
  countMode = 'countdown',
  targetDateLabel = '2026.12.15',
  accentColor = '#F59E0B',
  className = '',
}) => {
  const safeDays = Math.max(0, Math.min(9999, Math.round(targetDays)));
  const pct = countMode === 'countdown' ? Math.max(12, Math.min(95, 100 - (safeDays % 100))) : 78;
  const r = 20;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - pct / 100);

  return (
    <FittedPluginStage
      baseWidth={248}
      baseHeight={106}
      portraitBaseWidth={164}
      portraitBaseHeight={212}
      backgroundClassName="bg-[#12101B]"
      backgroundStyle={{
        backgroundImage: `radial-gradient(circle at 25% 50%, ${accentColor}16, transparent 62%)`,
      }}
      className={className}
    >
      {({ isPortrait }) => (
        <div
          className={`flex h-full w-full items-center justify-between text-slate-100 select-none ${
            isPortrait ? 'flex-col justify-center gap-3 px-3 py-4 text-center' : 'gap-3 px-3.5 py-2.5'
          }`}
        >
          <div className="relative flex shrink-0 items-center justify-center">
            <svg viewBox="0 0 52 52" className={isPortrait ? 'h-20 w-20' : 'h-16 w-16'}>
              <circle cx="26" cy="26" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4" />
              <circle
                cx="26"
                cy="26"
                r={r}
                fill="none"
                stroke={accentColor}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 26 26)"
              />
            </svg>
            <span className="absolute font-mono-tabular text-[11px] font-bold text-white">{pct}%</span>
          </div>

          <div className={`min-w-0 ${isPortrait ? 'w-full text-center' : 'flex-1 text-right'}`}>
            <div className="truncate text-[10.5px] font-medium text-slate-400">
              {countMode === 'countdown' ? '距离' : '已走过'} · {milestoneTitle}
            </div>
            <div className={`mt-1 flex items-baseline gap-1 ${isPortrait ? 'justify-center' : 'justify-end'}`}>
              <span
                className="font-mono-tabular text-[26px] font-black leading-none"
                style={{ color: accentColor }}
              >
                {safeDays}
              </span>
              <span className="text-[11px] font-semibold text-slate-300">天</span>
            </div>
            <div className="mt-1 font-mono-tabular text-[9.5px] text-slate-500">{targetDateLabel}</div>
          </div>
        </div>
      )}
    </FittedPluginStage>
  );
};

// ============================================================================
// 10. 实时网速雷达 (NetSpeed & Ping Radar)
// ============================================================================

export type NetUnitMode = 'Mbps' | 'MB/s';

export interface CraftNetSpeedWidgetProps {
  paused?: boolean;
  unitMode?: NetUnitMode;
  refreshSeconds?: number;
  showPingChart?: boolean;
  accentColor?: string;
  compact?: boolean;
  className?: string;
}

export const CraftNetSpeedWidget: React.FC<CraftNetSpeedWidgetProps> = ({
  paused = false,
  unitMode = 'Mbps',
  refreshSeconds = 2,
  showPingChart = true,
  accentColor = '#10B981',
  className = '',
}) => {
  const [samples, setSamples] = useState<number[]>([210, 265, 240, 312, 288, 345, 326, 378]);
  const [upload, setUpload] = useState<number>(64.2);
  const [pingMs, setPingMs] = useState<number>(14);

  useEffect(() => {
    if (paused) return;
    const ms = Math.max(800, Math.min(5000, refreshSeconds * 1000));
    const timer = window.setInterval(() => {
      setSamples((prev) => {
        const nextDl = Math.round(180 + Math.random() * 240);
        return [...prev.slice(1), nextDl];
      });
      setUpload(Number((42 + Math.random() * 48).toFixed(1)));
      setPingMs(Math.round(11 + Math.random() * 9));
    }, ms);
    return () => window.clearInterval(timer);
  }, [refreshSeconds]);

  const rawDl = samples[samples.length - 1] || 320;
  const dlDisplay = unitMode === 'MB/s' ? (rawDl / 8).toFixed(1) : String(rawDl);
  const ulDisplay = unitMode === 'MB/s' ? (upload / 8).toFixed(1) : upload.toFixed(1);

  const chartPoints = useMemo(() => {
    const w = 160;
    const h = 34;
    const max = Math.max(400, ...samples);
    return samples
      .map((val, idx) => {
        const x = (idx / Math.max(1, samples.length - 1)) * w;
        const y = h - (val / max) * (h - 6) - 3;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [samples]);

  return (
    <FittedPluginStage
      baseWidth={268}
      baseHeight={126}
      portraitBaseWidth={176}
      portraitBaseHeight={214}
      backgroundClassName="bg-[#081018]"
      backgroundStyle={{
        backgroundImage: `radial-gradient(circle at 75% 20%, ${accentColor}16, transparent 62%)`,
      }}
      className={className}
    >
      {({ isPortrait }) => (
        <div className="flex h-full w-full flex-col justify-between p-3 text-slate-100 select-none">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-slate-300">
              <Wifi className="h-3.5 w-3.5 shrink-0" style={{ color: accentColor }} />
              <span>实时网速雷达</span>
            </div>
            <div className="flex items-center gap-1 font-mono-tabular text-[10px] text-slate-400">
              <Radio className="h-3 w-3" style={{ color: accentColor }} />
              <span>{pingMs} ms</span>
            </div>
          </div>

          <div
            className={`my-1.5 flex font-mono-tabular ${
              isPortrait ? 'flex-col gap-2' : 'items-baseline justify-between gap-2'
            }`}
          >
            <div>
              <span className="text-[9.5px] text-slate-400">↓ 下行 </span>
              <span className="text-[20px] font-bold text-white">{dlDisplay}</span>
              <span className="ml-0.5 text-[9.5px] text-slate-400">{unitMode}</span>
            </div>
            <div className={isPortrait ? '' : 'text-right'}>
              <span className="text-[9.5px] text-slate-400">↑ 上行 </span>
              <span className="text-[15px] font-bold" style={{ color: accentColor }}>
                {ulDisplay}
              </span>
              <span className="ml-0.5 text-[9.5px] text-slate-400">{unitMode}</span>
            </div>
          </div>

          {showPingChart && (
            <div
              className={`w-full overflow-hidden rounded border border-white/10 bg-slate-950/65 px-1.5 py-0.5 ${
                isPortrait ? 'h-10' : 'h-7'
              }`}
            >
              <svg viewBox="0 0 160 34" preserveAspectRatio="none" className="h-full w-full">
                <polyline
                  points={chartPoints}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
        </div>
      )}
    </FittedPluginStage>
  );
};
