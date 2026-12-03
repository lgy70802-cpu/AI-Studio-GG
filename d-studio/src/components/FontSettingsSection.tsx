import React, { useMemo, useRef, useState } from 'react';
import { FolderOpen, RefreshCw, Upload, Type, Trash2, Search, Plus, Monitor } from 'lucide-react';
import {
  addSystemOrManualFont,
  clearDirectoryFonts,
  importFontFiles,
  pickFontDirectoryWithPicker,
  queryInstalledSystemFonts,
  removeCustomFont,
  rescanSavedFontDirectory,
  saveFontDirectoryPathHint,
  SystemFontCandidate,
  useCustomFonts,
} from '../services/customFontStore';

interface FontSettingsSectionProps {
  onNotify: (msg: string) => void;
}

export const FontSettingsSection: React.FC<FontSettingsSectionProps> = ({ onNotify }) => {
  const { fonts, dirConfig } = useCustomFonts();
  const [pathInput, setPathInput] = useState(dirConfig.pathHint);
  const [manualName, setManualName] = useState('');
  const [busy, setBusy] = useState(false);
  const [systemFonts, setSystemFonts] = useState<SystemFontCandidate[] | null>(null);
  const [systemFilter, setSystemFilter] = useState('');
  const [systemHint, setSystemHint] = useState<string | null>(null);
  const [activeListFilter, setActiveListFilter] = useState<'all' | 'local' | 'system'>('all');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const localFonts = useMemo(
    () => fonts.filter((f) => f.source === 'directory' || f.source === 'file'),
    [fonts]
  );
  const systemAddedFonts = useMemo(
    () => fonts.filter((f) => f.source === 'system' || f.source === 'manual'),
    [fonts]
  );

  const handlePickFolder = async () => {
    setBusy(true);
    try {
      const res = await pickFontDirectoryWithPicker();
      if (!res.supported) {
        folderInputRef.current?.click();
        return;
      }
      if (res.cancelled) return;
      if ((res.added ?? 0) === 0) {
        onNotify(`文件夹「${res.folderName}」内未检测到 .ttf / .otf / .woff / .woff2 字体文件`);
      } else {
        onNotify(`已从字体目录「${res.folderName}」加载 ${res.added} 款字体`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '读取字体文件夹失败');
    } finally {
      setBusy(false);
    }
  };

  const handleFallbackFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
      if (res.added === 0) {
        onNotify(`目录「${folderName}」中未找到可用字体文件（支持 TTF / OTF / WOFF / WOFF2）`);
      } else {
        onNotify(`已从目录「${folderName}」导入 ${res.added} 款字体`);
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setBusy(true);
    try {
      const res = await importFontFiles(files, { source: 'file' });
      if (res.added > 0) {
        onNotify(`已导入 ${res.added} 款本地字体文件`);
      } else {
        onNotify(res.errors[0] || '未导入有效字体文件（支持 .ttf / .otf / .woff / .woff2）');
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRescan = async () => {
    setBusy(true);
    try {
      const res = await rescanSavedFontDirectory();
      onNotify(`已重新扫描「${res.folderName}」，共加载 ${res.added} 款字体`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重扫目录失败，请重新选择字体文件夹');
    } finally {
      setBusy(false);
    }
  };

  const handleQuerySystemFonts = async () => {
    setBusy(true);
    setSystemHint(null);
    try {
      const list = await queryInstalledSystemFonts();
      setSystemFonts(list);
      if (list.length === 0) {
        setSystemHint('未检测到本机已安装字体');
      }
    } catch (err) {
      setSystemFonts(null);
      setSystemHint(err instanceof Error ? err.message : '无法读取本机系统字体');
    } finally {
      setBusy(false);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualName.trim();
    if (!clean) return;
    try {
      const added = await addSystemOrManualFont(clean, 'manual');
      setManualName('');
      onNotify(`已添加字体「${added.label}」，可在编辑器字体列表中选择`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '添加字体失败');
    }
  };

  const filteredSystem = systemFonts
    ? systemFonts.filter((item) => {
        const q = systemFilter.trim().toLowerCase();
        if (!q) return true;
        return item.family.toLowerCase().includes(q) || item.fullName.toLowerCase().includes(q);
      })
    : [];

  const addedFamilies = new Set(fonts.map((f) => f.family.toLowerCase()));

  const visibleGroups = [
    {
      key: 'local' as const,
      title: '本地字体目录与导入文件',
      items: localFonts,
    },
    {
      key: 'system' as const,
      title: '本机系统字体',
      items: systemAddedFonts,
    },
  ].filter(
    (g) =>
      g.items.length > 0 &&
      (activeListFilter === 'all' || activeListFilter === g.key)
  );

  return (
    <section className="rounded-[22px] border border-[#ECEAF6] bg-white p-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F1EFF8] pb-5">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EFEBFD] text-[#5E45F8]">
            <Type className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[16px] font-bold text-[#1A172B]">本地字体库与字体目录</h3>
            <p className="mt-0.5 text-[12.5px] text-[#7A7690]">
                可导入 TTF、OTF、WOFF 和 WOFF2 字体，也可以添加本机已安装的字体。换电脑打开工程时，请重新导入或安装所用字体。
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-mono-tabular text-[12px] text-[#6B6880] whitespace-nowrap shrink-0">
          <span>本地 {localFonts.length} 款</span>
          <span aria-hidden="true">·</span>
          <span>系统 {systemAddedFonts.length} 款</span>
        </div>
      </div>

      <div className="divide-y divide-[#F1EFF8]">
        {/* Section 1: 字体目录与文件导入 */}
        <div className="space-y-3.5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[13.5px] font-bold text-[#1A172B]">指定字体目录与导入文件</div>
              <div className="mt-0.5 font-mono-tabular text-[12px] text-[#7A7690]">
                {dirConfig.folderName
                  ? `当前目录：${dirConfig.folderName} · 已扫描 ${dirConfig.fileCount} 款字体`
                  : '尚未绑定本地字体目录，可选择字体文件夹或单个字体文件'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePickFolder()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5E45F8] px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#4D34E6] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>选择字体文件夹</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E4F2] bg-[#FAF9FE] px-3.5 py-2 text-[12px] font-semibold text-[#1A172B] transition-colors hover:border-[#5E45F8] hover:text-[#5E45F8] whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>导入字体文件</span>
              </button>
              {dirConfig.hasSavedHandle && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRescan()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E4F2] bg-white px-3 py-2 text-[12px] font-semibold text-[#1A172B] hover:border-[#5E45F8] hover:text-[#5E45F8] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>重新扫描</span>
                </button>
              )}
              {dirConfig.fileCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void clearDirectoryFonts().then(() => onNotify('已清空目录导入的字体'));
                  }}
                  className="rounded-xl px-2.5 py-2 text-[12px] font-medium text-[#7A7690] transition-colors hover:bg-rose-50 hover:text-rose-600 whitespace-nowrap shrink-0"
                >
                  清空目录
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
              placeholder="可选：记录常用字体目录路径（例如 D:\Fonts 或 C:\Windows\Fonts）"
              className="min-w-[220px] flex-1 rounded-xl border border-[#E6E4F2] bg-[#F8F7FC] px-3 py-2 text-[12px] text-[#1A172B] outline-none focus:border-[#5E45F8] focus:bg-white"
            />
            <button
              type="button"
              onClick={() => {
                saveFontDirectoryPathHint(pathInput);
                onNotify('已保存字体目录路径配置');
              }}
              className="rounded-xl border border-[#E6E4F2] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#5E45F8] transition-colors hover:bg-[#EFEBFD] whitespace-nowrap shrink-0"
            >
              保存路径
            </button>
          </div>
        </div>

        {/* Section 2: 本机系统字体 */}
        <div className="space-y-3.5 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[13.5px] font-bold text-[#1A172B]">本机系统字体读取与指定</div>
              <div className="mt-0.5 text-[12px] text-[#7A7690]">
                扫描系统已安装字体，或直接输入字体名称添加到编辑器字体列表
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleQuerySystemFonts()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E6E4F2] bg-[#FAF9FE] px-3.5 py-2 text-[12px] font-semibold text-[#1A172B] transition-colors hover:border-[#5E45F8] hover:text-[#5E45F8] whitespace-nowrap"
            >
              <Monitor className="h-3.5 w-3.5" />
              <span>扫描系统字体</span>
            </button>
          </div>

          <form onSubmit={(e) => void handleAddManual(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="手动输入本机已安装字体名（如 DIN Alternate、PingFang SC、Consolas、Roboto）"
              className="min-w-[220px] flex-1 rounded-xl border border-[#E6E4F2] bg-[#F8F7FC] px-3 py-2 text-[12px] text-[#1A172B] outline-none focus:border-[#5E45F8] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!manualName.trim()}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E6E4F2] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#5E45F8] transition-colors hover:bg-[#EFEBFD] disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加到列表</span>
            </button>
          </form>

          {systemHint && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[12px] text-amber-900">
              {systemHint}
            </div>
          )}

          {systemFonts && systemFonts.length > 0 && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular text-[12px] font-semibold text-[#56526B]">
                  扫描到 {systemFonts.length} 款系统字体
                </span>
                <div className="relative flex-1 sm:max-w-[240px]">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9A96AE]" />
                  <input
                    type="text"
                    value={systemFilter}
                    onChange={(e) => setSystemFilter(e.target.value)}
                    placeholder="筛选系统字体名称..."
                    className="w-full rounded-xl border border-[#E6E4F2] bg-[#F8F7FC] py-1.5 pl-8 pr-2.5 text-[12px] outline-none focus:border-[#5E45F8] focus:bg-white"
                  />
                </div>
              </div>
              <div className="studio-scroll grid max-h-60 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                {filteredSystem.slice(0, 80).map((cand) => {
                  const alreadyAdded = addedFamilies.has(cand.family.toLowerCase());
                  return (
                    <div
                      key={cand.family}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#EFEFF6] bg-[#FAF9FE] px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="truncate text-[13px] font-semibold leading-[1.25] text-[#1A172B]"
                          style={{ fontFamily: `'${cand.family}', sans-serif` }}
                        >
                          {cand.family}
                        </div>
                        <div className="mt-0.5 truncate text-[10.5px] leading-[1.25] text-[#7D7893]">
                          本机已安装系统字体
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span
                          className="select-none text-[26px] leading-none tracking-tight text-[#2A263D]"
                          style={{ fontFamily: `'${cand.family}', sans-serif` }}
                        >
                          10:24
                        </span>
                        <button
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() => {
                            void addSystemOrManualFont(cand.family, 'system').then(() =>
                              onNotify(`已添加系统字体「${cand.family}」`)
                            );
                          }}
                          className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                            alreadyAdded
                              ? 'bg-[#EFEBFD] text-[#5E45F8]'
                              : 'bg-white text-[#1A172B] ring-1 ring-[#E6E4F2] hover:bg-[#5E45F8] hover:text-white'
                          }`}
                        >
                          {alreadyAdded ? '已添加' : '添加'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Section 3: 已加载字体列表 */}
        <div className="space-y-3.5 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13.5px] font-bold text-[#1A172B]">
              已启用自定义字体 ({fonts.length})
            </div>
            {fonts.length > 0 && (
              <div className="flex items-center gap-1 rounded-xl bg-[#F4F3FA] p-1">
                {[
                  { id: 'all' as const, label: `全部 (${fonts.length})` },
                  { id: 'local' as const, label: `本地/目录 (${localFonts.length})` },
                  { id: 'system' as const, label: `系统字体 (${systemAddedFonts.length})` },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setActiveListFilter(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      activeListFilter === opt.id
                        ? 'bg-white text-[#5E45F8] shadow-xs'
                        : 'text-[#6B6880] hover:text-[#1A172B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {fonts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFDCF0] bg-[#FAF9FE] py-8 text-center text-[12.5px] text-[#7A7690]">
              尚未添加本地目录或系统自定义字体，可通过上方操作导入后在主题编辑器中实时使用
            </div>
          ) : (
            <div className="space-y-4">
              {visibleGroups.map((group) => (
                <div key={group.key} className="space-y-2">
                  <div className="text-[12px] font-semibold text-[#6B6880]">
                    {group.title} · {group.items.length} 款
                  </div>
                  <div className="studio-scroll grid max-h-64 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2">
                    {group.items.map((font) => {
                      const sourceDesc =
                        font.source === 'directory'
                          ? `字体目录${font.folderName ? ` · ${font.folderName}` : ''}`
                          : font.source === 'file'
                            ? `本地文件${font.fileName ? ` · ${font.fileName}` : ''}`
                            : font.source === 'system'
                              ? '本机已安装字体'
                              : '手动指定系统字体';

                      return (
                        <div
                          key={font.id}
                          className="group flex items-center justify-between gap-3 rounded-xl border border-[#EFEFF6] bg-[#FAF9FE] px-3 py-2.5 transition-colors hover:border-[#DCD6F7] hover:bg-white"
                        >
                          <div className="min-w-0 flex-1">
                            <div
                              className="truncate text-[13px] font-semibold leading-[1.25] text-[#1A172B]"
                              style={{ fontFamily: font.css }}
                            >
                              {font.label}
                            </div>
                            <div className="mt-0.5 truncate text-[10.5px] leading-[1.25] text-[#7D7893]">
                              {sourceDesc}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className="select-none text-[28px] leading-none tracking-tight text-[#2A263D]"
                              style={{ fontFamily: font.css }}
                            >
                              10:24
                            </span>
                            <button
                              type="button"
                              aria-label={`删除字体 ${font.label}`}
                              onClick={() => {
                                void removeCustomFont(font.id).then(() =>
                                  onNotify(`已移除字体「${font.label}」`)
                                );
                              }}
                              className="rounded-lg p-1.5 text-[#9A96AE] transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".ttf,.otf,.woff,.woff2"
        onChange={(e) => void handleFilesSelected(e)}
        className="hidden"
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        accept=".ttf,.otf,.woff,.woff2"
        onChange={(e) => void handleFallbackFolderInput(e)}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
    </section>
  );
};
