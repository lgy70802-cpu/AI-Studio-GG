import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  FolderOpen,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { EDITOR_FONTS } from '../../data/editorCatalog';
import {
  addSystemOrManualFont,
  CustomFontEntry,
  getCustomFonts,
  importFontFiles,
  pickFontDirectoryWithPicker,
  queryInstalledSystemFonts,
  removeCustomFont,
  rescanSavedFontDirectory,
  SystemFontCandidate,
  useCustomFonts,
} from '../../services/customFontStore';

export type FontPickerTab = 'builtin' | 'local' | 'system';

interface FontPickerPanelProps {
  anchorEl: HTMLElement | null;
  value: string;
  onSelect: (fontId: string) => void;
  onClose: () => void;
}

const POPULAR_SYSTEM_PRESETS = [
  'PingFang SC',
  'Microsoft YaHei',
  'DIN Alternate',
  'Helvetica Neue',
  'Consolas',
  'Georgia',
  'Impact',
  'Arial Rounded MT Bold',
];

export const FontPickerPanel: React.FC<FontPickerPanelProps> = ({
  anchorEl,
  value,
  onSelect,
  onClose,
}) => {
  const { fonts: customFonts, dirConfig } = useCustomFonts();

  const localFonts = useMemo(
    () => customFonts.filter((f) => f.source === 'directory' || f.source === 'file'),
    [customFonts]
  );
  const systemAddedFonts = useMemo(
    () => customFonts.filter((f) => f.source === 'system' || f.source === 'manual'),
    [customFonts]
  );

  const initialTab: FontPickerTab = useMemo(() => {
    const match = customFonts.find((f) => f.id === value);
    if (!match) return 'builtin';
    return match.source === 'directory' || match.source === 'file' ? 'local' : 'system';
  }, [customFonts, value]);

  const [tab, setTab] = useState<FontPickerTab>(initialTab);
  const [search, setSearch] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scannedSystem, setScannedSystem] = useState<SystemFontCandidate[] | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxHeight: number }>({
    top: 80,
    left: 20,
    maxHeight: 460,
  });

  const panelRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  // Position floating panel cleanly beside the right inspector (never clipped!)
  useEffect(() => {
    const computePos = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelW = Math.min(408, vw - 24);
      const maxH = Math.min(490, vh - 32);

      if (!anchorEl) {
        setPos({ top: 72, left: Math.max(12, vw - panelW - 24), maxHeight: maxH });
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      // Prefer placing just to the left of the inspector button
      let left = rect.left - panelW - 10;
      if (left < 12) {
        left = Math.max(12, Math.min(rect.left, vw - panelW - 12));
      }
      let top = rect.top - 24;
      if (top + maxH > vh - 16) {
        top = Math.max(16, vh - maxH - 16);
      }
      if (top < 16) top = 16;
      setPos({ top, left, maxHeight: maxH });
    };

    computePos();
    window.addEventListener('resize', computePos);
    window.addEventListener('scroll', computePos, true);
    return () => {
      window.removeEventListener('resize', computePos);
      window.removeEventListener('scroll', computePos, true);
    };
  }, [anchorEl]);

  // Click outside & Escape close
  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onClose();
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [anchorEl, onClose]);

  const query = search.trim().toLowerCase();

  const filteredBuiltin = useMemo(
    () =>
      EDITOR_FONTS.filter(
        (f) =>
          !query ||
          f.label.toLowerCase().includes(query) ||
          f.license.toLowerCase().includes(query) ||
          f.id.toLowerCase().includes(query)
      ),
    [query]
  );

  const filteredLocal = useMemo(
    () =>
      localFonts.filter(
        (f) =>
          !query ||
          f.label.toLowerCase().includes(query) ||
          (f.fileName || '').toLowerCase().includes(query) ||
          (f.folderName || '').toLowerCase().includes(query)
      ),
    [localFonts, query]
  );

  const filteredSystemAdded = useMemo(
    () =>
      systemAddedFonts.filter(
        (f) =>
          !query ||
          f.label.toLowerCase().includes(query) ||
          f.family.toLowerCase().includes(query)
      ),
    [systemAddedFonts, query]
  );

  const addedSystemFamilies = useMemo(
    () => new Set(systemAddedFonts.map((f) => f.family.toLowerCase())),
    [systemAddedFonts]
  );

  const filteredScannedSystem = useMemo(() => {
    if (!scannedSystem) return [];
    return scannedSystem
      .filter(
        (c) =>
          !query ||
          c.family.toLowerCase().includes(query) ||
          c.fullName.toLowerCase().includes(query)
      )
      .slice(0, 80);
  }, [scannedSystem, query]);

  const handleQuickFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const prevIds = new Set(getCustomFonts().map((f) => f.id));
      const res = await importFontFiles(files, { source: 'file' });
      if (res.added > 0) {
        const latest = getCustomFonts().find((f) => !prevIds.has(f.id)) ?? getCustomFonts()[0];
        if (latest) {
          onSelect(latest.id);
          onClose();
        }
        setStatusMsg(null);
      } else {
        setStatusMsg(res.errors[0] || '未能加载字体文件（支持 .ttf/.otf/.woff/.woff2）');
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleQuickFolder = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await pickFontDirectoryWithPicker();
      if (!res.supported) {
        folderInputRef.current?.click();
        return;
      }
      if (res.cancelled) return;
      if ((res.added ?? 0) > 0) {
        const firstDir = getCustomFonts().find((f) => f.source === 'directory');
        if (firstDir) {
          onSelect(firstDir.id);
        }
        setStatusMsg(`已从目录「${res.folderName}」加载 ${res.added} 款字体`);
      } else {
        setStatusMsg(`目录「${res.folderName}」中未找到字体文件`);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '读取字体目录失败');
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const firstRel = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const folderName = firstRel.split('/')[0] || '自定义字体目录';
      const res = await importFontFiles(files, {
        source: 'directory',
        folderName,
        replaceDirectory: true,
      });
      if (res.added > 0) {
        const firstDir = getCustomFonts().find((f) => f.source === 'directory');
        if (firstDir) {
          onSelect(firstDir.id);
        }
        setStatusMsg(`已从目录「${folderName}」加载 ${res.added} 款字体`);
      } else {
        setStatusMsg(`目录「${folderName}」中未找到可用字体文件`);
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRescan = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await rescanSavedFontDirectory();
      setStatusMsg(`已重扫「${res.folderName}」，共 ${res.added} 款字体`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : '重扫失败，请重新选择字体文件夹');
    } finally {
      setBusy(false);
    }
  };

  const handleScanSystem = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const list = await queryInstalledSystemFonts();
      setScannedSystem(list);
      if (list.length === 0) setStatusMsg('未检测到本机已安装字体');
    } catch (err) {
      setScannedSystem(null);
      setStatusMsg(err instanceof Error ? err.message : '无法读取本机系统字体');
    } finally {
      setBusy(false);
    }
  };

  const handleAddManual = async (name?: string) => {
    const clean = (name ?? manualInput).trim();
    if (!clean) return;
    const entry = await addSystemOrManualFont(clean, name ? 'system' : 'manual');
    if (!name) setManualInput('');
    setStatusMsg(null);
    onSelect(entry.id);
    onClose();
  };

  const renderCustomRow = (cf: CustomFontEntry) => {
    const active = cf.id === value;
    const subLabel =
      cf.source === 'directory'
        ? `字体目录${cf.folderName ? ` · ${cf.folderName}` : ''}`
        : cf.source === 'file'
          ? `本地文件${cf.fileName ? ` · ${cf.fileName}` : ''}`
          : cf.source === 'system'
            ? '本机已安装字体'
            : '手动指定系统字体';

    return (
      <div
        key={cf.id}
        className={`group flex items-center gap-2 rounded-xl px-3 py-2 transition-colors ${
          active
            ? 'bg-[#EFEBFD] text-[#5E45F8]'
            : 'text-[#1A172B] hover:bg-[#F5F4FA]'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onSelect(cf.id);
            onClose();
          }}
          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
        >
          <div className="min-w-0 flex-1">
            <div
              className="truncate text-[13px] font-semibold leading-[1.25]"
              style={{ fontFamily: cf.css }}
            >
              {cf.label}
            </div>
            <div className="mt-0.5 truncate text-[10.5px] leading-[1.25] text-[#7D7893]">
              {subLabel}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="select-none text-[28px] leading-none tracking-tight opacity-90"
              style={{ fontFamily: cf.css }}
            >
              10:24
            </span>
            {active && <Check className="h-4 w-4 text-[#5E45F8]" />}
          </div>
        </button>
        <button
          type="button"
          title="移除此字体"
          onClick={(e) => {
            e.stopPropagation();
            void removeCustomFont(cf.id);
          }}
          className="shrink-0 rounded-md p-1 text-[#9A96AE] opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  };

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label="字体选择器"
      style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight }}
      className="fixed z-[120] flex w-[408px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-[#E2DFF2] bg-white shadow-[0_22px_54px_rgba(24,10,68,0.22)]"
    >
      {/* Top header */}
      <div className="flex items-center justify-between border-b border-[#EFEFF6] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#EFEBFD] text-[#5E45F8]">
            <Type className="h-3.5 w-3.5" />
          </span>
          <span className="text-[13px] font-bold text-[#1A172B]">选择字体样式</span>
        </div>
        <button
          type="button"
          aria-label="关闭字体面板"
          onClick={onClose}
          className="rounded-lg p-1 text-[#7D7893] hover:bg-[#F5F4FA] hover:text-[#1A172B]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Category tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-[#EFEFF6] bg-[#FAF9FE] p-1.5">
        {[
          { id: 'builtin' as const, label: '软件内置', count: EDITOR_FONTS.length, icon: Sparkles },
          { id: 'local' as const, label: '本地/目录', count: localFonts.length, icon: FolderOpen },
          { id: 'system' as const, label: '系统字体', count: systemAddedFonts.length, icon: Monitor },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setStatusMsg(null);
              }}
              className={`flex items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11.5px] font-semibold transition-all ${
                active
                  ? 'bg-white text-[#5E45F8] shadow-xs ring-1 ring-[#E6E4F2]'
                  : 'text-[#6B6880] hover:text-[#1A172B]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  active ? 'bg-[#EFEBFD] text-[#5E45F8]' : 'bg-[#ECEAF6] text-[#7A7690]'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search bar */}
      <div className="border-b border-[#F3F1FA] px-3 py-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A96AE]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'builtin'
                ? '搜索内置字体...'
                : tab === 'local'
                  ? '搜索已导入的目录/文件字体...'
                  : '搜索系统字体名...'
            }
            className="w-full rounded-xl border border-[#E6E4F2] bg-[#F8F7FC] py-1.5 pl-8 pr-3 text-[12px] text-[#1A172B] outline-none focus:border-[#5E45F8] focus:bg-white"
          />
        </div>
      </div>

      {/* Body content per tab */}
      <div className="studio-scroll min-h-[200px] flex-1 space-y-1 overflow-y-auto p-2">
        {tab === 'builtin' && (
          <>
            {filteredBuiltin.length === 0 ? (
              <div className="py-10 text-center text-[12px] text-[#7D7893]">没有匹配的内置字体</div>
            ) : (
              filteredBuiltin.map((f) => {
                const active = f.id === value;
                return (
                  <button
                    key={f.id || 'default'}
                    type="button"
                    onClick={() => {
                      onSelect(f.id);
                      onClose();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                      active
                        ? 'bg-[#EFEBFD] text-[#5E45F8]'
                        : 'text-[#1A172B] hover:bg-[#F5F4FA]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className="truncate text-[13px] font-semibold leading-[1.25]"
                        style={{ fontFamily: f.css || undefined }}
                      >
                        {f.label}
                      </div>
                      <div className="mt-0.5 truncate text-[10.5px] leading-[1.25] text-[#7D7893]">
                        {f.license}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className="select-none text-[28px] leading-none tracking-tight opacity-90"
                        style={{ fontFamily: f.css || undefined }}
                      >
                        10:24
                      </span>
                      {active && <Check className="h-4 w-4 text-[#5E45F8]" />}
                    </div>
                  </button>
                );
              })
            )}
          </>
        )}

        {tab === 'local' && (
          <div className="space-y-2">
            {/* Local directory & file toolbar */}
            <div className="rounded-xl border border-[#ECEAF6] bg-[#FAF9FE] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-bold text-[#1A172B]">
                    {dirConfig.folderName ? `目录：${dirConfig.folderName}` : '未关联本地字体目录'}
                  </div>
                  <div className="text-[10px] text-[#7A7690]">
                    支持批量导入 .ttf / .otf / .woff / .woff2
                  </div>
                </div>
                {dirConfig.hasSavedHandle && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRescan()}
                    title="重新扫描字体目录"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E6E4F2] bg-white px-2 py-1 text-[11px] font-semibold text-[#5E45F8] hover:bg-[#EFEBFD]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>重扫</span>
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickFolder()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#5E45F8] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-[#4D34E6] disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>{dirConfig.folderName ? '更换字体目录' : '选择字体目录'}</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-[#E6E4F2] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#1A172B] hover:border-[#5E45F8] hover:text-[#5E45F8]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>导入字体文件</span>
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                {statusMsg}
              </div>
            )}

            {filteredLocal.length === 0 ? (
              <div className="py-7 text-center text-[11.5px] text-[#7D7893]">
                {localFonts.length === 0
                  ? '暂未加载本地字体，请点击上方按钮选择字体文件夹或字体文件'
                  : '没有匹配的本地字体'}
              </div>
            ) : (
              <div className="space-y-0.5">{filteredLocal.map(renderCustomRow)}</div>
            )}
          </div>
        )}

        {tab === 'system' && (
          <div className="space-y-2.5">
            {/* System font controls */}
            <div className="rounded-xl border border-[#ECEAF6] bg-[#FAF9FE] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#56526B]">
                  读取本机或手动添加系统字体
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleScanSystem()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#5E45F8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#4D34E6] disabled:opacity-50"
                >
                  <Monitor className="h-3 w-3" />
                  <span>扫描本机字体</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddManual();
                    }
                  }}
                  placeholder="输入电脑已装字体名，如 DIN Alternate"
                  className="min-w-0 flex-1 rounded-lg border border-[#E6E4F2] bg-white px-2.5 py-1.5 text-[11.5px] outline-none focus:border-[#5E45F8]"
                />
                <button
                  type="button"
                  disabled={!manualInput.trim()}
                  onClick={() => void handleAddManual()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E6E4F2] bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-[#5E45F8] hover:bg-[#EFEBFD] disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>添加</span>
                </button>
              </div>
            </div>

            {statusMsg && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                {statusMsg}
              </div>
            )}

            {filteredSystemAdded.length > 0 && (
              <div className="space-y-0.5">
                <div className="px-1.5 text-[10.5px] font-bold text-[#7D7893]">
                  已添加的系统字体 ({filteredSystemAdded.length})
                </div>
                {filteredSystemAdded.map(renderCustomRow)}
              </div>
            )}

            {scannedSystem && scannedSystem.length > 0 ? (
              <div className="space-y-1">
                <div className="px-1.5 text-[10.5px] font-bold text-[#7D7893]">
                  扫描到的电脑字体（点击直接选用）
                </div>
                {filteredScannedSystem.map((cand) => {
                  const already = addedSystemFamilies.has(cand.family.toLowerCase());
                  return (
                    <button
                      key={cand.family}
                      type="button"
                      onClick={() => void handleAddManual(cand.family)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-[#F5F4FA]"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-[13px] font-semibold leading-[1.25] text-[#1A172B]"
                          style={{ fontFamily: `'${cand.family}', sans-serif` }}
                        >
                          {cand.family}
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] leading-[1.25] text-[#7D7893]">
                          {already ? '已加入系统字体列表' : '本机已安装字体 · 点击选用'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className="select-none text-[26px] leading-none tracking-tight text-[#3E3A54]"
                          style={{ fontFamily: `'${cand.family}', sans-serif` }}
                        >
                          10:24
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                            already ? 'bg-[#EFEBFD] text-[#5E45F8]' : 'bg-[#F3F2F8] text-[#6B6880]'
                          }`}
                        >
                          {already ? '已启用' : '选用'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-1.5 pt-1">
                <div className="px-1 text-[10.5px] font-semibold text-[#7D7893]">
                  常用系统字体快捷添加
                </div>
                <div className="flex flex-wrap gap-1.5 px-1">
                  {POPULAR_SYSTEM_PRESETS.filter(
                    (name) => !query || name.toLowerCase().includes(query)
                  ).map((name) => {
                    const already = addedSystemFamilies.has(name.toLowerCase());
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => void handleAddManual(name)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                          already
                            ? 'border-[#C5BDF5] bg-[#EFEBFD] text-[#5E45F8]'
                            : 'border-[#E6E4F2] bg-white text-[#1A172B] hover:border-[#5E45F8] hover:text-[#5E45F8]'
                        }`}
                        style={{ fontFamily: `'${name}', sans-serif` }}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ttf,.otf,.woff,.woff2"
        onChange={(e) => void handleQuickFiles(e)}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept=".ttf,.otf,.woff,.woff2"
        onChange={(e) => void handleFallbackFolder(e)}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
    </div>,
    document.body
  );
};
