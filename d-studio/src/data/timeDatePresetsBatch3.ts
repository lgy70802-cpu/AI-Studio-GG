import { BgConfig, EditorElement } from '../types/editor';
import { makeElement } from './editorCatalog';
import type { CreativeTimeDatePreset } from './timeDatePresets';

const bgColor = (color: string): BgConfig => ({
  kind: 'color',
  color,
  dim: 0,
  blur: 0,
  fit: 'cover',
});

const bgGrad = (g1: string, g2: string, angle = 160): BgConfig => ({
  kind: 'gradient',
  g1,
  g2,
  angle,
  dim: 0,
  blur: 0,
  fit: 'cover',
});

// Canvas aspect ratios (width / height) used to keep circles/squares proportional
const R_PREV = 380 / 220; // ~1.727
const R_LAND = 1920 / 462; // ~4.156
const R_PORT = 462 / 1920; // ~0.241

const sqH = (w: number, ratio: number) => Number((w * ratio).toFixed(2));

const hmsFmt = (h24: boolean) => (h24 ? 'hms-24-colon' : 'hms-12-colon');
const hmFmt = (h24: boolean) => (h24 ? 'hm-24-colon' : 'hm-12-colon');

function makeFlipTileElements(
  tiles: Array<{ cx: number; cy: number; w: number; h: number; part: 'hour' | 'minute' | 'second'; fontSize: number }>,
  opts: { h24: boolean; cardColor?: string; cardColor2?: string; colonColor?: string; radius?: number; dotSize?: number }
): EditorElement[] {
  const out: EditorElement[] = [];
  const cardC1 = opts.cardColor ?? '#1F1F24';
  const cardC2 = opts.cardColor2 ?? '#2A2A30';
  const radius = opts.radius ?? 2;
  const formatFor = (part: 'hour' | 'minute' | 'second') =>
    part === 'hour' ? (opts.h24 ? 'hr-24-pad' : 'hr-12-pad') : part === 'minute' ? 'min-pad' : 'sec-pad';

  tiles.forEach((tile, idx) => {
    out.push(
      makeElement('shape', {
        sh: 'rect',
        x: tile.cx,
        y: tile.cy,
        w: tile.w,
        h: tile.h,
        radius,
        fillMode: 'gradient',
        color: cardC1,
        color2: cardC2,
        gradAngle: 180,
        shadow: { x: 0, y: 0.9, blur: 2.4, color: '#000000', alpha: 24 },
      }),
      makeElement('shape', {
        sh: 'rect',
        x: tile.cx,
        y: tile.cy,
        w: tile.w,
        h: Math.max(0.25, Number((tile.h * 0.025).toFixed(2))),
        radius: 0,
        color: '#000000',
        alpha: 0.45,
      }),
      makeElement('clock', {
        style: 'digital',
        part: tile.part,
        h24: opts.h24,
        sec: tile.part === 'second',
        format: formatFor(tile.part),
        color: '#FFFFFF',
        weight: 600,
        x: tile.cx,
        y: tile.cy,
        size: tile.fontSize,
      })
    );
    if (idx < tiles.length - 1) {
      const next = tiles[idx + 1];
      const midX = Number(((tile.cx + next.cx) / 2).toFixed(2));
      const midY = Number(((tile.cy + next.cy) / 2).toFixed(2));
      out.push(
        makeElement('text', {
          text: ':',
          color: opts.colonColor ?? '#3F3F46',
          weight: 700,
          x: midX,
          y: midY - tile.fontSize * 0.03,
          size: opts.dotSize ?? Number((tile.fontSize * 0.72).toFixed(1)),
        })
      );
    }
  });

  return out;
}

