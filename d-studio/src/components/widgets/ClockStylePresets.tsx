import React from 'react';

export interface PresetClockProps {
  hours: string;
  minutes: string;
  seconds: string;
  showSeconds?: boolean;
  period?: string;
  animate?: boolean;
}

// ============================================================================
// 1. 滚轮动效钟 (Vertical Roller Clock - inspired by Ref Image 1)
// ============================================================================

export const RollerClock: React.FC<PresetClockProps> = ({
  hours,
  minutes,
  seconds,
  showSeconds = true,
  period,
  animate = true,
}) => {
  const groups = [
    { value: hours.padStart(2, '0'), label: 'HOURS' },
    { value: minutes.padStart(2, '0'), label: 'MINUTES' },
    ...(showSeconds ? [{ value: seconds.padStart(2, '0'), label: 'SECONDS' }] : []),
  ];

  return (
    <div
      className="inline-flex items-start font-sans tabular-nums select-none"
      style={{ gap: '0.2em' }}
      role="img"
      aria-label={`${groups.map((g) => g.value).join(':')}${period ? ` ${period}` : ''}`}
    >
      {groups.map((g, gi) => (
        <React.Fragment key={g.label}>
          {gi > 0 && (
            <div
              className="flex flex-col items-center justify-center"
              style={{ height: '1em', gap: '0.2em', paddingTop: '0.02em' }}
              aria-hidden="true"
            >
              <span className="block rounded-full bg-current opacity-85" style={{ width: '0.095em', height: '0.095em' }} />
              <span className="block rounded-full bg-current opacity-85" style={{ width: '0.095em', height: '0.095em' }} />
            </div>
          )}
          <div className="flex flex-col items-center">
            <div className="flex items-center justify-center leading-none" style={{ height: '1em' }}>
              {[...g.value].map((d, di) => (
                <span
                  key={di}
                  className="relative inline-flex items-center justify-center overflow-hidden"
                  style={{ width: '0.62em', height: '1.08em' }}
                >
                  <span
                    key={animate ? `${di}-${d}` : di}
                    className={`block leading-none ${animate ? 'te-roller-digit' : ''}`}
                  >
                    {d}
                  </span>
                </span>
              ))}
            </div>
            <span
              className="mt-[0.22em] font-semibold uppercase tracking-[0.14em] opacity-70"
              style={{ fontSize: '0.145em', lineHeight: 1 }}
            >
              {g.label}
            </span>
          </div>
        </React.Fragment>
      ))}
      {period && (
        <span
          className="self-start font-semibold tracking-[0.08em] opacity-75"
          style={{ fontSize: '0.22em', marginTop: '0.45em', marginLeft: '0.15em' }}
        >
          {period}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 2. 七段数码管钟 (7-Segment Digital LED Display - inspired by Ref Image 2)
// ============================================================================

const SEG_DIGIT_MAP: Record<string, [boolean, boolean, boolean, boolean, boolean, boolean, boolean]> = {
  '0': [true, true, true, true, true, true, false],
  '1': [false, true, true, false, false, false, false],
  '2': [true, true, false, true, true, false, true],
  '3': [true, true, true, true, false, false, true],
  '4': [false, true, true, false, false, true, true],
  '5': [true, false, true, true, false, true, true],
  '6': [true, false, true, true, true, true, true],
  '7': [true, true, true, false, false, false, false],
  '8': [true, true, true, true, true, true, true],
  '9': [true, true, true, true, false, true, true],
};

// Beveled 7-segment polygons in 36x60 viewBox
const SEG_PATHS = [
  'M6,3 L10,0 L26,0 L30,3 L26,6 L10,6 Z',       // a (top)
  'M33,5 L36,9 L36,26 L33,29 L30,26 L30,9 Z',    // b (top-right)
  'M33,31 L36,34 L36,51 L33,55 L30,51 L30,34 Z', // c (bottom-right)
  'M6,57 L10,54 L26,54 L30,57 L26,60 L10,60 Z',  // d (bottom)
  'M3,31 L6,34 L6,51 L3,55 L0,51 L0,34 Z',       // e (bottom-left)
  'M3,5 L6,9 L6,26 L3,29 L0,26 L0,9 Z',          // f (top-left)
  'M6,30 L10,27 L26,27 L30,30 L26,33 L10,33 Z',  // g (middle)
];

const SevenSegDigit: React.FC<{ digit: string }> = ({ digit }) => {
  const mask = SEG_DIGIT_MAP[digit] ?? SEG_DIGIT_MAP['0'];
  return (
    <svg viewBox="0 0 36 60" style={{ width: '0.58em', height: '0.96em' }} aria-hidden="true">
      {SEG_PATHS.map((d, idx) => (
        <path
          key={idx}
          d={d}
          fill="currentColor"
          opacity={mask[idx] ? 1 : 0.13}
        />
      ))}
    </svg>
  );
};

export const SegmentClock: React.FC<PresetClockProps> = ({
  hours,
  minutes,
  seconds,
  showSeconds = true,
  period,
}) => {
  const groups = [
    { value: hours.padStart(2, '0'), label: 'HR' },
    { value: minutes.padStart(2, '0'), label: 'MIN' },
    ...(showSeconds ? [{ value: seconds.padStart(2, '0'), label: 'SEC' }] : []),
  ];

  return (
    <div
      className="inline-flex items-start select-none"
      style={{ gap: '0.18em' }}
      role="img"
      aria-label={`${groups.map((g) => g.value).join(':')}${period ? ` ${period}` : ''}`}
    >
      {groups.map((g, gi) => (
        <React.Fragment key={g.label}>
          {gi > 0 && (
            <div
              className="flex flex-col items-center justify-center"
              style={{ height: '0.96em', gap: '0.26em' }}
              aria-hidden="true"
            >
              <span className="block bg-current opacity-95" style={{ width: '0.1em', height: '0.1em' }} />
              <span className="block bg-current opacity-95" style={{ width: '0.1em', height: '0.1em' }} />
            </div>
          )}
          <div className="flex flex-col items-center">
            <div className="flex items-center" style={{ gap: '0.09em' }}>
              {[...g.value].map((d, di) => (
                <SevenSegDigit key={di} digit={d} />
              ))}
            </div>
            <span
              className="mt-[0.22em] font-mono font-bold uppercase tracking-[0.22em] opacity-80"
              style={{ fontSize: '0.16em', lineHeight: 1 }}
            >
              {g.label}
            </span>
          </div>
        </React.Fragment>
      ))}
      {period && (
        <span
          className="self-start font-mono font-bold tracking-[0.1em] opacity-80"
          style={{ fontSize: '0.2em', marginTop: '0.35em', marginLeft: '0.1em' }}
        >
          {period}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 3. 大字翻页黑卡 (Giant Dark Split Flip Clock - inspired by Ref Image 3)
// ============================================================================

export const FlipDarkClock: React.FC<PresetClockProps> = ({
  hours,
  minutes,
  seconds,
  showSeconds = true,
  period,
  animate = true,
}) => {
  const groups = [
    { value: hours.padStart(2, '0'), label: 'HOUR' },
    { value: minutes.padStart(2, '0'), label: 'MIN' },
    ...(showSeconds ? [{ value: seconds.padStart(2, '0'), label: 'SEC' }] : []),
  ];

  return (
    <div
      className="inline-flex items-start tabular-nums select-none"
      style={{ gap: '0.22em' }}
      role="img"
      aria-label={`${groups.map((g) => g.value).join(':')}${period ? ` ${period}` : ''}`}
    >
      {groups.map((g) => (
        <div key={g.label} className="flex flex-col items-center">
          <div
            className="relative flex items-center justify-center overflow-hidden border border-white/[0.08] bg-[#161619] shadow-[0_0.08em_0.22em_rgba(0,0,0,0.6)]"
            style={{
              width: '1.52em',
              height: '1.56em',
              borderRadius: '0.16em',
            }}
          >
            {/* Top half subtle highlight */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-white/[0.03]"
              aria-hidden="true"
            />
            <span
              key={animate ? g.value : g.label}
              className={`relative z-10 font-extrabold leading-none tracking-[-0.03em] ${
                animate ? 'te-flip-digit' : ''
              }`}
              style={{ fontSize: '1.08em' }}
            >
              {g.value}
            </span>
            {/* Mechanical split hinge line */}
            <div
              className="pointer-events-none absolute inset-x-0 top-1/2 z-20 -translate-y-1/2 bg-black/80"
              style={{ height: '0.025em' }}
              aria-hidden="true"
            />
          </div>
          <span
            className="mt-[0.18em] font-semibold uppercase tracking-[0.16em] opacity-85"
            style={{ fontSize: '0.16em', lineHeight: 1 }}
          >
            {g.label}
          </span>
        </div>
      ))}
      {period && (
        <span
          className="self-center font-bold tracking-[0.08em] opacity-80"
          style={{ fontSize: '0.24em', marginBottom: '0.6em', marginLeft: '0.06em' }}
        >
          {period}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 4. 白卡双位胶囊 (White-Tile Dark Capsule Flip Clock - inspired by Ref Image 4)
// ============================================================================

export const FlipLightCapsuleClock: React.FC<PresetClockProps> = ({
  hours,
  minutes,
  seconds,
  showSeconds = true,
  period,
  animate = true,
}) => {
  const groups = [
    { value: hours.padStart(2, '0'), label: 'hours' },
    { value: minutes.padStart(2, '0'), label: 'minutes' },
    ...(showSeconds ? [{ value: seconds.padStart(2, '0'), label: 'seconds' }] : []),
  ];

  return (
    <div
      className="inline-flex items-center border border-white/10 bg-[#121215] text-white shadow-[0_0.1em_0.28em_rgba(0,0,0,0.55)] tabular-nums select-none"
      style={{
        borderRadius: '0.26em',
        padding: '0.22em 0.28em 0.16em',
        gap: '0.14em',
      }}
      role="img"
      aria-label={`${groups.map((g) => g.value).join(':')}${period ? ` ${period}` : ''}`}
    >
      {groups.map((g, gi) => (
        <React.Fragment key={g.label}>
          {gi > 0 && (
            <div
              className="flex flex-col items-center justify-center"
              style={{ height: '0.94em', gap: '0.22em', alignSelf: 'flex-start' }}
              aria-hidden="true"
            >
              <span className="block rounded-full bg-white/95" style={{ width: '0.11em', height: '0.11em' }} />
              <span className="block rounded-full bg-white/95" style={{ width: '0.11em', height: '0.11em' }} />
            </div>
          )}
          <div className="flex flex-col items-center">
            <div className="flex items-center" style={{ gap: '0.08em' }}>
              {[...g.value].map((d, di) => (
                <div
                  key={di}
                  className="relative flex items-center justify-center overflow-hidden bg-white text-[#111114] shadow-[inset_0_-1px_0_rgba(0,0,0,0.08)]"
                  style={{
                    width: '0.68em',
                    height: '0.94em',
                    borderRadius: '0.12em',
                  }}
                >
                  <span
                    key={animate ? `${di}-${d}` : di}
                    className={`relative z-10 font-extrabold leading-none ${
                      animate ? 'te-flip-digit' : ''
                    }`}
                    style={{ fontSize: '0.72em' }}
                  >
                    {d}
                  </span>
                  <div
                    className="pointer-events-none absolute inset-x-0 top-1/2 z-20 -translate-y-1/2 bg-black/12"
                    style={{ height: '0.02em' }}
                    aria-hidden="true"
                  />
                </div>
              ))}
            </div>
            <span
              className="mt-[0.16em] font-medium tracking-[0.04em] text-white/90"
              style={{ fontSize: '0.155em', lineHeight: 1 }}
            >
              {g.label}
            </span>
          </div>
        </React.Fragment>
      ))}
      {period && (
        <span
          className="self-start font-bold tracking-[0.06em] text-white/85"
          style={{ fontSize: '0.19em', marginTop: '0.32em', marginLeft: '0.08em' }}
        >
          {period}
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 5. 双色日历牌钟 (Dual-Tone Time + Calendar Plaque - inspired by Ref Image 5)
// ============================================================================

export interface SplitCalendarClockProps extends PresetClockProps {
  weekdayName: string;
  dayNum: string;
  monthName: string;
}

export const SplitCalendarClock: React.FC<SplitCalendarClockProps> = ({
  hours,
  minutes,
  seconds,
  showSeconds = false,
  period,
  weekdayName,
  dayNum,
  monthName,
}) => {
  const hm = `${hours.padStart(2, '0')}:${minutes.padStart(2, '0')}`;

  return (
    <div
      className="inline-flex items-stretch border border-white/10 bg-[#111114] shadow-[0_0.1em_0.28em_rgba(0,0,0,0.48)] tabular-nums select-none"
      style={{
        borderRadius: '0.16em',
        padding: '0.12em',
        gap: '0.1em',
      }}
      role="img"
      aria-label={`${hm}${showSeconds ? `:${seconds}` : ''} ${weekdayName} ${dayNum} ${monthName}`}
    >
      {/* Left Light Time Card */}
      <div
        className="flex items-center justify-center bg-[#F4F4F6] text-[#111114]"
        style={{
          borderRadius: '0.1em',
          padding: '0.18em 0.28em',
          gap: '0.1em',
        }}
      >
        <span
          className="font-extrabold leading-none tracking-[-0.03em]"
          style={{ fontSize: '1.08em' }}
        >
          {hm}
        </span>
        {(showSeconds || period) && (
          <div className="flex flex-col items-start justify-center leading-none" style={{ gap: '0.06em' }}>
            {period && (
              <span className="font-bold opacity-70" style={{ fontSize: '0.2em' }}>
                {period}
              </span>
            )}
            {showSeconds && (
              <span className="font-bold opacity-75" style={{ fontSize: '0.32em' }}>
                {seconds.padStart(2, '0')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right Dark Calendar Panel */}
      <div
        className="flex flex-col items-center justify-center text-white"
        style={{
          minWidth: '1.24em',
          padding: '0.08em 0.2em',
          gap: '0.04em',
        }}
      >
        <span className="font-semibold leading-none tracking-[0.01em]" style={{ fontSize: '0.195em' }}>
          {weekdayName}
        </span>
        <span className="font-extrabold leading-[1.02] tracking-[-0.02em]" style={{ fontSize: '0.62em' }}>
          {dayNum}
        </span>
        <span className="font-semibold leading-none tracking-[0.01em]" style={{ fontSize: '0.195em' }}>
          {monthName}
        </span>
      </div>
    </div>
  );
};
