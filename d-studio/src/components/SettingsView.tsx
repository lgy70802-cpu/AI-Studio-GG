import React, { useEffect, useState } from 'react';
import { HardDrive, Power, ShieldCheck, Sparkles, Sliders, Type, RefreshCw } from 'lucide-react';
import { ThemeItem } from '../data/themes';
import {
  cancelPackage,
  cleanTemporaryFiles,
  desktopMode,
  desktopPreferences,
  exportPackage,
  importPackage,
  inspectPackage,
  PackageSummary,
  scanDevices,
  setAutoStartNative,
  setCloseToTray,
  setRestoreOutput,
} from '../services/desktopBridge';
import { FontSettingsSection } from './FontSettingsSection';
import { UpdatesPanel } from './UpdatesPanel';

interface SettingsViewProps {
  themes: ThemeItem[];
  onFlushLibrary: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type SettingsTab = 'all' | 'general' | 'fonts' | 'storage';

export const SettingsView: React.FC<SettingsViewProps> = ({
  themes,
  onFlushLibrary,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('all');
  const [closeToTray, setCloseToTrayState] = useState(false);
  const [autoStart, setAutoStart] = useState(!desktopMode);
  const [packageProgress, setPackageProgress] = useState('');
  const [packageBusy, setPackageBusy] = useState(false);
  const [packagePreview, setPackagePreview] = useState<PackageSummary | null>(null);
  const [packageThemeId, setPackageThemeId] = useState('');
  const [restoreOutput, setRestoreOutputState] = useState(true);
  const [hardwareAccel, setHardwareAccel] = useState(true);
  const [smoothFade, setSmoothFade] = useState(true);

  useEffect(() => {
    const update = (event: Event) => setPackageProgress((event as CustomEvent<string>).detail);
    window.addEventListener('studio-package-progress', update);
    return () => window.removeEventListener('studio-package-progress', update);
  }, []);

  useEffect(() => {
    if (desktopMode) {
      void scanDevices()
        .then((state) => setRestoreOutputState(state.restore))
        .catch(console.error);
      void desktopPreferences()
        .then((state) => {
          setAutoStart(state.autoStart);
          setCloseToTrayState(state.closeToTray);
        })
        .catch(console.error);
    }
  }, []);

  const packageAction = async (action: () => Promise<void>) => {
    if (packageBusy) return;
    setPackageProgress('等待选择文件或处理备份…');
    setPackageBusy(true);
    try {
      await onFlushLibrary();
      await action();
    } catch (error) {
      onNotify((error as Error).message);
    } finally {
      setPackageBusy(false);
      setPackageProgress('');
    }
  };

  const toggleRows = [
    ...(desktopMode
      ? [
          {
            icon: Power,
            title: '关闭窗口时最小化到系统托盘',
            desc: '保留设备输出，可从托盘菜单退出软件',
            checked: closeToTray,
            disabled: false,
            toggle: () => {
              void setCloseToTray(!closeToTray)
                .then((v) => setCloseToTrayState(v.closeToTray))
                .catch((e) => onNotify(e.message));
            },
          },
          {
            icon: Power,
            title: '启动时恢复上次输出',
            desc: '按设备序列号恢复壁纸与方向，已暂停的设备保持暂停',
            checked: restoreOutput,
            disabled: false,
            toggle: () => {
              void setRestoreOutput(!restoreOutput)
                .then((value) => setRestoreOutputState(Boolean(value)))
                .catch(console.error);
            },
          },
        ]
      : []),
    {
      icon: Power,
      title: '开机自动启动 小屏宝PixBuddy',
      desc: desktopMode
        ? '当前 Windows 用户登录后最小化启动，按恢复设置处理输出'
        : '系统登录后静默驻留托盘并立即恢复上次副屏内容',
      checked: autoStart,
      disabled: false,
      toggle: () => {
        if (desktopMode) {
          void setAutoStartNative(!autoStart)
            .then((v) => setAutoStart(v.autoStart))
            .catch((e) => onNotify(e.message));
        } else {
          setAutoStart((v) => !v);
        }
      },
    },
    {
      icon: Sparkles,
      title: 'GPU 硬件渲染加速',
      desc: desktopMode
        ? '由 WebView2 按驱动能力自动选择，暂不支持手动切换'
        : '使用显卡加速高帧率时钟与玻璃拟态过渡效果',
      checked: desktopMode ? false : hardwareAccel,
      disabled: desktopMode,
      toggle: () => setHardwareAccel((v) => !v),
    },
    {
      icon: ShieldCheck,
      title: '丝滑淡入切换动效',
      desc: desktopMode
        ? '设备切换淡入尚未接入，当前直接切换内容'
        : '轮播或手动更换主题时启用 300ms 柔光渐变过渡',
      checked: desktopMode ? false : smoothFade,
      disabled: desktopMode,
      toggle: () => setSmoothFade((v) => !v),
    },
  ];

  const generalCard = (
    <section className="rounded-[22px] border border-[#ECEAF6] bg-white p-6">
      <div className="border-b border-[#F1EFF8] pb-4">
        <h3 className="text-[16px] font-bold text-[#1A172B]">启动与渲染偏好</h3>
        <p className="mt-0.5 text-[12.5px] text-[#7A7690]">
          配置托盘驻留、启动自启与画面渲染性能策略
        </p>
      </div>
      <div className="divide-y divide-[#F1EFF8]">
        {toggleRows.map((row) => {
          const Icon = row.icon;
          return (
            <div key={row.title} className="flex items-center justify-between gap-4 py-4 first:pt-4 last:pb-0">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3F0FF] text-[#5E45F8]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-bold text-[#1A172B]">{row.title}</div>
                  <div className="mt-0.5 text-[12px] leading-relaxed text-[#7A7690]">{row.desc}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={row.toggle}
                disabled={row.disabled}
                aria-label={row.title}
                role="switch"
                aria-checked={row.checked}
                className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  row.checked ? 'bg-[#5E45F8]' : 'bg-[#D6D3E6]'
                }`}
              >
                <span
                  className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    row.checked ? 'left-6' : 'left-1'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );

  const storageAndUpdatesCard = (
    <section className="rounded-[22px] border border-[#ECEAF6] bg-white p-6">
      <div className="border-b border-[#F1EFF8] pb-4">
        <h3 className="text-[16px] font-bold text-[#1A172B]">软件更新与存储维护</h3>
        <p className="mt-0.5 text-[12.5px] text-[#7A7690]">
          检查桌面端版本更新、清理导入缓存及管理完整工作区备份
        </p>
      </div>

      <div className="divide-y divide-[#F1EFF8]">
        <div className="py-4">
          <UpdatesPanel flush={onFlushLibrary} embedded />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3F0FF] text-[#5E45F8]">
              <HardDrive className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[13.5px] font-bold text-[#1A172B]">临时导入文件</div>
              <div className="mt-0.5 text-[12px] text-[#7A7690]">
                仅清理未使用的导入残留，保留素材与工程
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (desktopMode) {
                void cleanTemporaryFiles()
                  .then((v) =>
                    onNotify(`已清理 ${(v.bytes / 1048576).toFixed(2)} MiB 临时文件`)
                  )
                  .catch((e) => onNotify(e.message));
              } else {
                onNotify('当前为浏览器预览环境，暂无本地缓存残留需要清理');
              }
            }}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[#E6E4F2] bg-[#FAF9FE] px-4 py-2 text-[12px] font-semibold text-[#5E45F8] transition-colors hover:border-[#5E45F8] hover:bg-[#EFEBFD]"
          >
            立即清理
          </button>
        </div>

        {desktopMode && (
          <div className="space-y-3 pt-4">
            <div>
              <h4 className="text-[13.5px] font-bold text-[#1A172B]">备份、迁移与工程包</h4>
              <p className="mt-0.5 text-[12px] leading-relaxed text-[#7A7690]">
                完整备份包含资源库、回收素材、图片和视频依赖、列表、定时及设备状态。工程包可独立导入另一台电脑。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {packageBusy && (
                <p role="status" className="w-full text-xs text-[#7A7690]">
                  {packageProgress}
                </p>
              )}
              <button
                type="button"
                disabled={packageBusy}
                className="rounded-xl bg-[#5E45F8] px-3.5 py-2 text-[12px] font-semibold text-white hover:bg-[#4D34E6] disabled:opacity-50"
                onClick={() =>
                  void packageAction(async () => {
                    const result = await exportPackage();
                    if (!result.cancelled) onNotify('完整备份已保存：' + result.path);
                  })
                }
              >
                导出完整备份
              </button>
              <button
                type="button"
                disabled={packageBusy}
                className="rounded-xl border border-[#E6E4F2] bg-[#FAF9FE] px-3.5 py-2 text-[12px] font-semibold text-[#1A172B] hover:border-[#5E45F8] hover:text-[#5E45F8] disabled:opacity-50"
                onClick={() =>
                  void packageAction(async () => {
                    const result = await inspectPackage();
                    if (!result.cancelled) setPackagePreview(result);
                  })
                }
              >
                导入或恢复备份包
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="选择导出工程"
                value={packageThemeId}
                onChange={(e) => setPackageThemeId(e.target.value)}
                className="min-w-[200px] flex-1 rounded-xl border border-[#E6E4F2] bg-[#F8F7FC] px-3 py-2 text-[12px] text-[#1A172B] outline-none focus:border-[#5E45F8]"
              >
                <option value="">选择一个工程或素材</option>
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.displayName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={packageBusy || !packageThemeId}
                className="rounded-xl border border-[#E6E4F2] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#1A172B] hover:border-[#5E45F8] hover:text-[#5E45F8] disabled:opacity-45"
                onClick={() =>
                  void packageAction(async () => {
                    const result = await exportPackage(packageThemeId);
                    if (!result.cancelled) onNotify('工程包已保存：' + result.path);
                  })
                }
              >
                导出工程包
              </button>
            </div>
            {packageBusy && (
              <p role="status" className="text-[12px] text-[#7A7690]">
                正在校验或传输，请勿关闭软件…
              </p>
            )}
            {packagePreview && (
              <div
                role="dialog"
                aria-label="备份包导入预览"
                className="space-y-3 rounded-xl border border-[#E6E4F2] bg-[#FAF9FE] p-4 text-[12px]"
              >
                <p className="font-semibold text-[#1A172B]">
                  已通过完整性校验：{packagePreview.themes} 项素材、{packagePreview.playlists} 个列表、
                  {packagePreview.schedules} 条定时。
                </p>
                <p className="text-[#6B6880]">{packagePreview.note}</p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      'merge',
                      ...(packagePreview.scope === 'workspace' ? ['restore'] : []),
                    ] as ('merge' | 'restore')[]
                  ).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={packageBusy}
                      className="rounded-lg border border-[#E6E4F2] bg-white px-3 py-2 font-semibold text-[#1A172B] hover:border-[#5E45F8]"
                      onClick={() =>
                        void packageAction(async () => {
                          const result = await importPackage(packagePreview.token, mode);
                          Object.entries(result.preferences ?? {}).forEach(([key, value]) => {
                            if (typeof value !== 'string') return;
                            if (key === 'd92-te-custom-assets-v1') {
                              const incoming = JSON.parse(value);
                              if (!Array.isArray(incoming))
                                throw new Error('自定义素材预设格式无效。');
                              const existing =
                                mode === 'merge'
                                  ? JSON.parse(localStorage.getItem(key) || '[]')
                                  : [];
                              const merged = [...existing];
                              for (const preset of incoming) {
                                if (
                                  merged.some(
                                    (item) =>
                                      JSON.stringify(item.elements) ===
                                        JSON.stringify(preset.elements) &&
                                      item.name === preset.name
                                  )
                                )
                                  continue;
                                merged.push({
                                  ...preset,
                                  id: merged.some((item) => item.id === preset.id)
                                    ? crypto.randomUUID()
                                    : preset.id,
                                });
                              }
                              localStorage.setItem(key, JSON.stringify(merged));
                            } else if (mode === 'restore' && key.startsWith('studio-')) {
                              localStorage.setItem(key, value);
                            }
                          });
                          location.reload();
                        })
                      }
                    >
                      {mode === 'merge' ? '合并导入，保留原内容' : '恢复整份备份并暂停输出'}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={packageBusy}
                    className="rounded-lg px-3 py-2 text-[#7A7690] hover:text-[#1A172B]"
                    onClick={() => {
                      setPackagePreview(null);
                      void cancelPackage().catch((e) => onNotify(e.message));
                    }}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="space-y-6">
      {/* Top Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] border border-[#ECEAF6] bg-white p-5 sm:px-6">
        <div>
          <h2 className="text-[20px] font-bold text-[#1A172B]">系统与偏好设置</h2>
          <p className="mt-0.5 text-[13px] text-[#7A7690]">
            管理启动策略、画面渲染、本地字体目录及软件更新维护
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F4F3FA] p-1"
          role="tablist"
          aria-label="设置分类切换"
        >
          {(
            [
              { id: 'all', label: '全部设置', icon: null },
              { id: 'general', label: '常规与渲染', icon: Sliders },
              { id: 'fonts', label: '字体管理', icon: Type },
              { id: 'storage', label: '更新与存储', icon: RefreshCw },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#5E45F8] shadow-xs'
                    : 'text-[#6B6880] hover:text-[#1A172B]'
                }`}
              >
                {Icon && <Icon className="h-3.5 w-3.5" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Layout */}
      {activeTab === 'all' ? (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
          <div className="space-y-6 xl:col-span-5">
            {generalCard}
            {storageAndUpdatesCard}
          </div>
          <div className="xl:col-span-7">
            <FontSettingsSection onNotify={onNotify} />
          </div>
        </div>
      ) : activeTab === 'general' ? (
        <div className="max-w-4xl">{generalCard}</div>
      ) : activeTab === 'fonts' ? (
        <div className="max-w-5xl">
          <FontSettingsSection onNotify={onNotify} />
        </div>
      ) : (
        <div className="max-w-4xl">{storageAndUpdatesCard}</div>
      )}
    </div>
  );
};