export const BATCH3_TIME_DATE_PRESETS: CreativeTimeDatePreset[] = [
  // ==========================================================================
  // 第一组：参考图 1 (10 组极简横栏与读秒排版)
  // ==========================================================================
  {
    id: 'td-m3-skyline-thin',
    label: '晴空极简分栏',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgGrad('#EDF4FB', '#DCEAF8', 155),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#0F172A',
        weight: 300,
        a: 'ml',
        x: 7,
        size: h24 ? 33 : 26,
        ls: 4,
      }),
      makeElement('shape', { sh: 'rect', x: 10, w: 0.35, h: 52, radius: 0, color: '#94A3B8', alpha: 0.45 }),
      makeElement('date', {
        part: 'weekday',
        format: 'wk-en-short-upper',
        color: '#0F172A',
        weight: 400,
        a: 'ml',
        x: 66,
        y: -11,
        size: 13,
        ls: 22,
      }),
      makeElement('date', {
        part: 'ymd',
        format: 'ymd-en-mdy-comma-up',
        color: '#334155',
        weight: 400,
        a: 'ml',
        x: 66,
        y: 12,
        size: 7.5,
        ls: 12,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#0F172A', weight: 300, y: -7, size: h24 ? 26 : 21, ls: 4 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 48, h: 0.25, radius: 0, color: '#94A3B8', alpha: 0.5 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#0F172A', weight: 400, y: 6.5, size: 7.5, ls: 24 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#334155', weight: 400, y: 12, size: 4.8, ls: 12 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#0F172A', weight: 300, a: 'mr', x: -53, size: 44, ls: 4 }),
            makeElement('shape', { sh: 'rect', x: 3, w: 0.22, h: 52, radius: 0, color: '#94A3B8', alpha: 0.45 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#0F172A', weight: 400, a: 'ml', x: 57, y: -11, size: 14, ls: 24 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#334155', weight: 400, a: 'ml', x: 57, y: 12, size: 8, ls: 12 }),
          ],
  },
  {
    id: 'td-m3-obsidian-slash',
    label: '曜石斜杠读秒',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#08090C'),
    buildPreview: (h24) => [
      makeElement('date', {
        part: 'ymd',
        format: 'ymd-en-md-up',
        color: '#F8FAFC',
        weight: 400,
        a: 'ml',
        x: 7,
        y: -11,
        size: 13.5,
        ls: 10,
      }),
      makeElement('date', {
        part: 'weekday',
        format: 'wk-en-upper',
        color: '#94A3B8',
        weight: 400,
        a: 'ml',
        x: 7,
        y: 11,
        size: 7,
        ls: 20,
      }),
      makeElement('shape', { sh: 'rect', x: -13, w: 0.4, h: 48, rot: 22, radius: 0, color: '#94A3B8', alpha: 0.65 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#F8FAFC',
        weight: 300,
        a: 'mr',
        x: -6,
        size: h24 ? 23 : 19,
        ls: 3,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#F8FAFC', weight: 400, y: -9, size: 9, ls: 10 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#94A3B8', weight: 400, y: -3.5, size: 4.8, ls: 20 }),
            makeElement('shape', { sh: 'rect', y: 1, w: 26, h: 0.22, radius: 0, color: '#94A3B8', alpha: 0.55 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#F8FAFC', weight: 300, y: 7.5, size: h24 ? 19 : 16, ls: 3 }),
          ]
        : [
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#F8FAFC', weight: 400, a: 'mr', x: -67, y: -11, size: 15, ls: 12 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#94A3B8', weight: 400, a: 'mr', x: -67, y: 11, size: 7.5, ls: 22 }),
            makeElement('shape', { sh: 'rect', x: -13, w: 0.22, h: 52, rot: 22, radius: 0, color: '#94A3B8', alpha: 0.65 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#F8FAFC', weight: 300, a: 'ml', x: 41, size: 32, ls: 3 }),
          ],
  },
  {
    id: 'td-m3-sandstone-bold-day',
    label: '暖沙粗日细时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F6EDE1'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'year', format: 'yr-4', color: '#18181B', weight: 500, a: 'ml', x: 6, y: -11, size: 8.5, ls: 8 }),
      makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#18181B', weight: 500, a: 'ml', x: 6, y: 10, size: 9.5, ls: 12 }),
      makeElement('date', { part: 'day', format: 'dy-2', color: '#09090B', weight: 600, a: 'ml', x: 20, size: 30 }),
      makeElement('shape', { sh: 'rect', x: -10, w: 0.4, h: 48, radius: 0, color: '#78716C', alpha: 0.5 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#18181B',
        weight: 300,
        a: 'mr',
        x: -6,
        size: h24 ? 21 : 18,
        ls: 3,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#18181B', weight: 500, a: 'mr', x: -52, y: -8.5, size: 5.2, ls: 8 }),
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#18181B', weight: 500, a: 'mr', x: -52, y: -3.5, size: 5.8, ls: 10 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#09090B', weight: 600, a: 'ml', x: 52, y: -6, size: 17 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 46, h: 0.25, radius: 0, color: '#78716C', alpha: 0.45 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#18181B', weight: 300, y: 8, size: h24 ? 19 : 16, ls: 3 }),
          ]
        : [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#18181B', weight: 500, a: 'mr', x: -75, y: -11, size: 9, ls: 8 }),
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#18181B', weight: 500, a: 'mr', x: -75, y: 10, size: 10, ls: 12 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#09090B', weight: 600, a: 'mr', x: -62, size: 36 }),
            makeElement('shape', { sh: 'rect', x: -10, w: 0.22, h: 50, radius: 0, color: '#78716C', alpha: 0.5 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#18181B', weight: 300, a: 'ml', x: 44, size: 31, ls: 3 }),
          ],
  },
  {
    id: 'td-m3-mint-spaced-week',
    label: '薄荷间距双时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#EFF7F4'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#111827', weight: 500, a: 'ml', x: 6, size: 10, ls: 38 }),
      makeElement('shape', { sh: 'rect', x: -24, w: 0.35, h: 38, radius: 0, color: '#CBD5E1', alpha: 0.85 }),
      makeElement('date', { part: 'ymd', format: 'ymd-slash-md-spaced', color: '#1E293B', weight: 500, a: 'ml', x: 30, size: 9.5, ls: 8 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#0F172A',
        weight: 500,
        a: 'mr',
        x: -6,
        size: h24 ? 32 : 25,
        ls: 2,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#111827', weight: 500, a: 'mr', x: -55, y: -7.5, size: 6.2, ls: 28 }),
            makeElement('shape', { sh: 'rect', y: -7.5, w: 0.5, h: 3.5, radius: 0, color: '#94A3B8', alpha: 0.75 }),
            makeElement('date', { part: 'ymd', format: 'ymd-slash-md-spaced', color: '#1E293B', weight: 500, a: 'ml', x: 55, y: -7.5, size: 6.2, ls: 8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#0F172A', weight: 500, y: 4, size: h24 ? 27 : 22, ls: 2 }),
          ]
        : [
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#111827', weight: 500, a: 'mr', x: -72, size: 10.5, ls: 40 }),
            makeElement('shape', { sh: 'rect', x: -20, w: 0.22, h: 38, radius: 0, color: '#CBD5E1', alpha: 0.85 }),
            makeElement('date', { part: 'ymd', format: 'ymd-slash-md-spaced', color: '#1E293B', weight: 500, a: 'mr', x: -55, size: 10.5, ls: 8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#0F172A', weight: 500, a: 'ml', x: 50, size: 42, ls: 2 }),
          ],
  },
  {
    id: 'td-m3-midnight-super-sec',
    label: '深海肩标秒数',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#091C36'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#F8FAFC',
        weight: 300,
        a: 'ml',
        x: 7,
        size: h24 ? 30 : 24,
        ls: 3,
      }),
      makeElement('clock', {
        style: 'digital',
        part: 'second',
        h24,
        sec: true,
        format: 'sec-pad',
        color: '#E2E8F0',
        weight: 400,
        a: 'ml',
        x: h24 ? 52 : 53,
        y: -14,
        size: 11.5,
      }),
      makeElement('shape', { sh: 'rect', x: 12, w: 0.35, h: 46, radius: 0, color: '#64748B', alpha: 0.65 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#E2E8F0', weight: 400, a: 'ml', x: 66, y: -10, size: 12.5, ls: 22 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#CBD5E1', weight: 400, a: 'ml', x: 66, y: 12, size: 7.5, ls: 10 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#F8FAFC', weight: 300, x: -5, y: -6.5, size: h24 ? 25 : 20, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#E2E8F0', weight: 400, a: 'ml', x: 74, y: -10, size: 9 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 46, h: 0.25, radius: 0, color: '#64748B', alpha: 0.65 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#E2E8F0', weight: 400, y: 6.5, size: 7, ls: 22 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#CBD5E1', weight: 400, y: 11.5, size: 4.6, ls: 10 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#F8FAFC', weight: 300, a: 'mr', x: -59, size: 40, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#E2E8F0', weight: 400, a: 'ml', x: 42, y: -13, size: 14 }),
            makeElement('shape', { sh: 'rect', x: 2, w: 0.22, h: 48, radius: 0, color: '#64748B', alpha: 0.65 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#E2E8F0', weight: 400, a: 'ml', x: 56, y: -10, size: 14, ls: 24 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#CBD5E1', weight: 400, a: 'ml', x: 56, y: 12, size: 8, ls: 10 }),
          ],
  },
  {
    id: 'td-m3-lavender-arc-ring',
    label: '丁香圆环日期',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F5F4FA'),
    buildPreview: (h24) => {
      const rw = 21;
      return [
        makeElement('shape', { sh: 'ring', x: -32, w: rw, h: sqH(rw, R_PREV), bw: 0.6, color: '#334155', alpha: 0.72 }),
        makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#1E293B', weight: 500, x: -32, y: -11, size: 8, ls: 10 }),
        makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 500, x: -32, y: 8, size: 17 }),
        makeElement('clock', {
          style: 'digital',
          part: 'hms',
          h24,
          sec: true,
          format: hmsFmt(h24),
          color: '#111827',
          weight: 300,
          x: 11,
          size: h24 ? 22 : 18,
          ls: 3,
        }),
        makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E293B', weight: 500, a: 'mr', x: -5, size: 9.5, ls: 18 }),
      ];
    },
    build: (p, h24, _sec, ratio = p ? R_PORT : R_LAND) => {
      if (p) {
        const rw = 28;
        return [
          makeElement('shape', { sh: 'ring', y: -11, w: rw, h: sqH(rw, ratio), bw: 0.55, color: '#334155', alpha: 0.72 }),
          makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#1E293B', weight: 500, y: -13, size: 4.5, ls: 10 }),
          makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 500, y: -9.5, size: 9.5 }),
          makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#111827', weight: 300, y: 2, size: h24 ? 19 : 16, ls: 3 }),
          makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E293B', weight: 500, y: 10, size: 5.5, ls: 20 }),
        ];
      }
      const rw = 14;
      return [
        makeElement('shape', { sh: 'ring', x: -29, w: rw, h: sqH(rw, ratio), bw: 0.55, color: '#334155', alpha: 0.72 }),
        makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#1E293B', weight: 500, x: -29, y: -11, size: 8, ls: 10 }),
        makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 500, x: -29, y: 8, size: 19 }),
        makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#111827', weight: 300, x: 4, size: 30, ls: 3 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E293B', weight: 500, a: 'ml', x: 75, size: 10.5, ls: 22 }),
      ];
    },
  },
  {
    id: 'td-m3-porcelain-h-rule',
    label: '素瓷长横线',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F4F5F2'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#18181B', weight: 600, a: 'ml', x: 7, y: -10, size: 8.5, ls: 24 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'ml', x: 7, y: 11, size: 7.5, ls: 10 }),
      makeElement('shape', { sh: 'rect', x: -4, w: 20, h: 0.5, radius: 0, color: '#A1A1AA', alpha: 0.85 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#18181B',
        weight: 300,
        a: 'mr',
        x: -7,
        size: h24 ? 32 : 25,
        ls: 3,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#18181B', weight: 600, y: -10, size: 6.2, ls: 24 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, y: -5, size: 4.8, ls: 10 }),
            makeElement('shape', { sh: 'rect', y: 0, w: 34, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.85 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, y: 8, size: h24 ? 26 : 21, ls: 3 }),
          ]
        : [
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#18181B', weight: 600, a: 'mr', x: -64, y: -10, size: 9, ls: 24 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'mr', x: -64, y: 11, size: 8, ls: 10 }),
            makeElement('shape', { sh: 'rect', x: -2, w: 14, h: 0.4, radius: 0, color: '#A1A1AA', alpha: 0.85 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, a: 'ml', x: 58, size: 42, ls: 3 }),
          ],
  },
  {
    id: 'td-m3-forest-slate-hms',
    label: '墨绿双行读秒',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#0C1412'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#F1F5F9', weight: 400, a: 'ml', x: 7, y: -11, size: 15.5, ls: 6 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, a: 'ml', x: 7, y: 13, size: 9.5, ls: 34 }),
      makeElement('shape', { sh: 'rect', x: -16, w: 0.4, h: 52, radius: 0, color: '#475569', alpha: 0.75 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#F8FAFC',
        weight: 400,
        a: 'mr',
        x: -6,
        size: h24 ? 23.5 : 19,
        ls: 3,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#F1F5F9', weight: 400, y: -10, size: 10, ls: 6 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, y: -4, size: 5.5, ls: 34 }),
            makeElement('shape', { sh: 'rect', y: 1, w: 38, h: 0.25, radius: 0, color: '#475569', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#F8FAFC', weight: 400, y: 8, size: h24 ? 19 : 16, ls: 3 }),
          ]
        : [
            makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#F1F5F9', weight: 400, a: 'mr', x: -67, y: -11, size: 17, ls: 6 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, a: 'mr', x: -67, y: 13, size: 10, ls: 34 }),
            makeElement('shape', { sh: 'rect', x: -14, w: 0.22, h: 52, radius: 0, color: '#475569', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#F8FAFC', weight: 400, a: 'ml', x: 40, size: 32, ls: 3 }),
          ],
  },
  {
    id: 'td-m3-noir-monolith-day',
    label: '纯黑大日分栏',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#050507'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'day', format: 'dy-2', color: '#FFFFFF', weight: 400, a: 'ml', x: 6, size: 28 }),
      makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#E2E8F0', weight: 400, a: 'ml', x: 21, y: -11, size: 9, ls: 16 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, a: 'ml', x: 21, y: 11, size: 9, ls: 16 }),
      makeElement('shape', { sh: 'rect', x: -14, w: 0.4, h: 50, radius: 0, color: '#71717A', alpha: 0.75 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#FFFFFF',
        weight: 300,
        a: 'mr',
        x: -6,
        size: h24 ? 22 : 18.5,
        ls: 3,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'day', format: 'dy-2', color: '#FFFFFF', weight: 400, a: 'mr', x: -53, y: -7, size: 17 }),
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#E2E8F0', weight: 400, a: 'ml', x: 52, y: -9.5, size: 5.6, ls: 14 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, a: 'ml', x: 52, y: -4.5, size: 5.6, ls: 14 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 42, h: 0.25, radius: 0, color: '#71717A', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#FFFFFF', weight: 300, y: 8, size: h24 ? 19 : 16, ls: 3 }),
          ]
        : [
            makeElement('date', { part: 'day', format: 'dy-2', color: '#FFFFFF', weight: 400, a: 'mr', x: -75, size: 36 }),
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#E2E8F0', weight: 400, a: 'mr', x: -64, y: -11, size: 10, ls: 16 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#94A3B8', weight: 400, a: 'mr', x: -64, y: 11, size: 10, ls: 16 }),
            makeElement('shape', { sh: 'rect', x: -12, w: 0.22, h: 50, radius: 0, color: '#71717A', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#FFFFFF', weight: 300, a: 'ml', x: 42, size: 32, ls: 3 }),
          ],
  },
  {
    id: 'td-m3-ivory-super-hrule',
    label: '象牙横线肩标',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FAF9F6'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'year', format: 'yr-4', color: '#3F3F46', weight: 400, a: 'ml', x: 7, y: -11, size: 9, ls: 18 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#09090B', weight: 700, a: 'ml', x: 7, y: 11, size: 12, ls: 6 }),
      makeElement('shape', { sh: 'rect', x: -8, w: 18, h: 0.5, radius: 0, color: '#71717A', alpha: 0.8 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#18181B',
        weight: 300,
        a: 'mr',
        x: -14,
        size: h24 ? 30 : 24,
        ls: 3,
      }),
      makeElement('clock', {
        style: 'digital',
        part: 'second',
        h24,
        sec: true,
        format: 'sec-pad',
        color: '#3F3F46',
        weight: 400,
        a: 'mr',
        x: -5,
        y: -15,
        size: 11,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#3F3F46', weight: 400, y: -10, size: 5.5, ls: 18 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#09090B', weight: 700, y: -4.5, size: 7.5, ls: 6 }),
            makeElement('shape', { sh: 'rect', y: 0.5, w: 32, h: 0.25, radius: 0, color: '#71717A', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, x: -5, y: 8, size: h24 ? 25 : 20, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#3F3F46', weight: 400, a: 'ml', x: 75, y: 4.5, size: 9 }),
          ]
        : [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#3F3F46', weight: 400, a: 'mr', x: -67, y: -11, size: 10, ls: 18 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#09090B', weight: 700, a: 'mr', x: -67, y: 11, size: 13.5, ls: 6 }),
            makeElement('shape', { sh: 'rect', x: -4, w: 14, h: 0.4, radius: 0, color: '#71717A', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, a: 'ml', x: 56, size: 42, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#3F3F46', weight: 400, a: 'ml', x: 84, y: -13, size: 14 }),
          ],
  },

  // ==========================================================================
  // 第二组：参考图 2 (10 组艺术海报与几何创意排版)
  // ==========================================================================
  {
    id: 'td-m3-minimal-wide-track',
    label: '素白宽字距双行',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF9'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#111827',
        weight: 300,
        a: 'ml',
        x: 7,
        size: h24 ? 33 : 26,
        ls: 4,
      }),
      makeElement('shape', { sh: 'rect', x: 7, w: 0.35, h: 52, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#111827', weight: 500, a: 'ml', x: 62, y: -10, size: 8.5, ls: 26 }),
      makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#52525B', weight: 400, a: 'ml', x: 62, y: 12, size: 8, ls: 20 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 300, y: -7, size: h24 ? 26 : 21, ls: 4 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 46, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#111827', weight: 500, y: 6.5, size: 5.5, ls: 26 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#52525B', weight: 400, y: 11.5, size: 5, ls: 20 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 300, a: 'mr', x: -53, size: 44, ls: 4 }),
            makeElement('shape', { sh: 'rect', x: 2, w: 0.22, h: 52, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#111827', weight: 500, a: 'ml', x: 56, y: -10, size: 9.5, ls: 28 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#52525B', weight: 400, a: 'ml', x: 56, y: 12, size: 9, ls: 22 }),
          ],
  },
  {
    id: 'td-m3-gallery-diag-slash',
    label: '画廊斜线极简',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF9'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#111827', weight: 400, a: 'ml', x: 7, y: -17, size: 9, ls: 20 }),
      makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 400, a: 'ml', x: 7, y: 8, size: 22 }),
      makeElement('shape', { sh: 'rect', x: -20, w: 0.35, h: 56, rot: 26, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#111827',
        weight: 300,
        x: 9,
        size: h24 ? 32 : 24,
        ls: 4,
      }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 400, a: 'mr', x: -5, size: 9.5, ls: 32 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#111827', weight: 400, y: -13, size: 5.5, ls: 20 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 400, y: -7.5, size: 13 }),
            makeElement('shape', { sh: 'rect', y: -1.5, w: 28, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 300, y: 5, size: h24 ? 26 : 21, ls: 4 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 400, y: 12.5, size: 5.8, ls: 32 }),
          ]
        : [
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#111827', weight: 400, a: 'mr', x: -75, y: -16, size: 10, ls: 20 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#111827', weight: 400, a: 'mr', x: -75, y: 9, size: 25 }),
            makeElement('shape', { sh: 'rect', x: -20, w: 0.22, h: 56, rot: 26, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 300, x: 4, size: 42, ls: 4 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 400, a: 'ml', x: 76, size: 11, ls: 32 }),
          ],
  },
  {
    id: 'td-m3-century-split-rule',
    label: '世纪双行横杠',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF9'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'year', format: 'yr-century', color: '#18181B', weight: 500, a: 'ml', x: 5, y: -9, size: 8.5 }),
      makeElement('date', { part: 'year', format: 'yr-2', color: '#18181B', weight: 500, a: 'ml', x: 5, y: 9, size: 8.5 }),
      makeElement('shape', { sh: 'rect', x: -37, w: 0.35, h: 46, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
      makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#18181B', weight: 400, a: 'ml', x: 16, size: 18 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, a: 'ml', x: 40, size: 9, ls: 12 }),
      makeElement('shape', { sh: 'rect', x: 7, w: 8, h: 0.65, radius: 0, color: '#27272A', alpha: 0.85 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#09090B',
        weight: 500,
        a: 'mr',
        x: -6,
        size: h24 ? 27 : 22,
        ls: 2,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'year', format: 'yr-century', color: '#18181B', weight: 500, a: 'mr', x: -64, y: -9, size: 5 }),
            makeElement('date', { part: 'year', format: 'yr-2', color: '#18181B', weight: 500, a: 'mr', x: -64, y: -5, size: 5 }),
            makeElement('shape', { sh: 'rect', x: -12, y: -7, w: 0.45, h: 5, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#18181B', weight: 400, x: 2, y: -7, size: 10.5 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, a: 'ml', x: 68, y: -7, size: 5.5, ls: 12 }),
            makeElement('shape', { sh: 'rect', y: 0, w: 30, h: 0.3, radius: 0, color: '#27272A', alpha: 0.85 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 500, y: 7.5, size: h24 ? 25 : 20, ls: 2 }),
          ]
        : [
            makeElement('date', { part: 'year', format: 'yr-century', color: '#18181B', weight: 500, a: 'mr', x: -78, y: -10, size: 9.5 }),
            makeElement('date', { part: 'year', format: 'yr-2', color: '#18181B', weight: 500, a: 'mr', x: -78, y: 10, size: 9.5 }),
            makeElement('shape', { sh: 'rect', x: -24, w: 0.22, h: 48, radius: 0, color: '#A1A1AA', alpha: 0.75 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot-md', color: '#18181B', weight: 400, a: 'ml', x: 28, size: 22 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, a: 'ml', x: 46, size: 11, ls: 12 }),
            makeElement('shape', { sh: 'rect', x: 7, w: 6, h: 0.55, radius: 0, color: '#27272A', alpha: 0.85 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 500, a: 'ml', x: 63, size: 38, ls: 2 }),
          ],
  },
  {
    id: 'td-m3-peach-arch-serif',
    label: '暖杏拱门衬线',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FCFBF9'),
    buildPreview: (h24) => {
      const cw = 32;
      return [
        makeElement('shape', {
          sh: 'circle',
          x: 24,
          y: 22,
          w: cw,
          h: sqH(cw, R_PREV) * 1.45,
          fillMode: 'gradient',
          color: '#E9B9A2',
          color2: '#FCFBF9',
          gradAngle: 180,
          alpha: 0.8,
        }),
        makeElement('clock', {
          style: 'digital',
          font: 'serif',
          part: 'hm',
          h24,
          sec: false,
          format: hmFmt(h24),
          color: '#111827',
          weight: 400,
          a: 'ml',
          x: 7,
          size: h24 ? 33 : 25,
          ls: 2,
        }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 400, x: 24, y: -3, size: 9, ls: 16 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, x: 24, y: 17, size: 7.5, ls: 26 }),
      ];
    },
    build: (p, h24, _sec, ratio = p ? R_PORT : R_LAND) => {
      if (p) {
        const cw = 52;
        return [
          makeElement('shape', {
            sh: 'circle',
            y: 9,
            w: cw,
            h: sqH(cw, ratio) * 1.2,
            fillMode: 'gradient',
            color: '#E9B9A2',
            color2: '#FCFBF9',
            gradAngle: 180,
            alpha: 0.78,
          }),
          makeElement('clock', { style: 'digital', font: 'serif', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 400, y: -7, size: h24 ? 26 : 21, ls: 2 }),
          makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 400, y: 5.5, size: 5.5, ls: 16 }),
          makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, y: 10.5, size: 4.5, ls: 24 }),
        ];
      }
      const cw = 18;
      return [
        makeElement('shape', {
          sh: 'circle',
          x: 20,
          y: 22,
          w: cw,
          h: sqH(cw, ratio) * 1.35,
          fillMode: 'gradient',
          color: '#E9B9A2',
          color2: '#FCFBF9',
          gradAngle: 180,
          alpha: 0.8,
        }),
        makeElement('clock', { style: 'digital', font: 'serif', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#111827', weight: 400, a: 'mr', x: -55, size: 44, ls: 2 }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 400, x: 20, y: -4, size: 10.5, ls: 16 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, x: 20, y: 17, size: 8.5, ls: 28 }),
      ];
    },
  },
  {
    id: 'td-m3-flip-slate-studio',
    label: '黑卡翻页简日',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF9'),
    buildPreview: (h24) => [
      ...makeFlipTileElements(
        [
          { cx: -32, cy: 0, w: 17, h: 48, part: 'hour', fontSize: 23 },
          { cx: -10, cy: 0, w: 17, h: 48, part: 'minute', fontSize: 23 },
        ],
        { h24 }
      ),
      makeElement('shape', { sh: 'rect', x: 7, w: 0.35, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#18181B', weight: 500, a: 'ml', x: 63, y: -11, size: 8, ls: 8 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, a: 'ml', x: 63, y: 12, size: 8.5, ls: 36 }),
    ],
    build: (p, h24) =>
      p
        ? [
            ...makeFlipTileElements(
              [
                { cx: -19, cy: -6, w: 30, h: 9.5, part: 'hour', fontSize: 21 },
                { cx: 19, cy: -6, w: 30, h: 9.5, part: 'minute', fontSize: 21 },
              ],
              { h24, radius: 2.2 }
            ),
            makeElement('shape', { sh: 'rect', y: 2.5, w: 48, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#18181B', weight: 500, y: 7.5, size: 5.2, ls: 8 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, y: 12.5, size: 5.5, ls: 34 }),
          ]
        : [
            ...makeFlipTileElements(
              [
                { cx: -25, cy: 0, w: 11, h: 62, part: 'hour', fontSize: 33 },
                { cx: -10, cy: 0, w: 11, h: 62, part: 'minute', fontSize: 33 },
              ],
              { h24, radius: 2.2 }
            ),
            makeElement('shape', { sh: 'rect', x: 2, w: 0.22, h: 52, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#18181B', weight: 500, a: 'ml', x: 58, y: -11, size: 9.5, ls: 10 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#71717A', weight: 400, a: 'ml', x: 58, y: 12, size: 10, ls: 38 }),
          ],
  },
  {
    id: 'td-m3-bronze-ring-time',
    label: '暖铜圆环时钟',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF9'),
    buildPreview: (h24) => {
      const rw = 29;
      return [
        makeElement('shape', { sh: 'ring', x: -23, w: rw, h: sqH(rw, R_PREV), bw: 1.35, color: '#C4B3A3', alpha: 0.9 }),
        makeElement('clock', {
          style: 'digital',
          part: 'hm',
          h24,
          sec: false,
          format: hmFmt(h24),
          color: '#18181B',
          weight: 400,
          x: -23,
          size: h24 ? 16 : 12.5,
          ls: 2,
        }),
        makeElement('shape', { sh: 'rect', x: 5, w: 0.35, h: 48, radius: 0, color: '#E4E4E7', alpha: 0.95 }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 500, a: 'ml', x: 62, y: -9, size: 8.5, ls: 12 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, a: 'ml', x: 62, y: 12, size: 7.5, ls: 24 }),
      ];
    },
    build: (p, h24, _sec, ratio = p ? R_PORT : R_LAND) => {
      if (p) {
        const rw = 44;
        return [
          makeElement('shape', { sh: 'ring', y: -8, w: rw, h: sqH(rw, ratio), bw: 1.2, color: '#C4B3A3', alpha: 0.9 }),
          makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 400, y: -8, size: h24 ? 14 : 11, ls: 2 }),
          makeElement('shape', { sh: 'rect', y: 1, w: 40, h: 0.25, radius: 0, color: '#E4E4E7', alpha: 0.95 }),
          makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 500, y: 6.5, size: 5.5, ls: 12 }),
          makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, y: 11.5, size: 4.5, ls: 24 }),
        ];
      }
      const rw = 16;
      return [
        makeElement('shape', { sh: 'ring', x: -18, w: rw, h: sqH(rw, ratio), bw: 1.25, color: '#C4B3A3', alpha: 0.9 }),
        makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 400, x: -18, size: h24 ? 22 : 17, ls: 2 }),
        makeElement('shape', { sh: 'rect', x: 2, w: 0.22, h: 50, radius: 0, color: '#E4E4E7', alpha: 0.95 }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot', color: '#18181B', weight: 500, a: 'ml', x: 58, y: -9, size: 10, ls: 12 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#3F3F46', weight: 400, a: 'ml', x: 58, y: 12, size: 8.5, ls: 26 }),
      ];
    },
  },
  {
    id: 'td-m3-ribbon-slash-calendar',
    label: '米褐斜带日程',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF8'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#18181B',
        weight: 300,
        a: 'ml',
        x: 6,
        size: h24 ? 32 : 25,
        ls: 3,
      }),
      makeElement('shape', { sh: 'rect', x: 4, w: 3.5, h: 54, rot: 28, radius: 0, color: '#EFE6DC', alpha: 0.95 }),
      makeElement('shape', { sh: 'rect', x: 10, w: 0.35, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.85 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-md-dot-up', color: '#18181B', weight: 400, a: 'ml', x: 66, y: -11, size: 13.5, ls: 6 }),
      makeElement('date', { part: 'ymd', format: 'ymd-yr-slash-wk', color: '#71717A', weight: 400, a: 'ml', x: 66, y: 12, size: 8.5, ls: 10 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, y: -7, size: h24 ? 26 : 21, ls: 3 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 46, h: 0.8, radius: 0, color: '#EFE6DC', alpha: 0.95 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-dot-up', color: '#18181B', weight: 400, y: 7, size: 8, ls: 6 }),
            makeElement('date', { part: 'ymd', format: 'ymd-yr-slash-wk', color: '#71717A', weight: 400, y: 12.5, size: 5.2, ls: 10 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, a: 'mr', x: -55, size: 42, ls: 3 }),
            makeElement('shape', { sh: 'rect', x: -1, w: 2.2, h: 56, rot: 28, radius: 0, color: '#EFE6DC', alpha: 0.95 }),
            makeElement('shape', { sh: 'rect', x: 3, w: 0.22, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.85 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-dot-up', color: '#18181B', weight: 400, a: 'ml', x: 58, y: -11, size: 16, ls: 6 }),
            makeElement('date', { part: 'ymd', format: 'ymd-yr-slash-wk', color: '#71717A', weight: 400, a: 'ml', x: 58, y: 12, size: 10, ls: 10 }),
          ],
  },
  {
    id: 'td-m3-capsule-block-heavy',
    label: '黑曜胶囊粗时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF8'),
    buildPreview: (h24) => [
      makeElement('shape', { sh: 'rect', x: -37, w: 6.5, h: 46, radius: 50, color: '#27272A' }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#FAFAFA', weight: 500, x: -37, size: 7, ls: 18, vert: true }),
      makeElement('shape', { sh: 'rect', x: -28, w: 0.35, h: 46, radius: 0, color: '#A1A1AA', alpha: 0.7 }),
      makeElement('clock', {
        style: 'digital',
        font: 'cond',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#09090B',
        weight: 800,
        x: 2,
        size: h24 ? 38 : 30,
        ls: 4,
      }),
      makeElement('shape', { sh: 'rect', x: 27, w: 0.35, h: 46, radius: 0, color: '#A1A1AA', alpha: 0.7 }),
      makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#18181B', weight: 500, x: 38, y: -17, size: 8.5, ls: 10 }),
      makeElement('date', { part: 'day', format: 'dy-2', color: '#09090B', weight: 500, x: 38, y: -1, size: 14 }),
      makeElement('date', { part: 'year', format: 'yr-4', color: '#71717A', weight: 400, x: 38, y: 17, size: 7.5, ls: 8 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('shape', { sh: 'rect', y: -13, w: 22, h: 3.4, radius: 50, color: '#27272A' }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#FAFAFA', weight: 500, y: -13, size: 4.5, ls: 22 }),
            makeElement('clock', { style: 'digital', font: 'cond', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 800, y: -2, size: h24 ? 32 : 25, ls: 4 }),
            makeElement('shape', { sh: 'rect', y: 6.5, w: 42, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.7 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#18181B', weight: 500, y: 11, size: 5.5, ls: 10 }),
          ]
        : [
            makeElement('shape', { sh: 'rect', x: -34, w: 4, h: 48, radius: 50, color: '#27272A' }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#FAFAFA', weight: 500, x: -34, size: 7.5, ls: 18, vert: true }),
            makeElement('shape', { sh: 'rect', x: -26, w: 0.22, h: 48, radius: 0, color: '#A1A1AA', alpha: 0.7 }),
            makeElement('clock', { style: 'digital', font: 'cond', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 800, x: -1, size: 48, ls: 4 }),
            makeElement('shape', { sh: 'rect', x: 24, w: 0.22, h: 48, radius: 0, color: '#A1A1AA', alpha: 0.7 }),
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#18181B', weight: 500, x: 33, y: -17, size: 9, ls: 10 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#09090B', weight: 500, x: 33, y: -1, size: 16 }),
            makeElement('date', { part: 'year', format: 'yr-4', color: '#71717A', weight: 400, x: 33, y: 17, size: 8, ls: 8 }),
          ],
  },
  {
    id: 'td-m3-editorial-tall-bar',
    label: '留白高竖线',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBFBF8'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'year', format: 'yr-4', color: '#27272A', weight: 400, a: 'ml', x: 10, y: -17, size: 8.5, ls: 28 }),
      makeElement('date', { part: 'ymd', format: 'ymd-slash-md', color: '#09090B', weight: 300, a: 'ml', x: 10, y: 10, size: 22, ls: 4 }),
      makeElement('shape', { sh: 'rect', x: -4, w: 0.35, h: 58, radius: 0, color: '#71717A', alpha: 0.75 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#09090B',
        weight: 300,
        a: 'mr',
        x: -7,
        size: h24 ? 33 : 26,
        ls: 4,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#27272A', weight: 400, y: -12, size: 5.5, ls: 28 }),
            makeElement('date', { part: 'ymd', format: 'ymd-slash-md', color: '#09090B', weight: 300, y: -6.5, size: 13, ls: 4 }),
            makeElement('shape', { sh: 'rect', y: 0, w: 38, h: 0.25, radius: 0, color: '#71717A', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 300, y: 7.5, size: h24 ? 26 : 21, ls: 4 }),
          ]
        : [
            makeElement('date', { part: 'year', format: 'yr-4', color: '#27272A', weight: 400, a: 'mr', x: -64, y: -16, size: 9.5, ls: 28 }),
            makeElement('date', { part: 'ymd', format: 'ymd-slash-md', color: '#09090B', weight: 300, a: 'mr', x: -64, y: 10, size: 25, ls: 4 }),
            makeElement('shape', { sh: 'rect', x: -2, w: 0.22, h: 58, radius: 0, color: '#71717A', alpha: 0.75 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#09090B', weight: 300, a: 'ml', x: 56, size: 44, ls: 4 }),
          ],
  },
  {
    id: 'td-m3-mist-mountain-dawn',
    label: '远山薄雾晨曦',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FCFBF9'),
    buildPreview: (h24) => {
      const sunW = 9;
      return [
        makeElement('shape', {
          sh: 'circle',
          x: -20,
          y: 12,
          w: sunW,
          h: sqH(sunW, R_PREV),
          color: '#F5CEB8',
          alpha: 0.88,
        }),
        makeElement('shape', {
          sh: 'rect',
          x: -36,
          y: 35,
          w: 18,
          h: sqH(18, R_PREV),
          rot: 45,
          radius: 1.5,
          color: '#CBD5E1',
          alpha: 0.72,
        }),
        makeElement('shape', {
          sh: 'rect',
          x: -25,
          y: 32,
          w: 22,
          h: sqH(22, R_PREV),
          rot: 45,
          radius: 1.5,
          color: '#94A3B8',
          alpha: 0.85,
        }),
        makeElement('shape', {
          sh: 'rect',
          x: -16,
          y: 39,
          w: 16,
          h: sqH(16, R_PREV),
          rot: 45,
          radius: 1.5,
          color: '#64748B',
          alpha: 0.55,
        }),
        makeElement('clock', {
          style: 'digital',
          part: 'hm',
          h24,
          sec: false,
          format: hmFmt(h24),
          color: '#18181B',
          weight: 300,
          x: 20,
          y: -10,
          size: h24 ? 29 : 23,
          ls: 4,
        }),
        makeElement('shape', { sh: 'rect', x: 3, y: 20, w: 6, h: 0.45, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#18181B', weight: 400, x: 20, y: 20, size: 7.5, ls: 10 }),
        makeElement('shape', { sh: 'rect', x: 38, y: 20, w: 6, h: 0.45, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
      ];
    },
    build: (p, h24, _sec, ratio = p ? R_PORT : R_LAND) => {
      if (p) {
        const sunW = 14;
        return [
          makeElement('shape', { sh: 'circle', x: 10, y: 12, w: sunW, h: sqH(sunW, ratio), color: '#F5CEB8', alpha: 0.88 }),
          makeElement('shape', { sh: 'rect', x: -10, y: 16, w: 28, h: sqH(28, ratio), rot: 45, radius: 1.5, color: '#CBD5E1', alpha: 0.72 }),
          makeElement('shape', { sh: 'rect', x: 4, y: 15, w: 32, h: sqH(32, ratio), rot: 45, radius: 1.5, color: '#94A3B8', alpha: 0.85 }),
          makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, y: -9, size: h24 ? 26 : 21, ls: 4 }),
          makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#18181B', weight: 400, y: -1, size: 5, ls: 10 }),
        ];
      }
      const sunW = 4.5;
      return [
        makeElement('shape', { sh: 'circle', x: -20, y: 12, w: sunW, h: sqH(sunW, ratio), color: '#F5CEB8', alpha: 0.88 }),
        makeElement('shape', { sh: 'rect', x: -31, y: 36, w: 9, h: sqH(9, ratio), rot: 45, radius: 1.5, color: '#CBD5E1', alpha: 0.72 }),
        makeElement('shape', { sh: 'rect', x: -24, y: 33, w: 11, h: sqH(11, ratio), rot: 45, radius: 1.5, color: '#94A3B8', alpha: 0.85 }),
        makeElement('shape', { sh: 'rect', x: -18, y: 40, w: 8, h: sqH(8, ratio), rot: 45, radius: 1.5, color: '#64748B', alpha: 0.55 }),
        makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#18181B', weight: 300, x: 18, y: -10, size: 40, ls: 4 }),
        makeElement('shape', { sh: 'rect', x: 3, y: 20, w: 4, h: 0.4, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
        makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#18181B', weight: 400, x: 18, y: 20, size: 8.5, ls: 10 }),
        makeElement('shape', { sh: 'rect', x: 33, y: 20, w: 4, h: 0.4, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
      ];
    },
  },

  // ==========================================================================
  // 第三组：参考图 3 (10 组现代刊物与卡片时钟排版)
  // ==========================================================================
  {
    id: 'td-m3-glacier-navy-hms',
    label: '冰蓝钢青全时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#EEF4F9'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#1E354D',
        weight: 300,
        a: 'ml',
        x: 7,
        size: h24 ? 23.5 : 19,
        ls: 3,
      }),
      makeElement('shape', { sh: 'rect', x: 18, w: 0.35, h: 50, radius: 0, color: '#94A3B8', alpha: 0.65 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E354D', weight: 400, a: 'ml', x: 72, y: -10, size: 12.5, ls: 26 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#334E68', weight: 400, a: 'ml', x: 72, y: 12, size: 7, ls: 10 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#1E354D', weight: 300, y: -7, size: h24 ? 19 : 16, ls: 3 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 44, h: 0.25, radius: 0, color: '#94A3B8', alpha: 0.65 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E354D', weight: 400, y: 6.5, size: 7, ls: 26 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#334E68', weight: 400, y: 11.5, size: 4.5, ls: 10 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#1E354D', weight: 300, a: 'mr', x: -53, size: 32, ls: 3 }),
            makeElement('shape', { sh: 'rect', x: 3, w: 0.22, h: 52, radius: 0, color: '#94A3B8', alpha: 0.65 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#1E354D', weight: 400, a: 'ml', x: 57, y: -10, size: 14, ls: 26 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#334E68', weight: 400, a: 'ml', x: 57, y: 12, size: 8, ls: 10 }),
          ],
  },
  {
    id: 'td-m3-cream-space-bold',
    label: '暖杏空距粗体',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FAF4EB'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: h24 ? 'hm-24-space' : 'hm-12-space',
        color: '#262626',
        weight: 800,
        a: 'ml',
        x: 7,
        size: h24 ? 30 : 22,
        ls: 4,
      }),
      makeElement('shape', { sh: 'rect', x: 10, w: 0.35, h: 48, rot: 22, radius: 0, color: '#78716C', alpha: 0.7 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 700, a: 'ml', x: 66, y: -10, size: 9, ls: 14 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#57534E', weight: 400, a: 'ml', x: 66, y: 11, size: 7, ls: 22 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: h24 ? 'hm-24-space' : 'hm-12-space', color: '#262626', weight: 800, y: -7, size: h24 ? 26 : 20, ls: 4 }),
            makeElement('shape', { sh: 'rect', y: 1.5, w: 38, h: 0.25, radius: 0, color: '#78716C', alpha: 0.7 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 700, y: 6.5, size: 5.5, ls: 14 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#57534E', weight: 400, y: 11.5, size: 4.5, ls: 22 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: h24 ? 'hm-24-space' : 'hm-12-space', color: '#262626', weight: 800, a: 'mr', x: -55, size: 42, ls: 4 }),
            makeElement('shape', { sh: 'rect', x: 1, w: 0.22, h: 50, rot: 22, radius: 0, color: '#78716C', alpha: 0.7 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 700, a: 'ml', x: 57, y: -10, size: 10.5, ls: 14 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#57534E', weight: 400, a: 'ml', x: 57, y: 11, size: 8, ls: 24 }),
          ],
  },
  {
    id: 'td-m3-pill-tag-hms',
    label: '框标星期读秒',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F6F6F4'),
    buildPreview: (h24) => [
      makeElement('shape', { sh: 'rect', x: -37, w: 12.5, h: 17, radius: 50, color: '#F6F6F4', bw: 0.5, strokeColor: '#52525B' }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, x: -37, size: 7.5, ls: 8 }),
      makeElement('shape', { sh: 'rect', x: -26, w: 0.35, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#3F3F46',
        weight: 600,
        x: 2,
        size: h24 ? 21 : 17.5,
        ls: 2,
      }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'mr', x: -5, y: -9, size: 7.5, ls: 8 }),
      makeElement('date', { part: 'year', format: 'yr-4', color: '#52525B', weight: 500, a: 'mr', x: -5, y: 9, size: 7.5, ls: 8 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('shape', { sh: 'rect', y: -12, w: 24, h: 3.4, radius: 50, color: '#F6F6F4', bw: 0.45, strokeColor: '#52525B' }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, y: -12, size: 4.5, ls: 8 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#3F3F46', weight: 600, y: -2, size: h24 ? 19 : 16, ls: 2 }),
            makeElement('shape', { sh: 'rect', y: 5.5, w: 40, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#262626', weight: 600, y: 10.5, size: 5.2, ls: 8 }),
          ]
        : [
            makeElement('shape', { sh: 'rect', x: -34, w: 7.5, h: 19, radius: 50, color: '#F6F6F4', bw: 0.45, strokeColor: '#52525B' }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, x: -34, size: 8.5, ls: 10 }),
            makeElement('shape', { sh: 'rect', x: -25, w: 0.22, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#3F3F46', weight: 600, x: -2, size: 30, ls: 2 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'ml', x: 75, y: -9, size: 9.5, ls: 10 }),
            makeElement('date', { part: 'year', format: 'yr-4', color: '#52525B', weight: 500, a: 'ml', x: 75, y: 9, size: 9.5, ls: 10 }),
          ],
  },
  {
    id: 'td-m3-peach-edge-super',
    label: '柔杏侧条肩标',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F7F6F4'),
    buildPreview: (h24) => [
      makeElement('shape', {
        sh: 'rect',
        a: 'ml',
        x: 0,
        w: 6.5,
        h: 100,
        radius: 0,
        fillMode: 'gradient',
        color: '#DFB6A0',
        color2: '#F7F6F4',
        gradAngle: 90,
        alpha: 0.88,
      }),
      makeElement('date', { part: 'year', format: 'yr-4', color: '#262626', weight: 600, a: 'ml', x: 11, y: -11, size: 8.5, ls: 10 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'ml', x: 11, y: 11, size: 8.5, ls: 10 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#262626',
        weight: 300,
        a: 'mr',
        x: -14,
        size: h24 ? 32 : 25,
        ls: 3,
      }),
      makeElement('clock', {
        style: 'digital',
        part: 'second',
        h24,
        sec: true,
        format: 'sec-pad',
        color: '#3F3F46',
        weight: 400,
        a: 'mr',
        x: -5,
        y: -15,
        size: 11.5,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('shape', { sh: 'rect', a: 'ml', x: 0, w: 5, h: 100, radius: 0, fillMode: 'gradient', color: '#DFB6A0', color2: '#F7F6F4', gradAngle: 90, alpha: 0.88 }),
            makeElement('date', { part: 'year', format: 'yr-4', color: '#262626', weight: 600, y: -10, size: 5.5, ls: 10 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, y: -5, size: 5.5, ls: 10 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, x: -4, y: 7, size: h24 ? 26 : 20, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#3F3F46', weight: 400, a: 'ml', x: 76, y: 3, size: 9 }),
          ]
        : [
            makeElement('shape', { sh: 'rect', a: 'ml', x: 0, w: 3.5, h: 100, radius: 0, fillMode: 'gradient', color: '#DFB6A0', color2: '#F7F6F4', gradAngle: 90, alpha: 0.88 }),
            makeElement('date', { part: 'year', format: 'yr-4', color: '#262626', weight: 600, a: 'mr', x: -69, y: -11, size: 10, ls: 10 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'mr', x: -69, y: 11, size: 10, ls: 10 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, a: 'ml', x: 48, size: 44, ls: 3 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#3F3F46', weight: 400, a: 'ml', x: 77, y: -14, size: 15 }),
          ],
  },
  {
    id: 'td-m3-duo-stack-hms',
    label: '素白左日右时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F7F7F5'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#262626', weight: 600, a: 'ml', x: 7, y: -15, size: 9, ls: 10 }),
      makeElement('date', { part: 'day', format: 'dy-2', color: '#18181B', weight: 700, a: 'ml', x: 7, y: 8, size: 20 }),
      makeElement('shape', { sh: 'rect', x: -27, w: 0.35, h: 50, radius: 0, color: '#D4D4D8', alpha: 0.95 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#27272A',
        weight: 300,
        x: 2,
        size: h24 ? 22 : 18,
        ls: 3,
      }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 500, a: 'mr', x: -5, size: 9, ls: 22 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#262626', weight: 600, y: -12.5, size: 5.5, ls: 10 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#18181B', weight: 700, y: -7.5, size: 13 }),
            makeElement('shape', { sh: 'rect', y: -1, w: 32, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.95 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#27272A', weight: 300, y: 5, size: h24 ? 19 : 16, ls: 3 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 500, y: 12, size: 5.5, ls: 22 }),
          ]
        : [
            makeElement('date', { part: 'month', format: 'mo-en-short-up', color: '#262626', weight: 600, a: 'mr', x: -75, y: -15, size: 10, ls: 10 }),
            makeElement('date', { part: 'day', format: 'dy-2', color: '#18181B', weight: 700, a: 'mr', x: -75, y: 8, size: 24 }),
            makeElement('shape', { sh: 'rect', x: -24, w: 0.22, h: 52, radius: 0, color: '#D4D4D8', alpha: 0.95 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#27272A', weight: 300, x: 1, size: 32, ls: 3 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#27272A', weight: 500, a: 'ml', x: 76, size: 10, ls: 24 }),
          ],
  },
  {
    id: 'td-m3-amber-heavy-rule',
    label: '浓墨双行横线',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FAF8F5'),
    buildPreview: (h24) => [
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#262626',
        weight: 800,
        a: 'ml',
        x: 7,
        size: h24 ? 32 : 24,
        ls: 2,
      }),
      makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#262626', weight: 700, a: 'mr', x: -6, y: -15, size: 8, ls: 14 }),
      makeElement('shape', { sh: 'rect', a: 'mr', x: -6, y: 0, w: 28, h: 0.45, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'mr', x: -6, y: 15, size: 7.5, ls: 10 }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 800, y: -7.5, size: h24 ? 26 : 21, ls: 2 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#262626', weight: 700, y: 2.5, size: 5.5, ls: 14 }),
            makeElement('shape', { sh: 'rect', y: 6.5, w: 42, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, y: 11, size: 4.8, ls: 10 }),
          ]
        : [
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 800, a: 'mr', x: -53, size: 44, ls: 2 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#262626', weight: 700, a: 'ml', x: 56, y: -14, size: 9.5, ls: 16 }),
            makeElement('shape', { sh: 'rect', a: 'ml', x: 56, y: 0, w: 24, h: 0.35, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'ml', x: 56, y: 14, size: 8.5, ls: 10 }),
          ],
  },
  {
    id: 'td-m3-muted-sec-rule',
    label: '浅灰弱秒横杠',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F8F8F6'),
    buildPreview: (h24) => [
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#262626', weight: 700, a: 'ml', x: 6, y: -10, size: 7.5, ls: 8 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#52525B', weight: 400, a: 'ml', x: 6, y: 11, size: 7, ls: 18 }),
      makeElement('shape', { sh: 'rect', x: -8, w: 14, h: 0.45, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hm',
        h24,
        sec: false,
        format: hmFmt(h24),
        color: '#262626',
        weight: 300,
        a: 'mr',
        x: -16,
        size: h24 ? 28 : 22,
        ls: 2,
      }),
      makeElement('clock', {
        style: 'digital',
        part: 'second',
        h24,
        sec: true,
        format: 'sec-pad',
        color: '#52525B',
        alpha: 0.55,
        weight: 300,
        a: 'mr',
        x: -5,
        y: 2,
        size: 19,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#262626', weight: 700, y: -10, size: 5.2, ls: 8 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#52525B', weight: 400, y: -5, size: 4.5, ls: 18 }),
            makeElement('shape', { sh: 'rect', y: 0, w: 32, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, x: -7, y: 7.5, size: h24 ? 23 : 19, ls: 2 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#52525B', alpha: 0.55, weight: 300, a: 'ml', x: 70, y: 8.5, size: 15 }),
          ]
        : [
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#262626', weight: 700, a: 'mr', x: -65, y: -10, size: 8.5, ls: 8 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-upper', color: '#52525B', weight: 400, a: 'mr', x: -65, y: 11, size: 8, ls: 18 }),
            makeElement('shape', { sh: 'rect', x: -4, w: 12, h: 0.35, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, a: 'ml', x: 54, size: 40, ls: 2 }),
            makeElement('clock', { style: 'digital', part: 'second', h24, sec: true, format: 'sec-pad', color: '#52525B', alpha: 0.55, weight: 300, a: 'ml', x: 79, y: 2, size: 28 }),
          ],
  },
  {
    id: 'td-m3-triple-flip-studio',
    label: '三联暗卡翻页',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FBF9F6'),
    buildPreview: (h24) => [
      ...makeFlipTileElements(
        [
          { cx: -35, cy: 0, w: 15, h: 42, part: 'hour', fontSize: 19 },
          { cx: -16, cy: 0, w: 15, h: 42, part: 'minute', fontSize: 19 },
          { cx: 3, cy: 0, w: 15, h: 42, part: 'second', fontSize: 19 },
        ],
        { h24 }
      ),
      makeElement('shape', { sh: 'rect', x: 16, w: 0.35, h: 46, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
      makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 700, a: 'ml', x: 71, y: -11, size: 9, ls: 16 }),
      makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'ml', x: 71, y: 11, size: 7, ls: 8 }),
    ],
    build: (p, h24) =>
      p
        ? [
            ...makeFlipTileElements(
              [
                { cx: -27, cy: -6, w: 22, h: 7.5, part: 'hour', fontSize: 16 },
                { cx: 0, cy: -6, w: 22, h: 7.5, part: 'minute', fontSize: 16 },
                { cx: 27, cy: -6, w: 22, h: 7.5, part: 'second', fontSize: 16 },
              ],
              { h24, radius: 1.8 }
            ),
            makeElement('shape', { sh: 'rect', y: 2, w: 48, h: 0.25, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 700, y: 7, size: 6, ls: 18 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, y: 12, size: 4.6, ls: 8 }),
          ]
        : [
            ...makeFlipTileElements(
              [
                { cx: -30, cy: 0, w: 10, h: 56, part: 'hour', fontSize: 28 },
                { cx: -16, cy: 0, w: 10, h: 56, part: 'minute', fontSize: 28 },
                { cx: -2, cy: 0, w: 10, h: 56, part: 'second', fontSize: 28 },
              ],
              { h24, radius: 1.8 }
            ),
            makeElement('shape', { sh: 'rect', x: 9, w: 0.22, h: 48, radius: 0, color: '#D4D4D8', alpha: 0.9 }),
            makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 700, a: 'ml', x: 64, y: -11, size: 10.5, ls: 18 }),
            makeElement('date', { part: 'ymd', format: 'ymd-en-mdy-comma-up', color: '#52525B', weight: 400, a: 'ml', x: 64, y: 11, size: 8, ls: 8 }),
          ],
  },
  {
    id: 'td-m3-ring-week-calm',
    label: '圆环星期静谧',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#F5F6F4'),
    buildPreview: (h24) => {
      const rw = 16;
      return [
        makeElement('shape', { sh: 'ring', x: -34, w: rw, h: sqH(rw, R_PREV), bw: 0.55, color: '#52525B', alpha: 0.8 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, x: -34, size: 8.5, ls: 8 }),
        makeElement('clock', {
          style: 'digital',
          part: 'hm',
          h24,
          sec: false,
          format: hmFmt(h24),
          color: '#262626',
          weight: 300,
          x: -2,
          size: h24 ? 30 : 23,
          ls: 3,
        }),
        makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'mr', x: -6, size: 9, ls: 12 }),
      ];
    },
    build: (p, h24, _sec, ratio = p ? R_PORT : R_LAND) => {
      if (p) {
        const rw = 24;
        return [
          makeElement('shape', { sh: 'ring', y: -11, w: rw, h: sqH(rw, ratio), bw: 0.5, color: '#52525B', alpha: 0.8 }),
          makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, y: -11, size: 5, ls: 8 }),
          makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, y: 1, size: h24 ? 26 : 21, ls: 3 }),
          makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, y: 10, size: 6, ls: 14 }),
        ];
      }
      const rw = 11;
      return [
        makeElement('shape', { sh: 'ring', x: -30, w: rw, h: sqH(rw, ratio), bw: 0.5, color: '#52525B', alpha: 0.8 }),
        makeElement('date', { part: 'weekday', format: 'wk-en-short-upper', color: '#262626', weight: 600, x: -30, size: 9.5, ls: 8 }),
        makeElement('clock', { style: 'digital', part: 'hm', h24, sec: false, format: hmFmt(h24), color: '#262626', weight: 300, x: -1, size: 42, ls: 3 }),
        makeElement('date', { part: 'ymd', format: 'ymd-en-md-up', color: '#262626', weight: 600, a: 'ml', x: 75, size: 11, ls: 14 }),
      ];
    },
  },
  {
    id: 'td-m3-centered-flank-hms',
    label: '对称翼线全时',
    category: 'time-date',
    badge: '时间+日期',
    previewBg: bgColor('#FAF3EB'),
    buildPreview: (h24) => [
      makeElement('shape', { sh: 'rect', x: -29, y: -20, w: 18, h: 0.45, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
      makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#262626', weight: 500, y: -20, size: 7.5, ls: 16 }),
      makeElement('shape', { sh: 'rect', x: 29, y: -20, w: 18, h: 0.45, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
      makeElement('clock', {
        style: 'digital',
        part: 'hms',
        h24,
        sec: true,
        format: hmsFmt(h24),
        color: '#262626',
        weight: 300,
        y: 12,
        size: h24 ? 27 : 22,
        ls: 5,
      }),
    ],
    build: (p, h24) =>
      p
        ? [
            makeElement('shape', { sh: 'rect', x: -31, y: -7, w: 16, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#262626', weight: 500, y: -7, size: 4.8, ls: 12 }),
            makeElement('shape', { sh: 'rect', x: 31, y: -7, w: 16, h: 0.25, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#262626', weight: 300, y: 3, size: h24 ? 19 : 16, ls: 4 }),
          ]
        : [
            makeElement('shape', { sh: 'rect', x: -24, y: -20, w: 16, h: 0.35, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('date', { part: 'ymd', format: 'ymd-dot-full-wk', color: '#262626', weight: 500, y: -20, size: 8.5, ls: 18 }),
            makeElement('shape', { sh: 'rect', x: 24, y: -20, w: 16, h: 0.35, radius: 0, color: '#A1A1AA', alpha: 0.8 }),
            makeElement('clock', { style: 'digital', part: 'hms', h24, sec: true, format: hmsFmt(h24), color: '#262626', weight: 300, y: 12, size: 36, ls: 6 }),
          ],
  },
];
