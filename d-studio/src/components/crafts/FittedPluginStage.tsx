import React, { useLayoutEffect, useRef, useState } from 'react';

export interface FittedPluginStageProps {
  baseWidth: number;
  baseHeight: number;
  portraitBaseWidth?: number;
  portraitBaseHeight?: number;
  portraitAspectThreshold?: number;
  backgroundClassName?: string;
  backgroundStyle?: React.CSSProperties;
  className?: string;
  children:
    | React.ReactNode
    | ((ctx: { isPortrait: boolean; width: number; height: number }) => React.ReactNode);
}

const SUPPORTS_TRIG_CONTAINER =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('transform', 'scale(tan(atan2(100cqw, 100px)))');

export const FittedPluginStage: React.FC<FittedPluginStageProps> = ({
  baseWidth,
  baseHeight,
  portraitBaseWidth,
  portraitBaseHeight,
  portraitAspectThreshold = 0.88,
  backgroundClassName = '',
  backgroundStyle,
  className = '',
  children,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  useLayoutEffect(() => {
    const node = hostRef.current;
    if (!node) return;

    const measure = () => {
      const nextW = node.clientWidth;
      const nextH = node.clientHeight;
      setBoxSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }

    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const isPortrait = Boolean(
    portraitBaseWidth &&
      portraitBaseHeight &&
      boxSize.width > 0 &&
      boxSize.height > 0 &&
      boxSize.width / boxSize.height < portraitAspectThreshold
  );

  const bw = isPortrait && portraitBaseWidth ? portraitBaseWidth : baseWidth;
  const bh = isPortrait && portraitBaseHeight ? portraitBaseHeight : baseHeight;

  const fallbackScale =
    boxSize.width > 0 && boxSize.height > 0
      ? Math.min(boxSize.width / bw, boxSize.height / bh)
      : 1;

  const transformValue = SUPPORTS_TRIG_CONTAINER
    ? `translate(-50%, -50%) scale(min(tan(atan2(100cqw, ${bw}px)), tan(atan2(100cqh, ${bh}px))))`
    : `translate(-50%, -50%) scale(${fallbackScale.toFixed(4)})`;

  return (
    <div
      ref={hostRef}
      style={backgroundStyle}
      className={`relative h-full w-full overflow-hidden [container-type:size] ${backgroundClassName} ${className}`}
    >
      <div
        className="absolute left-1/2 top-1/2 origin-center"
        style={{
          width: `${bw}px`,
          height: `${bh}px`,
          transform: transformValue,
        }}
      >
        {typeof children === 'function'
          ? children({ isPortrait, width: boxSize.width, height: boxSize.height })
          : children}
      </div>
    </div>
  );
};
