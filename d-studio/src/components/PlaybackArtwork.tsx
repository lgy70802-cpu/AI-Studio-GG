import { useEffect, useRef, useState } from 'react';
import type { DeviceInfo, ThemeItem } from '../data/themes';
import { desktopMode, playbackPreviewFrame } from '../services/desktopBridge';
import { ThemeArtwork } from './ThemeArtwork';
import type { ComponentProps } from 'react';

type PreviewUpdate = (frame: string | null) => void;
const streams = new Map<string, { listeners: Set<PreviewUpdate>; lastFrame: string | null }>();

function subscribeToPluginFrames(key: string, serial: string, themeId: string, portrait: boolean, update: PreviewUpdate) {
  let stream = streams.get(key);
  if (!stream) {
    const current = { listeners: new Set<PreviewUpdate>(), lastFrame: null as string | null };
    streams.set(key, current);
    async function poll() {
      if (streams.get(key) !== current) return;
      if (!document.hidden) {
        const next = await playbackPreviewFrame(serial, themeId, portrait).catch(() => null);
        if (streams.get(key) !== current) return;
        if (next !== current.lastFrame) {
          current.lastFrame = next;
          current.listeners.forEach(listener => listener(next));
        }
      }
      window.setTimeout(poll, 125);
    }
    window.setTimeout(poll, 0);
    stream = current;
  }
  const current = stream;
  current.listeners.add(update);
  update(current.lastFrame);
  return () => {
    current.listeners.delete(update);
    if (!current.listeners.size) streams.delete(key);
  };
}

type PlaybackArtworkProps = Omit<ComponentProps<typeof ThemeArtwork>, 'paused' | 'liveTick'> & {
  source?: ThemeItem;
  device: DeviceInfo;
  playing: boolean;
};

function PlaybackVideo({ url, playing, position, poster, onError }: {
  url: string;
  playing: boolean;
  position?: number;
  poster?: string;
  onError: () => void;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const offset = useRef(position);
  offset.current = position;
  useEffect(() => {
    const video = element.current;
    if (!video) return;
    if (playing) void video.play().catch(() => {});
    else video.pause();
  }, [playing, url]);

  useEffect(() => {
    const video = element.current;
    if (!video || !playing || video.readyState < 2 || position == null || !Number.isFinite(video.duration)) return;
    const difference = Math.abs(video.currentTime - position);
    if (Math.min(difference, Math.abs(video.duration - difference)) > 1.25)
      video.currentTime = Math.min(position, video.duration);
  }, [playing, position]);

  return <video ref={element} src={url} poster={poster} muted loop playsInline preload="auto"
    onLoadedMetadata={event => {
      const video = event.currentTarget;
      if (offset.current != null && Number.isFinite(video.duration))
        video.currentTime = Math.min(offset.current, video.duration);
    }}
    onError={onError} className="block h-full w-full object-contain" />;
}

export function PlaybackArtwork({ source, device, playing, ...art }: PlaybackArtworkProps) {
  const [failedVideo, setFailedVideo] = useState<string>();
  const [pluginFrame, setPluginFrame] = useState<{ key: string; image: string | null }>();
  const portrait = device.orientation === 'portrait';
  const canPreview = desktopMode && device.status === '已连接' && !device.standby;
  const themeId = device.themeId;
  const pluginKey = canPreview && themeId?.startsWith('craft-plugin:')
    ? JSON.stringify([device.serial, themeId, portrait]) : undefined;

  useEffect(() => {
    if (!playing || !pluginKey || !themeId) return;
    return subscribeToPluginFrames(pluginKey, device.serial, themeId, portrait, image => {
      if (image) setPluginFrame({ key: pluginKey, image });
    });
  }, [playing, pluginKey, device.serial, themeId, portrait]);

  const motionArt = art.theme.desktopBrightness == null ? {} : {
    filter: `brightness(${art.theme.desktopBrightness}%)`,
  };
  if (canPreview && source?.editorProject) {
    const layouts = source.editorProject.layouts;
    const width = portrait ? device.nativeHeight : device.nativeWidth;
    const height = portrait ? device.nativeWidth : device.nativeHeight;
    const exact = layouts.findIndex(layout => layout.size[0] === width && layout.size[1] === height);
    const matching = layouts.findIndex(layout => (layout.size[0] < layout.size[1]) === portrait);
    return <div className={`relative overflow-hidden bg-black ${art.className ?? ''} ${playing ? '' : '[&_*]:[animation-play-state:paused]'}`} style={motionArt}>
      <ThemeArtwork {...art} theme={source} className="h-full w-full" layoutIndex={exact >= 0 ? exact : Math.max(0, matching)}
        showClock liveTick={playing} paused={!playing} overlayPlugins={undefined} />
    </div>;
  }
  const url = canPreview && source?.category === '视频' ? source.videoUrl : undefined;
  if (url && failedVideo !== url) {
    return <div className={`relative overflow-hidden bg-black ${art.className ?? ''}`} style={motionArt}>
      <PlaybackVideo key={url} url={url} playing={playing} position={device.videoPosition}
        poster={art.theme.imageUrl} onError={() => setFailedVideo(url)} />
    </div>;
  }
  const currentFrame = pluginKey && pluginFrame?.key === pluginKey ? pluginFrame.image : undefined;
  return <ThemeArtwork {...art} theme={currentFrame ? { ...art.theme, imageUrl: currentFrame } : art.theme} liveTick={playing} paused={!playing} />;
}
