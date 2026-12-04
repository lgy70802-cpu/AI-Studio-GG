import { useCallback, useEffect, useState } from 'react';
import { desktopMode, listOnlinePlugins, listOnlineTemplates, listOnlineWallpapers } from '../services/desktopBridge';

const storageKey = 'studio-online-resources-seen-v1';
export type OnlineNotice = { id: string; signature: string; name: string; type: string; updated: boolean };

export function useOnlineNotices() {
  const [notices, setNotices] = useState<OnlineNotice[]>([]);
  const [unread, setUnread] = useState(false);
  const [current, setCurrent] = useState<OnlineNotice[]>([]);
  useEffect(() => {
    if (!desktopMode) return;
    let disposed = false;
    let busy = false;
    async function refresh() {
      if (disposed || busy || document.hidden) return;
      busy = true;
      try {
        const [media, templates, plugins] = await Promise.all([listOnlineWallpapers(), listOnlineTemplates(), listOnlinePlugins()]);
        if (disposed || !media || !templates || !plugins) return;
        const items = [
          ...media.map(item => ({ ...item, version: item.resourceVersion, kind: item.type })),
          ...templates.map(item => ({ ...item, kind: '主题' })),
          ...plugins.map(item => ({ ...item, kind: '插件' })),
        ].sort((a, b) => b.added - a.added);
        const raw = localStorage.getItem(storageKey);
        const seen = new Map<string, string>(raw ? JSON.parse(raw) : []);
        const latest = items.map(item => ({ id: item.id, signature: item.version ?? String(item.added),
          name: item.name, type: item.kind, updated: seen.has(item.id) }));
        if (!raw) localStorage.setItem(storageKey, JSON.stringify(latest.map(item => [item.id, item.signature])));
        const changes = raw ? latest.filter(item => seen.get(item.id) !== item.signature) : [];
        setCurrent(latest);
        if (changes.length) setNotices(changes);
        setUnread(changes.length > 0);
      } catch { /* Keep last known state until the next successful catalog refresh. */ }
      finally { busy = false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 300_000);
    window.addEventListener('studio-online-catalog-refreshed', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener('studio-online-catalog-refreshed', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const markRead = useCallback(() => {
    if (!unread) return;
    localStorage.setItem(storageKey, JSON.stringify(current.map(item => [item.id, item.signature])));
    setUnread(false);
  }, [current, unread]);
  return { notices, unread, markRead };
}
