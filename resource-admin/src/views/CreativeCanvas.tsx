import {
  WallpaperImage,
  loadWallpaperImage,
} from '../components/WallpaperImage';
import {
  defaultImageStyle,
  fits,
  masks,
  paintImage,
  type ImageStyle,
} from '../../../shared/creative-core/image';
import { fitScale, moveLayer } from '../../../shared/creative-core/canvas';
import { useRef, useState } from 'react';
import {
  layerTypes,
  type Canvas,
  type Layer,
  type LayerType,
} from '../../../shared/creative-core/schema';
import { background, buildScene } from '../../../shared/creative-core/renderer';
import {
  record,
  step,
  type History,
} from '../../../shared/creative-core/history';
import type { DocumentV2 } from '../shared/creative';

export function CreativeCanvas({
  doc,
  assets,
  onChange,
}: {
  assets: {
    id: string;
    file_name: string;
    mime_type: string;
    storage_key: string;
  }[];
  doc: DocumentV2;
  onChange: (doc: DocumentV2) => void;
}) {
  const [layoutId, setLayoutId] = useState(doc.defaultLayoutId);
  const [selection, setSelection] = useState<string[]>([]);
  const [grid, setGrid] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [history, setHistory] = useState<History<DocumentV2>>({
    past: [],
    future: [],
  });
  const layout =
    doc.layouts.find((item) => item.id === layoutId) ?? doc.layouts[0];
  const layer = layout.layers.find((item) => item.id === selection.at(-1));
  function select(item: Layer, extend: boolean) {
    const ids = layout.layers
      .filter(
        (candidate) =>
          candidate.id === item.id ||
          (item.groupId !== null && candidate.groupId === item.groupId),
      )
      .map((candidate) => candidate.id);
    setSelection((previous) => {
      if (!extend) return ids;
      if (ids.every((id) => previous.includes(id)))
        return previous.filter((id) => !ids.includes(id));
      return [...new Set([...previous, ...ids])];
    });
  }
  const selectedLayers = layout.layers.filter((item) =>
    selection.includes(item.id),
  );
  const editableLayers = selectedLayers.filter((item) => !item.locked);
  const scene = buildScene(doc, layout.id, {
    now: () => new Date('2026-01-01T12:34:56Z'),
    timeZone: 'UTC',
    assetUrl: (assetId) => {
      const fileId = doc.assets.find(
        (asset) => asset.assetId === assetId,
      )?.fileId;
      const file = assets.find((asset) => asset.id === fileId);
      return file
        ? '/api/storage/' +
            file.storage_key.split('/').map(encodeURIComponent).join('/')
        : undefined;
    },
    capabilities: new Set(),
  });
  const { canvas } = scene;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  async function exportPng() {
    setExporting(true);
    setExportError('');
    try {
      if (canvas.width * canvas.height > 24_000_000)
        throw Error('PNG 导出最多支持 2400 万像素。');
      const output = document.createElement('canvas');
      output.width = canvas.width;
      output.height = canvas.height;
      const ctx = output.getContext('2d');
      if (!ctx) throw Error('无法初始化 PNG 画布。');
      const bg = canvas.background;
      if (bg.type !== 'transparent') {
        if (bg.type === 'solid') ctx.fillStyle = bg.color;
        else {
          const radians = (bg.angle * Math.PI) / 180;
          const x = Math.sin(radians),
            y = -Math.cos(radians);
          const span =
            (Math.abs(x) * canvas.width + Math.abs(y) * canvas.height) / 2;
          const cx = canvas.width / 2,
            cy = canvas.height / 2;
          const gradient = ctx.createLinearGradient(
            cx - x * span,
            cy - y * span,
            cx + x * span,
            cy + y * span,
          );
          gradient.addColorStop(0, bg.from);
          gradient.addColorStop(1, bg.to);
          ctx.fillStyle = gradient;
        }
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      for (const { layer, url } of scene.layers) {
        if (layer.type !== 'image' && layer.type !== 'shape')
          throw Error('本版 PNG 导出支持图片和形状图层。');
        const { x, y, width, height, rotation } = layer.transform;
        ctx.save();
        ctx.globalAlpha = layer.opacity;
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.translate(-width / 2, -height / 2);
        if (layer.type === 'shape') {
          ctx.fillStyle = layer.color;
          ctx.fillRect(0, 0, width, height);
        } else {
          if (!url) throw Error('图片素材缺失，请先重新关联。');
          const bitmap = await loadWallpaperImage(url);
          try {
            paintImage(ctx, bitmap, width, height, layer.imageStyle);
          } finally {
            bitmap.close();
          }
        }
        ctx.restore();
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        output.toBlob(resolve, 'image/png'),
      );
      if (!blob) throw Error('PNG 编码失败。');
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download =
        doc.name + '-' + canvas.width + 'x' + canvas.height + '.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : '导出失败。');
    } finally {
      setExporting(false);
    }
  }
  const scale = Math.min(fitScale(canvas, 720, 300), 1);
  const commit = (next: DocumentV2) => {
    setHistory(record(history, doc));
    onChange(next);
  };
  const layers = (next: Layer[]) =>
    commit({
      ...doc,
      layouts: doc.layouts.map((item) =>
        item.id === layout.id ? { ...item, layers: next } : item,
      ),
    });
  function updateCanvas(next: Canvas) {
    commit({
      ...doc,
      layouts: doc.layouts.map((item) =>
        item.id === layout.id ? { ...item, canvas: next } : item,
      ),
    });
  }
  function add(type: LayerType) {
    const id = crypto.randomUUID();
    layers([
      ...layout.layers,
      {
        id,
        type,
        visible: true,
        locked: false,
        opacity: 1,
        groupId: null,
        transform: { x: 16, y: 16, width: 240, height: 96, rotation: 0 },
        assetId: null,
        text: type === 'text' ? '文字' : '',
        color: '#6554dc',
        capability: null,
      },
    ]);
    setSelection([id]);
  }
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">基础画布</h2>
      {doc.kind === 'wallpaper' && (
        <button type="button" disabled={exporting} onClick={exportPng}>
          导出 PNG（{canvas.width} × {canvas.height}）
        </button>
      )}
      {exportError && <p role="alert">{exportError}</p>}
      <div className="flex flex-wrap gap-3">
        {(['width', 'height'] as const).map((key) => (
          <label key={key}>
            {key === 'width' ? '画布宽度' : '画布高度'}
            <input
              className="w-24 border"
              type="number"
              min={1}
              max={16384}
              key={layout.id + key + canvas[key]}
              defaultValue={canvas[key]}
              onBlur={(event) => {
                const size = event.target.valueAsNumber;
                if (!Number.isInteger(size) || size < 1 || size > 16384) {
                  event.target.value = String(canvas[key]);
                  return;
                }
                if (size === canvas[key]) return;
                const next = { ...canvas, [key]: size };
                updateCanvas({
                  ...next,
                  orientation:
                    next.width === next.height
                      ? 'square'
                      : next.width > next.height
                        ? 'landscape'
                        : 'portrait',
                });
              }}
            />
          </label>
        ))}
        <label>
          画布背景
          <select
            value={canvas.background.type}
            onChange={(event) => {
              const type = event.target.value;
              const color = doc.settings.accent;
              const background: Canvas['background'] =
                type === 'solid'
                  ? { type, color }
                  : type === 'gradient'
                    ? { type, from: color, to: '#ffffff', angle: 90 }
                    : { type: 'transparent' };
              updateCanvas({ ...canvas, background });
            }}
          >
            <option value="transparent">透明</option>
            <option value="solid">纯色</option>
            <option value="gradient">渐变</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="布局"
          value={layout.id}
          onChange={(e) => {
            setLayoutId(e.target.value);
            setSelection([]);
          }}
        >
          {doc.layouts.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={doc.layouts.length >= 16}
          onClick={() => {
            const id = crypto.randomUUID();
            commit({
              ...doc,
              layouts: [
                ...doc.layouts,
                {
                  id,
                  name: '布局 ' + (doc.layouts.length + 1),
                  deviceProfileId: null,
                  layers: [],
                },
              ],
            });
            setLayoutId(id);
            setSelection([]);
          }}
        >
          添加布局
        </button>
        {layerTypes[doc.kind].map((type) => (
          <button
            type="button"
            key={type}
            disabled={layout.layers.length >= 256}
            onClick={() => add(type)}
          >
            添加 {type}
          </button>
        ))}
        <label>
          <input
            type="checkbox"
            checked={grid}
            onChange={(event) => setGrid(event.target.checked)}
          />{' '}
          8 px 吸附
        </label>
        <button
          type="button"
          disabled={editableLayers.length < 2}
          onClick={() => {
            const groupId = crypto.randomUUID();
            layers(
              layout.layers.map((item) =>
                editableLayers.includes(item) ? { ...item, groupId } : item,
              ),
            );
          }}
        >
          编组
        </button>
        <button
          type="button"
          disabled={!editableLayers.some((item) => item.groupId)}
          onClick={() => {
            const groups = new Set(
              editableLayers.flatMap((item) =>
                item.groupId ? [item.groupId] : [],
              ),
            );
            layers(
              layout.layers.map((item) =>
                item.groupId && groups.has(item.groupId)
                  ? { ...item, groupId: null }
                  : item,
              ),
            );
          }}
        >
          解组
        </button>
        <button
          type="button"
          disabled={editableLayers.length < 2}
          onClick={() => {
            const x = Math.min(
              ...editableLayers.map((item) => item.transform.x),
            );
            layers(
              layout.layers.map((item) =>
                editableLayers.includes(item)
                  ? { ...item, transform: { ...item.transform, x } }
                  : item,
              ),
            );
          }}
        >
          左对齐
        </button>
        {(['undo', 'redo'] as const).map((direction) => (
          <button
            key={direction}
            type="button"
            disabled={!history[direction === 'undo' ? 'past' : 'future'].length}
            onClick={() => {
              const next = step(history, doc, direction);
              setHistory(next.history);
              onChange(next.value);
            }}
          >
            {direction === 'undo' ? '撤销' : '重做'}
          </button>
        ))}
      </div>
      <div
        className="relative overflow-hidden border bg-slate-100"
        style={{ width: canvas.width * scale, height: canvas.height * scale }}
      >
        <div
          className="absolute origin-top-left"
          style={{
            width: canvas.width,
            height: canvas.height,
            transform: 'scale(' + scale + ')',
            background: background(canvas),
          }}
        >
          {scene.layers.map(({ layer: item, text, diagnostic, url }) => {
            const t = item.transform;
            return (
              <button
                key={item.id}
                type="button"
                onClick={(event) => select(item, event.shiftKey)}
                onPointerDown={(e) => {
                  if (item.locked || e.button !== 0) return;
                  drag.current = { x: e.clientX, y: e.clientY };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
                onPointerUp={(e) => {
                  const start = drag.current;
                  drag.current = null;
                  if (!start || item.locked) return;
                  const dx = e.clientX - start.x,
                    dy = e.clientY - start.y;
                  if (Math.hypot(dx, dy) < 3) return;
                  const anchor = moveLayer(
                    item,
                    dx / scale,
                    dy / scale,
                    grid ? 8 : 1,
                  );
                  const deltaX = anchor.transform.x - item.transform.x;
                  const deltaY = anchor.transform.y - item.transform.y;
                  layers(
                    layout.layers.map((layer) =>
                      (selection.includes(item.id) &&
                        selection.includes(layer.id)) ||
                      layer.id === item.id ||
                      (item.groupId !== null && layer.groupId === item.groupId)
                        ? layer.locked
                          ? layer
                          : {
                              ...layer,
                              transform: {
                                ...layer.transform,
                                x: layer.transform.x + deltaX,
                                y: layer.transform.y + deltaY,
                              },
                            }
                        : layer,
                    ),
                  );
                }}
                className="absolute touch-none overflow-hidden text-left"
                style={{
                  left: t.x,
                  top: t.y,
                  width: t.width,
                  height: t.height,
                  rotate: t.rotation + 'deg',
                  opacity: item.opacity,
                  color: item.color,
                  background: item.type === 'shape' ? item.color : undefined,
                  outline: selection.includes(item.id)
                    ? '2px solid #4338ca'
                    : undefined,
                }}
              >
                {item.type === 'image' && url ? (
                  <WallpaperImage
                    url={url}
                    width={t.width}
                    height={t.height}
                    style={item.imageStyle}
                  />
                ) : (
                  diagnostic || text || item.type
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {layout.layers.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={selection.includes(item.id)}
            onClick={(event) => select(item, event.shiftKey)}
          >
            {item.type} {item.visible ? '' : '（隐藏）'}
          </button>
        ))}
      </div>
      {layer && (
        <div className="flex flex-wrap items-center gap-3">
          {(['x', 'y', 'width', 'height', 'rotation'] as const).map((key) => (
            <label key={key}>
              {key}{' '}
              <input
                className="w-20 border"
                type="number"
                disabled={layer.locked}
                value={layer.transform[key]}
                onChange={(e) => {
                  const n = e.target.valueAsNumber;
                  if (
                    !Number.isFinite(n) ||
                    ((key === 'width' || key === 'height') && n < 1)
                  )
                    return;
                  layers(
                    layout.layers.map((item) =>
                      item.id === layer.id
                        ? {
                            ...item,
                            transform: { ...item.transform, [key]: n },
                          }
                        : item,
                    ),
                  );
                }}
              />
            </label>
          ))}
          {(layer.type === 'image' || layer.type === 'video') && (
            <label>
              图层素材
              <select
                disabled={layer.locked}
                aria-label='选择图层素材'
                value={layer.assetId ?? ''}
                onChange={(e) =>
                  layers(
                    layout.layers.map((item) =>
                      item.id === layer.id
                        ? { ...item, assetId: e.target.value || null }
                        : item,
                    ),
                  )
                }
              >
                <option value="">未选择</option>
                {doc.assets
                  .map((ref) => ({
                    ref,
                    file: assets.find((asset) => asset.id === ref.fileId),
                  }))
                  .filter(({ file }) =>
                    file?.mime_type.startsWith(layer.type + '/'),
                  )
                  .map(({ ref, file }) => (
                    <option key={ref.assetId} value={ref.assetId}>
                      {file?.file_name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {layer.type === 'image' &&
            (() => {
              const style = layer.imageStyle ?? defaultImageStyle;
              const layerId = layer.id;
              function editStyle(values: Partial<ImageStyle>) {
                layers(
                  layout.layers.map((item) =>
                    item.id === layerId
                      ? { ...item, imageStyle: { ...style, ...values } }
                      : item,
                  ),
                );
              }
              return (
                <fieldset
                  disabled={layer.locked}
                  className="flex flex-wrap gap-3"
                >
                  <label>
                    图片适配
                    <select
                      value={style.fit}
                      onChange={(event) =>
                        editStyle({
                          fit: event.target.value as ImageStyle['fit'],
                        })
                      }
                    >
                      {fits.map((fit) => (
                        <option key={fit} value={fit}>
                          {
                            {
                              contain: '完整显示',
                              cover: '填满',
                              stretch: '拉伸',
                            }[fit]
                          }
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    图片蒙版
                    <select
                      value={style.mask}
                      onChange={(event) =>
                        editStyle({
                          mask: event.target.value as ImageStyle['mask'],
                        })
                      }
                    >
                      {masks.map((mask) => (
                        <option key={mask} value={mask}>
                          {
                            {
                              rectangle: '矩形',
                              rounded: '圆角',
                              circle: '圆形',
                              ellipse: '椭圆',
                            }[mask]
                          }
                        </option>
                      ))}
                    </select>
                  </label>
                  {(['zoom', 'x', 'y'] as const).map((key) => (
                    <label key={key}>
                      {{ zoom: '裁剪缩放', x: '水平偏移', y: '垂直偏移' }[key]}
                      <input
                        type="range"
                        min={key === 'zoom' ? 1 : -1}
                        max={key === 'zoom' ? 4 : 1}
                        step="0.05"
                        value={style[key]}
                        onChange={(event) =>
                          editStyle({ [key]: event.target.valueAsNumber })
                        }
                      />
                    </label>
                  ))}
                </fieldset>
              );
            })()}
          {(['visible', 'locked'] as const).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={layer[key]}
                onChange={(e) =>
                  layers(
                    layout.layers.map((item) =>
                      item.id === layer.id
                        ? { ...item, [key]: e.target.checked }
                        : item,
                    ),
                  )
                }
              />
              {key === 'visible' ? '显示' : '锁定'}
            </label>
          ))}
          {([-1, 1] as const).map((offset) => {
            const index = layout.layers.indexOf(layer);
            const target = index + offset;
            return (
              <button
                key={offset}
                type="button"
                disabled={
                  layer.locked || target < 0 || target >= layout.layers.length
                }
                onClick={() => {
                  const reordered = [...layout.layers];
                  [reordered[index], reordered[target]] = [
                    reordered[target],
                    reordered[index],
                  ];
                  layers(reordered);
                }}
              >
                {offset === 1 ? '上移一层' : '下移一层'}
              </button>
            );
          })}
          <button
            type="button"
            disabled={layer.locked}
            onClick={() =>
              layers(layout.layers.filter((item) => item.id !== layer.id))
            }
          >
            删除图层
          </button>
        </div>
      )}
    </section>
  );
}
