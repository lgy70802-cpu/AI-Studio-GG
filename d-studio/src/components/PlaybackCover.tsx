import { useEffect, useState } from 'react';
import { Monitor } from 'lucide-react';

export function PlaybackCover({ cover, snapshot, title }: { cover?: string; snapshot?: string; title: string }) {
  const [fallback, setFallback] = useState(cover ? undefined : snapshot);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const availableCover = cover && !failedImages.includes(cover) ? cover : undefined;
  const image = availableCover ?? fallback;

  useEffect(() => {
    if (snapshot && !availableCover) setFallback(previous => previous ?? snapshot);
  }, [availableCover, snapshot]);

  return <div className="flex h-full w-full items-center justify-center overflow-hidden bg-[#160F30] text-white/60">
    {image && !failedImages.includes(image)
      ? <img src={image} alt={title} decoding="async" referrerPolicy="no-referrer"
          onError={() => setFailedImages(previous => [...previous, image])} className="block h-full w-full object-contain" />
      : <Monitor aria-hidden="true" className="h-4 w-4" />}
  </div>;
}
