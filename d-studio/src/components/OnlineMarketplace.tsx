import { Film, Image, LayoutTemplate, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ThemeItem } from '../data/themes';
import { downloadOnlineWallpaper, listOnlineWallpapers, loadOnlineArtwork, downloadOnlineTemplate, listOnlineTemplates } from '../services/desktopBridge';
import { projectFromResource } from '../services/resourceProject';
import { CLIENT_ENGINE_VERSION, type EditorThemeProject } from '../types/editor';

const categories = ['全部', '壁纸', '视频', '主题'] as const;
type Category = typeof categories[number];
type Item = { id: string; name: string; type: Exclude<Category, '全部'>; version?: string | null;
  thumbnailUrl?: string | null; hot: number; added: number };

function Artwork({ url, icon }: { url?: string | null; icon: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    const target = viewport.current;
    setPreview(null);
    if (!url || !target) return;
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void loadOnlineArtwork(url).then(image => {
        if (active) setPreview(image);
      }).catch(() => {});
    }, { rootMargin: '120px' });
    observer.observe(target);
    return () => { active = false; observer.disconnect(); };
  }, [url]);
  return <div ref={viewport} className="relative grid aspect-[4/1] place-items-center overflow-hidden bg-[#201848] text-[#B9ACEA]">
    {icon}
    {preview && <img alt="" src={preview} className="absolute inset-0 h-full w-full object-cover"
      onError={() => setPreview(null)} />}
  </div>;
}

function isNewerVersion(candidate: string, installed: string) {
  const version = /^\d+\.\d+\.\d+$/;
  if (!version.test(candidate) || !version.test(installed)) return false;
  const current = installed.split('.').map(Number);
  const next = candidate.split('.').map(Number);
  const difference = next.findIndex((part, index) => part !== current[index]);
  return difference >= 0 && next[difference] > current[difference];
}


