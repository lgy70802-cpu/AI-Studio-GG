import { useEffect, useRef, useState } from 'react';
import { getAuthToken } from '../api/client';
import {
  paintImage,
  type ImageStyle,
} from '../../../shared/creative-core/image';

export async function loadWallpaperImage(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + getAuthToken() },
    signal,
  });
  if (!response.ok) throw Error('图片读取失败。');
  return createImageBitmap(await response.blob());
}

export function WallpaperImage({
  url,
  width,
  height,
  style,
}: {
  url: string;
  width: number;
  height: number;
  style?: ImageStyle;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    setFailed(false);
    context.clearRect(0, 0, width, height);
    loadWallpaperImage(url, controller.signal)
      .then((image) => {
        try {
          if (!controller.signal.aborted)
            paintImage(context, image, width, height, style);
        } finally {
          image.close();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [url, width, height, style]);
  return (
    <>
      {failed && <span>图片加载失败</span>}
      <canvas
        ref={canvas}
        width={width}
        height={height}
        className="block h-full w-full"
        aria-label="图层素材"
      />
    </>
  );
}
