import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface D92ScreenBezelProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  compact?: boolean;
}

/**
 * Slim anodized-dark D92 hardware bezel framing screen previews without wasting card space.
 */
export const D92ScreenBezel: React.FC<D92ScreenBezelProps> = ({
  children,
  className = '',
  style,
  compact = false,
}) => {
  return (
    <div
      style={style}
      className={`relative bg-gradient-to-b from-[#2C2A3B] via-[#161522] to-[#232132] shadow-[0_8px_22px_rgba(15,12,38,0.18)] ring-1 ring-black/15 ${
        compact ? 'rounded-[13px]' : 'rounded-[16px]'
      } ${className}`}
    >
      <div
        className={`absolute overflow-hidden bg-[#090A12] ring-1 ring-white/15 ${
          compact ? 'inset-[2.5px] rounded-[10.5px]' : 'inset-[3.5px] rounded-[12.5px]'
        }`}
      >
        {children}
      </div>
    </div>
  );
};

interface D92HoverPreviewWrapperProps {
  children: React.ReactNode;
  renderEnlarged: () => React.ReactNode;
  title: string;
  subtitle?: string;
  aspectRatio: number; // width / height
  isPortrait: boolean;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Wraps a thumbnail preview and displays a crisp, non-clipped enlarged preview popover on pointer hover.
 */
export const D92HoverPreviewWrapper: React.FC<D92HoverPreviewWrapperProps> = ({
  children,
  renderEnlarged,
  title,
  subtitle,
  aspectRatio,
  isPortrait,
  disabled = false,
  className = '',
  style,
}) => {
  const triggerRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [popoverRect, setPopoverRect] = useState<{
    left: number;
    top: number;
    previewWidth: number;
    previewHeight: number;
  } | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    const close = () => {
      clearTimer();
      setPopoverRect(null);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      clearTimer();
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, []);

  const computeAndShow = () => {
    if (disabled || !triggerRef.current) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches) {
      return;
    }
    const rect = triggerRef.current.getBoundingClientRect();
    const safeRatio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : isPortrait ? 462 / 1920 : 1920 / 462;

    const maxHeight = window.innerHeight - 98;
    const maxWidth = window.innerWidth - 64;
    if (maxHeight <= 0 || maxWidth <= 0) return;
    const targetWidth = isPortrait ? 540 * safeRatio : Math.min(460, maxWidth * 0.48);
    const previewWidth = Math.min(targetWidth, maxWidth, maxHeight * safeRatio);
    const previewHeight = previewWidth / safeRatio;

    const panelWidth = previewWidth + 32;
    const panelHeight = previewHeight + 66;
    const gap = 14;

    let left = rect.right + gap;
    if (left + panelWidth > window.innerWidth - 16) {
      left = rect.left - panelWidth - gap;
    }
    if (left < 16) {
      left = Math.max(16, Math.min(window.innerWidth - panelWidth - 16, rect.left + rect.width / 2 - panelWidth / 2));
    }

    const idealTop = rect.top + rect.height / 2 - panelHeight / 2;
    const top = Math.max(16, Math.min(window.innerHeight - panelHeight - 16, idealTop));

    setPopoverRect({ left, top, previewWidth, previewHeight });
  };

  const handleMouseEnter = () => {
    if (disabled) return;
    clearTimer();
    timerRef.current = window.setTimeout(computeAndShow, 110);
  };

  const handleMouseLeave = () => {
    clearTimer();
    setPopoverRect(null);
  };

  return (
    <div
      ref={triggerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onPointerDown={handleMouseLeave}
      className={`relative ${className}`}
      style={style}
    >
      {children}

      {popoverRect &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              left: popoverRect.left,
              top: popoverRect.top,
              width: popoverRect.previewWidth + 32,
            }}
            className="pointer-events-none fixed z-[90] flex flex-col items-center rounded-[20px] border border-white/15 bg-[#120F24]/95 p-4 text-white shadow-[0_26px_70px_rgba(10,6,28,0.55)] backdrop-blur-xl transition-opacity duration-150"
          >
            <D92ScreenBezel
              style={{
                width: popoverRect.previewWidth,
                height: popoverRect.previewHeight,
              }}
            >
              {renderEnlarged()}
            </D92ScreenBezel>
            <div className="mt-2.5 w-full text-center">
              <div className="truncate text-[12.5px] font-bold text-white">{title}</div>
              {subtitle && (
                <div className="mt-0.5 truncate font-mono-tabular text-[11px] text-[#C8C2E6]">
                  {subtitle}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