export function OnlineMarketplace({ themes, search, fallback, onImport, onOpen }: {
  themes: ThemeItem[]; search: string; fallback: ReactNode;
  onImport: (items: ThemeItem[]) => void; onOpen: (project: EditorThemeProject) => void;
}) {
  const [media, setMedia] = useState<Awaited<ReturnType<typeof listOnlineWallpapers>>>();
  const [templates, setTemplates] = useState<Awaited<ReturnType<typeof listOnlineTemplates>>>();
  const [category, setCategory] = useState<Category>('全部');
  const [sort, setSort] = useState<'热门' | '新上架'>('热门');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setStatus('');
    void Promise.allSettled([listOnlineWallpapers(), listOnlineTemplates()]).then(([files, projects]) => {
      if (!active) return;
      if (files.status === 'fulfilled') setMedia(files.value);
      if (projects.status === 'fulfilled') setTemplates(projects.value);
      if (files.status === 'rejected' || projects.status === 'rejected')
        setStatus('部分在线资源暂时无法读取，请刷新目录重试。');
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);

  async function download(id: string) {
    setBusy(true);
    setStatus('正在下载资源…');
    try {
      const wallpaper = await downloadOnlineWallpaper(id);
      if ('category' in wallpaper) {
        onImport([wallpaper]);
        setStatus('');
        return;
      }
      const now = Date.now();
      onImport([{
        id: crypto.randomUUID(), name: wallpaper.name, displayName: wallpaper.name,
        category: '壁纸', source: 'official', inLibrary: true,
        onlineResourceId: wallpaper.resourceId, onlineResourceVersion: wallpaper.resourceVersion ?? undefined,
        resolution: wallpaper.width + ' × ' + wallpaper.height,
        orientation: wallpaper.width >= wallpaper.height ? 'landscape' : 'portrait',
        imageUrl: wallpaper.imageUrl, contentHash: wallpaper.hash,
        sourceWidth: wallpaper.width, sourceHeight: wallpaper.height,
        author: 'PixBuddy', downloads: '', downloadCount: 0, publishedAt: now,
        releasedLabel: '', addedAt: now, addedLabel: '刚刚', lastUsedAt: 0, useCount: 0,
        durationMinutes: 0, inPlaylist: false, isFavorite: false, accentHex: '#6253E7',
      }]);
      setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '资源下载失败。');
    } finally {
      setBusy(false);
    }
  }


  async function open(id: string) {
    setBusy(true);
    setStatus('正在下载和校验模板…');
    try {
      const { manifest, resourceId, version } = await downloadOnlineTemplate(id, CLIENT_ENGINE_VERSION);
      onOpen(projectFromResource(manifest, resourceId, version));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '模板下载失败。');
    } finally {
      setBusy(false);
    }
  }


  if (media === null && templates === null) return fallback;
  const items: Item[] = [
    ...(media ?? []).map(item => ({ ...item, version: item.resourceVersion })),
    ...(templates ?? []).map(item => ({ ...item, type: '主题' as const })),
  ];
  const query = search.trim().toLowerCase();
  const visible = items.filter(item =>
    (category === '全部' || item.type === category) && item.name.toLowerCase().includes(query)
  ).sort((a, b) => (sort === '热门' ? b.hot - a.hot : 0) || b.added - a.added);
  const buttonClass = 'rounded-lg px-3 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50';
  return (
    <section aria-labelledby="online-marketplace-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-white p-5">
        <h2 id="online-marketplace-title" className="text-xl font-bold text-[#1A172B]">在线资源广场</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="资源分类" className="flex flex-wrap rounded-xl bg-[#F4F3FA] p-1">
            {categories.map(value => <button key={value} type="button" aria-pressed={value === category}
              className={buttonClass + (value === category ? ' bg-white text-[#5E45F8] shadow-sm' : ' text-[#514B61]')}
              onClick={() => setCategory(value)}>{value}</button>)}
          </div>
          <div role="group" aria-label="资源排序" className="flex rounded-xl bg-[#F4F3FA] p-1">
            {(['热门', '新上架'] as const).map(value => <button key={value} type="button" aria-pressed={value === sort}
              className={buttonClass + (value === sort ? ' bg-white text-[#5E45F8] shadow-sm' : ' text-[#514B61]')}
              onClick={() => setSort(value)}>{value}</button>)}
          </div>
          <button type="button" disabled={busy || loading} onClick={() => setRevision(value => value + 1)}
            className={buttonClass + ' inline-flex items-center gap-2 bg-[#F0EBFF] text-[#4E34CF]'}>
            <RefreshCw size={14} aria-hidden="true" />刷新目录
          </button>
        </div>
      </div>
      {(status || loading) && <p role="status" className="px-1 text-sm text-[#514B61]">{status || '正在刷新资源…'}</p>}
      {!loading && !status && !visible.length && <p className="rounded-2xl bg-white p-5 text-sm text-[#514B61]">没有符合条件的在线资源。</p>}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map(item => {
          const isTemplate = item.type === '主题';
          const installed = themes.filter(theme =>
            !theme.deletedAt && theme.onlineResourceId === item.id.replace(/^online:/, ''));
          const versions = installed.map(theme => theme.onlineResourceVersion)
            .filter((version): version is string => Boolean(version));
          const version = item.version;
          const downloaded = !isTemplate && (version ? versions.includes(version) : installed.length > 0);
          const updated = !isTemplate && Boolean(version && versions.length && versions.every(installed => isNewerVersion(version, installed)));
          const Icon = isTemplate ? LayoutTemplate : item.type === '视频' ? Film : Image;
          const action = isTemplate ? '打开编辑副本' : downloaded ? '已下载' : updated ? '下载新版本' : '下载到资源库';
          return <li key={item.id} className="min-w-0 overflow-hidden rounded-2xl bg-white shadow-[0_6px_24px_rgba(26,23,43,0.06)]">
            <Artwork url={item.thumbnailUrl} icon={<Icon size={26} aria-hidden="true" />} />
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
              <div className="min-w-0 flex-1 basis-28">
                <h3 className="truncate text-sm font-semibold text-[#1A172B]" title={item.name}>{item.name}</h3>
                <p className="mt-1 text-xs text-[#665D79]">{item.type}{version ? ' · ' + version : ''}{updated ? ' · 有新版本' : ''}</p>
              </div>
              <button type="button" disabled={busy || downloaded || loading}
                className={buttonClass + ' bg-[#F0EBFF] text-[#4E34CF]'}
                onClick={() => void (isTemplate ? open(item.id) : download(item.id))}>{action}</button>
            </div>
          </li>;
        })}
      </ul>
    </section>
  );
}
